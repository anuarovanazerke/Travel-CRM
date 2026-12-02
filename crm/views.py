from django.db.models import RestrictedError, ProtectedError, Q, Sum, Count
from django.db import transaction
from django.db import IntegrityError
from django.conf import settings
from django.shortcuts import get_object_or_404
from django.contrib.auth import authenticate, get_user_model, login, logout
from django.http import JsonResponse
from django.utils import timezone
from django.utils.dateparse import parse_date
from django.core.cache import cache
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
import hashlib
import secrets
import os
from datetime import timedelta
from django.views.decorators.csrf import ensure_csrf_cookie, csrf_protect
from django.views.decorators.http import require_GET
from django.utils.decorators import method_decorator
from rest_framework import viewsets, status
from rest_framework.decorators import action
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.authentication import SessionAuthentication
from rest_framework.views import APIView
from rest_framework.response import Response
from .models import Client, Agent, Service, Booking, BookingService, Interaction, Tour, PasswordReset
from .serializers import (
    ClientSerializer, AgentSerializer, ServiceSerializer,
    BookingSerializer, BookingServiceSerializer, InteractionSerializer, TourSerializer,
    clean_display_text,
)
from .services.booking_seats import (
    change_booking,
    create_booking_with_seat_check,
    delete_booking_with_seat_lock,
)


def crm_agent(user):
    try:
        return user.crm_agent
    except Agent.DoesNotExist:
        return None


def is_manager(user):
    agent = crm_agent(user)
    return bool(user.is_superuser or (agent and agent.role in {"manager", "admin"}))


def send_password_reset_link(email, link):
    """Development mail adapter; replace this function with Django email delivery later."""
    if settings.DEBUG:
        print(f"CRM password reset link for {email}: {link}")
        if os.environ.get("SHOW_RESET_LINK") == "1":
            return link
    return None


class SafeDeleteViewSet(viewsets.ModelViewSet):
    def destroy(self, request, *args, **kwargs):
        try:
            return super().destroy(request, *args, **kwargs)
        except (RestrictedError, ProtectedError, IntegrityError):
            return Response({"detail": "Cannot delete: other records depend on it."}, status=status.HTTP_409_CONFLICT)


class ClientViewSet(SafeDeleteViewSet):
    queryset = Client.objects.all().order_by("client_id")
    serializer_class = ClientSerializer

    def get_queryset(self):
        queryset = super().get_queryset()
        agent = crm_agent(self.request.user)
        manager = is_manager(self.request.user)
        if not manager:
            queryset = queryset.filter(agent=agent, is_archived=False) if agent else queryset.none()
        else:
            archived = self.request.query_params.get("archived", "false").lower()
            if archived not in {"true", "false"}:
                from rest_framework.exceptions import ValidationError
                raise ValidationError({"archived": "Use true or false."})
            queryset = queryset.filter(is_archived=archived == "true")

        search = self.request.query_params.get("search", "").strip()
        if search:
            queryset = queryset.filter(
                Q(full_name__icontains=search)
                | Q(phone__icontains=search)
                | Q(email__icontains=search)
                | Q(source__icontains=search)
            )
        sources = self.request.query_params.getlist("source")
        valid_sources = {value for value, _label in Client.SOURCES}
        if any(source not in valid_sources for source in sources):
            from rest_framework.exceptions import ValidationError
            raise ValidationError({"source": "Choose valid client sources."})
        if sources:
            queryset = queryset.filter(source__in=sources)

        bookings = self.request.query_params.get("bookings", "all")
        if bookings not in {"all", "has", "none", "unpaid"}:
            from rest_framework.exceptions import ValidationError
            raise ValidationError({"bookings": "Choose all, has, none, or unpaid."})
        if bookings == "has":
            queryset = queryset.filter(bookings__isnull=False).distinct()
        elif bookings == "none":
            queryset = queryset.filter(bookings__isnull=True)
        elif bookings == "unpaid":
            queryset = queryset.filter(bookings__status="Awaiting payment").distinct()

        created_from = self.request.query_params.get("created_from")
        created_to = self.request.query_params.get("created_to")
        if created_from and not parse_date(created_from):
            from rest_framework.exceptions import ValidationError
            raise ValidationError({"created_from": "Use a valid date in YYYY-MM-DD format."})
        if created_to and not parse_date(created_to):
            from rest_framework.exceptions import ValidationError
            raise ValidationError({"created_to": "Use a valid date in YYYY-MM-DD format."})
        if created_from:
            queryset = queryset.filter(created_at__date__gte=parse_date(created_from))
        if created_to:
            queryset = queryset.filter(created_at__date__lte=parse_date(created_to))
        if created_from and created_to and parse_date(created_from) > parse_date(created_to):
            from rest_framework.exceptions import ValidationError
            raise ValidationError({"created_to": "End date must be on or after start date."})

        if manager:
            agent_id = self.request.query_params.get("agent")
            if agent_id:
                if not agent_id.isdigit():
                    from rest_framework.exceptions import ValidationError
                    raise ValidationError({"agent": "Choose a valid agent."})
                queryset = queryset.filter(agent_id=int(agent_id))

        sort = self.request.query_params.get("sort", "newest")
        if sort == "name":
            return queryset.order_by("full_name", "client_id")
        if sort == "newest":
            return queryset.order_by("-created_at", "-client_id")
        if sort in {"bookings", "spent"}:
            queryset = queryset.annotate(
                client_bookings_count=Count("bookings", distinct=True),
                client_spent=Sum(
                    "bookings__total_price",
                    filter=Q(bookings__status__in=["Confirmed", "Completed"]),
                ),
            )
            if sort == "bookings":
                return queryset.order_by("-client_bookings_count", "full_name", "client_id")
            return queryset.order_by("-client_spent", "full_name", "client_id")
        from rest_framework.exceptions import ValidationError
        raise ValidationError({"sort": "Choose name, newest, bookings, or spent."})

    def perform_create(self, serializer):
        agent = crm_agent(self.request.user)
        if not is_manager(self.request.user):
            if not agent:
                from rest_framework.exceptions import PermissionDenied
                raise PermissionDenied("Your account is not linked to a CRM agent.")
            serializer.save(agent=agent)
        else:
            serializer.save(agent=serializer.validated_data.get("agent"))

    def perform_update(self, serializer):
        if not is_manager(self.request.user):
            agent = crm_agent(self.request.user)
            if not agent:
                from rest_framework.exceptions import PermissionDenied
                raise PermissionDenied("Your account is not linked to a CRM agent.")
            serializer.save(agent=agent)
        else:
            serializer.save()

    def destroy(self, request, *args, **kwargs):
        agent = crm_agent(request.user)
        if not (request.user.is_superuser or (agent and agent.role == "admin")):
            from rest_framework.exceptions import PermissionDenied
            raise PermissionDenied("Only an administrator can permanently delete clients.")
        return super().destroy(request, *args, **kwargs)

    @action(detail=True, methods=["post"], url_path="archive")
    def archive(self, request, pk=None):
        agent = crm_agent(request.user)
        if not (request.user.is_superuser or (agent and agent.role in {"manager", "admin"})):
            from rest_framework.exceptions import PermissionDenied
            raise PermissionDenied("Only managers can archive clients.")
        client = self.get_object()
        client.is_archived = True
        client.save(update_fields=["is_archived"])
        return Response(self.get_serializer(client).data)


class AgentViewSet(SafeDeleteViewSet):
    queryset = Agent.objects.all().order_by("agent_id")
    serializer_class = AgentSerializer

    def _admin_only(self):
        agent = crm_agent(self.request.user)
        if not (self.request.user.is_superuser or (agent and agent.role == "admin")):
            from rest_framework.exceptions import PermissionDenied
            raise PermissionDenied("Only an administrator can manage users.")

    def list(self, request, *args, **kwargs):
        return super().list(request, *args, **kwargs)

    def retrieve(self, request, *args, **kwargs):
        self._admin_only()
        return super().retrieve(request, *args, **kwargs)

    def perform_update(self, serializer):
        self._admin_only()
        agent = serializer.save()
        if agent.user_id:
            agent.user.is_active = agent.is_active
            agent.user.save(update_fields=["is_active"])

    def get_queryset(self):
        queryset = super().get_queryset()
        if not is_manager(self.request.user):
            agent = crm_agent(self.request.user)
            queryset = queryset.filter(pk=agent.pk) if agent else queryset.none()
        active = self.request.query_params.get("is_active")
        if active is not None:
            if active.lower() not in {"true", "false"}:
                from rest_framework.exceptions import ValidationError
                raise ValidationError({"is_active": "Use true or false."})
            queryset = queryset.filter(is_active=active.lower() == "true")
        return queryset

    def destroy(self, request, *args, **kwargs):
        self._admin_only()
        agent = self.get_object()
        agent.is_active = False
        agent.save(update_fields=["is_active"])
        if agent.user_id:
            agent.user.is_active = False
            agent.user.save(update_fields=["is_active"])
        return Response(status=status.HTTP_204_NO_CONTENT)

    def perform_create(self, serializer):
        self._admin_only()
        serializer.save()


class ServiceViewSet(SafeDeleteViewSet):
    queryset = Service.objects.all().order_by("service_id")
    serializer_class = ServiceSerializer

    def get_queryset(self):
        queryset = super().get_queryset()
        return queryset.filter(is_active=True) if self.request.method in ("GET", "HEAD", "OPTIONS") else queryset

    def perform_create(self, serializer):
        if not is_manager(self.request.user):
            from rest_framework.exceptions import PermissionDenied
            raise PermissionDenied("Only managers can change the service catalog.")
        serializer.save()

    def perform_update(self, serializer):
        if not is_manager(self.request.user):
            from rest_framework.exceptions import PermissionDenied
            raise PermissionDenied("Only managers can change the service catalog.")
        serializer.save()

    def perform_destroy(self, instance):
        from rest_framework.exceptions import PermissionDenied
        if not is_manager(self.request.user):
            raise PermissionDenied("Only managers can change the service catalog.")
        instance.is_active = False
        instance.save(update_fields=["is_active"])


class TourViewSet(SafeDeleteViewSet):
    queryset = Tour.objects.all().prefetch_related("tour_services__service").order_by("departure_date", "id")
    serializer_class = TourSerializer

    def get_queryset(self):
        queryset = super().get_queryset()
        if self.request.method in ("GET", "HEAD", "OPTIONS"):
            queryset = queryset.filter(is_active=True)
        destination = self.request.query_params.get("destination")
        return queryset.filter(destination__iexact=destination) if destination else queryset

    def _manager_only(self):
        if not is_manager(self.request.user):
            from rest_framework.exceptions import PermissionDenied
            raise PermissionDenied("Only managers can change tours.")

    def perform_create(self, serializer):
        self._manager_only()
        serializer.save()

    def perform_update(self, serializer):
        self._manager_only()
        serializer.save()

    def perform_destroy(self, instance):
        self._manager_only()
        instance.is_active = False
        instance.save(update_fields=["is_active"])


class BookingViewSet(SafeDeleteViewSet):
    queryset = Booking.objects.all().order_by("booking_id")
    serializer_class = BookingSerializer

    def get_queryset(self):
        queryset = super().get_queryset().select_related("client", "agent").prefetch_related("items__service")
        agent = crm_agent(self.request.user)
        if not is_manager(self.request.user):
            queryset = queryset.filter(agent=agent) if agent else queryset.none()
        status_filter = self.request.query_params.get("status")
        agent_filter = self.request.query_params.get("agent")
        search = self.request.query_params.get("search", "").strip()
        valid_statuses = {value for value, _ in Booking.STATUSES}
        if status_filter:
            if status_filter not in valid_statuses:
                from rest_framework.exceptions import ValidationError
                raise ValidationError({"status": "Unknown booking status."})
            queryset = queryset.filter(status=status_filter)
        if agent_filter:
            if not agent_filter.isdigit() or int(agent_filter) < 1 or not Agent.objects.filter(pk=int(agent_filter)).exists():
                from rest_framework.exceptions import ValidationError
                raise ValidationError({"agent": "Select an existing agent ID."})
            queryset = queryset.filter(agent_id=int(agent_filter))
        if search:
            query = Q(client__full_name__icontains=search) | Q(client__phone__icontains=search)
            if search.isdigit():
                query |= Q(booking_id=int(search))
            queryset = queryset.filter(query)
        return queryset

    def perform_create(self, serializer):
        agent = crm_agent(self.request.user)
        create_booking_with_seat_check(serializer, self.request.user, agent, is_manager(self.request.user))

    def perform_update(self, serializer):
        agent = crm_agent(self.request.user)
        values = serializer.validated_data

        def persist(booking):
            serializer.instance = booking
            return serializer.save()

        change_booking(
            serializer.instance, values, persist, self.request.user, agent, is_manager(self.request.user)
        )

    def perform_destroy(self, instance):
        delete_booking_with_seat_lock(instance, is_manager(self.request.user))


class BookingServiceViewSet(SafeDeleteViewSet):
    queryset = BookingService.objects.all().order_by("booking_id", "service_id")
    serializer_class = BookingServiceSerializer
    lookup_value_regex = r"\d+-\d+"

    def get_object(self):
        booking_id, service_id = self.kwargs["pk"].split("-")
        obj = get_object_or_404(self.get_queryset(), booking_id=booking_id, service_id=service_id)
        self.check_object_permissions(self.request, obj)
        return obj

    def get_queryset(self):
        queryset = super().get_queryset().select_related("booking")
        if not is_manager(self.request.user):
            agent = crm_agent(self.request.user)
            queryset = queryset.filter(booking__agent=agent) if agent else queryset.none()
        return queryset

    def create(self, request, *args, **kwargs):
        from rest_framework.exceptions import MethodNotAllowed
        raise MethodNotAllowed("POST", detail="Manage booking services through /api/bookings/ so tour rules and totals are checked.")

    def update(self, request, *args, **kwargs):
        from rest_framework.exceptions import MethodNotAllowed
        raise MethodNotAllowed(request.method, detail="Manage booking services through /api/bookings/ so tour rules and totals are checked.")

    def destroy(self, request, *args, **kwargs):
        from rest_framework.exceptions import MethodNotAllowed
        raise MethodNotAllowed("DELETE", detail="Manage booking services through /api/bookings/ so tour rules and totals are checked.")


class InteractionViewSet(SafeDeleteViewSet):
    queryset = Interaction.objects.all().select_related("client", "agent").order_by("interaction_id")
    serializer_class = InteractionSerializer

    def get_queryset(self):
        queryset = super().get_queryset()
        agent = crm_agent(self.request.user)
        if not is_manager(self.request.user):
            queryset = queryset.filter(agent=agent) if agent else queryset.none()
        today = timezone.localdate()
        bucket = self.request.query_params.get("bucket")
        if bucket == "done":
            queryset = queryset.filter(follow_up_done_at__isnull=False)
        elif bucket == "overdue":
            queryset = queryset.filter(follow_up_date__lt=today, follow_up_done_at__isnull=True)
        elif bucket == "today":
            queryset = queryset.filter(follow_up_date=today, follow_up_done_at__isnull=True)
        elif bucket == "upcoming":
            queryset = queryset.filter(follow_up_date__gt=today, follow_up_date__lte=today + timedelta(days=14), follow_up_done_at__isnull=True)
        return queryset

    def perform_create(self, serializer):
        agent = crm_agent(self.request.user)
        if not is_manager(self.request.user):
            if not agent or serializer.validated_data["client"].agent_id != agent.pk:
                from rest_framework.exceptions import PermissionDenied
                raise PermissionDenied("You can only create follow-ups for your own clients.")
            serializer.save(agent=agent)
        else:
            assigned = serializer.validated_data.get("agent") or serializer.validated_data["client"].agent
            if not assigned:
                from rest_framework.exceptions import ValidationError
                raise ValidationError({"agent": "Select an agent for this follow-up."})
            serializer.save(agent=assigned)

    def perform_update(self, serializer):
        if not is_manager(self.request.user):
            agent = crm_agent(self.request.user)
            if not agent or serializer.validated_data.get("client", serializer.instance.client).agent_id != agent.pk:
                from rest_framework.exceptions import PermissionDenied
                raise PermissionDenied("You can only update follow-ups for your own clients.")
            serializer.save(agent=agent)
        else:
            serializer.save()

    @action(detail=True, methods=["post"], url_path="mark-done")
    def mark_done(self, request, pk=None):
        interaction = self.get_object()
        if not interaction.follow_up_date:
            return Response({"detail": "This interaction has no follow-up date."}, status=400)
        interaction.follow_up_done_at = timezone.now()
        interaction.save(update_fields=["follow_up_done_at"])
        return Response(self.get_serializer(interaction).data)


@require_GET
@ensure_csrf_cookie
def csrf_cookie(request):
    return JsonResponse({"detail": "CSRF cookie set."})


@method_decorator(csrf_protect, name="dispatch")
class SessionLoginView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]

    def post(self, request):
        username = request.data.get("username", "")
        password = request.data.get("password", "")
        if not isinstance(username, str) or not isinstance(password, str) or not username or not password:
            return Response({"detail": "Enter a username and password."}, status=status.HTTP_400_BAD_REQUEST)
        cache_key = "login-fail:" + hashlib.sha256(f"{request.META.get('REMOTE_ADDR')}:{username.casefold()}".encode()).hexdigest()
        if cache.get(cache_key, 0) >= 5:
            return Response({"detail": "Invalid username or password."}, status=status.HTTP_400_BAD_REQUEST)
        user = authenticate(request, username=username, password=password)
        if user is None and "@" in username:
            matches = get_user_model().objects.filter(email__iexact=username, is_active=True)[:2]
            if len(matches) == 1:
                user = authenticate(request, username=matches[0].get_username(), password=password)
        if user is None:
            failures = cache.get(cache_key, 0) + 1
            cache.set(cache_key, failures, 300)
            return Response({"detail": "Invalid username or password."}, status=status.HTTP_400_BAD_REQUEST)
        linked_agent = crm_agent(user)
        if linked_agent and not linked_agent.is_active:
            failures = cache.get(cache_key, 0) + 1
            cache.set(cache_key, failures, 300)
            return Response({"detail": "Invalid username or password."}, status=status.HTTP_400_BAD_REQUEST)
        if not user.is_active:
            return Response({"detail": "Invalid username or password."}, status=status.HTTP_400_BAD_REQUEST)
        cache.delete(cache_key)
        login(request, user)
        return Response({"detail": "Signed in."})


class SessionLogoutView(APIView):
    authentication_classes = [SessionAuthentication]
    permission_classes = [IsAuthenticated]

    def post(self, request):
        logout(request)
        return Response(status=status.HTTP_204_NO_CONTENT)


class CurrentUserView(APIView):
    authentication_classes = [SessionAuthentication]
    permission_classes = [IsAuthenticated]

    def get(self, request):
        try:
            agent = request.user.crm_agent
        except Agent.DoesNotExist:
            agent = None
        return Response({
            "id": request.user.pk,
            "username": "account" if request.user.get_username().lower().startswith("demo+") else clean_display_text(request.user.get_username()),
            "is_staff": request.user.is_staff,
            "role": agent.role if agent else ("admin" if request.user.is_superuser else None),
            "agent": ({"id": agent.agent_id, "full_name": clean_display_text(agent.full_name)} if agent else None),
        })


class DashboardSummaryView(APIView):
    authentication_classes = [SessionAuthentication]
    permission_classes = [IsAuthenticated]

    def get(self, request):
        if not is_manager(request.user):
            from rest_framework.exceptions import PermissionDenied
            raise PermissionDenied("The management dashboard is available to managers only.")
        today = timezone.localdate()
        bookings = Booking.objects.all()
        confirmed_value = bookings.filter(status__in=["Confirmed", "Completed"]).aggregate(
            value=Sum("total_price")
        )["value"] or 0
        counts = {row["status"]: row["count"] for row in bookings.values("status").annotate(count=Count("booking_id"))}
        upcoming = bookings.filter(departure_date__gte=today).exclude(status="Cancelled").select_related("client", "agent").order_by("departure_date")[:5]
        followups = Interaction.objects.filter(follow_up_date__gte=today).select_related("client", "agent").order_by("follow_up_date")[:5]
        return Response({
            "clients_count": Client.objects.count(),
            "bookings_count": bookings.count(),
            "booking_status_counts": counts,
            "confirmed_completed_booking_value": confirmed_value,
            "upcoming_bookings": BookingSerializer(upcoming, many=True).data,
            "upcoming_followups": InteractionSerializer(followups, many=True).data,
        })


class MyDayView(APIView):
    authentication_classes = [SessionAuthentication]
    permission_classes = [IsAuthenticated]

    def get(self, request):
        agent = crm_agent(request.user)
        if not agent:
            from rest_framework.exceptions import PermissionDenied
            raise PermissionDenied("Your account is not linked to a CRM agent.")
        today = timezone.localdate()
        return Response({
            "today_followups": InteractionSerializer(Interaction.objects.filter(agent=agent, follow_up_date=today, follow_up_done_at__isnull=True).select_related("client", "agent"), many=True).data,
            "unpaid_bookings": BookingSerializer(Booking.objects.filter(agent=agent, status__in=["Draft", "Awaiting payment"]).select_related("client", "agent").prefetch_related("items__service"), many=True).data,
        })


@method_decorator(csrf_protect, name="dispatch")
class RegisterView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]

    def post(self, request):
        User = get_user_model()
        full_name = str(request.data.get("full_name", "")).strip()
        email = str(request.data.get("email", "")).strip().lower()
        password = request.data.get("password", "")
        if not full_name or len(full_name) > 100 or "@" not in email or not isinstance(password, str):
            return Response({"detail": "Enter your name, a valid email and password."}, status=400)
        if len(password) < 8 or password.casefold() == email.casefold():
            return Response({"detail": "Password must be at least 8 characters and different from your email."}, status=400)
        if User.objects.filter(email__iexact=email).exists() or Agent.objects.filter(email__iexact=email).exists():
            return Response({"detail": "An account with this email already exists."}, status=400)
        try:
            validate_password(password)
        except DjangoValidationError as error:
            return Response({"detail": list(error.messages)}, status=400)
        username = email
        with transaction.atomic():
            user = User.objects.create_user(username=username, email=email, password=password, is_active=False, first_name=full_name[:150])
            Agent.objects.create(full_name=full_name, email=email, role="agent", is_active=False, user=user)
        return Response({"detail": "Registration received. An administrator must approve your account."}, status=201)


@method_decorator(csrf_protect, name="dispatch")
class PasswordResetRequestView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]

    def post(self, request):
        email = str(request.data.get("email", "")).strip().lower()
        debug_link = None
        agent = Agent.objects.filter(email__iexact=email, is_active=True, user__is_active=True).select_related("user").first()
        if agent:
            token = secrets.token_urlsafe(32)
            PasswordReset.objects.create(agent=agent, token_hash=hashlib.sha256(token.encode()).hexdigest(), expires_at=timezone.now() + timedelta(minutes=30))
            reset_link = request.build_absolute_uri("/reset-password/?token=" + token)
            debug_link = send_password_reset_link(email, reset_link)
        response = {"detail": "If this email exists, a reset link was created."}
        if debug_link:
            response["debug_reset_link"] = debug_link
        return Response(response)


@method_decorator(csrf_protect, name="dispatch")
class PasswordResetConfirmView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]

    def post(self, request):
        token = request.data.get("token", "")
        password = request.data.get("password", "")
        if not isinstance(token, str) or not isinstance(password, str) or len(password) < 8:
            return Response({"detail": "This reset link is invalid or expired."}, status=400)
        reset = PasswordReset.objects.filter(token_hash=hashlib.sha256(token.encode()).hexdigest(), used_at__isnull=True, expires_at__gt=timezone.now()).select_related("agent__user").first()
        if not reset or not reset.agent.user_id or password.casefold() == reset.agent.email.casefold():
            return Response({"detail": "This reset link is invalid or expired."}, status=400)
        reset.agent.user.set_password(password)
        reset.agent.user.save(update_fields=["password"])
        reset.used_at = timezone.now()
        reset.save(update_fields=["used_at"])
        return Response({"detail": "Password updated. You can sign in now."})

from rest_framework.routers import DefaultRouter
from django.urls import path
from .views import (
    ClientViewSet, AgentViewSet, ServiceViewSet, TourViewSet,
    BookingViewSet, BookingServiceViewSet, InteractionViewSet,
    csrf_cookie, SessionLoginView, SessionLogoutView, CurrentUserView,
    DashboardSummaryView,
    RegisterView, PasswordResetRequestView, PasswordResetConfirmView,
    MyDayView,
)

router = DefaultRouter()
router.register("clients", ClientViewSet)
router.register("agents", AgentViewSet)
router.register("services", ServiceViewSet)
router.register("tours", TourViewSet)
router.register("bookings", BookingViewSet)
router.register("booking-services", BookingServiceViewSet)
router.register("interactions", InteractionViewSet)

urlpatterns = [
    path("auth/csrf/", csrf_cookie, name="csrf-cookie"),
    path("auth/login/", SessionLoginView.as_view(), name="session-login"),
    path("auth/logout/", SessionLogoutView.as_view(), name="session-logout"),
    path("auth/me/", CurrentUserView.as_view(), name="current-user"),
    path("auth/register/", RegisterView.as_view(), name="register"),
    path("auth/password-reset/", PasswordResetRequestView.as_view(), name="password-reset"),
    path("auth/password-reset/confirm/", PasswordResetConfirmView.as_view(), name="password-reset-confirm"),
    path("dashboard/summary/", DashboardSummaryView.as_view(), name="dashboard-summary"),
    path("dashboard/my-day/", MyDayView.as_view(), name="my-day"),
] + router.urls

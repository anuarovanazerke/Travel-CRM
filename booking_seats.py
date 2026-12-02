"""Single source of truth for tour capacity and seat-safe booking writes."""
from django.db import transaction
from django.db.models import F, Sum
from rest_framework.exceptions import PermissionDenied, ValidationError


CANCELLED = "Cancelled"


def calculate_seats_left(tour):
    """Return capacity remaining after all bookings except cancelled bookings."""
    from crm.models import Booking

    used = Booking.objects.filter(tour_id=tour.pk).exclude(status=CANCELLED).aggregate(
        total=Sum("travelers")
    )["total"] or 0
    return max(0, tour.seats_total - used)


def _lock_tour(tour_id):
    """Lock the tour row; the no-op write also serializes writers on SQLite."""
    from crm.models import Tour

    tour = Tour.objects.select_for_update().get(pk=tour_id)
    # SQLite has no SELECT FOR UPDATE. A write inside this transaction obtains its
    # database write lock, while databases with row locks use the lock above.
    Tour.objects.filter(pk=tour_id).update(seats_total=F("seats_total"))
    tour.refresh_from_db()
    return tour


def _ensure_capacity(booking, tour, next_status, next_travelers):
    if tour is None or next_status == CANCELLED:
        return
    available = calculate_seats_left(tour)
    if booking and booking.tour_id == tour.pk and booking.status != CANCELLED:
        available += booking.travelers
    if next_travelers > available:
        raise ValidationError({"travelers": f"Not enough seats: only {available} left."})


def _check_agent_permission(booking, user, agent, manager, next_status=None):
    if manager:
        return
    if not agent or booking.agent_id != agent.pk or booking.status not in {"Draft", "Awaiting payment"}:
        raise PermissionDenied("You cannot edit this booking.")
    if next_status is not None and next_status != booking.status and not (
        booking.status == "Draft" and next_status == "Awaiting payment"
    ):
        raise PermissionDenied("Agents can only submit a draft for payment.")


def create_booking_with_seat_check(serializer, user, agent, manager):
    """Create a booking under a capacity lock, applying the existing role rules."""
    data = serializer.validated_data
    if not agent and not manager:
        raise PermissionDenied("Your account is not linked to a CRM agent.")
    if not data.get("tour"):
        raise ValidationError({"tour": "Select a tour before creating a booking."})
    if not manager and data["client"].agent_id != agent.pk:
        raise PermissionDenied("You can only book your own clients.")
    if not manager and data.get("status", "Draft") not in {"Draft", "Awaiting payment"}:
        raise PermissionDenied("Agents can only create draft or awaiting payment bookings.")

    with transaction.atomic():
        tour = _lock_tour(data["tour"].pk)
        _ensure_capacity(None, tour, data.get("status", "Draft"), data.get("travelers", 1))
        assigned_agent = data.get("agent") if manager else agent
        if not assigned_agent:
            raise ValidationError({"agent": "Select the agent responsible for this booking."})
        return serializer.save(agent=assigned_agent)


def change_booking(booking, values, persist, user=None, agent=None, manager=False):
    """The one locked path for changing a booking's status or seat usage."""
    from crm.models import Booking

    with transaction.atomic():
        locked = Booking.objects.select_for_update().get(pk=booking.pk)
        next_status = values.get("status", locked.status)
        if user is not None:
            _check_agent_permission(locked, user, agent, manager, next_status)
            if not manager and (
                ("agent" in values and values["agent"].pk != agent.pk)
                or ("client" in values and values["client"].agent_id != agent.pk)
            ):
                raise PermissionDenied("You cannot reassign another agent or client.")

        next_tour = values.get("tour", locked.tour)
        if next_tour:
            tour = _lock_tour(next_tour.pk)
            _ensure_capacity(locked, tour, next_status, values.get("travelers", locked.travelers))
        return persist(locked)


def persist_admin_booking_change(booking, changed_values):
    """Persist Django admin edits through the same status/capacity transaction."""
    def persist(locked):
        for field, value in changed_values.items():
            setattr(locked, field, value)
        locked.save()
        return locked

    return change_booking(booking, changed_values, persist, manager=True)


def create_booking_from_admin(booking):
    """Create a Django admin booking under the same tour-capacity lock."""
    from crm.models import Tour

    with transaction.atomic():
        if booking.tour_id:
            tour = _lock_tour(booking.tour_id)
            _ensure_capacity(None, tour, booking.status, booking.travelers)
        booking.save()
        return booking


def delete_booking_with_seat_lock(booking, manager):
    """Delete a booking after locking its tour so concurrent bookings serialize."""
    from crm.models import Booking

    if not manager:
        raise PermissionDenied("Only managers can delete bookings.")
    with transaction.atomic():
        locked = Booking.objects.select_for_update().get(pk=booking.pk)
        if locked.tour_id:
            _lock_tour(locked.tour_id)
        locked.delete()

from django.core.management.base import BaseCommand
from django.db.models import Sum

from crm.models import Booking, Tour


class Command(BaseCommand):
    help = "Compare each tour's displayed seats with the booking-derived value."

    def handle(self, *args, **options):
        differences = 0
        for tour in Tour.objects.order_by("id"):
            used = Booking.objects.filter(tour=tour).exclude(status="Cancelled").aggregate(
                total=Sum("travelers")
            )["total"] or 0
            calculated = max(0, tour.seats_total - used)
            displayed = tour.seats_left
            if displayed != calculated:
                differences += 1
                self.stdout.write(self.style.ERROR(
                    f"Tour {tour.pk} ({tour.name}): displayed={displayed}, calculated={calculated}"
                ))
            else:
                self.stdout.write(
                    f"Tour {tour.pk} ({tour.name}): displayed={displayed}, calculated={calculated} — OK"
                )
        if differences:
            self.stdout.write(self.style.ERROR(f"Found {differences} seat difference(s)."))
        else:
            self.stdout.write(self.style.SUCCESS("All tours match. No stored seats counter exists to repair."))

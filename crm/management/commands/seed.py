from datetime import date, datetime
from django.core.management.base import BaseCommand
from django.db import transaction
from django.utils.timezone import make_aware
from crm.models import Client, Agent, Service, Booking, BookingService, Interaction


def dt(s):
    return make_aware(datetime.strptime(s, "%Y-%m-%d %H:%M"))


class Command(BaseCommand):
    help = "Fill the database with test data"

    @transaction.atomic
    def handle(self, *args, **options):
        BookingService.objects.all().delete()
        Interaction.objects.all().delete()
        Booking.objects.all().delete()
        Service.objects.all().delete()
        Agent.objects.all().delete()
        Client.objects.all().delete()

        c = [Client.objects.create(full_name=n, phone=p, email=e, source=s) for n, p, e, s in [
            ("Aliya Nurlanova", "+77011112233", "aliya@mail.kz", "Instagram"),
            ("Daniyar Sadykov", "+77022223344", "daniyar@mail.kz", "WhatsApp"),
            ("Madina Bekova", "+77033334455", None, "Walk-in"),
            ("Timur Akhmetov", "+77044445566", "timur@mail.kz", "Phone"),
            ("Zarina Omarova", "+77055556677", "zarina@mail.kz", "Instagram"),
        ]]
        a = [Agent.objects.create(full_name=n, email=e, role=r, is_active=act) for n, e, r, act in [
            ("Aigerim Kasymova", "aigerim@agency.kz", "agent", True),
            ("Yerlan Zhakupov", "yerlan@agency.kz", "agent", True),
            ("Saule Ibraeva", "saule@agency.kz", "manager", True),
            ("Bolat Serikov", "bolat@agency.kz", "agent", False),
        ]]
        s = [Service.objects.create(name=n, type=t, supplier=sp, base_price=p) for n, t, sp, p in [
            ("Rixos Antalya, 7 nights", "Hotel", "Rixos", 450000),
            ("Almaty – Istanbul flight", "Flight", "Air Astana", 180000),
            ("Bosphorus boat tour", "Excursion", "Istanbul Tours", 25000),
            ("Airport transfer", "Transfer", "City Transfer", 15000),
            ("Travel insurance", "Insurance", "Freedom Insurance", 12000),
            ("Dubai Marina hotel, 5 n.", "Hotel", "Marriott", 380000),
        ]]
        b = [Booking.objects.create(client=c[ci], agent=a[ai], departure_date=d1, return_date=d2, status=st, total_price=tp) for ci, ai, d1, d2, st, tp in [
            (0, 0, date(2026, 11, 14), date(2026, 11, 21), "Confirmed", 875000),
            (1, 1, date(2026, 11, 20), date(2026, 11, 25), "Awaiting payment", 392000),
            (2, 0, date(2026, 12, 1), date(2026, 12, 8), "Confirmed", 672000),
            (3, 1, date(2026, 12, 10), date(2026, 12, 15), "Draft", 0),
            (4, 3, date(2026, 10, 20), date(2026, 10, 27), "Completed", 232000),
        ]]
        for bi, si, q, p in [
            (0, 0, 1, 450000), (0, 1, 2, 180000), (0, 2, 2, 25000), (0, 3, 1, 15000),
            (1, 5, 1, 380000), (1, 4, 1, 12000),
            (2, 1, 2, 170000), (2, 0, 1, 320000), (2, 4, 1, 12000),
            (4, 1, 1, 180000), (4, 2, 1, 25000), (4, 3, 1, 15000), (4, 4, 1, 12000),
        ]:
            BookingService.objects.create(booking=b[bi], service=s[si], quantity=q, price_at_booking=p)
        for ci, ai, t, note, idate, fdate in [
            (0, 0, "Message", "Asked about Turkey in November", "2026-09-30 14:00", date(2026, 10, 2)),
            (1, 1, "Call", "Wants Dubai, waiting for payment", "2026-10-05 11:30", date(2026, 11, 10)),
            (3, 1, "Meeting", "Chose dates, needs hotel options", "2026-10-15 16:00", date(2026, 11, 7)),
            (2, 0, "Call", "Confirmed passport details", "2026-10-08 09:00", None),
        ]:
            Interaction.objects.create(client=c[ci], agent=a[ai], type=t, note=note, interaction_date=dt(idate), follow_up_date=fdate)

        self.stdout.write("Seeded.")

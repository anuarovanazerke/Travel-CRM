from datetime import timedelta, datetime, time

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand
from django.db import transaction
from django.utils import timezone

from crm.models import Agent, Booking, BookingService, Client, Interaction, Service, Tour, TourService


DESTINATIONS = [
    ("Istanbul", "Turkey"), ("Antalya", "Turkey"), ("Dubai", "UAE"),
    ("Sharm El Sheikh", "Egypt"), ("Tbilisi", "Georgia"), ("Phuket", "Thailand"),
    ("Bali", "Indonesia"), ("Issyk-Kul", "Kyrgyzstan"),
]
TOUR_NAMES = {
    "Istanbul": "Bosphorus & Old City",
    "Antalya": "Beach Week",
    "Dubai": "City & Desert",
    "Sharm El Sheikh": "Red Sea Relax",
    "Tbilisi": "Old Town & Wine",
    "Phuket": "Island Hopping",
    "Bali": "Culture & Beaches",
    "Issyk-Kul": "Lake & Mountains",
}
DEMO_EMAILS = [f"demo+{role}{n}@travelcrm.test" for role, count in (("agent", 4), ("manager", 2), ("admin", 1)) for n in range(1, count + 1)]


class Command(BaseCommand):
    help = "Create deterministic, fictional CRM demo records. Existing non-demo records are preserved."

    def add_arguments(self, parser):
        parser.add_argument("--reset", action="store_true", help="Remove only records marked [DEMO] before rebuilding the demo dataset.")

    @transaction.atomic
    def handle(self, *args, **options):
        if options["reset"]:
            self._remove_demo()
        agents = self._agents()
        service_data = self._services()
        tours = self._tours(service_data)
        clients = self._clients(agents)
        self._bookings(tours, clients, agents)
        self._interactions(clients, agents)
        self.stdout.write(self.style.SUCCESS("Demo data is ready. Existing non-demo CRM records were preserved."))
        self.stdout.write("Demo password for all demo accounts: TravelCRM-Demo-2026")

    def _remove_demo(self):
        Booking.objects.filter(tour__name__startswith="[DEMO]").delete()
        Interaction.objects.filter(note__startswith="[DEMO]").delete()
        Tour.objects.filter(name__startswith="[DEMO]").delete()
        Service.objects.filter(name__startswith="[DEMO]").delete()
        Client.objects.filter(full_name__startswith="[DEMO]").delete()
        for email in DEMO_EMAILS:
            Agent.objects.filter(email=email).delete()
        get_user_model().objects.filter(email__in=DEMO_EMAILS).delete()

    def _agents(self):
        User = get_user_model()
        agents = []
        credentials = [("agent", i, f"Demo Agent {i}") for i in range(1, 5)] + [("manager", i, f"Demo Manager {i}") for i in range(1, 3)] + [("admin", 1, "Demo Administrator")]
        for role, number, full_name in credentials:
            email = f"demo+{role}{number}@travelcrm.test"
            user, created = User.objects.get_or_create(username=email, defaults={"email": email, "is_active": True, "first_name": full_name})
            if created:
                user.set_password("TravelCRM-Demo-2026")
                user.save()
            agent, _ = Agent.objects.get_or_create(email=email, defaults={"full_name": full_name, "role": role, "is_active": True, "user": user})
            if agent.user_id != user.pk:
                agent.user = user
                agent.save(update_fields=["user"])
            agents.append(agent)
        return agents

    def _services(self):
        result = {}
        for place, _country in DESTINATIONS:
            result[place] = {}
            hotels = []
            for stars in (3, 4, 5):
                hotel = Service.objects.get_or_create(name=f"[DEMO] {place} {stars}-star hotel", defaults={"type": "Hotel", "supplier": f"{place} Hospitality", "base_price": 80000 + stars * 25000, "is_active": True, "per_person": False})[0]
                hotels.append(hotel)
            excursions = [Service.objects.get_or_create(name=f"[DEMO] {place} discovery {n}", defaults={"type": "Excursion", "supplier": f"{place} Local Tours", "base_price": 18000 + n * 5000, "is_active": True, "per_person": True})[0] for n in (1, 2)]
            flight = Service.objects.get_or_create(name=f"[DEMO] Return flight to {place}", defaults={"type": "Flight", "supplier": "Demo Air", "base_price": 160000, "is_active": True, "per_person": True})[0]
            transfer = Service.objects.get_or_create(name=f"[DEMO] {place} airport transfer", defaults={"type": "Transfer", "supplier": f"{place} Transfers", "base_price": 14000, "is_active": True, "per_person": True})[0]
            result[place] = {"hotels": hotels, "excursions": excursions, "flight": flight, "transfer": transfer}
        for name, price in (("Basic", 5000), ("Extended", 12000)):
            Service.objects.get_or_create(name=f"[DEMO] {name} travel insurance", defaults={"type": "Insurance", "supplier": "Demo Insurance", "base_price": price, "is_active": True, "per_person": True})
        result["insurance"] = [Service.objects.get(name="[DEMO] Basic travel insurance"), Service.objects.get(name="[DEMO] Extended travel insurance")]
        return result

    def _tours(self, services):
        today = timezone.localdate()
        tours = []
        for destination_index, (place, country) in enumerate(DESTINATIONS):
            if Tour.objects.filter(destination=place).exclude(name__startswith="[DEMO]").exists():
                continue
            departure = today + timedelta(days=35 + destination_index * 3)
            seats = 4 if place == "Dubai" else 9
            tour, _ = Tour.objects.get_or_create(name=f"[DEMO] {TOUR_NAMES[place]}", departure_date=departure, defaults={"destination": place, "country": country, "description": f"A planned small-group trip to {place}, with local excursions and airport transfer.", "image_path": f"tours/{place.lower().replace(' ', '-')}.jpg", "return_date": departure + timedelta(days=7), "seats_total": seats, "is_active": True})
            links = [(services[place]["flight"], "included"), (services[place]["transfer"], "included")]
            links += [(hotel, "hotel_option") for hotel in services[place]["hotels"]]
            links += [(excursion, "optional") for excursion in services[place]["excursions"]]
            links += [(insurance, "optional") for insurance in services["insurance"]]
            for service, role in links:
                TourService.objects.get_or_create(tour=tour, service=service, defaults={"role": role})
            tours.append(tour)
        return tours

    def _clients(self, agents):
        names = ["Amina Sadyk", "Daniyar Bek", "Madina Omar", "Timur Ali", "Dana Serik", "Aruzhan Nurlan", "Miras Askar", "Aigerim Ilyas", "Sanzhar Nur", "Zarina Kairat"]
        sources = ["Instagram"] * 16 + ["WhatsApp"] * 10 + ["Phone"] * 8 + ["Walk-in"] * 6
        clients = []
        for i in range(40):
            phone = f"+7-000-000-{i + 1:04d}"
            client, _ = Client.objects.get_or_create(phone=phone, defaults={"full_name": f"[DEMO] {names[i % len(names)]} {i + 1}", "email": f"demo-client-{i + 1}@travelcrm.test", "source": sources[i], "agent": agents[i % 4]})
            clients.append(client)
        return clients

    def _bookings(self, tours, clients, agents):
        statuses = ["Draft", "Awaiting payment", "Confirmed", "Completed", "Cancelled"]
        for tour_index, tour in enumerate(tours):
            seat_used = 0
            for booking_index in range(5):
                client = clients[(tour_index * 5 + booking_index) % len(clients)]
                travelers = 2 if booking_index == 4 else 1
                status = "Confirmed" if tour_index == 4 else statuses[(tour_index * 5 + booking_index) % len(statuses)]
                hotel = tour.tour_services.filter(role="hotel_option").select_related("service").order_by("service__name")[booking_index % 3].service
                included = list(tour.tour_services.filter(role="included").select_related("service"))
                optional = list(tour.tour_services.filter(role="optional").select_related("service"))
                lines = [(hotel, 1)] + [(link.service, travelers if link.service.per_person else 1) for link in included]
                if booking_index % 2 == 0:
                    chosen = optional[booking_index % len(optional)].service
                    lines.append((chosen, travelers if chosen.per_person else 1))
                booking, created = Booking.objects.get_or_create(client=client, departure_date=tour.departure_date, defaults={"agent": client.agent, "tour": tour, "travelers": travelers, "return_date": tour.return_date, "status": status})
                if created:
                    total = 0
                    for service, quantity in lines:
                        BookingService.objects.create(booking=booking, service=service, quantity=quantity, price_at_booking=service.base_price)
                        total += service.base_price * quantity
                    booking.total_price = total
                    booking.save(update_fields=["total_price"])
                if status != "Cancelled":
                    seat_used += travelers
            tour.seats_total = max(4, seat_used) if tour.destination == "Dubai" else max(6, seat_used + 5)
            tour.save(update_fields=["seats_total"])

    def _interactions(self, clients, agents):
        today = timezone.localdate()
        types = ["Call", "Message", "Meeting"]
        for index in range(105):
            client = clients[index % len(clients)]
            offset = (-5, 0, 2, 8, 19)[index % 5]
            interaction, created = Interaction.objects.get_or_create(note=f"[DEMO] Follow-up {index + 1}", client=client, defaults={"agent": agents[index % 4], "type": types[index % 3], "interaction_date": timezone.make_aware(datetime.combine(today - timedelta(days=index % 30), time(10, 0))), "follow_up_date": today + timedelta(days=offset)})
            if created and index % 7 == 0:
                interaction.follow_up_done_at = timezone.now()
                interaction.save(update_fields=["follow_up_done_at"])

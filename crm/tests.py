from datetime import date, datetime, timedelta
from urllib.parse import urlparse, parse_qs
from unittest.mock import patch
from pathlib import Path
from tempfile import TemporaryDirectory
from django.utils import timezone

from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.contrib.staticfiles import finders
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from .models import Agent, Booking, BookingService, Client, Service, Interaction, Tour, TourService, PasswordReset
from .serializers import BookingSerializer, TourSerializer
from .tour_images import tour_image_src


class CRMAuthenticationTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.user = get_user_model().objects.create_user(
            username="crm-test", email="crm-test@example.test", password="safe-test-password"
        )

    def test_crm_endpoints_require_authentication(self):
        response = self.client.get("/api/clients/")
        self.assertIn(response.status_code, (401, 403))

    def test_session_login_and_current_user(self):
        client = APIClient(enforce_csrf_checks=True)
        client.get("/api/auth/csrf/")
        csrf_token = client.cookies["csrftoken"].value
        login_response = client.post(
            "/api/auth/login/",
            {"username": "crm-test@example.test", "password": "safe-test-password"},
            format="json",
            HTTP_X_CSRFTOKEN=csrf_token,
            HTTP_ORIGIN="http://localhost:5173",
            HTTP_REFERER="http://localhost:5173/login",
        )
        self.assertEqual(login_response.status_code, 200)
        me_response = client.get("/api/auth/me/")
        self.assertEqual(me_response.status_code, 200)
        self.assertEqual(me_response.data["username"], "crm-test")
        self.assertIsNone(me_response.data["agent"])

    def test_login_accepts_existing_username(self):
        response = self.client.post("/api/auth/login/", {
            "username": "crm-test", "password": "safe-test-password",
        }, format="json")
        self.assertEqual(response.status_code, 200)

    def test_login_trusts_localhost_ip_vite_origin(self):
        client = APIClient(enforce_csrf_checks=True)
        client.get("/api/auth/csrf/")
        csrf_token = client.cookies["csrftoken"].value
        response = client.post(
            "/api/auth/login/",
            {"username": "crm-test", "password": "wrong-probe-password"},
            format="json",
            HTTP_X_CSRFTOKEN=csrf_token,
            HTTP_ORIGIN="http://127.0.0.1:5173",
            HTTP_REFERER="http://127.0.0.1:5173/login",
        )
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.data["detail"], "Invalid username or password.")

    def test_logout_ends_session(self):
        self.client.force_login(self.user)
        response = self.client.post("/api/auth/logout/")
        self.assertEqual(response.status_code, 204)
        self.assertIn(self.client.get("/api/auth/me/").status_code, (401, 403))

    def test_registration_creates_pending_account_that_cannot_login(self):
        response = self.client.post("/api/auth/register/", {"full_name": "New Agent", "email": "new-agent@example.test", "password": "secure-test-password"}, format="json")
        self.assertEqual(response.status_code, 201)
        pending = get_user_model().objects.get(email="new-agent@example.test")
        self.assertFalse(pending.is_active)
        self.assertEqual(pending.crm_agent.role, "agent")
        self.assertFalse(pending.crm_agent.is_active)
        login_response = self.client.post("/api/auth/login/", {"username": pending.username, "password": "secure-test-password"}, format="json")
        self.assertEqual(login_response.status_code, 400)

    def test_admin_approval_activates_pending_login(self):
        self.client.post("/api/auth/register/", {"full_name": "Review Agent", "email": "review@example.test", "password": "secure-review-password"}, format="json")
        agent = Agent.objects.get(email="review@example.test")
        admin = get_user_model().objects.create_superuser(username="test-admin", password="safe-admin-password")
        self.client.force_login(admin)
        response = self.client.patch(f"/api/agents/{agent.pk}/", {"is_active": True}, format="json")
        self.assertEqual(response.status_code, 200, response.data)
        agent.refresh_from_db()
        self.assertTrue(agent.user.is_active)
        login_response = APIClient().post("/api/auth/login/", {"username": agent.email, "password": "secure-review-password"}, format="json")
        self.assertEqual(login_response.status_code, 200, login_response.data)

    def test_password_reset_token_works_once(self):
        agent = Agent.objects.create(full_name="Reset Agent", email="reset@example.test", role="agent", is_active=True, user=self.user)
        with override_settings(DEBUG=True), patch.dict("os.environ", {"SHOW_RESET_LINK": "1"}):
            request_response = self.client.post("/api/auth/password-reset/", {"email": agent.email}, format="json")
        self.assertEqual(request_response.data["detail"], "If this email exists, a reset link was created.")
        token = parse_qs(urlparse(request_response.data["debug_reset_link"]).query)["token"][0]
        confirm = self.client.post("/api/auth/password-reset/confirm/", {"token": token, "password": "new-safe-password"}, format="json")
        self.assertEqual(confirm.status_code, 200)
        self.user.refresh_from_db()
        self.assertTrue(self.user.check_password("new-safe-password"))
        again = self.client.post("/api/auth/password-reset/confirm/", {"token": token, "password": "another-safe-password"}, format="json")
        self.assertEqual(again.status_code, 400)

    def test_password_reset_link_is_not_returned_to_page_by_default(self):
        agent = Agent.objects.create(full_name="Private Reset", email="private-reset@example.test", role="agent", is_active=True, user=self.user)
        with override_settings(DEBUG=True), patch.dict("os.environ", {}, clear=True):
            response = self.client.post("/api/auth/password-reset/", {"email": agent.email}, format="json")
        self.assertEqual(response.data["detail"], "If this email exists, a reset link was created.")
        self.assertNotIn("debug_reset_link", response.data)


class CRMAPIIntegrationTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.user = get_user_model().objects.create_user(
            username="crm-agent", password="safe-test-password"
        )
        self.agent = Agent.objects.create(
            full_name="Test Agent", email="agent@example.test", role="agent", user=self.user
        )
        self.client_record = Client.objects.create(
            full_name="Aida Test", phone="+77000000000", source="Phone", agent=self.agent
        )
        self.service = Service.objects.create(
            name="Test Hotel", type="Hotel", supplier="Test Supplier", base_price="125.00"
        )
        self.tour = Tour.objects.create(name="Test Tour", destination="Istanbul", departure_date=date(2027, 1, 10), return_date=date(2027, 1, 12), seats_total=10)
        TourService.objects.create(tour=self.tour, service=self.service, role="hotel_option")
        self.client.force_login(self.user)

    def test_client_search_applies_across_collection(self):
        response = self.client.get("/api/clients/?search=Aida")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["count"], 1)
        self.assertEqual(response.data["results"][0]["full_name"], "Aida Test")

    def test_client_source_and_booking_filters_apply_on_server(self):
        unpaid_client = Client.objects.create(full_name="Booking Test", phone="+77000000001", source="Instagram", agent=self.agent)
        Client.objects.create(full_name="Other Source", phone="+77000000002", source="WhatsApp", agent=self.agent)
        Booking.objects.create(client=unpaid_client, agent=self.agent, departure_date=self.tour.departure_date, return_date=self.tour.return_date, status="Awaiting payment", tour=self.tour)
        response = self.client.get("/api/clients/?source=Instagram&bookings=unpaid&search=Booking")
        self.assertEqual(response.status_code, 200)
        self.assertEqual([row["full_name"] for row in response.data["results"]], ["Booking Test"])

    def test_client_source_and_each_booking_filter_work_independently(self):
        booked = Client.objects.create(full_name="Booked Client", phone="+77000000007", source="Instagram", agent=self.agent)
        unpaid = Client.objects.create(full_name="Unpaid Client", phone="+77000000008", source="WhatsApp", agent=self.agent)
        Booking.objects.create(client=booked, agent=self.agent, departure_date=self.tour.departure_date, return_date=self.tour.return_date, status="Confirmed", tour=self.tour)
        Booking.objects.create(client=unpaid, agent=self.agent, departure_date=self.tour.departure_date, return_date=self.tour.return_date, status="Awaiting payment", tour=self.tour)

        def names(query):
            response = self.client.get(f"/api/clients/?{query}")
            self.assertEqual(response.status_code, 200)
            return {row["full_name"] for row in response.data["results"]}

        self.assertEqual(names("source=Instagram"), {"Booked Client"})
        self.assertEqual(names("bookings=has"), {"Booked Client", "Unpaid Client"})
        self.assertEqual(names("bookings=none"), {"Aida Test"})
        self.assertEqual(names("bookings=unpaid"), {"Unpaid Client"})

    def test_client_date_filter_and_sort_are_applied_on_server(self):
        older = Client.objects.create(full_name="Older Client", phone="+77000000003", source="Phone", agent=self.agent)
        newer = Client.objects.create(full_name="Newer Client", phone="+77000000004", source="Phone", agent=self.agent)
        older_day = date(2020, 1, 1)
        newer_day = date(2021, 1, 1)
        Client.objects.filter(pk=older.pk).update(created_at=timezone.make_aware(datetime.combine(older_day, datetime.min.time())))
        Client.objects.filter(pk=newer.pk).update(created_at=timezone.make_aware(datetime.combine(newer_day, datetime.min.time())))
        response = self.client.get("/api/clients/?created_from=2020-06-01&created_to=2021-12-31&sort=name")
        names = [row["full_name"] for row in response.data["results"]]
        self.assertIn("Newer Client", names)
        self.assertNotIn("Older Client", names)
        self.assertEqual(names, sorted(names))

    def test_agent_cannot_expand_client_scope_with_agent_query_parameter(self):
        other_user = get_user_model().objects.create_user(username="other-agent", password="safe-test-password")
        other_agent = Agent.objects.create(full_name="Other Agent", email="other-agent@example.test", role="agent", user=other_user)
        Client.objects.create(full_name="Private Other Client", phone="+77000000005", source="Phone", agent=other_agent)
        response = self.client.get(f"/api/clients/?agent={other_agent.pk}")
        self.assertEqual(response.status_code, 200)
        self.assertEqual([row["full_name"] for row in response.data["results"]], ["Aida Test"])

    def test_manager_agent_and_archived_filters(self):
        manager_user = get_user_model().objects.create_user(username="test-manager", password="safe-test-password")
        Agent.objects.create(full_name="Test Manager", email="manager@example.test", role="manager", user=manager_user)
        archived = Client.objects.create(full_name="Archived One", phone="+77000000006", source="Phone", agent=self.agent, is_archived=True)
        self.client.force_login(manager_user)
        response = self.client.get(f"/api/clients/?agent={self.agent.pk}")
        names = [row["full_name"] for row in response.data["results"]]
        self.assertNotIn("Archived One", names)
        response = self.client.get(f"/api/clients/?agent={self.agent.pk}&archived=true")
        self.assertEqual([row["client_id"] for row in response.data["results"]], [archived.pk])

    def test_booking_items_set_snapshot_price_and_total(self):
        payload = {
            "client": self.client_record.pk,
            "agent": self.agent.pk,
            "tour": self.tour.pk,
            "travelers": 3,
            "departure_date": self.tour.departure_date.isoformat(),
            "return_date": self.tour.return_date.isoformat(),
            "status": "Draft",
            "items": [{"service": self.service.pk, "quantity": 3}],
        }
        input_serializer = BookingSerializer(data=payload)
        self.assertTrue(input_serializer.is_valid(), input_serializer.errors)
        self.assertIn("items", input_serializer.validated_data)
        response = self.client.post("/api/bookings/", payload, format="json")
        self.assertEqual(response.status_code, 201, response.data)
        booking = Booking.objects.get(pk=response.data["booking_id"])
        self.assertEqual(booking.items.count(), 1, response.data)
        self.assertEqual(str(booking.total_price), "375.00")
        self.assertEqual(booking.items.get().quantity, 3)
        self.assertEqual(str(booking.items.get().price_at_booking), "125.00")

    def test_invalid_booking_status_filter_is_rejected(self):
        response = self.client.get("/api/bookings/?status=Imaginary")
        self.assertEqual(response.status_code, 400)

    def test_booking_edit_preserves_existing_service_price_snapshot(self):
        booking = Booking.objects.create(
            client=self.client_record,
            agent=self.agent,
            departure_date=date(2027, 2, 10),
            return_date=date(2027, 2, 12),
            total_price="90.00",
        )
        BookingService.objects.create(
            booking=booking, service=self.service, quantity=1, price_at_booking="90.00"
        )
        response = self.client.patch(
            f"/api/bookings/{booking.pk}/",
            {"items": [{"service": self.service.pk, "quantity": 2}]},
            format="json",
        )
        self.assertEqual(response.status_code, 200, response.data)
        booking.refresh_from_db()
        self.assertEqual(str(booking.items.get().price_at_booking), "90.00")
        self.assertEqual(str(booking.total_price), "180.00")

    def test_service_from_another_tour_is_rejected(self):
        from .models import Tour, TourService
        tour = Tour.objects.create(name="Istanbul", destination="Istanbul", departure_date=date(2027, 5, 1), return_date=date(2027, 5, 8), seats_total=7)
        outside = Service.objects.create(name="Dubai hotel", type="Hotel", supplier="Test", base_price="99.00")
        TourService.objects.create(tour=tour, service=self.service, role="hotel_option")
        payload = {
            "client": self.client_record.pk, "agent": self.agent.pk, "tour": tour.pk, "travelers": 1,
            "departure_date": tour.departure_date.isoformat(), "return_date": tour.return_date.isoformat(),
            "status": "Draft", "items": [{"service": outside.pk, "quantity": 1}],
        }
        response = self.client.post("/api/bookings/", payload, format="json")
        self.assertEqual(response.status_code, 400, response.data)
        self.assertEqual(Booking.objects.count(), 0)

    def test_tour_booking_uses_linked_services_and_releases_seats_on_cancel(self):
        from .models import Tour, TourService
        tour = Tour.objects.create(name="Istanbul", destination="Istanbul", departure_date=date(2027, 5, 1), return_date=date(2027, 5, 8), seats_total=3)
        TourService.objects.create(tour=tour, service=self.service, role="hotel_option")
        payload = {
            "client": self.client_record.pk, "agent": self.agent.pk, "tour": tour.pk, "travelers": 2,
            "departure_date": tour.departure_date.isoformat(), "return_date": tour.return_date.isoformat(),
            "status": "Draft", "items": [{"service": self.service.pk, "quantity": 1}],
        }
        response = self.client.post("/api/bookings/", payload, format="json")
        self.assertEqual(response.status_code, 201, response.data)
        booking = Booking.objects.get(pk=response.data["booking_id"])
        self.assertEqual(tour.seats_left, 1)
        another_client = Client.objects.create(full_name="Second Test", phone="+77000000001", source="Phone", agent=self.agent)
        over_capacity = {**payload, "client": another_client.pk, "travelers": 2}
        denied = self.client.post("/api/bookings/", over_capacity, format="json")
        self.assertEqual(denied.status_code, 400, denied.data)
        booking.status = "Cancelled"
        booking.save(update_fields=["status"])
        tour.refresh_from_db()
        self.assertEqual(tour.seats_left, 3)

    def _manager_login(self):
        suffix = Agent.objects.filter(role="manager").count()
        manager_user = get_user_model().objects.create_user(username=f"capacity-manager-{suffix}", password="safe-manager-password")
        Agent.objects.create(full_name=f"Capacity Manager {suffix}", email=f"capacity-manager-{suffix}@example.test", role="manager", user=manager_user)
        self.client.force_login(manager_user)
        return manager_user

    def _capacity_tour(self, seats):
        tour = Tour.objects.create(name="Capacity Tour", destination="Istanbul", departure_date=date(2027, 2, 1), return_date=date(2027, 2, 5), seats_total=seats)
        TourService.objects.create(tour=tour, service=self.service, role="hotel_option")
        return tour

    def _capacity_client(self, suffix):
        return Client.objects.create(full_name=f"Capacity Client {suffix}", phone=f"+770000000{suffix:02d}", source="Phone", agent=self.agent)

    def _create_capacity_booking(self, tour, client, travelers=1):
        response = self.client.post("/api/bookings/", {
            "client": client.pk, "agent": self.agent.pk, "tour": tour.pk,
            "travelers": travelers, "departure_date": tour.departure_date.isoformat(),
            "return_date": tour.return_date.isoformat(), "status": "Awaiting payment",
            "items": [{"service": self.service.pk, "quantity": 1}],
        }, format="json")
        return response

    def test_cancel_through_api_releases_one_seat_and_allows_new_booking(self):
        tour = self._capacity_tour(1)
        booking_response = self._create_capacity_booking(tour, self._capacity_client(11))
        self.assertEqual(booking_response.status_code, 201, booking_response.data)
        booking_id = booking_response.data["booking_id"]
        self.assertEqual(Tour.objects.get(pk=tour.pk).seats_left, 0)
        self.assertEqual(self._create_capacity_booking(tour, self._capacity_client(12)).status_code, 400)

        self._manager_login()
        cancelled = self.client.patch(f"/api/bookings/{booking_id}/", {"status": "Cancelled"}, format="json")
        self.assertEqual(cancelled.status_code, 200, cancelled.data)
        self.assertEqual(Tour.objects.get(pk=tour.pk).seats_left, 1)
        self.assertEqual(self._create_capacity_booking(tour, self._capacity_client(13)).status_code, 201)

    def test_cancel_three_travelers_returns_exactly_three_and_repeat_is_idempotent(self):
        tour = self._capacity_tour(5)
        booking = self._create_capacity_booking(tour, self._capacity_client(14), travelers=3)
        self.assertEqual(booking.status_code, 201, booking.data)
        self._manager_login()
        for _ in range(2):
            response = self.client.patch(f"/api/bookings/{booking.data['booking_id']}/", {"status": "Cancelled"}, format="json")
            self.assertEqual(response.status_code, 200, response.data)
            self.assertEqual(Tour.objects.get(pk=tour.pk).seats_left, 5)

    def test_reactivating_cancelled_booking_checks_capacity_and_then_holds_seats(self):
        tour = self._capacity_tour(1)
        booking = self._create_capacity_booking(tour, self._capacity_client(15))
        self._manager_login()
        booking_id = booking.data["booking_id"]
        self.assertEqual(self.client.patch(f"/api/bookings/{booking_id}/", {"status": "Cancelled"}, format="json").status_code, 200)
        other = self._create_capacity_booking(tour, self._capacity_client(16))
        self.assertEqual(other.status_code, 201, other.data)
        rejected = self.client.patch(f"/api/bookings/{booking_id}/", {"status": "Awaiting payment"}, format="json")
        self.assertEqual(rejected.status_code, 400)
        self.assertIn("Not enough seats: only 0 left.", str(rejected.data))
        self.assertEqual(self.client.delete(f"/api/bookings/{other.data['booking_id']}/").status_code, 204)
        restored = self.client.patch(f"/api/bookings/{booking_id}/", {"status": "Awaiting payment"}, format="json")
        self.assertEqual(restored.status_code, 200, restored.data)
        self.assertEqual(Tour.objects.get(pk=tour.pk).seats_left, 0)

    def test_changing_travelers_cannot_oversell_and_delete_releases_seats(self):
        tour = self._capacity_tour(3)
        booking = self._create_capacity_booking(tour, self._capacity_client(17), travelers=1)
        self._manager_login()
        other = self._create_capacity_booking(tour, self._capacity_client(18), travelers=1)
        self.assertEqual(other.status_code, 201, other.data)
        rejected = self.client.patch(f"/api/bookings/{booking.data['booking_id']}/", {"travelers": 4}, format="json")
        self.assertEqual(rejected.status_code, 400)
        self.assertIn("Not enough seats: only 2 left.", str(rejected.data))
        self.assertEqual(self.client.delete(f"/api/bookings/{other.data['booking_id']}/").status_code, 204)
        updated = self.client.patch(f"/api/bookings/{booking.data['booking_id']}/", {"travelers": 3}, format="json")
        self.assertEqual(updated.status_code, 200, updated.data)
        self.assertEqual(Tour.objects.get(pk=tour.pk).seats_left, 0)
        self.assertEqual(self.client.delete(f"/api/bookings/{booking.data['booking_id']}/").status_code, 204)
        self.assertEqual(Tour.objects.get(pk=tour.pk).seats_left, 3)

    def test_seat_value_matches_catalog_detail_and_booking_payload(self):
        tour = self._capacity_tour(4)
        created = self._create_capacity_booking(tour, self._capacity_client(19), travelers=3)
        self.assertEqual(created.status_code, 201, created.data)
        expected = Tour.objects.get(pk=tour.pk).seats_left
        self.assertEqual(expected, 1)
        catalog = self.client.get("/api/tours/")
        detail = self.client.get(f"/api/tours/{tour.pk}/")
        booking = self.client.get(f"/api/bookings/{created.data['booking_id']}/")
        self.assertEqual(next(row["seats_left"] for row in catalog.data["results"] if row["id"] == tour.pk), expected)
        self.assertEqual(detail.data["seats_left"], expected)
        self.assertEqual(booking.data["seats_left"], expected)

    def test_django_admin_booking_status_edit_uses_same_seat_service(self):
        from .services.booking_seats import persist_admin_booking_change

        tour = self._capacity_tour(2)
        created = self._create_capacity_booking(tour, self._capacity_client(22))
        self.assertEqual(created.status_code, 201, created.data)
        booking = Booking.objects.get(pk=created.data["booking_id"])
        persist_admin_booking_change(booking, {"status": "Cancelled"})
        self.assertEqual(Tour.objects.get(pk=tour.pk).seats_left, 2)

    def test_agent_cannot_cancel_other_booking_or_confirmed_booking(self):
        tour = self._capacity_tour(4)
        owned = self._create_capacity_booking(tour, self._capacity_client(20))
        other_user = get_user_model().objects.create_user(username="other-capacity-agent", password="safe-other-password")
        other_agent = Agent.objects.create(full_name="Other Agent", email="other-capacity@example.test", role="agent", user=other_user)
        other_client = Client.objects.create(full_name="Other Client", phone="+770000000021", source="Phone", agent=other_agent)
        self._manager_login()
        other_booking = self._create_capacity_booking(tour, other_client)
        self.assertEqual(other_booking.status_code, 201, other_booking.data)
        self.client.force_login(self.user)
        denied_other = self.client.patch(f"/api/bookings/{other_booking.data['booking_id']}/", {"status": "Cancelled"}, format="json")
        self.assertIn(denied_other.status_code, (403, 404))
        Booking.objects.filter(pk=owned.data["booking_id"]).update(status="Confirmed")
        denied_confirmed = self.client.patch(f"/api/bookings/{owned.data['booking_id']}/", {"status": "Cancelled"}, format="json")
        self.assertEqual(denied_confirmed.status_code, 403)
        self._manager_login()
        allowed = self.client.patch(f"/api/bookings/{owned.data['booking_id']}/", {"status": "Cancelled"}, format="json")
        self.assertEqual(allowed.status_code, 200, allowed.data)

    def test_followup_bucket_filters_only_open_items_in_date_range(self):
        today = timezone.localdate()
        for offset, note in [(-1, "Overdue"), (0, "Today"), (5, "Upcoming"), (20, "Later")]:
            Interaction.objects.create(client=self.client_record, agent=self.agent, type="Call", note=note, interaction_date=timezone.now(), follow_up_date=today + timedelta(days=offset))
        response = self.client.get("/api/interactions/?bucket=today")
        self.assertEqual([item["note"] for item in response.data["results"]], ["Today"])
        response = self.client.get("/api/interactions/?bucket=upcoming")
        self.assertEqual([item["note"] for item in response.data["results"]], ["Upcoming"])

    def test_main_page_data_has_no_demo_label_text(self):
        call_command("seed_demo", verbosity=0)
        admin = get_user_model().objects.create_superuser(username="label-check-admin", password="safe-admin-password")
        self.client.force_login(admin)
        for path in ("/api/clients/", "/api/agents/", "/api/services/", "/api/tours/", "/api/bookings/", "/api/interactions/?bucket=today", "/api/dashboard/summary/"):
            with self.subTest(path=path):
                response = self.client.get(path)
                self.assertEqual(response.status_code, 200, response.content)
                self.assertNotIn(b"demo", response.content.lower(), path)


class DemoSeedTests(TestCase):
    def test_demo_seed_is_idempotent_and_has_capacity_examples(self):
        sentinel = Client.objects.create(full_name="Keep me", phone="+77009999999", source="Phone")
        call_command("seed_demo", verbosity=0)
        call_command("seed_demo", verbosity=0)
        call_command("seed_demo", "--reset", verbosity=0)
        demo_tours = Tour.objects.filter(name__startswith="[DEMO]")
        self.assertEqual(demo_tours.count(), 8)
        self.assertEqual(Client.objects.filter(full_name__startswith="[DEMO]").count(), 40)
        self.assertEqual(Booking.objects.filter(tour__name__startswith="[DEMO]").count(), 40)
        self.assertEqual(Interaction.objects.filter(note__startswith="[DEMO]").count(), 105)
        self.assertTrue(any(tour.seats_left == 0 for tour in demo_tours))
        self.assertEqual(Agent.objects.filter(email__startswith="demo+").count(), 7)
        self.assertTrue(Client.objects.filter(pk=sentinel.pk).exists())

    def test_all_tours_have_one_named_destination_and_valid_booking_dates(self):
        call_command("seed_demo", verbosity=0)
        tours = list(Tour.objects.order_by("destination"))
        expected_names = {
            "Istanbul": "[DEMO] Bosphorus & Old City",
            "Antalya": "[DEMO] Beach Week",
            "Dubai": "[DEMO] City & Desert",
            "Sharm El Sheikh": "[DEMO] Red Sea Relax",
            "Tbilisi": "[DEMO] Old Town & Wine",
            "Phuket": "[DEMO] Island Hopping",
            "Bali": "[DEMO] Culture & Beaches",
            "Issyk-Kul": "[DEMO] Lake & Mountains",
        }
        self.assertEqual({tour.destination for tour in tours}, set(expected_names))
        self.assertEqual(len(tours), len({tour.destination for tour in tours}))
        self.assertEqual({tour.destination: tour.name for tour in tours}, expected_names)
        forbidden_term = "".join(("Get", "away")).casefold()
        for tour in tours:
            self.assertNotIn(forbidden_term, tour.name.casefold())
            self.assertGreaterEqual(tour.seats_left, 0)
        for booking in Booking.objects.filter(tour__isnull=False).select_related("tour"):
            self.assertTrue(Tour.objects.filter(pk=booking.tour_id).exists())
            self.assertEqual(booking.departure_date, booking.tour.departure_date)
            self.assertEqual(booking.return_date, booking.tour.return_date)

    def test_seed_does_not_add_a_second_tour_for_existing_destination(self):
        Tour.objects.create(name="Existing Istanbul", destination="Istanbul", departure_date=date(2027, 5, 1), return_date=date(2027, 5, 8), seats_total=8)
        call_command("seed_demo", verbosity=0)
        self.assertEqual(Tour.objects.filter(destination="Istanbul").count(), 1)


class TourPhotoTests(TestCase):
    def make_tour(self, name, destination, image_path=""):
        return Tour.objects.create(name=name, destination=destination, departure_date=date(2027, 6, 1), return_date=date(2027, 6, 8), seats_total=8, image_path=image_path)

    def test_valid_https_photo_url_is_saved(self):
        tour = self.make_tour("Dubai Escape", "Dubai")
        serializer = TourSerializer(tour, data={"image_path": "https://images.example.test/dubai.jpg"}, partial=True)
        self.assertTrue(serializer.is_valid(), serializer.errors)
        serializer.save()
        self.assertEqual(serializer.instance.image_path, "https://images.example.test/dubai.jpg")
        self.assertEqual(serializer.data["image_src"], "https://images.example.test/dubai.jpg")

    def test_javascript_photo_url_is_rejected(self):
        tour = self.make_tour("Istanbul Escape", "Istanbul")
        serializer = TourSerializer(tour, data={"image_path": "javascript:alert(1)"}, partial=True)
        self.assertFalse(serializer.is_valid())
        self.assertIn("image_path", serializer.errors)

    def test_empty_or_unsafe_local_photo_uses_placeholder(self):
        tour = self.make_tour("Bali Escape", "Bali")
        self.assertIsNone(tour_image_src(tour))
        tour.image_path = "tours/../../private.jpg"
        self.assertIsNone(tour_image_src(tour))
        tour.image_path = "static/tours/bali.jpg"
        self.assertEqual(tour_image_src(tour), "/static/tours/bali.jpg")

    def test_csv_import_updates_all_tours_for_destination_and_skips_empty(self):
        dubai1 = self.make_tour("Dubai One", "Dubai")
        dubai2 = self.make_tour("Dubai Two", "Dubai")
        istanbul = self.make_tour("Istanbul One", "Istanbul", "https://old.example.test/istanbul.jpg")
        with TemporaryDirectory() as temp_dir:
            csv_path = Path(temp_dir) / "tour_images.csv"
            csv_path.write_text("destination,image_url\nDubai,https://images.example.test/dubai.jpg\nIstanbul,\n", encoding="utf-8")
            call_command("import_tour_images", str(csv_path), verbosity=0)
        dubai1.refresh_from_db(); dubai2.refresh_from_db(); istanbul.refresh_from_db()
        self.assertEqual(dubai1.image_path, "https://images.example.test/dubai.jpg")
        self.assertEqual(dubai2.image_path, "https://images.example.test/dubai.jpg")
        self.assertEqual(istanbul.image_path, "https://old.example.test/istanbul.jpg")

    def test_destination_image_map_is_repeatable_and_uses_existing_static_files(self):
        tour = self.make_tour("Istanbul Escape", "Istanbul")
        mapping = Path(__file__).resolve().parent.parent / "tour_images.json"
        call_command("apply_tour_image_map", str(mapping), verbosity=0)
        tour.refresh_from_db()
        self.assertEqual(tour.image_path, "tours/istanbul.jpeg")
        self.assertTrue(finders.find(tour.image_path))
        call_command("apply_tour_image_map", str(mapping), verbosity=0)
        tour.refresh_from_db()
        self.assertEqual(tour.image_path, "tours/istanbul.jpeg")

    def test_active_tours_have_a_valid_photo_source_or_placeholder(self):
        local = self.make_tour("Bali Escape", "Bali", "tours/bali.jpeg")
        missing = self.make_tour("Issyk-Kul Escape", "Issyk-Kul")
        self.assertTrue(finders.find(local.image_path))
        self.assertEqual(tour_image_src(local), "/static/tours/bali.jpeg")
        self.assertIsNone(tour_image_src(missing))


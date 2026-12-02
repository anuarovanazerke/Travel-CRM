from django.db import models
from django.db.models import Q, F
from django.conf import settings


class Client(models.Model):
    SOURCES = [("Phone", "Phone"), ("Instagram", "Instagram"), ("WhatsApp", "WhatsApp"), ("Walk-in", "Walk-in")]

    client_id = models.AutoField(primary_key=True)
    full_name = models.CharField(max_length=100)
    phone = models.CharField(max_length=20)
    email = models.EmailField(max_length=100, unique=True, null=True, blank=True)
    source = models.CharField(max_length=20, choices=SOURCES)
    created_at = models.DateTimeField(auto_now_add=True)
    agent = models.ForeignKey("Agent", on_delete=models.SET_NULL, null=True, blank=True, related_name="clients")
    is_archived = models.BooleanField(default=False)

    class Meta:
        db_table = "clients"
        constraints = [models.CheckConstraint(condition=Q(source__in=["Phone", "Instagram", "WhatsApp", "Walk-in"]), name="client_source_valid")]

    def __str__(self):
        return self.full_name


class Agent(models.Model):
    ROLES = [("agent", "agent"), ("manager", "manager"), ("admin", "admin")]

    agent_id = models.AutoField(primary_key=True)
    full_name = models.CharField(max_length=100)
    email = models.EmailField(max_length=100, unique=True)
    role = models.CharField(max_length=10, choices=ROLES)
    is_active = models.BooleanField(default=True)
    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="crm_agent",
    )

    class Meta:
        db_table = "agents"
        constraints = [models.CheckConstraint(condition=Q(role__in=["agent", "manager", "admin"]), name="agent_role_valid")]

    def __str__(self):
        return self.full_name


class Service(models.Model):
    TYPES = [("Hotel", "Hotel"), ("Flight", "Flight"), ("Excursion", "Excursion"), ("Transfer", "Transfer"), ("Insurance", "Insurance")]

    service_id = models.AutoField(primary_key=True)
    name = models.CharField(max_length=100)
    type = models.CharField(max_length=20, choices=TYPES)
    supplier = models.CharField(max_length=100)
    base_price = models.DecimalField(max_digits=10, decimal_places=2)
    is_active = models.BooleanField(default=True)
    per_person = models.BooleanField(default=False)

    class Meta:
        db_table = "services"
        constraints = [
            models.CheckConstraint(condition=Q(type__in=["Hotel", "Flight", "Excursion", "Transfer", "Insurance"]), name="service_type_valid"),
            models.CheckConstraint(condition=Q(base_price__gte=0), name="service_price_non_negative"),
        ]

    def __str__(self):
        return self.name


class Tour(models.Model):
    name = models.CharField(max_length=120)
    destination = models.CharField(max_length=100)
    country = models.CharField(max_length=100, blank=True)
    description = models.TextField(blank=True)
    image_path = models.CharField(max_length=255, blank=True)
    departure_date = models.DateField()
    return_date = models.DateField()
    seats_total = models.PositiveIntegerField()
    is_active = models.BooleanField(default=True)
    services = models.ManyToManyField(Service, through="TourService", related_name="tours")

    class Meta:
        constraints = [
            models.CheckConstraint(condition=Q(seats_total__gt=0), name="tour_seats_positive"),
            models.CheckConstraint(condition=Q(return_date__gte=F("departure_date")), name="tour_dates_valid"),
        ]

    def __str__(self):
        return f"{self.name} — {self.departure_date}"

    @property
    def seats_left(self):
        from .services.booking_seats import calculate_seats_left

        return calculate_seats_left(self)


class TourService(models.Model):
    ROLES = [("included", "included"), ("hotel_option", "hotel_option"), ("optional", "optional")]
    tour = models.ForeignKey(Tour, on_delete=models.CASCADE, related_name="tour_services")
    service = models.ForeignKey(Service, on_delete=models.RESTRICT, related_name="tour_services")
    role = models.CharField(max_length=20, choices=ROLES)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["tour", "service"], name="tour_service_unique"),
            models.CheckConstraint(condition=Q(role__in=["included", "hotel_option", "optional"]), name="tour_service_role_valid"),
        ]


class Booking(models.Model):
    STATUSES = [("Draft", "Draft"), ("Awaiting payment", "Awaiting payment"), ("Confirmed", "Confirmed"), ("Completed", "Completed"), ("Cancelled", "Cancelled")]

    booking_id = models.AutoField(primary_key=True)
    client = models.ForeignKey(Client, on_delete=models.RESTRICT, related_name="bookings")
    agent = models.ForeignKey(Agent, on_delete=models.RESTRICT, related_name="bookings")
    departure_date = models.DateField()
    return_date = models.DateField()
    status = models.CharField(max_length=20, choices=STATUSES, default="Draft")
    total_price = models.DecimalField(max_digits=10, decimal_places=2, default=0)
    tour = models.ForeignKey(Tour, on_delete=models.RESTRICT, null=True, blank=True, related_name="bookings")
    travelers = models.PositiveIntegerField(default=1)
    created_at = models.DateTimeField(auto_now_add=True)
    services = models.ManyToManyField(Service, through="BookingService", related_name="bookings")

    class Meta:
        db_table = "bookings"
        constraints = [
            models.CheckConstraint(condition=Q(return_date__gte=F("departure_date")), name="booking_dates_valid"),
            models.CheckConstraint(condition=Q(status__in=["Draft", "Awaiting payment", "Confirmed", "Completed", "Cancelled"]), name="booking_status_valid"),
            models.CheckConstraint(condition=Q(total_price__gte=0), name="booking_price_non_negative"),
            models.UniqueConstraint(fields=["client", "departure_date"], name="one_booking_per_client_per_day"),
            models.CheckConstraint(condition=Q(travelers__gt=0), name="booking_travelers_positive"),
        ]

    def __str__(self):
        return f"Booking {self.booking_id}"


class BookingService(models.Model):
    pk = models.CompositePrimaryKey("booking_id", "service_id")
    booking = models.ForeignKey(Booking, on_delete=models.CASCADE, related_name="items")
    service = models.ForeignKey(Service, on_delete=models.RESTRICT, related_name="items")
    quantity = models.PositiveIntegerField()
    price_at_booking = models.DecimalField(max_digits=10, decimal_places=2)

    class Meta:
        db_table = "booking_services"
        constraints = [
            models.CheckConstraint(condition=Q(quantity__gt=0), name="item_quantity_positive"),
            models.CheckConstraint(condition=Q(price_at_booking__gte=0), name="item_price_non_negative"),
        ]


class Interaction(models.Model):
    TYPES = [("Call", "Call"), ("Message", "Message"), ("Meeting", "Meeting")]

    interaction_id = models.AutoField(primary_key=True)
    client = models.ForeignKey(Client, on_delete=models.RESTRICT, related_name="interactions")
    agent = models.ForeignKey(Agent, on_delete=models.RESTRICT, related_name="interactions")
    type = models.CharField(max_length=10, choices=TYPES)
    note = models.TextField(blank=True)
    interaction_date = models.DateTimeField()
    follow_up_date = models.DateField(null=True, blank=True)
    follow_up_done_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "interactions"
        constraints = [models.CheckConstraint(condition=Q(type__in=["Call", "Message", "Meeting"]), name="interaction_type_valid")]


class PasswordReset(models.Model):
    agent = models.ForeignKey(Agent, on_delete=models.CASCADE, related_name="password_resets")
    token_hash = models.CharField(max_length=64, unique=True)
    expires_at = models.DateTimeField()
    used_at = models.DateTimeField(null=True, blank=True)

from rest_framework import serializers
from django.db import transaction
import re
from .models import Client, Agent, Service, Booking, BookingService, Interaction, Tour, TourService
from .tour_images import normalize_tour_image_path, tour_image_src


def clean_display_text(value):
    if not isinstance(value, str):
        return value
    value = re.sub(r"(?i)^\[demo\]\s*", "", value)
    value = re.sub(r"(?i)^demo\s+", "", value)
    value = re.sub(r"(?i)\bdemo air\b", "Air Astana", value)
    value = re.sub(r"(?i)\bdemo insurance\b", "Travel Insurance", value)
    return value


class ClientSerializer(serializers.ModelSerializer):
    class Meta:
        model = Client
        fields = "__all__"

    def to_representation(self, instance):
        data = super().to_representation(instance)
        data["full_name"] = clean_display_text(data["full_name"])
        if isinstance(data.get("email"), str) and data["email"].startswith("demo-client-"):
            data["email"] = None
        return data


class AgentSerializer(serializers.ModelSerializer):
    class Meta:
        model = Agent
        fields = "__all__"

    def to_representation(self, instance):
        data = super().to_representation(instance)
        data["full_name"] = clean_display_text(data["full_name"])
        if isinstance(data.get("email"), str) and data["email"].startswith("demo+"):
            data["email"] = ""
        return data


class ServiceSerializer(serializers.ModelSerializer):
    class Meta:
        model = Service
        fields = "__all__"

    def to_representation(self, instance):
        data = super().to_representation(instance)
        data["name"] = clean_display_text(data["name"])
        data["supplier"] = clean_display_text(data["supplier"])
        return data


class TourServiceReadSerializer(serializers.ModelSerializer):
    service_name = serializers.CharField(source="service.name", read_only=True)
    service_type = serializers.CharField(source="service.type", read_only=True)
    base_price = serializers.DecimalField(source="service.base_price", max_digits=10, decimal_places=2, read_only=True)
    per_person = serializers.BooleanField(source="service.per_person", read_only=True)

    class Meta:
        model = TourService
        fields = ["service", "service_name", "service_type", "base_price", "per_person", "role"]

    def to_representation(self, instance):
        data = super().to_representation(instance)
        data["service_name"] = clean_display_text(data["service_name"])
        return data


class TourServiceInputSerializer(serializers.Serializer):
    service = serializers.PrimaryKeyRelatedField(queryset=Service.objects.all())
    role = serializers.ChoiceField(choices=TourService.ROLES)


class TourSerializer(serializers.ModelSerializer):
    tour_services = TourServiceReadSerializer(many=True, read_only=True)
    service_links = TourServiceInputSerializer(many=True, write_only=True, required=False)
    seats_left = serializers.IntegerField(read_only=True)
    image_src = serializers.SerializerMethodField()

    class Meta:
        model = Tour
        fields = ["id", "name", "destination", "country", "description", "image_path", "image_src", "departure_date", "return_date", "seats_total", "is_active", "tour_services", "service_links", "seats_left"]

    def get_image_src(self, obj):
        return tour_image_src(obj)

    def validate_image_path(self, value):
        try:
            return normalize_tour_image_path(value)
        except ValueError as error:
            raise serializers.ValidationError(str(error)) from error

    def to_representation(self, instance):
        data = super().to_representation(instance)
        data["name"] = clean_display_text(data["name"])
        return data

    def validate_service_links(self, links):
        ids = [link["service"].pk for link in links]
        if len(ids) != len(set(ids)):
            raise serializers.ValidationError("A service can only be linked once.")
        return links

    @transaction.atomic
    def create(self, validated_data):
        links = validated_data.pop("service_links", [])
        tour = super().create(validated_data)
        TourService.objects.bulk_create([TourService(tour=tour, **link) for link in links])
        return tour

    @transaction.atomic
    def update(self, instance, validated_data):
        links = validated_data.pop("service_links", None)
        tour = super().update(instance, validated_data)
        if links is not None:
            TourService.objects.filter(tour=tour).delete()
            TourService.objects.bulk_create([TourService(tour=tour, **link) for link in links])
        return tour


class BookingServiceReadSerializer(serializers.ModelSerializer):
    service_name = serializers.CharField(source="service.name", read_only=True)

    class Meta:
        model = BookingService
        fields = ["service", "service_name", "quantity", "price_at_booking"]

    def to_representation(self, instance):
        data = super().to_representation(instance)
        data["service_name"] = clean_display_text(data["service_name"])
        return data


class BookingServiceInputSerializer(serializers.Serializer):
    service = serializers.PrimaryKeyRelatedField(queryset=Service.objects.all())
    quantity = serializers.IntegerField(min_value=1)


class BookingSerializer(serializers.ModelSerializer):
    client_name = serializers.CharField(source="client.full_name", read_only=True)
    agent_name = serializers.CharField(source="agent.full_name", read_only=True)
    service_items = BookingServiceReadSerializer(source="items", many=True, read_only=True)
    items = BookingServiceInputSerializer(many=True, required=False, write_only=True)
    tour_name = serializers.CharField(source="tour.name", read_only=True)
    seats_left = serializers.SerializerMethodField()

    def get_seats_left(self, obj):
        return obj.tour.seats_left if obj.tour_id else None

    class Meta:
        model = Booking
        fields = [
            "booking_id", "client", "client_name", "agent", "agent_name",
            "departure_date", "return_date", "status", "total_price", "tour", "tour_name", "travelers", "seats_left",
            "created_at", "service_items", "items",
        ]

    def to_representation(self, instance):
        data = super().to_representation(instance)
        for field in ("client_name", "agent_name", "tour_name"):
            if field in data:
                data[field] = clean_display_text(data[field])
        return data

    def validate(self, data):
        departure = data.get("departure_date", getattr(self.instance, "departure_date", None))
        ret = data.get("return_date", getattr(self.instance, "return_date", None))
        if departure and ret and ret < departure:
            raise serializers.ValidationError({"return_date": "return_date must be on or after departure_date."})
        items = data.get("items")
        tour = data.get("tour", getattr(self.instance, "tour", None))
        travelers = data.get("travelers", getattr(self.instance, "travelers", 1))
        if items is not None:
            service_ids = [item["service"].pk for item in items]
            if len(service_ids) != len(set(service_ids)):
                raise serializers.ValidationError({"items": "A service can only be added once to a booking."})
        if tour:
            if not tour.is_active:
                raise serializers.ValidationError({"tour": "This tour is no longer available."})
            if departure and departure != tour.departure_date or ret and ret != tour.return_date:
                raise serializers.ValidationError({"tour": "Booking dates must match the selected tour."})
            allowed = {row.service_id: row.role for row in tour.tour_services.select_related("service") if row.service.is_active}
            selected = {item["service"].pk for item in (items or [])}
            if selected - allowed.keys():
                raise serializers.ValidationError({"items": "Choose services offered for this tour only."})
            if self.instance and items is None:
                selected = set(self.instance.items.values_list("service_id", flat=True))
            if items is not None or self.instance is None or "tour" in data:
                if sum(allowed.get(service_id) == "hotel_option" for service_id in selected) != 1:
                    raise serializers.ValidationError({"items": "Choose exactly one hotel for this tour."})
        if self.instance and self.instance.tour_id and "tour" in data and data["tour"] is None:
            raise serializers.ValidationError({"tour": "An existing tour booking cannot be detached from its tour."})
        return data

    @staticmethod
    def _replace_items(booking, items):
        existing_prices = dict(booking.items.values_list("service_id", "price_at_booking"))
        if booking.tour_id:
            links = {row.service_id: row for row in booking.tour.tour_services.select_related("service") if row.service.is_active}
            chosen = {item["service"].pk: item for item in (items or [])}
            for service_id, link in links.items():
                if link.role == "included":
                    chosen.setdefault(service_id, {"service": link.service, "quantity": booking.travelers if link.service.per_person else 1})
            items = list(chosen.values())
        booking.items.all().delete()
        total = 0
        for item in items:
            service = item["service"]
            quantity = item["quantity"]
            if booking.tour_id and booking.tour.tour_services.get(service=service).role == "included":
                quantity = booking.travelers if service.per_person else 1
            price = existing_prices.get(service.pk, service.base_price)
            BookingService.objects.create(
                booking=booking,
                service=service,
                quantity=quantity,
                price_at_booking=price,
            )
            total += price * quantity
        booking.total_price = total
        booking.save(update_fields=["total_price"])

    @transaction.atomic
    def create(self, validated_data):
        items = validated_data.pop("items", None)
        if validated_data.get("tour"):
            validated_data["departure_date"] = validated_data["tour"].departure_date
            validated_data["return_date"] = validated_data["tour"].return_date
        booking = super().create(validated_data)
        if items is not None or booking.tour_id:
            self._replace_items(booking, items or [])
        return booking

    @transaction.atomic
    def update(self, instance, validated_data):
        items = validated_data.pop("items", None)
        if items is None and instance.tour_id and ("travelers" in validated_data or "tour" in validated_data):
            items = [{"service": row.service, "quantity": row.quantity} for row in instance.items.select_related("service")]
        if validated_data.get("tour"):
            validated_data["departure_date"] = validated_data["tour"].departure_date
            validated_data["return_date"] = validated_data["tour"].return_date
        booking = super().update(instance, validated_data)
        if items is not None:
            self._replace_items(booking, items)
        return booking


class BookingServiceSerializer(serializers.ModelSerializer):
    class Meta:
        model = BookingService
        fields = ["booking", "service", "quantity", "price_at_booking"]

    def validate(self, data):
        if self.instance is None and BookingService.objects.filter(booking=data["booking"], service=data["service"]).exists():
            raise serializers.ValidationError("This service is already in this booking.")
        if self.instance is not None and ("booking" in data or "service" in data):
            if data.get("booking", self.instance.booking) != self.instance.booking or data.get("service", self.instance.service) != self.instance.service:
                raise serializers.ValidationError("booking and service cannot be changed; delete the row and create a new one.")
        return data


class InteractionSerializer(serializers.ModelSerializer):
    agent = serializers.PrimaryKeyRelatedField(queryset=Agent.objects.all(), required=False, allow_null=True)
    client_name = serializers.CharField(source="client.full_name", read_only=True)
    agent_name = serializers.CharField(source="agent.full_name", read_only=True)

    class Meta:
        model = Interaction
        fields = [
            "interaction_id", "client", "client_name", "agent", "agent_name",
            "type", "note", "interaction_date", "follow_up_date",
            "follow_up_done_at",
        ]
        read_only_fields = ["follow_up_done_at"]

    def to_representation(self, instance):
        data = super().to_representation(instance)
        data["client_name"] = clean_display_text(data["client_name"])
        data["agent_name"] = clean_display_text(data["agent_name"])
        data["note"] = clean_display_text(data["note"])
        return data

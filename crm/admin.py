from django.contrib import admin
from .models import Client, Agent, Service, Booking, Interaction
from .services.booking_seats import create_booking_from_admin, persist_admin_booking_change

admin.site.register(Client)


@admin.register(Agent)
class AgentAdmin(admin.ModelAdmin):
    list_display = ("agent_id", "full_name", "email", "role", "is_active", "user")
    list_filter = ("role", "is_active")
    search_fields = ("full_name", "email", "user__username", "user__email")

admin.site.register(Service)


@admin.register(Booking)
class BookingAdmin(admin.ModelAdmin):
    list_display = ("booking_id", "client", "tour", "travelers", "status")
    list_filter = ("status",)

    def save_model(self, request, obj, form, change):
        if change:
            fields = {key: getattr(obj, key) for key in form.changed_data if key in {
                "client", "agent", "departure_date", "return_date", "status", "total_price", "tour", "travelers"
            }}
            persist_admin_booking_change(obj, fields)
        else:
            create_booking_from_admin(obj)

admin.site.register(Interaction)

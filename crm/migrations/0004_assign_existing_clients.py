from django.db import migrations


def assign_from_existing_bookings(apps, schema_editor):
    Client = apps.get_model("crm", "Client")
    Booking = apps.get_model("crm", "Booking")
    database = schema_editor.connection.alias
    for client in Client.objects.using(database).filter(agent__isnull=True).iterator():
        booking = Booking.objects.using(database).filter(client_id=client.client_id).order_by("created_at", "booking_id").first()
        if booking:
            Client.objects.using(database).filter(pk=client.pk).update(agent_id=booking.agent_id)


class Migration(migrations.Migration):
    dependencies = [("crm", "0003_tours_and_workflows")]

    operations = [migrations.RunPython(assign_from_existing_bookings, migrations.RunPython.noop)]

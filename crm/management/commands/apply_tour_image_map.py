import json
from pathlib import Path

from django.contrib.staticfiles import finders
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from crm.models import Tour
from crm.tour_images import normalize_tour_image_path


class Command(BaseCommand):
    help = "Apply destination-to-local-image paths from a JSON mapping file."

    def add_arguments(self, parser):
        parser.add_argument("mapping_file", nargs="?", default="tour_images.json")

    @transaction.atomic
    def handle(self, *args, **options):
        mapping_path = Path(options["mapping_file"])
        try:
            mapping = json.loads(mapping_path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError) as error:
            raise CommandError(f"Could not read image mapping {mapping_path}: {error}") from error
        if not isinstance(mapping, dict):
            raise CommandError("Image mapping must be an object of destination to image path.")

        updated = 0
        for destination, raw_path in mapping.items():
            if not isinstance(destination, str) or not destination.strip() or not isinstance(raw_path, str):
                raise CommandError("Each mapping needs a destination name and image path.")
            try:
                image_path = normalize_tour_image_path(raw_path)
            except ValueError as error:
                raise CommandError(f"Invalid path for {destination}: {error}") from error
            if not image_path or not finders.find(image_path):
                raise CommandError(f"Image for {destination} does not exist in the static files: {image_path}")
            count = Tour.objects.filter(destination__iexact=destination.strip()).exclude(image_path=image_path).update(image_path=image_path)
            updated += count
            self.stdout.write(f"Updated {count} tour(s) for {destination}.")

        unmapped = Tour.objects.filter(is_active=True).exclude(destination__in=mapping.keys()).values_list("destination", flat=True).distinct()
        for destination in unmapped:
            self.stdout.write(f"No mapping for {destination}; existing image value was left unchanged (placeholder if missing).")
        self.stdout.write(self.style.SUCCESS(f"Image mapping applied; {updated} tour(s) changed."))

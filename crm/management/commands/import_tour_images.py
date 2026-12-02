import csv

from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from crm.models import Tour
from crm.tour_images import validate_photo_url


class Command(BaseCommand):
    help = "Import HTTP(S) tour photo links from a destination,image_url CSV file."

    def add_arguments(self, parser):
        parser.add_argument("csv_file")

    @transaction.atomic
    def handle(self, *args, **options):
        path = options["csv_file"]
        try:
            with open(path, newline="", encoding="utf-8-sig") as csv_file:
                reader = csv.DictReader(csv_file)
                if not reader.fieldnames or not {"destination", "image_url"}.issubset(set(reader.fieldnames)):
                    raise CommandError("CSV must contain destination,image_url columns.")
                updated_total = 0
                skipped = 0
                for row_number, row in enumerate(reader, start=2):
                    destination = (row.get("destination") or "").strip()
                    image_url = (row.get("image_url") or "").strip()
                    reason = None
                    if not destination:
                        reason = "destination is empty"
                    elif not image_url:
                        reason = "image_url is empty; existing photos were left unchanged"
                    else:
                        try:
                            image_url = validate_photo_url(image_url)
                        except ValueError as error:
                            reason = str(error)
                    if reason:
                        skipped += 1
                        self.stdout.write(f"Skipped row {row_number} ({destination or 'unknown destination'}): {reason}.")
                        continue
                    count = Tour.objects.filter(destination__iexact=destination).update(image_path=image_url)
                    if not count:
                        skipped += 1
                        self.stdout.write(f"Skipped row {row_number} ({destination}): no matching tours.")
                        continue
                    updated_total += count
                    self.stdout.write(f"Updated {count} tour(s) for {destination}.")
        except OSError as error:
            raise CommandError(f"Could not read {path}: {error}") from error
        self.stdout.write(self.style.SUCCESS(f"Import complete: {updated_total} tour(s) updated; {skipped} row(s) skipped."))

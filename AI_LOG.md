# AI development log

## 2026-11-26 — Restore tour seats after booking cancellation

- Added tests for one-seat cancel/rebook, three-traveler release, repeated cancellation, reactivation at full/free capacity, traveler edits, delete, consistent catalog/detail/booking payload counts, admin status edits and agent restrictions. Regression test was run red before fixing the status option; all backend and frontend tests pass after the fix.
- Verification: `manage.py check` passed; `manage.py test crm` passed (38 tests); `npm test` passed (35 tests); `npm run build` passed. Build reports the existing large JavaScript bundle warning (>500 KB), unrelated to seat handling.

## 2026-11-25 — Tour photo mapping 

- Added tests for repeatable local mapping, file existence, and the photo-or-placeholder result. Verification: photo tests passed (6); Django check passed; frontend tests passed (25) and build passed. A local HTTP server launch was denied by the sandbox, so static serving was verified through Django's static file finder. Manual check: run `venv/bin/python manage.py apply_tour_image_map`, then run Django and open `/tours`; inspect destination cards and `/tours/{id}`. The Issyk-Kul image mapping remains pending.

## 2026-11-19 

- No backend permissions or database records were changed.

## 2026-11-19 — Tour consolidation and front-end agent grouping

- Removed tour IDs 2, 4, 6, 8, 10, 12, 14 and 16 and their 72 `crm_tourservice` rows. SQLite's actual schema uses `NO ACTION` for those links, so the transaction explicitly deleted the unused link rows first. There were no unique-date conflicts and no bookings or tours remained in a skipped-items report.
- Verification: `manage.py check` passed; `manage.py test crm` passed (24 tests); `npm run build` passed; `npm test` passed (22 tests). Project search for the retired tour label returned no matches. Direct database checks found 8 tours, 1 per destination, 80 linked bookings, no missing tour references, no date mismatches, no negative remaining seats and no foreign-key errors.
- Browser limitation: the prior sample login no longer matches the current database accounts, so the authenticated tours page and booking form could not be opened after cleanup. No login credentials were changed or created.
- Verification: `manage.py check` passed; `manage.py test crm` passed (22 tests); `npm run build` passed; `npm test` passed (20 tests).


## 2026-11-18 — 

### What changed

- Inspected the Django/DRF and React/Vite application, existing SQLite table schema, booking form, serializer and recorded booking-service links.
- Updated setup, API, demo-data and test instructions in README.


### Verification

- `python manage.py check` passed.
- `python manage.py test crm` passed (16 tests; includes service mismatch rejection, capacity/release, pending registration/admin approval, one-time password reset, follow-up filters and seed idempotency).

## 2026-11-21 — Tours catalog design

- Repository stack: Django 5.2+ with Django REST Framework, SQLite in the checked-in runtime database, and a React 19 + TypeScript/Vite client-side application using React Router. Existing tour endpoints and manager-only server permissions remain unchanged; tours already use `is_active` for soft archival.



## 2026-11-30 — GitHub presentation and retrospective status

- Reworked the repository README with an accurate product overview, feature list, stack, local setup, access notes, endpoint overview, test commands and project structure.
- Expanded `.gitignore` to exclude nested virtual environments, local databases and backup files, local environment secrets, frontend build output, IDE files and logs.


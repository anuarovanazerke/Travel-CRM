# Project Updates

## Retrospective Project Updates

**Published: November 30, 2026**

This overview was reconstructed from `AI_LOG.md` and the current codebase. It is not a copy of previously published GitHub updates or a collection of backdated commits.

The dates below are included only for tasks that have corresponding dates in the development log.

### November 18, 2026 — CRM Foundation and Booking System

- Implemented Django models and migrations for tours, clients, bookings, services, and follow-up interactions.
- Added server-side validation for tour services, pricing, dates, and capacity.
- Configured user roles, agent registration, and password recovery.
- Added demo data and setup and testing instructions.

### November 19, 2026 — Workflows and User Interface

- Added agent and manager dashboards, a follow-up interaction list, interaction creation and rescheduling, and notifications.
- Developed interfaces for the tour catalog, clients, bookings, forms, and reusable UI components.
- Added tour photo loading from URLs with a placeholder fallback.
- Synchronized tour records with trips and introduced a unified display of agents.
- Updated the visibility of the team tab.
- Removed visible fixture labels from the user interface.

### November 21, 2026 — Tour Catalog

- Added search, destination filters, sorting, and tour cards displaying availability and photos.
- Implemented loading and empty-result states.
- Verified that management actions are hidden from agents and that sold-out tours cannot be booked.

### November 25, 2026 — Local Tour Images

- Moved seven discovered destination photos into `static/tours/`.
- Created a reusable command for applying the photo mapping.
- The Issyk-Kul photo was unavailable, so the placeholder behavior was retained.

### November 26, 2026 — Image Serving and Seat Availability

- Fixed local `/static/` file serving through Vite and Django.
- Fixed status submission from the localized booking form: the displayed label is translated, while the API value remains in English.
- Consolidated capacity calculations and updates into a shared service.
- Added transactional locking, cancellation and reactivation checks, and a seat auditing command.

### Changes Without a Confirmed Completion Date

The current version also includes:

- Server-side filtering on the client page.
- RU/KK/EN language switching.
- Translation files for all three supported languages.

The saved development log does not contain reliable completion dates for these changes, so no dates have been assigned to them.

---

---

*TravelCRM — Educational Project for Travel Agency Management*
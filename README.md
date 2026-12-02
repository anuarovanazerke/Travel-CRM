 
<div align="center">

# ✈️ TravelCRM

### CRM Platform for Travel Agencies

Clients, tours, bookings, and follow-up interactions — all in one workspace.

![Python](https://img.shields.io/badge/Python-3.11%2B-3776AB?logo=python&logoColor=white)
![Django](https://img.shields.io/badge/Django-5.2%2B-092E20?logo=django&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?logo=typescript&logoColor=white)
![Database](https://img.shields.io/badge/Database-SQLite-003B57?logo=sqlite&logoColor=white)

</div>

---

## 🎯 About the Project

TravelCRM helps travel agencies manage their client database and organize tour sales — from the first customer inquiry to booking and follow-up communication.

## ✨ Features

- **Clients:** Search, filtering by source and bookings, sorting, filtering by dates and agents, and archiving.
- **Tours:** Catalog with search, destination filters, sorting, photos, and seat availability.
- **Bookings:** Tour and service selection, server-side price calculation, traveler and seat management, and booking statuses.
- **Seat Management:** Cancelled bookings release reserved seats; the server checks availability and prevents capacity from being exceeded.
- **Follow-up Interactions:** Task list, search, status categories ("Overdue", "Today", "Upcoming", and "Completed"), and date rescheduling.
- **Dashboards:** Personal daily workspace for agents and a consolidated dashboard for managers.
- **Roles and Access Control:** Agent, manager, and administrator roles with server-side access restrictions.
- **Three Interface Languages:** Russian, Kazakh, and English.

## 🧰 Technologies

| Component | Technologies |
| --- | --- |
| Backend / API | Python, Django, Django REST Framework |
| Frontend | React 19, TypeScript, Vite, React Router |
| Translations | i18next, react-i18next |
| Database | SQLite in the local configuration; schema managed through Django migrations |
| Testing | Django TestCase, Vitest, Testing Library |

## 🚀 Local Setup

Python 3.11+ and Node.js with npm are required.

### 1. Backend

```bash
python3 -m venv venv
source venv/bin/activate       # macOS / Linux
# Windows PowerShell: venv\Scripts\Activate.ps1
pip install -r requirements.txt
python manage.py migrate
python manage.py runserver
```

### 2. Frontend

Open another terminal from the project root directory:

```bash
cd frontend
npm install
npm run dev
```

Open [http://127.0.0.1:5173](http://127.0.0.1:5173). Vite proxies `/api/` and `/static/` requests to Django at `127.0.0.1:8000`. If the backend is running at a different address, set `VITE_API_PROXY_TARGET` before starting Vite.

To create local demo records, run:

```bash
python manage.py seed_demo
```

The command is idempotent. `python manage.py seed_demo --reset` deletes only records marked with `[DEMO]` and test demo accounts. Do not run the old `python manage.py seed` command on a database containing data that needs to be preserved.

## 🔐 Access Control and Security

Agents work with their own clients and bookings. Managers and administrators can access team data; tour management is available to managers and administrators. New agent accounts require administrator approval.

For production deployment, configure your own `DJANGO_SECRET_KEY`, set `DEBUG=False`, configure `ALLOWED_HOSTS`, HTTPS/CSRF origins, and production static file serving.

Demo accounts and their shared password are intended for local development only — do not use them on a live website.

## 🧪 Tests and Checks

Run the following commands from the project root:

```bash
python manage.py check
python manage.py test crm
python manage.py check_tour_seats
cd frontend && npm test && npm run build
```

`check_tour_seats` compares the availability of each tour with the total number of travelers in bookings that have not been cancelled.

## 🗺️ API

The API is available under `/api/`. Main resources:

- `/api/auth/` — login, logout, current user, and password recovery.
- `/api/clients/` — clients and server-side filtering.
- `/api/tours/` — tours, seat availability, and tour services.
- `/api/bookings/` — bookings and associated services.
- `/api/interactions/` — interactions and follow-up tasks.
- `/api/dashboard/` — dashboard summary data.

A separate Swagger/OpenAPI documentation page has not yet been integrated into the project. The list of routes is available in `crm/urls.py`.

## 👥 Team and Work Distribution Plan

A proposed five-person project responsibility plan is available in [docs/TEAM_SPLIT.md](docs/TEAM_SPLIT.md). Names and GitHub accounts should be replaced with actual team members before publishing the team composition.

The plan defines areas of responsibility and does not represent a record of work already completed by individual contributors.

## 📬 Project Updates

[Retrospective project updates](docs/PROJECT_UPDATES.md) were compiled based on the saved `AI_LOG.md` and the current codebase.

They were published on November 30, 2026, and are not presented as messages originally sent at earlier dates.

For future updates, use the [progress update template](docs/PROGRESS_UPDATE_TEMPLATE.md).

## 🗂️ Main Project Directories

```text
config/                  Django settings and root URLs
crm/                     API, models, serializers, and business services
frontend/src/pages/      React application pages
frontend/src/components/ shared UI components
frontend/src/locales/    ru / kk / en translations
static/tours/            local tour photos
docs/                    team plan and project updates
```

---

<div align="center">

**TravelCRM** · An educational project for travel agency management

</div>

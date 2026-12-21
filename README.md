# CapMate · RM Workspace

CapMate is an RM-first working-capital decision copilot for Vietnamese SMEs and household businesses (Hack4Biz S1 R2 × VPBank, Team Prosper-X).

Advisory output only - not a credit approval decision.

## Stack
React 19, Vite, TypeScript (strict), Tailwind CSS v4, Radix UI, motion, recharts, zustand, react-router; FastAPI, SQLAlchemy, PostgreSQL 16, Nginx and Docker Compose.

## Screens
- Public: `/` landing with a live mini-preview running the real engine on the demo cases
- Auth: `/login` (demo role email selection), `/register`, `/forgot-password`
- App (`/app`, sidebar + topbar, Ctrl/Cmd+K):
  - dashboard
  - `queue` (06:00 triage of 1,350 profiles)
  - `pipeline` (kanban + new-case wizard)
  - `cases/:id` (diagnosis, 26-week forecast, What-If, options, advice pack, RM sign-off)
  - `products`
  - `audit`
  - `portal` (customer consent, upload, household view)
  - `settings`

For demo login, choose a role to fill its email and enter the existing demo password. The frontend does not embed or display that password. Credentials are verified against hashes stored in PostgreSQL.

## Run the full stack
```bash
cp .env.example .env
docker compose up --build -d
# UI: http://localhost:8080
# API docs: http://localhost:8001/docs
```

The backend creates tables and seeds the synthetic sample data on startup. Login uses the backend API. AI chat and generated advice remain local demo flows.

## Test

```bash
docker compose --profile test up -d --wait db_test
python3 -m venv .venv
. .venv/bin/activate
pip install -r backend/requirements.txt
cd backend && pytest -q
```

See [API specification](docs/api_spec/API_SPEC.md) and [test report](docs/test_report/TEST_REPORT.md).

The seed snapshot in `backend/app/portfolio.json` is synthetic 2026-12-03 hackathon data; it contains no real customer data.

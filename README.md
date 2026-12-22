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
# AI service: http://localhost:8002/docs (mock providers by default)
```

The backend creates tables and seeds the synthetic sample data on startup. Login uses the backend API. The React screens still render AI chat and generated advice with their local demo logic; the AI service below exposes the same capabilities as an API.

## AI service

`ai_service/` is a FastAPI service for customer chat, RM advisory drafts, contract OCR / field extraction and a Vietnamese knowledge base (RAG). The backend exposes six routes under `/api/ai/*`; chat and draft requests receive consent and case state from the database before forwarding. Every capability runs on a deterministic, grounded mock by default (no model or GPU) and switches to a real engine by configuration. The React chat, advice and upload screens still use their local demo flows rather than these AI endpoints:

```bash
docker compose up -d                                  # ai service in mock mode on :8002
ai_service/scripts/download_models.sh                 # GGUF models for llama.cpp (~2.5 GB, git-ignored)
AI_LLM_PROVIDER=llamacpp AI_EMBED_PROVIDER=llamacpp AI_RERANK_PROVIDER=llamacpp \
  docker compose --profile llm up -d                  # llama.cpp chat, embeddings and rerank servers
AI_SERVICE_URL=http://ai-ocr:8000 docker compose --profile ocr up -d --build   # Tesseract OCR instance
```

With the default fallback setting, failed or slow real engines degrade to the mock (`meta.degraded=true`) within the request budget. Details, environment variables and test commands: [AI service README](ai_service/README.md); design: [current architecture](docs/ai_service/DESIGN.md); API: [API specification](docs/api_spec/API_SPEC.md#ai-service-through-the-backend).

## Static demo (GitHub Pages)

`.github/workflows/deploy.yml` builds a backend-free demo and publishes it to GitHub Pages on every push to `main` that touches the frontend. Pull requests run the same lint, engine and chat checks and the build, without deploying.

```bash
BASE_PATH=/<repo>/ VITE_STATIC_DEMO=1 npm run build:pages
```

With `VITE_STATIC_DEMO=1`, the app reads the snapshot from `public/data/` and the demo accounts from copies of `backend/app/demo_*.json`. State stays in the browser's localStorage. Demo logins are checked in the browser against the same PBKDF2 hashes the backend stores. Registration, password change and password reset need the full stack.

## Test

```bash
docker compose --profile test up -d --wait db_test
python3 -m venv .venv
. .venv/bin/activate
pip install -r backend/requirements.txt
cd backend && pytest -q
```

AI service tests run offline, without Docker or models:

```bash
cd ai_service && python3.12 -m venv .venv && .venv/bin/pip install -r requirements-dev.txt
.venv/bin/pytest -q --cov=app
```

Documentation: [BRD](docs/brd/BRD_Prosper_X_LaTeX_Overleaf__1_-1.pdf), [sequence diagrams](docs/sequence_diagram/README.md), [API specification](docs/api_spec/API_SPEC.md), [AI service design](docs/ai_service/DESIGN.md), and [test report](docs/test_report/TEST_REPORT.md).

The seed snapshot in `backend/app/portfolio.json` is synthetic 2026-12-03 hackathon data; it contains no real customer data.

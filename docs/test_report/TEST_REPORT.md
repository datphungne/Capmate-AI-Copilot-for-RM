# CapMate test report

## Verified run (2026-12-22)

The commands below were run against the current repository. The backend suite used the isolated `capmate_test` PostgreSQL 16 container; the AI suite ran offline with mock providers and no model server.

| Suite | Command | Passed | Failed | Skipped | Deselected |
| --- | --- | ---: | ---: | ---: | ---: |
| Backend unit, integration and AI proxy | `cd backend && ../.venv/bin/pytest -q` | 31 | 0 | 0 | 0 |
| AI service unit, contract, API, agent, parity and evaluation | `cd ai_service && ../.venv/bin/pytest -q` | 339 | 0 | 6 | 3 |

The six AI skips are Tesseract contract tests because the Tesseract executable is absent from this environment. The three deselected tests are marked `live` and need a llama.cpp server. Coverage was not collected. Frontend typecheck, build, browser E2E, and live Docker HTTP checks were not run for this report update. These are verification limits, not passing results.

The backend suite covers authentication, seeded portfolio and products, SME and record operations, intake, consent, case transitions, store projection and stale-revision conflict. Its AI proxy tests verify that PostgreSQL consent and case state override client values, missing records fail closed, multipart is forwarded, upstream status passes through, outages return 503, and unknown AI paths are unavailable. The AI suite covers guardrails, provider fallback, context and case tools, chat, draft revision, document extraction, knowledge retrieval, route schemas, trace IDs, red-team cases and parity with TypeScript fixtures.

## Reproduce

From the repository root, install dependencies in separate Python environments or install one requirements set before each run. The backend pins FastAPI `0.115.12`; the AI service requirements allow a newer FastAPI version, so sharing one environment may change the backend test behavior.

```sh
# Backend: isolated PostgreSQL test database

docker compose --profile test up -d --wait db_test
python3 -m venv .venv-backend
.venv-backend/bin/pip install -r backend/requirements.txt
cd backend && ../.venv-backend/bin/pytest -q
```

```sh
# AI service: offline default test selection

python3 -m venv .venv-ai
.venv-ai/bin/pip install -r ai_service/requirements-dev.txt
cd ai_service && ../.venv-ai/bin/pytest -q
```

The default backend test URL is `postgresql+psycopg://capmate_test:capmate_test_only@localhost:5433/capmate_test`. Set `TEST_DATABASE_URL` for a different isolated PostgreSQL database; the fixture requires a database name ending in `_test` and rolls back each test. The live AI tests are opt-in with `LLAMACPP_URL` and `pytest -m live`. Tesseract contract tests run when its executable is installed.

## Prior baseline

An earlier backend-only report recorded 13 passing tests before the AI service and proxy suite were added. That result is historical; the current backend result is 31 passing tests above. The earlier run also verified Docker builds and live HTTP routes, but those checks were not repeated for this update.

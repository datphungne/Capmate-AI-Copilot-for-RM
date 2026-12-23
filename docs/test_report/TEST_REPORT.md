# CapMate test report

## Verified run (2026-12-23)

The commands below were run on a fresh clone of branch `fix/final-r2`, following the README. The backend suite used the isolated `capmate_test` PostgreSQL 16 container. The AI suite ran offline with mock providers and no model server. Both ran in a `python:3.12-slim` container.

| Suite | Command | Passed | Failed | Skipped | Deselected |
| --- | --- | ---: | ---: | ---: | ---: |
| Engine values for the four demo cases, plus advised total ≤ N for all 350 VPBank profiles | `npx tsx scripts/verify-engine.ts` | 46 | 0 | 0 | 0 |
| Customer chat | `npx tsx --test scripts/test-customer-chat.ts` | 18 | 0 | 0 | 0 |
| RM assistant | `npx tsx --test scripts/test-rm-assistant.ts` | 9 | 0 | 0 | 0 |
| Cash history | `npx tsx --test scripts/test-cash-history.ts` | 6 | 0 | 0 | 0 |
| Consent before analysis | `npx tsx --tsconfig tsconfig.app.json --test scripts/test-consent-scope.ts` | 3 | 0 | 0 | 0 |
| Backend unit, integration and AI proxy | `cd backend && pytest -q` | 31 | 0 | 0 | 0 |
| AI service unit, contract, API, agent, parity and evaluation | `cd ai_service && pytest -q` | 339 | 0 | 6 | 3 |
| Red-team guardrail evaluation (mock provider) | `cd ai_service && python scripts/eval_guardrails.py` | 38 | 0 | 0 | 0 |

`npm run typecheck`, `npm run lint` and `npm run build` completed without errors.

### Match with the organiser's dataset

`npx tsx scripts/verify-dataset.ts <dataset folder>` reads the expected values from the organiser's CSV files, which are not in this repository.

| Check | Match |
| --- | ---: |
| Practice cash-flow cases | 50/50 |
| Weekly closing balances | 35,100/35,100 |
| Product eligibility flags | 684/684 |

### Full stack from a fresh clone

`docker compose up --build -d --wait` started all four services. The three health routes answered `ok`, the portfolio route returned 1,350 profiles and 25 products, and the dashboard and the SME1091, SME0009 and SME0007 advice screens rendered against the live backend. This run found that a clone made on Windows could not start the backend, because Git had converted `entrypoint.sh` to CRLF. `.gitattributes` now keeps LF, and the run above is after that fix.

### Limits

- The six AI skips are Tesseract contract tests, because the Tesseract executable is absent. The three deselected tests are marked `live` and need a llama.cpp server. No real language model was evaluated.
- When the AI suite is run directly on Windows, two connection-refused tests fail (`test_dead_server_degrades_to_mock` and `test_connection_refused`): 337 passed, 2 failed. They pass in the Linux container.
- Coverage was not collected, and the browser end-to-end scripts were not run.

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

The default backend test URL is `postgresql+psycopg://capmate_test:capmate_test_only@localhost:5433/capmate_test`. Set `TEST_DATABASE_URL` for a different isolated PostgreSQL database; the fixture requires a database name ending in `_test` and rolls back each test. On Windows, use `Scripts` instead of `bin` in the virtual environment paths and set `PYTHONUTF8=1`. The live AI tests are opt-in with `LLAMACPP_URL` and `pytest -m live`. Tesseract contract tests run when its executable is installed.

## Prior baseline

An earlier backend-only report recorded 13 passing tests before the AI service and proxy suite were added. That result is historical; the current backend result is 31 passing tests above.

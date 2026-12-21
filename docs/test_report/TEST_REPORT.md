# Test report

## Execution summary

Command: `docker compose --profile test up -d --wait db_test`, then `cd backend && pytest -q`

| Total | Passed | Failed | Skipped | Coverage |
| ---: | ---: | ---: | ---: | --- |
| 13 | 13 | 0 | 0 | Not collected |

The integration suite runs against a dedicated PostgreSQL 16 `capmate_test` database. Each test uses an outer transaction that rolls back after API requests, including requests that commit internally. The fixture refuses a non-PostgreSQL URL or a database name without the `_test` suffix. The first PostgreSQL run caught a foreign-key insertion order error in the fixture; flushing the parent snapshot before its products fixed it. The final run passed all 13 tests.

Docker Compose built the frontend and backend images successfully. The PostgreSQL and backend healthchecks passed. HTTP checks returned `200` for `/api/health`, the SPA route `/app/queue`, and Swagger `/docs` on port 8001. The live PostgreSQL backed portfolio and demo snapshot matched both original JSON fixtures exactly. Seed checks found 1,350 SMEs, 25 products, 6 notifications, 27 audit entries, 4 demo case records, and 5 demo account records.

The frontend production build passed after removing its embedded 25 product records, five demo account records, and non-AI metadata for four demo cases. The UI now loads them from `/api/products`, `/api/demo-accounts`, and `/api/demo-case-metadata` before rendering. The deterministic engine golden-value script passed, and the existing customer-chat suite passed 14 tests.

After moving demo passwords out of the frontend, the backend and frontend Docker images rebuilt successfully. All 13 PostgreSQL-backed tests passed again. A live login through Nginx returned `200` with the existing demo password, and all five PostgreSQL credentials contained salted PBKDF2-SHA256 hashes. The `/login` page and `/api/health` both returned `200`.

## Test cases

| ID | Type | Endpoint or module | Scenario | Expected result | Actual status |
| --- | --- | --- | --- | --- | --- |
| U01 | Unit | Consent logic | One of three scopes revoked | Query blocked | Passed |
| U02 | Unit | Case transition logic | Valid, invalid, and consent gated moves | Guards enforced | Passed |
| U03 | Unit | Intake schema | Invalid token, amount, industry, date | Validation error | Passed |
| U04 | Unit | SME schema | Forecast array too short | Validation error | Passed |
| I01 | Integration | `/health`, `/portfolio` | Read health and seeded snapshot | 200, correct shape | Passed |
| I02 | Integration | `/smes/{id}` | Existing and missing SME | 200 and 404 | Passed |
| I03 | Integration | `/records/notifications` | Create, duplicate, update, delete | 201, 409, 200, 204; DB persistence | Passed |
| I04 | Integration | `/cases/{id}/move`, `/consents/{id}/revoke` | Invalid move then revoke | 409; case revoked | Passed |
| I05 | Integration | `/intakes` | Bad date then valid intake | 422; 201 and persisted | Passed |
| I06 | Integration | `/state/cases` | Save, stale revision, projection | 200; 409; record updated | Passed |
| I07 | Integration | `/auth/login` | Wrong and correct demo password | 401 and 200 from DB credentials | Passed |
| I08 | Integration | `/auth/register`, `/auth/login`, `/auth/change-password` | Register, duplicate, log in, change password | 201, 409, 200, 401 for old password, 200 for new password | Passed |
| I09 | Integration | `/auth/password-reset-request` | Invalid and valid email | 422 and 202 | Passed |

## Commands

From the Git repository root:

```sh
cp .env.example .env
docker compose up --build -d
docker compose ps
curl http://localhost:8080/api/health
curl http://localhost:8080/api/smes/SME0001
```

Run tests locally with Python 3.11+:

```sh
docker compose --profile test up -d --wait db_test
python3 -m venv .venv
. .venv/bin/activate
pip install -r backend/requirements.txt
cd backend
pytest -q
```

The default test URL is `postgresql+psycopg://capmate_test:capmate_test_only@localhost:5433/capmate_test`. To use a different isolated PostgreSQL database, set `TEST_DATABASE_URL` before running `pytest`. The database name must end in `_test`.

View logs and reset the database:

```sh
docker compose logs -f db backend frontend
docker compose down -v
docker compose up --build -d
```

`seed.py` runs at every backend start and only inserts missing sample records. It does not overwrite user changes.

Authenticated browser E2E scripts take the demo password from `CAPMATE_DEMO_PASSWORD` at runtime; they do not store it in source code.

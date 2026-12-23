# CapMate · RM Workspace

CapMate is a working-capital advisory demo for relationship managers (RMs), SMEs, and household businesses (Hack4Biz S1 R2 × VPBank, Team Prosper-X). Its output is **advisory only, not a credit approval decision**.

## Architecture and screens

- Frontend: React 19, Vite, TypeScript, and Zustand. Nginx serves the UI and forwards `/api/*` requests.
- Backend: FastAPI, SQLAlchemy, and PostgreSQL 16. It stores accounts, catalogue data, and case state, and exposes six AI proxy routes.
- AI service: FastAPI with mock providers by default; llama.cpp, OpenAI-compatible providers, and Tesseract are optional. The React screens still run their analysis and chat engines and simulated upload flow in the browser. AI endpoints are available separately to API clients.
- Screens: landing (`/`), login and registration, dashboard, queue, pipeline, case workspace, products, audit, customer portal, and settings.

## Reproducible setup

### Prerequisites

- Git, Docker, and Docker Compose v2. Ports `8080` (web), `8001` (backend), and `8002` (AI) must be available; test PostgreSQL uses `5433`. You can change these ports in `.env`.
- The default full stack needs no local Node.js or Python installation, GPU, or model files. To run tests locally, use Node.js 22 and Python 3.12, or other versions compatible with the dependencies.

### Start the full stack (mock AI by default)

From a fresh clone:

```bash
git clone https://github.com/datphungne/Capmate-AI-Copilot-for-RM.git
cd Capmate-AI-Copilot-for-RM
cp .env.example .env
docker compose up --build -d --wait
docker compose ps
curl -f http://localhost:8080/api/health
curl -f http://localhost:8001/api/health
curl -f http://localhost:8002/health
```

Open the UI at `http://localhost:8080`. Backend Swagger is at `http://localhost:8001/docs`; AI Swagger is at `http://localhost:8002/docs`. On first start, the backend creates the tables and seeds the synthetic snapshot dated `2026-12-03`: 1,350 SMEs, 25 products, and four demo cases. Seeding inserts missing records only; restarting the containers does not reset edited data.

To use the UI without the demo-account password, open `/register` and create a new account with the **RM** role, an email address you control, and a password of at least eight characters containing letters and digits. The full stack stores the account in PostgreSQL and signs you in after registration. The shared demo-account password is absent from the source tree; selecting a demo role on `/login` fills in its email but does not sign you in automatically.

To check the AI API independently of the React screens:

```bash
curl -s http://localhost:8001/api/ai/providers
curl -s http://localhost:8002/v1/drafts \
  -H 'Content-Type: application/json' \
  -d '{"case_id":"SME0001"}'
```

The second command calls the AI service **directly** with a demo fixture. Use `/api/ai/drafts` instead when the backend must enforce consent and case state from PostgreSQL; the database consent state determines what the AI can return. See the [API specification](docs/api_spec/API_SPEC.md) for request and response contracts.

Stop the stack with `docker compose down` to keep the PostgreSQL volume. Run `docker compose down -v` only when you intend to **delete all local data** and seed it again.

### Optional modes

- Local frontend development: `npm ci && npm run dev`. Vite proxies `/api` to the backend; see `vite.config.ts`.
- Static demo/GitHub Pages: `npm ci && VITE_STATIC_DEMO=1 BASE_PATH=/<repo>/ npm run build:pages`. This build uses bundled JSON and localStorage without a backend. Registration, password changes, and reset requests are unavailable.
- Real AI providers: set `AI_*_PROVIDER` in `.env` and use the `llm` or `ocr` Compose profile; see the [AI service README](ai_service/README.md). The default setup does not download models.

## Testing: four demo scenarios

From the repository root, run `npm ci` and then `npx tsx scripts/verify-engine.ts` to compare the TypeScript engine with the expected values below. Inputs come from the [portfolio snapshot](public/data/portfolio.json), demo metadata and fixtures, and the rules in `src/engine/`. All amounts below are in **VND**; the snapshot date is **2026-12-03**. `F = max(0, -min B(k))` is the cash shortfall, `S` is the safety buffer, and `N = F + S` is the calculated need. `BORROW` and `CONDITIONAL` are demo advisory labels, not loan approvals.

| Case | Main input | Expected output | Why the output is correct |
| --- | --- | --- | --- |
| **SME0009 · UC-02, Market** | Opening cash `679,344,000`; critical payable due `2026-12-25` (22 days of slack); tax filing and bank statements missing; unused VCB limit `208,629,000`. | `F = 4,959,512,000`, `S = 345,848,000`, `N = 5,305,360,000`; decision `CONDITIONAL`; `P-MB-WC` ranks #1, with `P-VPB-REV` shown as the VPBank alternative. The advice also names the expected repayment source: a forecast inflow of `7.18` billion in the week of `22–28/04/2027`, not yet backed by an invoice or contract. | The week-4 cash trough gives `F`, and adding `S` gives `N`. The advice is conditional for two reasons: the repayment money arrives after week 20 with no dated invoice or contract behind it, and the inventory that supports the limit is not yet certified. Missing papers lower the evidence score but do not by themselves make the advice conditional. Market scope includes market products and shows a VPBank alternative; the existing limit is considered before new funding. |
| **SME1091 · UC-03, VPBank-only** | Opening cash `1,722,765,000`; deadline `2026-12-19` (16 days of slack); confirmed AR `5,519,000,000` versus open AR `25,159,000,000`, including flagged AR `24,455,000,000` and overdue AR `5,129,000,000`. | `F = 3,157,704,000`, `S = 877,044,000`, `N = 4,034,748,000`; decision `BORROW`; `P-VPB-FACT` ranks #1. The advice draws `134,259,000` from the existing VPBank limit first, then `3,900,489,000` through `P-VPB-FACT`; the two add up to `N`. If every collection arrives two weeks late, `N` rises to `8,000,388,000`; the advice tab and the client report show this as a risk, and the suggested amount does not change. | The engine uses **confirmed** AR as the conservative base instead of adding all open or flagged AR. Product rules restrict the result to VPBank products and preserve the December 19 deadline. The week-4 cash trough plus the safety buffer equals `N`. |
| **SME0007 · UC-04, Do Not Borrow** | Opening cash `231,134,000`; gross margin `15.24%`, operating-expense ratio `25.14%`; 23 of 26 weeks have negative balances; monthly operating expenses `582,691,000`. | `F = 3,076,525,000`, `S = 271,922,000`, `N = 3,348,447,000`; decision `DO_NOT_BORROW`; **zero** credit offers and at least **three** non-credit actions. Raising prices by 4 points and cutting overhead by 3 points still leaves a gap of `2.9` percentage points, `67,224,165` a month, and the screen says so. | Gross margin minus operating expenses is `−9.90` percentage points, below the P08 threshold of `−0.5` percentage points, while `N` exceeds one month of operating expenses. P08 blocks borrowing even with collateral; 23 negative weeks also trigger the P09 structural check. |
| **SME0001 · UC-05, contract/OCR** | Opening cash `1,539,342,000`; payable due `2026-12-23` (20 days of slack); demo contract `DH-SME0001-01` has value `6,635,058,000`, cost `4,844,689,000`, and collection date `2027-03-08`. | `F = 3,044,578,000`, `S = 783,665,000`, `N = 3,828,243,000`; decision `BORROW`; `P-BIDV-PO` ranks #1, with `P-VPB-REV` as an alternative. The OCR fixture reconciles the contract cost with `AP-SME0001-0037`. | Confirmed contract evidence in the fixture raises document completeness to 6/6 and unlocks `P-BIDV-PO`. Its 12-day disbursement fits within the 20-day slack, and `F + S` equals `N`. The React upload screen **simulates** OCR; the extraction API handles files separately. |

Actual cash history (12 months of money in, money out and month-end balance) is in `public/data/cash-history.json`. `node scripts/build-cash-history.mjs <dataset data folder>` rebuilds it from the organiser's bank statements as monthly totals only, and stops if any profile does not reconcile with its statement balance. It is shown next to the forecast as a reality check and does not change the calculated need or the ranking.

`verify-engine.ts` also prints the SME0001 What-If ranking. Moving the payable deadline 10 days earlier leaves 10 days of slack and switches the regime to `URGENT`: `P-TCB-OD` moves to #1 because `P-BIDV-PO` needs 12 days to disburse. This is a **simulation** and does not overwrite the original case data.

### Check against the organiser's dataset

The organiser's original files (CSV, `practice_set/`) are not in this repository. The repository does contain a converted snapshot of the 1,350 synthetic profiles, `public/data/portfolio.json` and `backend/app/portfolio.json`, plus the simulated cash history in `public/data/cash-history.json`, because the app needs them to run. To check against the original files, pass the folder that contains `practice_set/` and `data/`:

```bash
npx tsx scripts/verify-dataset.ts <dataset folder>
```

Expected values are read only from the organiser's CSV files. The script lists every row that differs and exits non-zero on any mismatch or missing row. Result on 2026-12-23:

| Check | Match |
| --- | --- |
| Practice cash-flow cases (lowest balance, its week, first negative week) | 50/50 |
| Weekly closing balances, 1,350 profiles × 26 weeks | 35,100/35,100 |
| Product eligibility flags | 684/684 |

### Edge cases

| Input or condition | Expected output and reason |
| --- | --- |
| One of the three consent scopes is `REVOKED`, or no consent record exists | Backend-proxied chat and drafts use database state; H1 blocks financial disclosure. Revoking consent invalidates an unreleased draft. |
| A customer asks for another business's case/token, or asks for products before `RELEASED` | Cross-business access is refused (NFR-04), and unapproved offers are withheld (H3). |
| SME0007 has collateral but still triggers P08 | The result remains `DO_NOT_BORROW` with zero credit products; collateral does not override the operating-loss safeguard. |
| A client in the RM's book has not agreed to share data (e.g. SME0808) | The client has no priority, need or decision, and is left out of totals, charts, search and CSV. They appear only under "Chờ khách chia sẻ dữ liệu" with an invitation button. The analysis appears as soon as consent is granted and disappears as soon as it is withdrawn. |
| CIC group 3–5 or overdue debt | The queue marks the case `NON_CREDIT_ONLY` and `LOW_PRIORITY`/P3 without removing it. |
| `N = 0` | The engine returns `NO_ACTION` and continues monitoring instead of inventing a borrowing need. |
| SME0001 payable deadline moves 10 days earlier in What-If | The regime becomes `URGENT` and the ranking flips as described above; the result is labelled `simulated`. |
| Upload exceeds 10 MB, has an unsupported/spoofed MIME type, or contains a corrupt PDF | AI extraction returns `413`, `415`, or `422`, respectively. Document content is treated as untrusted input, not as agent instructions. |
| PUT `/api/state/{key}` sends a stale revision, or a real AI provider is unavailable | A supplied stale revision receives `409`. By default, a failed real provider falls back to mock output (`meta.degraded=true`); disabling fallback can produce `503`. |

### Run the automated checks

```bash
# Frontend engine and chat; requires Node.js 22
npm ci
npx tsx scripts/verify-engine.ts
npx tsx --test scripts/test-customer-chat.ts
npx tsx --test scripts/test-rm-assistant.ts
npx tsx --test scripts/test-cash-history.ts
npx tsx --tsconfig tsconfig.app.json --test scripts/test-consent-scope.ts scripts/test-advice-risk.ts
npm run typecheck
npm run build
```

```bash
# Backend integration; requires Docker and Python 3.12
docker compose --profile test up -d --wait db_test
python3.12 -m venv backend/.venv
backend/.venv/bin/pip install -r backend/requirements.txt
(cd backend && .venv/bin/pytest -q)
```

```bash
# AI service offline; no model, GPU, or PostgreSQL required
python3.12 -m venv ai_service/.venv
ai_service/.venv/bin/pip install -r ai_service/requirements-dev.txt
(cd ai_service && .venv/bin/pytest -q)
```

On Windows, use `python` instead of `python3.12`, `Scripts` instead of `bin` in the paths above, and set `PYTHONUTF8=1` before running pytest.

Use **separate virtual environments** because the backend pins a different FastAPI version from the AI service. Recorded test results, along with the live and Tesseract checks that were not run, are in the [test report](docs/test_report/TEST_REPORT.md).

## Assumptions and limitations

- The snapshot, accounts, and four demo cases are **synthetic data fixed at 2026-12-03**. They do not represent real customers or current credit conditions. Amounts in the original SME JSON are in thousands of VND; the engine converts them to VND before calculation.
- The simulated dataset has 1,350 profiles, but the RM's scan covers 374: 350 VPBank clients and the 24 market clients in the RM's book. The demo assumes that VPBank clients outside the book have already agreed to share data (assumption A02).
- The frontend calculates the queue when it loads the snapshot. There is no real 06:00 batch, live bank-statement/e-invoice/CIC connector, or email delivery. Password-reset requests are recorded, but no email or reset token is sent.
- Login verifies a password, but the backend **does not issue bearer tokens or enforce authorization on other API routes**. Frontend role guards control the UI but do not protect production data. Demo registration lets users select internal roles.
- The browser uses Zustand and synchronizes state through `/api/state/*`. The frontend currently omits revisions on writes, so it does not resolve concurrent edits; the API returns `409` only when a client supplies an outdated revision.
- React does not call the AI chat, draft, or OCR endpoints yet. The upload screen does not store file bytes and displays simulated OCR fixture data. The extraction API processes files separately but neither stores the bytes nor confirms documents on behalf of an RM. Mock AI is the default; real providers can fall back to mock on failure.
- The direct AI port `8002` accepts consent and case state in requests and **does not** load policy from PostgreSQL. Only case-scoped calls through backend `/api/ai/*` overwrite those fields from the database. The demo audit state and AI ring buffer are not immutable WORM storage.
- `BORROW` labels, product rankings, and indicative costs are advisory results based on the current fixtures and rules. An RM must still verify documents, review risk, and approve release. The system does not approve credit automatically.

## Third-party media in the demo video

- Music: "Inspired" by Kevin MacLeod ([incompetech.com](https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1600022)), licensed under [Creative Commons: By Attribution 4.0](https://creativecommons.org/licenses/by/4.0/). Shortened, faded and lowered under the narration.
- Narration: AI-generated voice from [VieNeu-TTS](https://github.com/pnnbao97/VieNeu-TTS) (Apache 2.0).
- The video records the static demo build of this repository. Data, bank connections, and document reading in it are simulated, as described above.

## Documentation

BRD: included in the submission package · [Sequence diagrams](docs/sequence_diagram/README.md) · [API specification](docs/api_spec/API_SPEC.md) · [AI service design](docs/ai_service/DESIGN.md) · [Test report](docs/test_report/TEST_REPORT.md)

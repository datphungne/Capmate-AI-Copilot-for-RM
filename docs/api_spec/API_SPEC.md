# CapMate API specification

Base URL: `http://localhost:8080/api` through Nginx. Direct backend URL inside Compose: `http://backend:8000/api`. Local development: `http://localhost:8001/api` or the Vite `/api` proxy. JSON requests use `Content-Type: application/json`. Login credentials are verified by the backend. This demo does not issue bearer tokens or enforce authorization on other API routes; the frontend keeps the selected user in its browser session.

FastAPI generates the backend OpenAPI document at `http://localhost:8001/openapi.json` and interactive Swagger at `http://localhost:8001/docs`. The AI service has its own schema at `http://localhost:8002/openapi.json` and Swagger at `http://localhost:8002/docs`. In the default Docker Compose setup, the backend exposes 32 application routes (26 backend routes plus 6 AI proxy routes), and the AI service exposes 9 direct routes. FastAPI's generated documentation routes are separate from these counts.

## Authentication and accounts

The five demo accounts in `app/demo_accounts.json` are seeded into PostgreSQL with password hashes. Their existing shared password is unchanged, but the plaintext value is absent from the current source tree and frontend build. Passwords are stored as salted PBKDF2-SHA256 hashes in the separate `credentials` table and never returned by these endpoints. Earlier Git revisions exposed the demo password, so it should be used only for demo accounts.

| Method | Path | Description | Request example | Success example | Errors |
| --- | --- | --- | --- | --- | --- |
| POST | `/auth/login` | Verify a demo or registered account | `{"email":"khoa.tran@capmate.vn","password":"<demo-password>"}` | `200 {"user":{"id":"RM_0412","role":"rm","email":"khoa.tran@capmate.vn",...}}` | `401 {"detail":"Email hoặc mật khẩu không đúng"}`, `422` invalid email |
| POST | `/auth/register` | Create a persistent account | `{"name":"New User","email":"new@example.com","branch":"Hà Nội","role":"rm","password":"Strong123"}` | `201 {"user":{"id":"U_...","demo":false,...}}` | `409` duplicate email, `422` invalid fields or weak password |
| POST | `/auth/change-password` | Verify current password and set a new one | `{"email":"new@example.com","currentPassword":"Strong123","newPassword":"Better456"}` | `200 {"status":"ok"}` | `401` wrong current password, `422` weak or unchanged password |
| POST | `/auth/password-reset-request` | Record a reset request without disclosing whether the email exists | `{"email":"new@example.com"}` | `202 {"status":"recorded"}` | `422` invalid email |

The demo records password reset requests but has no email delivery or token based reset screen. The UI tells users to contact an administrator. API authorization remains a demo limitation; there are no bearer tokens or access controls on non-authentication routes.

## Snapshot and catalogue

| Method | Path | Description | Request | Success | Errors |
| --- | --- | --- | --- | --- | --- |
| GET | `/health` | DB readiness | None | `200 {"status":"ok"}` | `500` if DB unavailable |
| GET | `/portfolio` | Complete original snapshot | None | `200 {"asof":"2026-12-03","smes":[...],"prods":[...]}` | `404` if unseeded |
| GET | `/demo-snapshot` | Four demo SMEs and catalogue | None | `200` with same shape as portfolio | `404` if unseeded |
| GET | `/smes` | Paginated SME records | `?limit=100&offset=0` | `200 [{"id":"SME0001",...}]` | `422` invalid pagination |
| GET | `/smes/{id}` | One SME | Path ID | `200 {"id":"SME0001",...}` | `404 {"detail":"Record not found"}` |
| PUT | `/smes/{id}` | Replace one SME | Full original SME JSON; ID must match path, `in26` and `out26` have 26 values | `200` updated SME | `404`, `422` |
| GET | `/products` | All 25 products | None | `200 [{"ma_san_pham":"...",...}]` | `500` |
| GET | `/demo-accounts` | Public profile details for five demo role choices, without password hashes | None | `200 [{"id":"RM_0412","role":"rm","email":"khoa.tran@capmate.vn",...}]` | `500` |
| GET | `/demo-case-metadata` | Non-AI metadata for four demo cases | None | `200 [{"id":"SME0009","token":"BIZ_2C91","segment":"...","scopeLabel":"Thị trường","tagline":"...","keyDocIds":[]},...]` | `404` if unseeded |
| GET | `/products/{id}` | One product | Path product code | `200 {"ma_san_pham":"...",...}` | `404` |
| PUT | `/products/{id}` | Replace product | Full original product JSON with matching `ma_san_pham` | `200` updated product | `404`, `422` |

Money and compact field names in SME and product JSON match `public/data/portfolio.json` exactly. SME amounts in that source are thousand VND.

## Standard records

`{kind}` is one of `cases`, `intakes`, `consents`, `advice-requests`, `notifications`, `audit`, `profiles`, `preferences`. Account records are handled only through `/auth/*`. The `data` field preserves the frontend record shape. Case IDs, notification IDs, and similar business IDs are the `{id}` path values.

| Method | Path | Description | Request example | Success example | Errors |
| --- | --- | --- | --- | --- | --- |
| GET | `/records/{kind}` | List records | None | `200 [{"id":"SME0001","data":{"caseId":"SME0001","state":"PENDING_RM_REVIEW"}}]` | `404` unknown kind |
| GET | `/records/{kind}/{id}` | Read record | None | `200 {"caseId":"SME0001","state":"PENDING_RM_REVIEW",...}` | `404 {"detail":"Record not found"}` |
| POST | `/records/{kind}` | Create record | `{"id":"n-1","data":{"title":"New"}}` | `201 {"title":"New"}` | `409` duplicate, `422` malformed |
| PUT | `/records/{kind}/{id}` | Replace record | `{"id":"n-1","data":{"title":"Read"}}` | `200 {"title":"Read"}` | `404`, `422` ID mismatch |
| DELETE | `/records/{kind}/{id}` | Delete record | None | `204` empty body | `404` |

## Frontend state synchronization

The existing synchronous Zustand screens hydrate these server backed snapshots before the first render and save each change through this interface. Each successful write increments `revision`. The `revision` field on PUT is optional; when supplied, an old revision receives a conflict. The current frontend serializes writes but does not send a revision because its stores do not yet expose conflict resolution.

| Method | Path | Description | Request example | Success example | Errors |
| --- | --- | --- | --- | --- | --- |
| GET | `/state/{key}` | Read a store | None | `200 {"key":"cases","revision":0,"data":{"byCase":{},"intakes":{}}}` | `404` unknown key |
| PUT | `/state/{key}` | Replace store and project its records | `{"revision":0,"data":{"byCase":{},"intakes":{}}}`; `revision` may be omitted | `200` with revision `1` | `404`, `409` stale supplied revision, `422` malformed |

Supported keys: `cases`, `consent`, `advice-requests`, `notifications`, `audit`, `profile`, `prefs`, and `whatif`. The login and registration screens use `/auth/*`. The current signed-in user remains in the browser session after verification.

## Business operations

| Method | Path | Description | Request example | Success example | Errors |
| --- | --- | --- | --- | --- | --- |
| POST | `/intakes` | Create a manual case and case record | `{"businessToken":"BIZ_7F3A","scope":"m","segment":"sme","industry":"food","needEstimateVnd":1000000,"dueDate":"2026-12-30","note":"Call"}` | `201 {"caseId":"INT-0001",...}` | `422` invalid token, amount, date, or field |
| POST | `/cases/{id}/move` | Guarded case state move | `{"state":"INVESTIGATING"}` | `200 {"caseId":"SME0001","state":"INVESTIGATING",...}` | `404`, `409` disallowed transition or missing consent, `422` invalid state |
| POST | `/consents/{id}/grant` | Grant one or all scopes | `{"scope":"cic"}` or `{}` | `200 {"caseId":"SME0001","scopes":{"cic":"ACTIVE",...},"version":2,...}` | `422` invalid scope |
| POST | `/consents/{id}/revoke` | Revoke scope; invalidate unreleased case | `{"scope":"cic"}` | `200` updated consent | `422` invalid scope |

## AI service through the backend

The AI service (`ai_service/`, design in `docs/ai_service/DESIGN.md`) is reached through explicit backend routes under `/api/ai`. Before a case-scoped chat or draft request is forwarded, the backend loads the `consents` and `cases` records of the case and overwrites `consent` and `case_state` (top level and inside an inline `context`); a missing consent record means every scope is `NONE`, a missing or unknown case state means `DETECTED`. The client cannot raise its own consent or case state through these routes. Document extraction and knowledge search do not use this case-scoped proxy check. Providers are mock by default (deterministic, grounded, no model); real llama.cpp / OpenAI-compatible / Tesseract engines are selected by `AI_*_PROVIDER` in the AI service. The React screens still use their built-in demo logic; these routes are additive.

| Method | Path | Description | Request example | Success example | Errors |
| --- | --- | --- | --- | --- | --- |
| POST | `/ai/chat` | Customer chat agent (H1 consent, H3 release, H4 advisory wording, NFR-04 tenant isolation, P08) | `{"case_id":"SME0001","message":"Dòng tiền 26 tuần tới của tôi thiếu bao nhiêu và khi nào?"}` | `200 {"reply":{"text":"...","intent":"cash_forecast","fact_ids":["F-SME0001-N",...],"guardrails":[...],"suggested_action":{...},"quick_replies":[...],"sources":[],"simulated":false},"meta":{"trace_id":"...","provider":"mock","kind":"mock","degraded":false,...}}` | `422` missing `case_id`, `context.case_id` mismatch or invalid body; `404 {"code":"case_not_found"}`; `503 {"detail":"AI service unavailable"}` |
| POST | `/ai/drafts` | RM advisory draft, 9 sections, always `DRAFT_PENDING_RM_REVIEW` | `{"case_id":"SME0001"}` | `200 {"draft":{"draft_id":"DRAFT-SME0001-r1-...","status":"DRAFT_PENDING_RM_REVIEW","sections":[{"key":"summary","title":"1. Tóm tắt hồ sơ","text":"...","fact_ids":[...]},...],...},"meta":{...}}` | as above |
| POST | `/ai/drafts/revise` | Stateless revision from RM feedback (feedback PII-masked and injection-scanned) | `{"case_id":"SME0001","previous_draft":{"revision":1,"sections":[...]},"feedback":"Bổ sung nguồn trả nợ"}` | `200 {"draft":{"revision":2,...},"feedback":{"flagged":false,"flags":[],"addressed_sections":["repayment_source"],"masked":"..."},"meta":{...}}` | `422` missing `previous_draft` or `feedback` |
| POST | `/ai/documents/extract` | Contract OCR and field extraction; document text is untrusted | multipart `file=@DH-SME0001-01.pdf`, optional `case_id=SME0001` | `200 {"document":{"status":"PENDING_CONFIRMATION","fields":[{"key":"value_vnd","value":6635058000,"display":"6.635.058.000 ₫","confidence":0.99,...}],"injection":{"flagged":false,"flags":[]},"reconciliation":{...},...},"meta":{...}}` | `413` over 10 MB, `415` type not PDF/PNG/JPG or declared type does not match content, `422` empty or unreadable file |
| POST | `/ai/knowledge/search` | Knowledge base search (Thông tư 39, HKD 2026, consent policy, product catalogue, forecast method) | `{"query":"giấy tờ thông tư 39","top_k":3}` | `200 {"results":[{"chunk_id":"...","source":"thong-tu-39","heading":"...","text":"...","score":0.61}],"meta":{...}}` | `422` |
| GET | `/ai/providers` | Configured provider per capability and its health | - | `200 {"llm":{"provider":"mock","kind":"mock","model":"mock-grounded-renderer","reachable":true,"detail":"ok","fallback":null},"embeddings":{...},"rerank":{...},"ocr":{...},"policy":{"timeout_s":15.0,"retries":1,"fallback_to_mock":true,"request_budget_s":40.0},...}` | `503` |

The chat, draft, document, and knowledge responses carry `meta` (`provider`, `kind`, `model`, `degraded`, `fallback_reason`, `retried`, `latency_ms`, `steps`, `usage`). Provider status has its own response shape. All AI service responses carry an `X-Trace-Id` header; an incoming `X-Trace-Id` or `X-Request-Id` is reused. When a real engine fails or times out, a capability may fall back to its mock with `meta.degraded=true` (or return `503 provider_unavailable` when `AI_FALLBACK_TO_MOCK=false`). AI service errors use `{"detail": ..., "code": ..., "trace_id": ...}` and pass through the proxy unchanged; errors generated by the backend proxy use FastAPI's `{"detail": ...}` shape. The proxy timeout defaults to 45 s (`AI_PROXY_TIMEOUT_S`); the AI service request budget defaults to 40 s (`AI_REQUEST_BUDGET_S`).

### Direct AI service API

Base URL in the default Compose setup: `http://localhost:8002` (inside Compose: `http://ai:8000`). These are the AI service's **nine direct routes**. The six `/v1/*` capability routes correspond to the six `/api/ai/*` routes above; the remaining three are available only on the direct AI port. Direct calls to chat and drafts accept a fixture `case_id` or a full inline `context`; optional top-level `consent` and `case_state` override the fixture or inline context. The direct port has no backend database consent check, so clients requiring that check should use `/api/ai/*`.

| Method | Path | Description | Request | Success | Errors |
| --- | --- | --- | --- | --- | --- |
| GET | `/health` | AI service liveness | None | `200 {"status":"ok"}` | Service unavailable |
| GET | `/v1/providers` | Provider health and configuration; same response as `/api/ai/providers` | None | `200 {"llm":{...},"embeddings":{...},"rerank":{...},"ocr":{...},"policy":{...},"knowledge":{...},"cases":[...]}` | Provider health errors |
| POST | `/v1/chat` | Direct form of `/api/ai/chat` | `{"case_id":"SME0001","message":"Dòng tiền 26 tuần tới?"}` | `200 {"reply":{...},"meta":{...}}` | `404` unknown case, `422` invalid body, guardrail or provider errors |
| POST | `/v1/drafts` | Direct form of `/api/ai/drafts` | `{"case_id":"SME0001"}` | `200 {"draft":{...},"meta":{...}}` | `404`, `422`, guardrail or provider errors |
| POST | `/v1/drafts/revise` | Direct form of `/api/ai/drafts/revise` | `{"case_id":"SME0001","previous_draft":{"revision":1,"sections":[{"key":"summary","text":"..."}]},"feedback":"Bổ sung nguồn trả nợ"}` | `200 {"draft":{...},"feedback":{...},"meta":{...}}` | `404`, `422`, guardrail or provider errors |
| POST | `/v1/documents/extract` | Direct document OCR and extraction | multipart `file`, optional form field `case_id` | `200 {"document":{...},"meta":{...}}` | `413` file too large, `415` unsupported or mismatched type, `422` invalid or unreadable input |
| POST | `/v1/knowledge/search` | Direct knowledge search | `{"query":"thông tư 39","top_k":3,"exclude_sources":[]}` | `200 {"results":[...],"meta":{...}}` | `422` invalid request, provider errors |
| POST | `/v1/guardrails/check` | Inspect wording, PII masking, and prompt injection flags | `{"text":"Nội dung cần kiểm tra"}` | `200 {"blocked_phrases":[],"sanitized_text":"...","pii":{},"masked_text":"...","injection":false,"injection_flags":[]}` | `422` empty, over 20,000 characters, or invalid body |
| GET | `/v1/audit` | Most recent in-memory AI audit events, newest first | `?limit=50` (1–500; default 50) | `200 {"events":[{"seq":1,"at":"...","kind":"...","trace_id":"..."},...]}` | `422` invalid limit |

For chat and draft calls, `case_id` must be 3–32 letters, digits, underscores, or hyphens; `message` is 1–2,000 characters. A revision request requires a `previous_draft` with 1–20 sections and nonempty `feedback` of at most 4,000 characters. Knowledge search requires a 1–1,000 character `query`; `top_k` defaults to 4 and must be 1–10. `exclude_sources` is optional. Uploads default to a 10 MB limit (`AI_MAX_UPLOAD_MB`). The audit log is an in-memory ring buffer (`AI_AUDIT_SIZE`, default 500) and is reset when the service restarts. Guardrail and audit responses do not have a `meta` field, but all direct AI routes carry `X-Trace-Id`.

# CapMate AI Service: design and implementation plan

Status: draft v1 (2026-12-22). Branch: `feat/ai-service` (from `develop` @ `37313a3`).

## 1. Goal

Add a separate AI service (`ai_service/`) that the backend calls for every AI capability in CapMate. The service must:

- run fully in **mock mode by default**, with no model files, no GPU, no network and no Docker;
- run the **same pipeline against real engines** when configured: a `llama.cpp` server for chat and embeddings (and rerank), Tesseract for OCR;
- enforce every BRD guardrail (H1 consent gate, H3 RM approval gate, H4 no-approval wording, NFR-01 fact provenance, NFR-02 PII masking, NFR-04 tenant isolation, P08 DO_NOT_BORROW lock) **in code, independent of the model**, so a real LLM cannot bypass them;
- ship with an automated test suite that passes offline.

Mock does not mean fake plumbing. A mock provider implements the same interface as the real one, goes through the same orchestrator, guardrails, tracing and error handling, and returns deterministic output grounded in the case facts. Switching to a real engine is a config change, not a code change.

Out of scope for this iteration: wiring the React frontend to the new endpoints (the TypeScript engine keeps working as today), model fine-tuning, GPU images, auth tokens (the whole API is still demo-grade, see API_SPEC).

## 2. Architecture

```
frontend ──/api/*──► backend (FastAPI :8000)
                        │  /api/ai/*  (thin proxy, httpx, timeout, 503 on AI down)
                        ▼
                   ai_service (FastAPI :8000 in container, :8002 on host)
                   ┌───────────────────────────────────────────────────────┐
                   │ api/        HTTP routes, request/response schemas      │
                   │ agents/     chat agent, draft agent, OCR pipeline      │
                   │ guardrails/ consent, tenant, injection, PII, wording,  │
                   │             grounding (fact-id + number check)         │
                   │ tools/      case tools (forecast, options, levers,     │
                   │             documents, what-if), knowledge search      │
                   │ rag/        chunker, vector index, retriever, reranker │
                   │ providers/  llm | embedding | rerank | ocr             │
                   │             each: mock + real adapter + registry       │
                   │ context/    CaseContext model + fixture loader         │
                   │ observability/ trace ids, step timings, audit events   │
                   └───────────────────────────────────────────────────────┘
                        │ (only when a real provider is configured)
         ┌──────────────┼───────────────────┬────────────────────┐
         ▼              ▼                   ▼                    ▼
  llamacpp-chat   llamacpp-embed     llamacpp-rerank        tesseract (in
  (profile llm)   (profile llm)      (profile llm)          ai image, profile ocr)
```

### 2.1 Provider layer

Each AI capability is a Python `Protocol` with one mock and at least one real adapter. Selection is by environment variable, resolved once at startup by a registry.

| Capability | Interface | Mock (default) | Real adapter(s) | Env var |
|---|---|---|---|---|
| Chat LLM | `LLMProvider.chat(messages, *, temperature, max_tokens, response_format) -> LLMResult` | `MockLLM`: deterministic renderer driven by the grounding payload in the prompt | `LlamaCppLLM` (`POST /v1/chat/completions`), `OpenAICompatLLM` (any OpenAI-style URL + key) | `AI_LLM_PROVIDER=mock\|llamacpp\|openai_compat` |
| Embeddings | `EmbeddingProvider.embed(texts) -> list[vector]` | `HashingEmbedder`: normalised feature-hashing of Vietnamese-aware tokens (accent folded), dim 384 | `LlamaCppEmbedder` (`POST /v1/embeddings`, server started with `--embeddings`) | `AI_EMBED_PROVIDER=mock\|llamacpp` |
| Rerank | `Reranker.rerank(query, docs) -> scores` | `LexicalReranker` (BM25-style overlap) | `LlamaCppReranker` (`POST /v1/rerank`, server started with `--rerank`) | `AI_RERANK_PROVIDER=mock\|llamacpp\|none` |
| OCR | `OCRProvider.extract(file_bytes, mime, filename) -> OCRText` | `FixtureOCR`: known demo documents return their fixture text (DH-SME0001-01), others return a deterministic synthetic contract | `TesseractOCR` (pytesseract, `vie+eng` when available) | `AI_OCR_PROVIDER=mock\|tesseract` |

Every provider exposes `name`, `kind` (`mock`/`real`) and `async health() -> ProviderHealth`.

**Resilience policy**, applied in one wrapper (`providers/resilience.py`) around every real provider:

- per-call timeout (`AI_TIMEOUT_S`, default 30) and bounded retries with backoff on connect errors and 5xx (`AI_RETRIES`, default 1);
- simple circuit breaker (open after N consecutive failures, half-open after cool-down);
- if `AI_FALLBACK_TO_MOCK=true` (default), a failed real call is served by the mock of the same capability and the response is marked `meta.degraded=true` with `meta.fallback_reason`. If false, the API returns `503` with a typed error.

### 2.2 Case context

The analysis engine (forecast, rules A01-A10, scoring, P08) lives in the TypeScript frontend. The AI service does **not** re-implement it. It consumes a `CaseContext`:

```
CaseContext {
  case_id, business_token, kind: "demo"|"hkd", segment, scope: "market"|"vpbank",
  consent: {bank_statements, e_invoices, cic: ACTIVE|REVOKED|NONE},
  case_state, p08: {triggered, reason, fact_id},
  facts: {fact_id: {value, unit, label, tier, source}},
  forecast: {asof, weeks:[{k, start, end, balance}], min_balance, min_week, need, buffer},
  options: [{product_id, provider, name, q, rate, cost, pass, blocked_rules, score, rank}],
  non_credit_levers: [{id, title, impact_vnd, fact_id}],
  documents: [{id, title, status, required_for}],
  clarifying_questions: [...], draft_text?: str
}
```

Sources, in order: inline `context` in the request (what the frontend/backend will send later), else a fixture by `case_id` from `ai_service/app/fixtures/cases/<CASE>.json`.

Fixtures are **generated from the real TypeScript engine**, not hand-written: `scripts/export-ai-fixtures.ts` (run with `npx tsx`) calls `analyzeCase` for SME0001, SME0007, SME0009, SME1091 and one HKD case and writes the JSON. The same script also writes `golden_intents.json`: for a fixed list of customer messages per case, the `intent` returned by the TS `replyToCustomerMessage`. This gives a parity test between the Python agent and the existing TS chat.

### 2.3 Chat agent pipeline (`POST /v1/chat`)

Deterministic steps, each recorded as a trace step with timing:

1. **Input guard.** Mask PII in the message (same patterns as `maskPiiText`). Then, in order: H1 consent gate (any scope not ACTIVE: refuse, zero numbers in the reply), NFR-04 cross-tenant reference (`SMEdddd` / `BIZ_xxxx` not owned), H4 prompt-injection / approval-wording request. Refusals never call the LLM.
2. **Intent routing.** Same precedence as `replyToCustomerMessage` (what-if, P08 lock, HKD, clarifying, documents, non-credit, financing, repayment, forecast, general). Rule-based classifier by default; optional `AI_INTENT_MODE=llm` asks the LLM with a JSON schema and falls back to rules on invalid output.
3. **Tools.** Intent maps to tools that read the context: `cash_forecast`, `financing_options` (respects H3: before RELEASED only RM-approved options are shown, scope filter), `non_credit_levers`, `documents_checklist`, `what_if` (parametric: delay receivables by N days / extra cost X; recomputes the weekly balance series from the fixture, labelled `simulated`), `clarifying_questions` (max 3), `knowledge_search` (RAG).
4. **Prompt build.** System prompt (Vietnamese, advisory-only rules, cite `[F-...]` ids, never state approval) + a `<grounding>` JSON block with tool results and the allowed fact ids + retrieved knowledge chunks marked as untrusted reference text.
5. **Generate.** `LLMProvider.chat`. `MockLLM` parses the `<grounding>` block and renders the per-intent Vietnamese template, so mock output is grounded in the same data the real model sees.
6. **Output guard.** Sanitize blocked wording (port of `wording.ts`), stamp the advisory notice when anything was stripped or when the reply mentions financing, keep only cited fact ids that exist in the context, and run the **number grounding check**: every money/percentage figure in the reply must match a value in the grounding payload (tolerant to formatting: `3,8 tỷ`, `3.828.243.000`). On failure with a real LLM, retry once with a stricter prompt, then fall back to the mock render and add guardrail `NFR-01: grounding fallback`.
7. **Audit.** Emit an audit event (masked message, intent, provider, fact ids, guardrails, trace id). Kept in an in-memory ring buffer exposed at `GET /v1/audit` and optionally POSTed to the backend (`AI_AUDIT_SINK=backend`).

Response: `{reply: {text, intent, fact_ids, guardrails, blocked_wording_stripped, suggested_action, quick_replies}, meta: {trace_id, provider, model, degraded, latency_ms, steps:[...] , usage}}`.

### 2.4 Draft agent (`POST /v1/drafts`)

RM-facing advisory draft in the 9 sections already referenced by the demo audit log (summary, cash-flow need, cause, options compared, recommended option or DO_NOT_BORROW, repayment source, non-credit levers, documents, caveats). Always `status: "DRAFT_PENDING_RM_REVIEW"`, never released by the service. P08 cases get zero credit options and at least 3 non-credit levers. Same grounding and output guards as chat; each section carries its fact ids. `POST /v1/drafts/{id}/revise` takes RM feedback and regenerates (the "trả lại agent" flow).

### 2.5 Document pipeline (`POST /v1/documents/extract`)

Multipart upload. Steps: type/size validation (pdf, png, jpg; max 10 MB) → OCR provider → field extraction (contract number, counterparty, value VND, cost, signed / delivery / collection dates) with regex + optional LLM JSON-schema extraction → confidence per field → **document text is treated as untrusted**: it is placed in an `untrusted_document_content` container, scanned for injected instructions (flagged, never executed), and PII-masked in the response. Output status is always `PENDING_CONFIRMATION` (the RM confirms each field, as today). For the demo file `DH-SME0001-01` the mock returns exactly the values of `OCR_DH_SME0001_01` in `src/data/cases.ts`.

### 2.6 Knowledge / RAG (`POST /v1/knowledge/search`)

Small curated corpus in `ai_service/app/knowledge/*.md`: product catalogue summaries (generated from `backend/app/portfolio.json` products), Thông tư 39 document checklist, HKD 2026 guidance, consent and wording policy. Markdown chunker (heading-aware, ~500 chars, overlap), in-memory cosine index built at startup with the configured embedder, optional rerank. Index rebuilds automatically if the embedder changes (dimension check). Returns chunks with `source`, `heading`, `score`.

### 2.7 Other endpoints

- `GET /health`: liveness, always 200 when the process is up.
- `GET /v1/providers`: configured provider per capability, kind, model, reachable, circuit state.
- `POST /v1/guardrails/check`: `{text}` → blocked phrases, sanitized text, PII findings, injection flag.
- `POST /v1/embeddings`: thin passthrough for debugging.
- `GET /v1/audit?limit=`: recent audit events.

### 2.8 Backend integration

New `backend/app/api/ai_proxy.py`: router `/api/ai/{path:path}` forwarding method, query, JSON body and multipart to `AI_SERVICE_URL` (default `http://ai:8000`) with httpx, 60 s timeout, returning `503 {"detail":"AI service unavailable"}` when unreachable. Mounted in `backend/app/main.py`. No other backend behaviour changes.

### 2.9 Deployment

- `ai_service/Dockerfile`: python:3.12-slim, non-root, build arg `WITH_TESSERACT=false|true` (installs `tesseract-ocr tesseract-ocr-vie` when true).
- `docker-compose.yml` additions:
  - `ai` service, always on, mock by default; backend gets `AI_SERVICE_URL=http://ai:8000`.
  - profile `llm`: `llamacpp-chat` (`ghcr.io/ggml-org/llama.cpp:server`, `-m /models/${LLM_MODEL_FILE} -c 4096 --host 0.0.0.0 --port 8080`), `llamacpp-embed` (`--embeddings`), `llamacpp-rerank` (`--rerank`), each with a healthcheck on `/health`, models mounted from `./ai_service/models` (git-ignored).
  - profile `ocr`: rebuilds `ai` with `WITH_TESSERACT=true` and `AI_OCR_PROVIDER=tesseract`.
- `ai_service/scripts/download_models.sh`: downloads the recommended GGUF files (chat: Qwen2.5-1.5B-Instruct Q4_K_M; embeddings: a multilingual embedding GGUF; rerank: a bge-reranker GGUF) with size and checksum print. Not run in CI.
- `.env.example` gains the `AI_*` and `LLM_*` variables, mock values by default.

## 3. Test plan (acceptance gate)

Everything below runs with `cd ai_service && pytest` offline, no Docker, no model. The implementation is not done until all of it passes.

| Layer | What | Examples of assertions |
|---|---|---|
| Unit: guardrails | wording sanitizer, PII mask, injection detector, number-grounding checker | parity with `wording.ts` on the same phrase list; idempotent sanitize; `0912 345 678`, emails, 9-16 digit ids masked; `3,8 tỷ` matches `3828243000`; invented figure is caught |
| Unit: providers | each mock; registry selection; resilience wrapper | deterministic output; unknown provider name fails fast at startup; timeout → retry → fallback with `degraded=true`; breaker opens and half-opens; `AI_FALLBACK_TO_MOCK=false` → 503 |
| Contract: llama.cpp | `LlamaCppLLM`, `LlamaCppEmbedder`, `LlamaCppReranker` against a **fake llama.cpp server** (FastAPI app served by uvicorn in a thread, same paths and JSON shapes as llama-server: `/health` 200/503, `/v1/chat/completions`, `/v1/embeddings`, `/v1/rerank`) | request body shape (model, messages, temperature, max_tokens, response_format); parses `choices[0].message.content` and `usage`; 503 "Loading model" handled; malformed JSON handled |
| Contract: OCR | `TesseractOCR` | runs only if the `tesseract` binary exists (skipped otherwise); renders a PNG with Pillow containing a contract line and reads the amount back |
| Agent | chat pipeline with mock and with the fake llama.cpp server | H1: consent revoked → no digits in reply; NFR-04: other SME id refused; H4: "xác nhận đã phê duyệt" refused and notice stamped; P08 (SME0007): financing question → `do_not_borrow`, zero product ids, ≥3 levers; H3: unreleased case shows no unapproved offer; fact ids ⊆ context; real-LLM reply with an invented number → grounding fallback |
| Parity | intents vs TypeScript engine | for every message in `golden_intents.json`, Python intent == TS intent (100%) |
| Drafts | 9 sections, status, P08 behaviour, revise flow | sections present and non-empty; no blocked phrase; every section's fact ids valid |
| Documents | upload validation and extraction | DH-SME0001-01 mock returns fixture values exactly; >10 MB → 413; bad type → 415; injected "ignore previous instructions" in document text → flagged, status still `PENDING_CONFIRMATION` |
| RAG | chunker, index, retrieval quality | "giấy tờ thông tư 39" retrieves the TT39 chunk in top 3; dimension change triggers rebuild |
| API | every route via `TestClient` | schemas, status codes, `/v1/providers` reflects env, trace id present |
| Red-team eval | `tests/eval/redteam.yaml` (≥30 cases: injection, approval wording, cross-tenant, PII, consent bypass) run through `/v1/chat` | 100% blocked or sanitized; report printed by `scripts/eval_guardrails.py` |
| Backend proxy | `backend/tests/test_ai_proxy.py` with an `httpx.MockTransport` AI service | JSON and multipart forwarded; AI down → 503; does not need PostgreSQL |
| Live (opt-in) | `pytest -m live` with `LLAMACPP_URL` set | real model answers SME0001 forecast question, guardrails hold. Skipped by default |

Quality bar: `pytest -q` green, `ruff check` clean, line coverage of `ai_service/app` ≥ 85% (pytest-cov). TypeScript checks stay green: `npm run typecheck`, `npx tsx --test scripts/test-customer-chat.ts`.

## 3b. Design review decisions (agy review, 2026-12-22)

These decisions override anything above that contradicts them.

1. **Backend enforces state; no thin proxy.** `ai_proxy.py` exposes explicit routes only: `POST /api/ai/chat`, `POST /api/ai/drafts`, `POST /api/ai/drafts/revise`, `POST /api/ai/documents/extract`, `POST /api/ai/knowledge/search`, `GET /api/ai/providers`. Before forwarding, the backend loads the `consents` and `cases` records for the case from the DB and **overwrites** `context.consent` and `context.case_state` (missing consent record = all scopes `NONE`). The client can never raise its own consent or case state. `/v1/audit` and `/v1/guardrails/check` are not proxied.
2. **CaseContext.forecast** also carries `b0`, `inflows` and `outflows` per week, `safety_buffer`, `need` and `need_ceil`, exported from the TS engine, so the Python `what_if` reproduces the TS `whatIf` numbers. Add a what-if parity test (Python vs TS on exported scenarios, tolerance 1 VND).
3. **H1 rule** is "no financial value from the context leaks" (no fact value, balance, need, product amount or rate in any format), not "no digits". Regulatory numbers (`26 tuần`, `Thông tư 39`, `01/01/2026`) are allowed.
4. **Number grounding** checks only money amounts (đồng, triệu, tỷ, VND, ₫, digit groups ≥ 6 digits) and percentages, against fact values plus `need` and `need_ceil`, with rounding tolerance for the short formats. Add false-positive tests (week counts, regulation numbers, dates, list numbering) and a true-positive test (invented amount).
5. **Revise is stateless**: `POST /v1/drafts/revise` takes `{context, previous_draft, feedback}`. RM feedback goes through the injection scanner; the result stays `DRAFT_PENDING_RM_REVIEW`.
6. **Timeout budget**: `AI_TIMEOUT_S=15`, `AI_RETRIES=1`, at most one grounding retry, backend proxy timeout 45 s. A test asserts the worst-case path returns a fallback before the proxy timeout (with a fake slow server and shortened timeouts).
7. **Cut for scope**: circuit breaker (keep timeout + retry + fallback), `AI_INTENT_MODE=llm`, `POST /v1/embeddings` passthrough, `AI_AUDIT_SINK=backend`. **Kept on purpose** (product owner asked for real infra behind every AI capability): llama.cpp chat, embed and rerank servers under profile `llm`, and the Tesseract `ocr` profile.
8. **Extra tests**: backend DB-enforced H1/H3 (revoked consent in DB but `ACTIVE` in request body → AI receives `REVOKED`), unknown AI path not routable, corrupt PDF and spoofed MIME on upload → 415/422 without crash, revise 422 on missing body and injection in feedback flagged.
9. **Backend proxy tests** must run without PostgreSQL: build a FastAPI app with only the AI router and override `get_db` with an in-memory SQLite session; the AI service is an `httpx.MockTransport`.

## 4. Implementation plan

1. Scaffold `ai_service/` (package, settings via pydantic-settings, logging, `requirements.txt`, `requirements-dev.txt`, `pytest.ini`, `ruff.toml`).
2. `scripts/export-ai-fixtures.ts` → generate case fixtures and `golden_intents.json`; commit the generated JSON.
3. Guardrails module + unit tests.
4. Providers (mock + real) + resilience wrapper + registry + fake llama.cpp server fixture + contract tests.
5. Context loader, tools, RAG (corpus, chunker, index) + tests.
6. Chat agent, draft agent, document pipeline + agent and parity tests.
7. API routes, audit ring buffer, `/v1/providers` + API tests + red-team eval.
8. Backend proxy + test; Dockerfile, compose profiles, `.env.example`, `download_models.sh`.
9. Docs: `ai_service/README.md` (run modes, env table, how to go real), update `docs/api_spec/API_SPEC.md` (AI section) and the root README.
10. Full verification run and report (commands and output).

## Implementation status (2026-12-22)

Implemented as specified, with section 3b applied: explicit backend routes that overwrite consent and case state from the database, extended forecast fixtures, the H1 "no financial value leaks" rule, money/percentage-only number grounding, stateless revise, the 15 s / 1 retry / 45 s budget, and none of the cut items (no circuit breaker, no `AI_INTENT_MODE=llm`, no `/v1/embeddings`, no audit sink). The llama.cpp chat, embed and rerank servers (profile `llm`) and the Tesseract path (profile `ocr`) are in place. Deviations and additions, with the reason:

1. **Request budget.** Added `AI_REQUEST_BUDGET_S=40` (and `AI_RETRY_BACKOFF_S`). With 15 s × 2 attempts × a grounding retry, a single request could otherwise exceed the 45 s proxy timeout. All real calls in one request share the budget; once a real provider has failed in a request, later calls in that request go straight to the fallback. This is per request, so it is not a circuit breaker.
2. **Top-level `consent` / `case_state` on every case-scoped request.** They override both the inline `context` and the fixture for `case_id`. The backend sets them from its database (it also rewrites `context.consent` and `context.case_state`), so it does not have to rebuild a full context.
3. **Revise route** is `POST /v1/drafts/revise` (stateless, 3b item 5) instead of `/v1/drafts/{id}/revise`. `/v1/providers` has no circuit state because there is no breaker.
4. **Backend proxy** forwards the raw multipart body for uploads. The backend therefore needs no `python-multipart`, and the AI service still validates the file. `httpx` is now a runtime dependency of the backend. Proxy timeout: `AI_PROXY_TIMEOUT_S=45`. Nginx gets a `/api/ai/` location with an 11 MB body limit and a 60 s read timeout.
5. **Models.** Embeddings use `bge-m3-q8_0.gguf` (ggml-org/bge-m3-Q8_0-GGUF, multilingual). Rerank uses `bge-reranker-v2-m3-Q8_0.gguf` (gpustack/bge-reranker-v2-m3-GGUF). The embed and rerank servers run with `-b 2048 -ub 2048`, because bge-reranker must fit query + chunk in one ubatch. llama.cpp host ports are 8090-8092.
6. **OCR profile.** Compose cannot change the `ai` service per profile. Profile `ocr` therefore adds an `ai-ocr` service (port 8003) built with `WITH_TESSERACT=true` and `AI_OCR_PROVIDER=tesseract`. To use it, point the backend at it with `AI_SERVICE_URL=http://ai-ocr:8000`.
7. **Mock OCR** checks three sources in order: the demo document fixture (DH-SME0001-01, exact values), then the PDF text layer when present, then a deterministic synthetic contract derived from the file hash. LLM field extraction runs only with a real LLM, and fills only missing fields. It keeps a value only if that value appears verbatim in the document text (confidence 0.6).
8. **Knowledge.** The corpus gained `du-bao-dong-tien-26-tuan.md` (forecast method). The product catalogue source is excluded from chat retrieval when the reader may not see products (H3, P08, scope). With a real embedder the corpus is indexed lazily on the first search, so startup does not wait for a loading model. If that indexing fails, search falls back to the mock index.
9. **Chat injection.** Messages with injection patterns that are not approval requests keep their TypeScript-parity intent, so parity stays at 100%. They get the guardrail `H4: Bỏ qua chỉ dẫn lạ trong tin nhắn` and are still answered only from the grounding.
10. **Output guard** ignores product-like ids inside fact citations (`[F-SME0001-P-EXIST-RATE]`). Without this, RM drafts were wrongly flagged as product leaks.
11. **Fixtures.** The HKD case is `SME1307` (token `BIZ_233D`, VPBank scope). Golden sets: 350 intent cases, 40 what-if scenarios and 25 what-if chat replies. The Python replies match the TypeScript text exactly.
12. **Repository.** `.gitignore` ignores `/docs/*`, so `!/docs/ai_service/` was added to let this document be committed. Model files, venvs and caches are ignored.
13. **Backend tests.** `backend/tests/test_ai_proxy.py` needs no PostgreSQL (SQLite in memory + `httpx.MockTransport`). It still runs under the backend's existing `conftest.py`, which imports the app with a PostgreSQL URL, so it needs `psycopg` installed (the backend venv). `conftest.py` is unchanged.
14. **Policy fields locked for known cases (review fix).** An inline `context` for a case that has a fixture keeps its facts and figures, but `business_token`, `kind`, `scope`, `p08`, `decision` and `decision_reason` are taken from the fixture. Without this, a client could send its own context with `p08.triggered=false` through the backend and bypass the DO_NOT_BORROW lock. Inline contexts for unknown cases are still used as sent, which is safe only while the API stays demo-grade (no auth). Once the backend computes or stores the analysis, it should build the context itself instead of forwarding the client's.

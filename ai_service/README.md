# CapMate AI service

FastAPI service behind every AI capability of CapMate: customer chat agent, RM advisory drafts, contract
document extraction (OCR) and a small knowledge base (RAG). Design: `docs/ai_service/DESIGN.md`.

Every capability has a **mock** provider (the default: deterministic, grounded, no model, no network) and a
**real** provider (llama.cpp servers, any OpenAI-compatible endpoint, Tesseract). Switching is configuration
only. Real calls are wrapped in timeout + retry + fallback-to-mock by default, so a missing or slow model
degrades the answer (`meta.degraded=true`) when `AI_FALLBACK_TO_MOCK=true`.

```
client ─▶ backend /api/ai/* (consent + case state from DB) ─▶ ai :8000
                                                              ├─ chat agent:  input guard ▶ intent ▶ tools ▶ RAG ▶ LLM ▶ output guard ▶ audit
                                                              ├─ draft agent: 9 sections, DRAFT_PENDING_RM_REVIEW, stateless revise
                                                              ├─ documents:   validate ▶ OCR ▶ fields ▶ untrusted guard ▶ PENDING_CONFIRMATION
                                                              └─ knowledge:   chunker ▶ embeddings ▶ cosine index ▶ rerank
                     llamacpp-chat / llamacpp-embed / llamacpp-rerank (profile llm), tesseract (profile ocr)
```

## Layout

| Path | What |
|---|---|
| `app/main.py` | app factory, trace-id middleware, error format `{detail, code, trace_id}` |
| `app/api/` | routes and request/response schemas |
| `app/providers/` | protocols, mocks, llama.cpp / OpenAI-compatible / Tesseract adapters, resilience wrapper, registry |
| `app/guardrails/` | wording (H4), PII (NFR-02), injection, consent / tenant (H1, NFR-04), number grounding (NFR-01), output guard |
| `app/agents/` | chat (intent routing ported 1:1 from `customerChat.ts`), drafts, documents, prompts, guarded generation |
| `app/tools/` | case tools (forecast, options with H3 / P08 / scope rules, levers, what-if, ...) |
| `app/rag/`, `app/knowledge/` | heading-aware chunker, vector index, retriever; curated Vietnamese corpus |
| `app/context/`, `app/fixtures/` | `CaseContext` model and the cases exported from the TypeScript engine |
| `scripts/eval_guardrails.py` | red-team evaluation report (`tests/eval/redteam.yaml`) |
| `scripts/download_models.sh` | downloads the GGUF models for the `llm` profile (never run by tests) |
| `tests/` | unit, contract (fake llama-server, Tesseract), agent, parity, API, eval, live (opt-in) |

## Run

### Local (mock, default)

```bash
cd ai_service
python3.12 -m venv .venv
.venv/bin/pip install -r requirements-dev.txt
.venv/bin/uvicorn app.main:app --port 8002
curl localhost:8002/v1/providers
curl -s localhost:8002/v1/chat -H 'content-type: application/json' \
  -d '{"case_id":"SME0001","message":"Dòng tiền 26 tuần tới của tôi thiếu bao nhiêu và khi nào?"}'
```

### Docker compose

```bash
docker compose up -d                      # db, backend, frontend, ai (mock); backend uses AI_SERVICE_URL=http://ai:8000
curl localhost:8002/health                # AI service on ${AI_PORT:-8002}
curl localhost:8001/api/ai/providers      # through the backend proxy
```

### Real engines (llama.cpp)

```bash
ai_service/scripts/download_models.sh     # ~2.5 GB into ai_service/models (git-ignored)
AI_LLM_PROVIDER=llamacpp AI_EMBED_PROVIDER=llamacpp AI_RERANK_PROVIDER=llamacpp \
  docker compose --profile llm up -d
curl localhost:8002/v1/providers          # kind=real, reachable=true once the models are loaded
```

| Server | Default model file | Flags | Host port |
|---|---|---|---|
| `llamacpp-chat` | `qwen2.5-1.5b-instruct-q4_k_m.gguf` (Qwen/Qwen2.5-1.5B-Instruct-GGUF) | `-c 4096` | 8090 |
| `llamacpp-embed` | `bge-m3-q8_0.gguf` (ggml-org/bge-m3-Q8_0-GGUF) | `--embeddings` | 8091 |
| `llamacpp-rerank` | `bge-reranker-v2-m3-Q8_0.gguf` (gpustack/bge-reranker-v2-m3-GGUF) | `--rerank` | 8092 |

Other models: drop the GGUF into `ai_service/models/` and set `LLM_MODEL_FILE` / `EMBED_MODEL_FILE` /
`RERANK_MODEL_FILE`. Each capability can be switched alone (for example only `AI_LLM_PROVIDER=llamacpp`).
While a server is still loading (`503 Loading model`) requests are answered by the mock with `degraded=true`.

Hosted or local OpenAI-compatible chat endpoint instead of llama.cpp:
`AI_LLM_PROVIDER=openai_compat OPENAI_COMPAT_URL=https://host/v1 OPENAI_COMPAT_MODEL=... OPENAI_COMPAT_API_KEY=...`.

Locally without Docker, run `llama-server` yourself and point the URLs at it, e.g.
`AI_LLM_PROVIDER=llamacpp LLAMACPP_CHAT_URL=http://localhost:8080 .venv/bin/uvicorn app.main:app --port 8002`.

### OCR (Tesseract)

```bash
AI_SERVICE_URL=http://ai-ocr:8000 docker compose --profile ocr up -d --build   # ai-ocr on :8003, image with tesseract vie+eng
```

Locally: install `tesseract` (+ `vie` traineddata if available) and set `AI_OCR_PROVIDER=tesseract`. Missing
languages fall back to the installed ones (`vie+eng` → `eng`). PDFs with a text layer are read directly;
scanned pages are rendered and OCR-ed.

## Environment

| Variable | Default | Meaning |
|---|---|---|
| `AI_LLM_PROVIDER` | `mock` | `mock` \| `llamacpp` \| `openai_compat` |
| `AI_EMBED_PROVIDER` | `mock` | `mock` (hashing, dim 384) \| `llamacpp` |
| `AI_RERANK_PROVIDER` | `mock` | `mock` (BM25) \| `llamacpp` \| `none` |
| `AI_OCR_PROVIDER` | `mock` | `mock` (fixtures, PDF text layer, synthetic) \| `tesseract` |
| `AI_TIMEOUT_S` | `15` | timeout of one real provider call |
| `AI_RETRIES` | `1` | retries on connect errors, timeouts, 5xx, 429 |
| `AI_RETRY_BACKOFF_S` | `0.25` | base backoff between retries (doubles) |
| `AI_FALLBACK_TO_MOCK` | `true` | serve the mock when a real call fails; `false` → `503 provider_unavailable` |
| `AI_REQUEST_BUDGET_S` | `40` | wall-clock budget of one request across all real calls (below the 45 s backend proxy timeout) |
| `LLAMACPP_CHAT_URL` / `LLAMACPP_EMBED_URL` / `LLAMACPP_RERANK_URL` | `http://llamacpp-{chat,embed,rerank}:8080` | llama.cpp servers |
| `LLM_MODEL` / `EMBED_MODEL` / `RERANK_MODEL` | `qwen2.5-1.5b-instruct-q4_k_m` / `bge-m3-q8_0` / `bge-reranker-v2-m3-q8_0` | model names sent in requests and reported by `/v1/providers` |
| `OPENAI_COMPAT_URL` / `OPENAI_COMPAT_API_KEY` / `OPENAI_COMPAT_MODEL` | empty | OpenAI-compatible chat endpoint |
| `AI_LLM_TEMPERATURE` / `AI_LLM_MAX_TOKENS` | `0.2` / `700` | generation (drafts use at least 1500 tokens) |
| `AI_EMBED_DIM` | `384` | dimension of the mock hashing embedder |
| `TESSERACT_LANG` / `TESSERACT_CMD` | `vie+eng` / auto | Tesseract languages and binary |
| `AI_MAX_UPLOAD_MB` | `10` | upload limit (`413` above) |
| `AI_AUDIT_SIZE` | `500` | in-memory audit ring buffer (`GET /v1/audit`) |
| `AI_LOG_LEVEL` | `INFO` | log level; one JSON log line per request with its trace id |

An unknown provider name stops the service at startup with the list of valid values.

## API

| Route | Purpose |
|---|---|
| `GET /health` | liveness |
| `GET /v1/providers` | provider, kind, model, reachability and fallback per capability; policy; corpus; fixture cases |
| `POST /v1/chat` | `{case_id \| context, message, consent?, case_state?}` → `{reply, meta}` |
| `POST /v1/drafts` | `{case_id \| context}` → 9-section advisory draft, `DRAFT_PENDING_RM_REVIEW` |
| `POST /v1/drafts/revise` | `{case_id \| context, previous_draft, feedback}` → next revision (feedback injection-scanned) |
| `POST /v1/documents/extract` | multipart `file` (+ `case_id`) → fields, confidence, `PENDING_CONFIRMATION` |
| `POST /v1/knowledge/search` | `{query, top_k, exclude_sources}` → chunks with source, heading, score |
| `POST /v1/guardrails/check` | `{text}` → blocked phrases, sanitized text, PII, injection flags |
| `GET /v1/audit?limit=` | recent audit events (masked text only) |

`consent` and `case_state` at the top level override the inline context and the fixture; for case-scoped chat
and draft calls, the backend proxy sets them from its database. Direct calls to the AI port do not receive
that database check. Chat, draft, document and knowledge responses carry `meta` (provider, kind, model,
degraded, fallback_reason, retried, latency, steps, usage). Provider status, health, guardrail check and audit
have their own response shapes. All AI service responses carry `X-Trace-Id` (an incoming `X-Trace-Id` or
`X-Request-Id` is reused). Full contract: [API specification](../docs/api_spec/API_SPEC.md#ai-service-through-the-backend).

## Tests

```bash
cd ai_service
.venv/bin/pytest -q --cov=app            # everything offline: no Docker, no model, no network
.venv/bin/ruff check . && .venv/bin/ruff format --check .
.venv/bin/python scripts/eval_guardrails.py                 # red-team report (in-process, mock)
.venv/bin/python scripts/eval_guardrails.py --url http://localhost:8002
LLAMACPP_URL=http://localhost:8090 .venv/bin/pytest -m live # opt-in, against a real llama-server
```

Real adapters are tested against `tests/fake_llamacpp.py`, a fake `llama-server` with the same paths and JSON
shapes (also runnable alone: `.venv/bin/python -m tests.fake_llamacpp --port 8090`). The Tesseract contract
tests run when the `tesseract` binary is installed. Fixtures come from the TypeScript engine:
`npx tsx scripts/export-ai-fixtures.ts` (from the repository root) regenerates `app/fixtures/` and
`app/knowledge/san-pham.md`; the parity tests then check intents (100%) and what-if numbers (±1 VND).

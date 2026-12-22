# CapMate AI service: current design

This document describes the implementation in `ai_service/`, `backend/app/api/ai_proxy.py`, and `docker-compose.yml`. For request and response fields, see the [API specification](../api_spec/API_SPEC.md#ai-service-through-the-backend). The [AI service README](../../ai_service/README.md) contains run commands and environment settings.

## System boundary

```text
React UI -- /api/auth, /api/portfolio, /api/state --> FastAPI backend --> PostgreSQL
API client -- /api/ai/* ---------------------------> FastAPI backend --> AI service /v1/*
React case analysis and chat screens --------------> TypeScript engines in the browser
AI service ------------------------------------------> mock providers by default;
                                                       optional llama.cpp / OpenAI-compatible / Tesseract
```

The React screens do not currently call `/api/ai/*`. They use the TypeScript analysis engine, a browser chat engine, and simulated upload/OCR display. The separate AI API implements chat, advisory draft generation/revision, contract extraction, knowledge search and provider status for API clients. Its default mock mode needs no model or GPU. The backend exposes only six explicit AI proxy routes; the AI service has nine direct routes including its own health, guardrail check and audit endpoints.

## Request flow and trust boundary

1. The backend accepts `/api/ai/chat`, `/api/ai/drafts` and `/api/ai/drafts/revise` as case-scoped JSON requests. It loads the case and consent records from PostgreSQL and overwrites `consent` and `case_state` at the top level and inside an inline context. Missing consent becomes all `NONE`; missing or unknown case state becomes `DETECTED`.
2. The AI service resolves a fixture by `case_id` or an inline `CaseContext`. For known fixture cases, policy-sensitive fields such as business token, scope, decision and P08 state stay locked to the fixture. Direct callers can supply top-level consent and case state, so the direct AI port does not provide the backend database check.
3. Code guardrails check consent, tenant references, release state, P08, prompt injection, wording, PII and factual grounding. Refused requests do not invoke a model. Output checks run even when a real model responds.
4. The service records trace steps and masked audit data in an in-memory ring buffer. Responses include `X-Trace-Id`. Chat, draft, document and knowledge responses also include `meta`; provider status, health, guardrail check and audit responses use their own shapes.

Document extraction and knowledge search are proxied without the case-scoped database override. Documents are accepted as multipart uploads, validated for type and size, scanned as untrusted content, and returned with fields requiring confirmation. The service does not persist uploaded file bytes. The backend does not proxy `/v1/guardrails/check` or `/v1/audit`.

## Components

| Component | Implemented behavior |
| --- | --- |
| `context/`, `fixtures/` | Pydantic case context and exported fixtures for SME0001, SME0007, SME0009, SME1091 and HKD SME1307. Fixtures come from `scripts/export-ai-fixtures.ts`. |
| `agents/chat.py` | Intent routing, case tools, knowledge retrieval, guarded text generation, masked audit event. Consent or tenant refusal is handled in code. |
| `agents/drafts.py` | Nine-section RM draft, always `DRAFT_PENDING_RM_REVIEW`; stateless revision from a previous draft and feedback. |
| `agents/documents.py` | PDF/PNG/JPEG validation, OCR, field extraction, injection scan and optional reconciliation; result stays `PENDING_CONFIRMATION`. |
| `rag/`, `knowledge/` | Curated Vietnamese markdown corpus, chunking, embeddings, retrieval and optional reranking. |
| `providers/` | Capability-specific mocks and real adapters. Real calls have timeout, retry and request-budget fallback. |
| `observability/` | Trace IDs and an in-memory masked audit ring buffer. This is not a WORM audit store. |
| `backend/app/api/ai_proxy.py` | Explicit forwarding with database-enforced consent and state for chat/drafts; 45-second default timeout. |

### Provider selection

| Capability | Default | Optional provider |
| --- | --- | --- |
| Chat and draft generation | deterministic mock renderer | llama.cpp or OpenAI-compatible endpoint |
| Embeddings | hashing mock | llama.cpp embedding server |
| Rerank | lexical mock | llama.cpp rerank server or disabled |
| OCR | fixture/text-layer/synthetic mock | Tesseract (`ai-ocr` Compose profile) |

`AI_TIMEOUT_S=15`, `AI_RETRIES=1`, `AI_REQUEST_BUDGET_S=40`, and `AI_FALLBACK_TO_MOCK=true` are the default resilience settings. A request-wide budget limits time spent on real calls; after one failure, later real calls in that request use the fallback. There is no circuit breaker, LLM intent mode, embeddings passthrough route or backend audit sink. `AI_PROXY_TIMEOUT_S=45` is the backend default. See the service README for the complete settings table.

## BRD use-case coverage

| BRD use case | Implemented path |
| --- | --- |
| UC-01: forecast and What-If | TypeScript engine in React; AI case tools read exported forecast facts and can answer grounded questions. |
| UC-02: SME0009 market advice | Exported case fixture and scope-filtered product tools; React case analysis remains local. |
| UC-03: SME1091 VPBank and AR | Exported VPBank-scope fixture, conservative AR facts and guarded recommendations. |
| UC-04: SME0007 Do Not Borrow | P08 is locked for known case fixtures; credit options are excluded and non-credit levers are used. |
| UC-05: SME0001 OCR and HKD | Contract extraction API and HKD fixture/tooling; React upload is still simulated and HKD page is local. |
| UC-06a: consent | Backend override for case-scoped AI calls and code H1 guard; direct AI callers bypass the backend database check. |
| UC-06b: RM gate | AI drafts are pending review; customer-facing product visibility follows case state. React handles sign-off and release locally. |

The BRD also calls for a 06:00 batch, WORM audit, live data connectors and end-to-end persisted document confirmation. These are not implemented. Do not treat the in-memory audit log, fixture data or UI simulation as those production controls.

## Verification

The offline AI suite covers provider contracts, guardrails, chat, drafts, documents, RAG, parity with exported TypeScript fixtures, API routes and red-team cases. Backend proxy tests cover database policy override with SQLite and `httpx.MockTransport`. PostgreSQL integration tests live separately under `backend/tests/`. Commands and recorded results are in the [test report](../test_report/TEST_REPORT.md). Live llama.cpp tests are opt-in.

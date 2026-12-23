# Sequence diagrams

These diagrams describe the implemented CapMate flows and map them to BRD Chapter 6 (the BRD is included in the submission package). Each `.mmd` is the editable Mermaid source; its `.png` has the same basename. The BRD is a requirements source, so a diagram records current implementation even where it differs from the target behavior.

| BRD use case or supporting flow | Diagram | Current implementation |
| --- | --- | --- |
| Authentication and route access (supporting) | [01-authentication.mmd](01-authentication.mmd) | Backend login, registration and password actions; static demo alternative |
| UC-01, UC-06b: portfolio triage | [02-portfolio-triage.mmd](02-portfolio-triage.mmd) | Backend portfolio snapshot; 374-profile scan scope, consent split, TypeScript queue and analysis |
| Case intake and state changes (supporting) | [03-case-intake.mmd](03-case-intake.mmd) | Browser store with `/api/state/cases` persistence |
| UC-01, UC-06b: analysis and approval | [04-case-analysis-release.mmd](04-case-analysis-release.mmd) | Local engine, RM checks, state synchronization |
| UC-06a: grant and revoke consent | [05-consent.mmd](05-consent.mmd) | Three scopes, invalidation and state synchronization |
| UC-05 option A: document extraction | [06-document-upload.mmd](06-document-upload.mmd) | Simulated upload in UI; AI extraction available through API |
| Customer chat (supporting) | [07-customer-chat.mmd](07-customer-chat.mmd) | Browser reply engine in UI; AI chat available through API |
| UC-02: SME0009 market advice | [08-uc02-market-advisory.mmd](08-uc02-market-advisory.mmd) | Market scope, existing limit and VPBank alternative |
| UC-03: SME1091 VPBank deal | [09-uc03-vpbank-ar.mmd](09-uc03-vpbank-ar.mmd) | VPBank scope, conservative AR reconciliation, existing limit drawn first |
| UC-04: SME0007 safeguard | [10-uc04-do-not-borrow.mmd](10-uc04-do-not-borrow.mmd) | P08 lock, non-credit levers, remaining gap and urgent steps |
| UC-05 option B: household business | [11-uc05-hkd-alt-data.mmd](11-uc05-hkd-alt-data.mmd) | HKD alt-data and eligibility roadmap |
| AI service integration (supporting) | [12-ai-service-api.mmd](12-ai-service-api.mmd) | Backend policy override, AI guardrails and provider fallback |

## Deployment and implementation boundary

The full-stack frontend reads the portfolio and reference data from the backend, verifies credentials through `/api/auth/*`, and hydrates/saves Zustand state through `/api/state/*`. The static Pages demo instead reads bundled JSON and keeps state in browser storage. The case analysis and customer chat visible in React still run in TypeScript. The backend separately exposes AI chat, drafts, OCR, knowledge search and provider status under `/api/ai/*`; React does not call those AI routes yet. See [API specification](../api_spec/API_SPEC.md) for the exact routes.

The BRD's 06:00 batch, WORM audit storage, automatic file persistence and live bank/CIC/e-invoice connectors are not implemented. The current queue runs when the frontend loads data; the audit store and AI service audit ring buffer do not provide WORM guarantees. The upload page simulates transfer and seeded OCR; the direct AI document API performs extraction but does not store files. These are implementation gaps relative to the BRD, not missing diagrams.

# Sequence diagrams by use case

Each `.mmd` file is a standalone Mermaid `sequenceDiagram` based on the current frontend code. The repository has no `docs/brd` content, so BRD requirements cannot be reconciled yet.

| Use case | Diagram | Main path |
| --- | --- | --- |
| Sign in and route access | [01-authentication.mmd](01-authentication.mmd) | Local auth store, route and role guards |
| Load portfolio and triage | [02-portfolio-triage.mmd](02-portfolio-triage.mmd) | Static JSON fetch and browser engine |
| Create and progress case | [03-case-intake.mmd](03-case-intake.mmd) | Intake validation and state transitions |
| Analyze and release advice | [04-case-analysis-release.mmd](04-case-analysis-release.mmd) | Consent gate, engine, RM checks, release |
| Grant or revoke consent | [05-consent.mmd](05-consent.mmd) | Three scopes and draft invalidation |
| Upload document | [06-document-upload.mmd](06-document-upload.mmd) | Local validation and simulated OCR |
| Customer chat | [07-customer-chat.mmd](07-customer-chat.mmd) | Local rule engine and consent redaction |

## Flow summary

The app is a React SPA. Auth and business state are Zustand stores persisted under `capmate:*` browser storage keys. The portfolio is fetched as a static JSON asset. The analysis and chat engines run locally. A release updates the local case, audit, and notification stores. There are no application API controllers, database operations, queues, or external provider calls in this repository.

## Gaps and discrepancies

- `docs/brd` is absent, so no claim about compliance with a supplied BRD can be made.
- Authentication, password reset, document upload, OCR, notifications, and chat are demo/client behaviors. No server endpoint, email, file storage, OCR service, or LLM call is implemented.
- The three consent scopes gate local analysis and display. There are no live bank statement, e-invoice, or CIC queries; several demo cases have seeded consent.
- The “06:00 triage” shown in the product is computed when the frontend reads the snapshot. No scheduler or background job exists.
- The portfolio fetch can fail with HTTP, invalid JSON shape, or the `?fail=` demo flags. Other flows return local validation errors, with no server failure path.

---
inclusion: always
---
# Frontend Standards (CapMate RM Workspace)

## Stack
- React 19 + Vite + TypeScript (`strict: true`, `noUncheckedIndexedAccess`) + Tailwind CSS v4 (CSS-first `@theme` in `src/styles/theme.css`).
- Client-only SPA. The spec requires no SSR, so no Next.js.
- Radix UI primitives, `class-variance-authority`, `clsx` + `tailwind-merge` (`cn()` in `src/lib/utils.ts`), `lucide-react`, `motion` (Framer Motion), `recharts`, `react-router`, `zustand`.
- Path alias `@/*` -> `src/*`, set in both `tsconfig` and Vite.

## Content rules
- Never write `Lorem ipsum`, `TBD`, `TODO`, `FIXME`, `placeholder text` or `coming soon`.
- All data comes from `src/data/` mock modules built from the spec (SME0009, SME1091, SME0007, SME0001). Figures must match the BRD.
- UI copy is Vietnamese-first with English technical IDs (fact_id, A01-A10, H1-H6). Money is VND, formatted with `Intl.NumberFormat('vi-VN')`.
- Every AI-drafted or advisory view shows: "Advisory output only - not a credit approval decision". Never write "approved", "pre-approved", "guaranteed loan" or "committed disbursement" in customer-facing copy.
- Every number shown to the user carries a `fact_id` chip that opens its provenance.
- PII is always masked in the UI (tokens like `BIZ_7F3A`).

## Code rules
- No `any`. Prefer discriminated unions for state. Components are small, typed and named-exported.
- State: local `useState`/`useReducer` first, `zustand` for cross-screen state (consent, case lifecycle, What-If).
- Styling uses design tokens only (`bg-surface`, `text-fg-muted`). No raw hex in components.
- Accessibility: WCAG AA contrast in light and dark, visible `:focus-visible`, full keyboard use, ARIA labels on icon-only buttons, `prefers-reduced-motion` respected, dialogs trap focus.
- Every async view handles Loading (skeleton), Empty (with CTA), Error (with retry) and Success (toast).
- Motion: animate `transform` and `opacity` only, 150-300ms, ease-out. Reduced-motion fallback is mandatory.
- Done means `npm run typecheck`, `npm run lint` and `npm run build` all pass.

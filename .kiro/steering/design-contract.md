---
inclusion: always
---
# Design Contract (binding; full spec in docs/03-visual-direction.md, routes in docs/02-route-map.md)

## Visual
- Direction "Calm Financial". ONE brand accent: deep teal-green (`--accent`). No vermilion, purple, indigo, neon, glow, rainbow badges.
- Surfaces: `--bg-canvas` (page) < `--bg-surface` (panels/sidebar) < `--bg-elevated` (cards/overlays). Hairlines `--border-subtle`; inputs `--border-strong`.
- Text: `--text-primary`, `--text-secondary`, `--text-muted`; every pair >= 4.5:1 in light and dark.
- Fonts: Plus Jakarta Sans (UI/headings, `tracking-tight`) + JetBrains Mono (IDs, VND, dates). `tabular-nums` on all figures.
- Radius: input/button 8px < card 12px < drawer/modal 16px. Spacing base 4px.
- Motion: easing `cubic-bezier(0.22,1,0.36,1)`; 140-220ms micro, 240-360ms drawer/page; transform/opacity only; reduced-motion honored. Expressive effects only on `/`.

## Hard blocklist
1. No requirement codes in UI text: `FR-`, `NFR-`, `BR-`, `UC-`, `US-`, `REQ-`, and no "H1..H6" gate codes. No BRD-style headings ("System Overview", "Key Functionalities", "Module 1"). Write short product copy in Vietnamese.
2. No centered-empty-hero + 3 equal icon cards. Hero on `/` embeds a live interactive mini-preview of the real app.
3. No filler: Lorem ipsum, TBD, TODO, FIXME, Test 123, John Doe, Acme. No dead buttons/links/filters (every control changes state, navigates, or opens something).
4. No template fingerprints: shadcn-admin, satnaing, demo users, old logos/titles.
5. App shell (sidebar/topbar) never renders on `/`, `/login`, `/register`, `/forgot-password`.

## Behavior
- All user state persists in localStorage (auth role, cases/pipeline, consent, audit, notes, notifications, preferences, saved filters). Settings has "Khôi phục dữ liệu demo".
- Every main screen: ideal, loading skeleton, empty with CTA, error with retry.
- Lists: debounced search, working filters, sort, accurate counts, pagination, drawer/detail, confirm before delete, toast feedback.
- Advisory surfaces always show "Advisory output only - not a credit approval decision".

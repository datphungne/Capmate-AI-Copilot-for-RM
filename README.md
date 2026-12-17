# CapMate · RM Workspace

Frontend for CapMate, an RM-first working-capital decision copilot for Vietnamese SMEs and household businesses (Hack4Biz S1 R2 × VPBank, Team Prosper-X).

Advisory output only - not a credit approval decision.

## Stack
React 19, Vite, TypeScript (strict), Tailwind CSS v4, Radix UI, motion, recharts, zustand, react-router.

## Screens
- `/` 06:00 ICT urgency queue (P1/P2/P3, NON_CREDIT_ONLY) over 1,350 synthetic profiles
- `/cases/:id` case workspace: 3D diagnosis, 26-week B(k) forecast, live What-If, Appendix A evaluation and adaptive ranking, 9-part recommendation with Circular 39 Tier A vs B/C pack, RM approval gate (H3/H4/H6)
- `/audit` append-only WORM log with hash-chain check
- `/portal` client portal: 3-scope consent, document upload with sandboxed OCR review, HKD simple view

Demo cases: SME0009, SME1091, SME0007 (DO_NOT_BORROW), SME0001.

## Run locally
```bash
npm install
npm run dev          # http://localhost:5173
npm run typecheck
npm run lint
npm run build
npx tsx scripts/verify-engine.ts   # engine golden values vs BRD
```

## Deploy
Pushing to `main` runs `.github/workflows/deploy.yml`, which builds with `BASE_PATH=/<repo>/` and publishes to GitHub Pages.

Data in `public/data/portfolio.json` is the synthetic 2026-12-03 hackathon snapshot; it contains no real customer data.

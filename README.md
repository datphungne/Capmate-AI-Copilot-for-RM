# CapMate · RM Workspace

Frontend for CapMate, an RM-first working-capital decision copilot for Vietnamese SMEs and household businesses (Hack4Biz S1 R2 × VPBank, Team Prosper-X).

Advisory output only - not a credit approval decision.

## Stack
React 19, Vite, TypeScript (strict), Tailwind CSS v4, Radix UI, motion, recharts, zustand, react-router.

## Screens
- Public: `/` landing with a live mini-preview running the real engine on the demo cases
- Auth: `/login` (1-click demo roles), `/register`, `/forgot-password`
- App (`/app`, sidebar + topbar, Ctrl/Cmd+K):
  - dashboard
  - `queue` (06:00 triage of 1,350 profiles)
  - `pipeline` (kanban + new-case wizard)
  - `cases/:id` (diagnosis, 26-week forecast, What-If, options, advice pack, RM sign-off)
  - `products`
  - `audit`
  - `portal` (customer consent, upload, household view)
  - `settings`

Demo password `Demo@2026`, or use "Vào ngay" on `/login`. State is kept in localStorage; Settings → Bảo mật can reset demo data.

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

# AGENTS.md: Plot My Wealth

Notes for anyone who changes the code, people and coding agents alike. Open only the doc the change needs. Keep this file short: detail belongs in the docs below.

**Plot My Wealth** is an open-source, desktop-app-like personal finance and retirement projection workbench written in TypeScript, React, Vite, and PocketBase.

## Where to look

| Need | Open |
| --- | --- |
| Engine modules, worker, storage adapter, data flow | `docs/01-architecture.md` |
| Notebook/Chalk tokens, typography, page and frame rules, phone rules, charts | `docs/02-design-system.md` |
| Self-hosting with Docker (Compose, `docker run`) and Unraid: install, first login, updates, backups, reverse proxy | `docs/03-self-hosting-unraid.md` |
| The static public build without accounts (`plotmywealth.com`) | `docs/04-public-site.md` |
| Overview, local development, scripts | `README.md` |

## Two apps in one codebase

Every change must work in **both** builds. Never fork the code or make a second copy.

- **Self-hosted app (Docker):** one container on one port, containing the web app, PocketBase (optional accounts, private saved plans on `/data`), and same-origin `/api/` + `/_/`. Runs on any Docker host (Compose, `docker run`, Unraid, NAS, Pi). Build: `npm run build`
- **Public playground (`https://plotmywealth.com`):** the same app compiled to static files (`dist-public/`). No accounts, no database, no service worker, and `connect-src 'none'` blocks all network requests. People test their own numbers in the browser tab (or up to 30 minutes when added to a phone's home screen) and keep plans with `.json` files. Build: `npm run build:public`

Anything that needs an account, a server, or the internet (including live exchange-rate lookup in `src/lib/fxRates.ts`) goes behind `HAS_ACCOUNTS` in `src/edition.ts`. Read `docs/04-public-site.md` first, and run `bash scripts/check.sh` before opening a pull request.

## Current features at a glance

- **Welcome & Quick Start (`src/features/start/`):** Welcome page fills tall/PWA phones cleanly with zero scroll (compact tier at `≤760px` height, scroll fallback at `≤592px`, full `AdviceNote` + `SourceLink` visible). Five-sentence Quick Start offers two-bucket savings (with an inline `Break down by account` toggle to four buckets inside sentence 4), housing dropdown (`rent` / `home loan` / `own paid off`) with a Notebook hairline sub-ledger and payoff estimate, shrink-wrapped `<select>`, `See the full answer` both as a middle footer link and on the right-side `So far` card.
- **Core planning (`src/features/plan/`, `milestones/`, `abroad/`):** accounts, income, spending, home & debts, saving rules, assumptions, partner retirement age, named milestones, interactive `LifeTimeline` SVG, life abroad / living alone modeling, overseas assets (USD audit notes; manual rate offline, live ECB lookup only when `HAS_ACCOUNTS`), and future asset purchases.
- **Simulations & decisions (`home/`, `cashflow/`, `simulations/`, `taxes/`, `withdrawals/`, `estate/`, `whatif/`, `compare/`, `reports/`):** 5,000 real-market scenarios (1900–2025) plus historical replay in Web Workers, 2027 US federal/payroll tax rules, Roth conversions, ACA health credits & Medicare IRMAA, withdrawal order/mix, **Estate** view (what heirs keep vs. tax split, tax reconciliation, net-worth vs. after-tax-to-heirs chart, Roth conversion callout), side-by-side version comparison, and printable reports.

## Non-negotiable rules

1. **One brand:** the product is **Plot My Wealth**, and its name comes from `src/brand.ts`.
2. **No secrets or private addresses in Git:** API keys, passwords, personal URLs, and private LAN IPs never go in tracked files. Local overrides belong in git-ignored `.env.local` (`*.local` is ignored).
3. **PocketBase is the primary backend:** authentication, Row-Level Security (`user = @request.auth.id`), and multi-device plan persistence. Everything also works without an account: the plan then ends with the visit, and `.json` files keep it. Never drop a plan that is already on a device without the person's word.
4. **One container, one port:** PocketBase serves the web app, `/api/` and `/_/`. The image must start on an empty `/data` volume with no manual schema setup, and never lose data when the container is replaced.
5. **Pure engine:** `src/engine/` is zero-DOM, zero-React TypeScript. Engine functions never mutate their input plan. The simulations run off the main thread through the Web Worker.
6. **No third-party charting:** all charts are zero-dependency SVG components in `src/ui/charts/`.
7. **Change shared types with care:** `src/types/index.ts` is the contract between engine, state, and UI, and saved plans and `.json` files follow it.
8. **One design system:** all UI changes, redesigns, and mockup boards follow `docs/02-design-system.md`—using the Notebook/Chalk color palette in `src/ui/tokens.css`, self-hosted `Fraunces` and `Instrument Sans` fonts in `public/fonts/`, existing primitives and SVG icons in `src/ui/components/` (`Icon.tsx`), and the quiet hairline-ledger ethos.

## Repo map

| Path | What |
| --- | --- |
| `src/brand.ts` | Product name, public URL, source link, and SEO metadata |
| `src/edition.ts` | `HAS_ACCOUNTS` flag switching between the container and static public builds |
| `src/types/index.ts` | Core `PlanData`, settings, accounts, and snapshot types |
| `src/engine/` | Pure projection engine: `rules/` (tax figures by year), `tax.ts`, `rmd.ts`, `projection.ts`, `prepare.ts`, `firstPlan.ts`, `loanPayoff.ts`, `homeSale.ts`, `health.ts`, `afterTax.ts`, `advice.ts`, `life.ts`, `estate.ts`, `versions.ts`, `sensitivity.ts`, `realMarkets.ts`, `openings.ts`, `marketHistory.ts`, `historical.ts`, `levers.ts`, `display.ts`, `example.ts`, plus the worker |
| `src/storage/` | Storage adapters (`adapter.ts`, `pocketbase.ts`, `noAccounts.ts`), plans without an account (`visit.ts`, `kept.ts`, `earlierNames.ts`), and versioned `.json` import/export (`local.ts`) |
| `src/state/` | Pure undo/redo history (`planHistory.ts`), tab-held edits (`unsaved.ts`), and `usePlanStore.ts` |
| `src/ui/` | Tokens (`tokens.css`), frame and page styles (`app.css`), `router.ts`, primitives (`components/`), and zero-dependency SVG charts (`charts/`, including `LifeTimeline`) |
| `src/features/` | `pages.ts` (the list of pages) and one folder per feature: `start/` (Welcome & Quick Start), `home/`, `plan/`, `milestones/`, `abroad/`, `cashflow/`, `simulations/`, `taxes/`, `withdrawals/`, `estate/`, `whatif/`, `compare/`, `reports/`, `plans/`, `account/`, `settings/`, `help/`, plus `shell/`, `explain/`, `inspector/`, `auth/` |
| `src/lib/` | `pb.ts` (low-level PocketBase client and `plans` CRUD) and `fxRates.ts` (today-only ECB FX lookup, gated behind `HAS_ACCOUNTS`) |
| `src/App.tsx` | Concise root wiring `ThemeProvider`, `usePlanStore`, `WorkbenchShell`, `CommandPalette`, and `AuthModal` |
| `public/fonts/` | Self-hosted `Fraunces` and `Instrument Sans` Latin variable `.woff2` fonts + `OFL.txt` |
| `site/` | Static-only files copied into `dist-public/`: `404.html`, `robots.txt`, `sitemap.xml`, `og.png` |
| `pb_migrations/` | `1719264000_initial_schema.js` (`plans` schema + owner-only RLS) and `1798243200_plan_versions.js` (`versions` column) |
| `pb_hooks/` | `admin.pb.js` (first admin from env vars; never overwrites), `cache.pb.js` (cache headers), `server.pb.js` (`/api/plotmywealth/server` SMTP status) |
| `scripts/smoke-test.sh` | End-to-end check of a built image; also runs in GitHub Actions |
| `scripts/early-markets.mjs` | Works out the market figures of 1900 to 1927 from a file you give it, and checks the method |
| `scripts/check.sh` | One-command quality gate: `tsc -b`, `vitest run`, `eslint`, `vite build`, and `vite build --mode public` (with CSP & no-server greps) |
| `public/` | PWA manifest, service worker, icons, and `theme.js`, which sets the theme before the first paint |
| `docker/entrypoint.sh` | Data folder checks, PocketBase start |
| `Dockerfile`, `docker-compose.yml`, `wrangler.jsonc` | Single image (web app + PocketBase v0.39.4) and Cloudflare Workers static config |
| `unraid/` | Optional Unraid container template and logo |
| `docs/` | Architecture, design system, self-hosting, and public-site guides |

## Commands

```bash
npm install                                # install dependencies
npm run dev                                # Vite dev server
bash scripts/check.sh                      # tsc -b + vitest run + eslint + vite build + public build privacy checks
npm run build                              # type-check and production build
npm run build:public                       # the same app without accounts, as static files in dist-public/
npm run lint                               # ESLint
docker build -t plotmywealth:test .        # build the single image
bash scripts/smoke-test.sh plotmywealth:test  # test it end to end
docker compose up --build -d               # run the app + PocketBase on port 8095
```

## Gotchas

- Tax and benefit figures come from the official page, with its link and the day it was read, in a file for that year under `src/engine/rules/`. Never from memory, and never by editing a released year.
- The engine works in the dollars of each year. The app shows today's dollars, converted once in `App.tsx` and `useSimulationWorker.ts`.
- Anything that touches a screen edge uses the `--safe-*` variables from `app.css`.
- PocketBase **v0.39.x** is required: the `plans` schema uses `autodate` fields with `onCreate`/`onUpdate`. To upgrade, change `PB_VERSION` and both checksums in `Dockerfile`.
- Schema changes go in a new file in `pb_migrations/`; migrations run on container start. Never edit one that has been released.
- In production `VITE_POCKETBASE_URL` is empty, so the app calls `/api` on its own origin. `.dockerignore` keeps `.env.local` out of the image.
- The engine keeps balances in a per-run state object. Never write to the plan it is given.
- Update the matching doc with every change. Don't add a third-party library when a small pure TypeScript module will do.

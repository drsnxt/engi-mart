# ENGI-MART

AI-assisted engineering component discovery, BOM optimization, and local SP Road (Bengaluru) store routing for students and local electronics retailers.

Paste a parts list (or describe a project idea), match components against local shop listings with freshness-scored price bands, compare a **Fastest** single-shop plan against a **Cheapest** two-shop plan, and take an interactive run sheet around the market.

**Active roadmap:** see [`PLAN.md`](PLAN.md) for the local-first master plan (Phases 0–7), current baseline state, and parallel workstreams.

## Stack

- **Framework:** Next.js 16 (App Router, `cacheComponents`) · React 19 · TypeScript
- **UI:** Tailwind v4 · Base UI · lucide-react
- **Database:** PostgreSQL 17 (Docker locally; Neon-compatible) · Drizzle ORM
- **AI (planned in Phase 4):** Vertex AI `@google/genai` (`gemini-3.5-flash-lite` via ADC, with deterministic `mock` mode)
- **Testing & QA:** Vitest · Playwright

## Local Quick Start

```bash
# 1. Start local Postgres 17 (engi / engi_mart on port 5432)
docker compose up -d db

# 2. Install dependencies & configure env
pnpm install
cp .env.example .env

# 3. Push schema & seed SP Road demo catalog
pnpm db:push
pnpm db:seed

# 4. Run app & verify checks
pnpm dev                    # http://localhost:3000
pnpm typecheck && pnpm test && pnpm build
```

## Environment

| Variable | Required | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | Yes | Postgres connection string (local Docker or Neon pooled) |
| `DATABASE_URL_UNPOOLED` | For migrations | Direct Postgres connection used by `drizzle-kit` |
| `AI_PROVIDER` | No | `mock` (default, deterministic) or `vertex` (Gemini on GCP) |
| `GOOGLE_CLOUD_PROJECT` | When `vertex` | GCP project ID (`engi-mart`) |
| `GOOGLE_CLOUD_LOCATION` | When `vertex` | Vertex AI endpoint (`global`) |
| `GEMINI_MODEL` | No | Gemini model ID (`gemini-3.5-flash-lite`) |
| `NEXT_PUBLIC_APP_URL` | No | Absolute app URL used in metadata/links |
| `AUTH_SECRET` | Phase 5+ | Signing secret for local auth sessions |

## Scripts

| Command | What it does |
| --- | --- |
| `pnpm dev` | Next.js dev server |
| `pnpm build` / `pnpm start` | Production build / serve |
| `pnpm typecheck` | `tsc --noEmit` |
| `pnpm test` | Vitest unit + API integration tests |
| `pnpm db:push` | Push Drizzle schema to DB |
| `pnpm db:seed` | Seed shops, families, variants, listings, observations |
| `pnpm db:verify` | Run canonical 7-line BOM verification script |
| `node qa/integration.mjs` | Playwright end-to-end QA (requires running server + seeded DB) |
| `node qa/visual.mjs` | Playwright light/dark & responsive screenshot audit |

## Current Routes

| Route | Purpose |
| --- | --- |
| `/` | Start form: paste a BOM or describe an idea |
| `/b/demo`, `/b/demo/plans`, `/b/demo/run` | Consistent static demo bench, plans, and run sheet |
| `/b/[viewId]`, `/plans`, `/run` | Live DB-backed bench sheet, plan comparison, and run sheet |
| `/method`, `/legal` | Confidence math, matching rules, and limitations |
| `GET /api/health` | DB health probe |
| `GET /api/catalog/search` | Variant/family search + impression logging |
| `POST /api/sessions` | Create BOM/idea session |
| `GET/PATCH /api/sessions/[viewId]` | Public session read / token-gated update |
| `GET /api/sessions/[viewId]/run-sheet` | Compiled shop-by-shop run sheet |
| `POST /api/sessions/[viewId]/feedback` | Post-trip feedback + `price_observation` append |

## Project Layout

```text
src/
  app/            App Router pages + API route handlers
  components/     Shared UI components (start form, route ladder, header/footer)
  core/           Pure domain logic (normalize, confidence, compatibility, optimizer)
  db/             Drizzle schema, DB connection, catalog & session queries
  lib/            AI provider, demo dataset, tokens, validation, formatting
  server/         Server-side workspace loader
scripts/          Database seeding & verification scripts
test/             Core unit tests & API integration tests
docs/             Product pitch (docs/pitch.md) & presentation decks/slides
qa/               Playwright QA scripts & screenshot artifacts
```

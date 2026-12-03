# ENGI-MART

AI-assisted engineering component discovery, electrical compatibility verification, and Bengaluru hardware corridor store routing for engineering students and local electronics retailers.

Enter a parts list or describe a project idea to synthesize an electrically compatible Bill of Materials (BOM), verify logic-level and voltage constraints, compare a **Fastest** single-shop pickup against a **Cheapest** two-shop split across Bengaluru engineering corridors, and carry an interactive/printable Run sheet to the store counter.

**Documentation:**
- [Engineering & Mentor Presentation Guide (`docs/MENTOR_GUIDE.md`)](docs/MENTOR_GUIDE.md) — Complete system walkthrough, architecture, algorithms, AI evaluation results, and mentor Q&A.
- [Master Completion Plan (`PLAN.md`)](PLAN.md) — Local-first implementation roadmap (Phases 0–7).

---

## Stack

- **Framework:** Next.js 16.5 (App Router, Turbopack, `cacheComponents`) · React 19 · TypeScript
- **Styling & Icons:** Custom CSS token system (light & dark themes) · `lucide-react`
- **Database:** PostgreSQL 17 (Docker locally; Neon-compatible) · Drizzle ORM (12 tables)
- **AI:** Vertex AI `@google/genai` (`gemini-3.5-flash-lite` via ADC, with deterministic `MockAiProvider` fallback and structured token/cache telemetry)
- **Maps:** Leaflet + OpenStreetMap (`Streets`) & Esri `World_Imagery` + place labels (`Satellite`)
- **Testing & QA:** Vitest · Playwright (`qa/integration.mjs`, `qa/visual.mjs`, `qa/ai-eval.mjs`)

---

## Local Quick Start

```bash
# 1. Start local Postgres 17 (engi / engi_mart on port 5432)
docker compose up -d db

# 2. Install dependencies & configure env
pnpm install
cp .env.example .env

# 3. Push Drizzle schema & seed Bengaluru catalog (29 stores, 49 variants)
pnpm db:push
pnpm db:seed

# 4. Run dev server or verify all checks
pnpm dev                                     # http://localhost:3000
pnpm typecheck && pnpm test && pnpm build    # tsc + Vitest + Next.js production build
```

---

## Environment Variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | Yes | Postgres connection string (local Docker or Neon pooled) |
| `DATABASE_URL_UNPOOLED` | Migrations | Direct Postgres connection used by `drizzle-kit` |
| `AI_PROVIDER` | No | `mock` (default, deterministic) or `vertex` (Gemini via ADC / service account) |
| `GOOGLE_CLOUD_PROJECT` | When `vertex` | GCP project ID (`engi-mart`) |
| `GOOGLE_CLOUD_LOCATION` | When `vertex` | Vertex AI endpoint (`global`) |
| `GEMINI_MODEL` | No | Gemini model ID (`gemini-3.5-flash-lite`) |
| `NEXT_PUBLIC_APP_URL` | No | Absolute app URL used in metadata/links |
| `AUTH_SECRET` | Yes | Signing secret for `HttpOnly` HMAC user sessions |

---

## Scripts

| Command | What it does |
| --- | --- |
| `pnpm dev` | Next.js dev server (`http://localhost:3000`) |
| `pnpm build` / `pnpm start` | Optimized production build / serve |
| `pnpm typecheck` | TypeScript check (`tsc --noEmit`) |
| `pnpm test` | Vitest suite (core algorithms, AI fixtures, demand analytics, API, auth & retailer portal) |
| `pnpm db:push` | Push Drizzle schema to Postgres |
| `pnpm db:seed` | Seed 29 Bengaluru shops across 5 corridors, 27 families, 49 variants, 703 listings, 913 price observations |
| `pnpm db:verify` | Canonical 7-line BOM verification script |
| `node qa/integration.mjs` | Playwright end-to-end UI/API/mobile-overflow check |
| `node qa/visual.mjs` | Playwright light/dark & high-contrast visual capture |
| `npx tsx --env-file=.env qa/ai-eval.mjs` | 15-idea live Vertex AI evaluation harness + unmet demand probe |

---

## Routes & API Surface

### Pages
| Route | Purpose |
| --- | --- |
| `/` | Home: **Enter parts list** & **Describe idea** tabs, mode-specific starter chips, Bengaluru 5-corridor summary |
| `/catalog` | Browse 49 verified parts, inspect shop offers independently, manage/switch/create active BOM |
| `/stores` | Interactive Leaflet map (`Streets` / `Satellite`, `Expand map`, region selector, search, off-screen jump bar) |
| `/bins` | Authenticated Saved BOMs (`Draft` / `Shopping` / `Bought`), rename/delete, deduplicated drafts |
| `/b/[viewId]` | Editable BOM Bench Sheet, compatibility warnings with 1-click fixes, "Ways to fit budget" cuts, printable PDF view |
| `/b/[viewId]/plans` | Fastest vs Cheapest plan comparison with Bengaluru corridor filter & map stops |
| `/b/[viewId]/run` | Interactive counter checklist (`Bought` / `Out of stock`), WhatsApp text export, post-trip feedback, Missing parts section |
| `/b/demo`, `/plans`, `/run` | Instant zero-DB static demo experience |
| `/retailer` | Authenticated retailer portal: add store + map pin picker, upsert inventory prices/stock, add variants, "Stock this part" from unmet demand |
| `/login`, `/register`, `/forgot-password`, `/reset-password` | Scrypt-hashed accounts & dev password reset flow |
| `/method`, `/legal` | Confidence scoring rules, compatibility model, data attribution, and limitations |

### API Endpoints
| Endpoint | Purpose |
| --- | --- |
| `GET /api/health` | Postgres connectivity probe |
| `POST /api/sessions` | Create/reuse BOM or Vertex AI Idea session (`ai.usage` telemetry logged & returned) |
| `GET/PATCH /api/sessions/[viewId]` | Fetch / token-or-owner-gated BOM edits & corridor scoping |
| `POST /api/sessions/[viewId]/substitution-override` | Persist per-session part substitute choices |
| `POST /api/sessions/[viewId]/plan-selection` | Persist Fastest vs Cheapest plan choice |
| `GET /api/sessions/[viewId]/run-sheet` | Compiled store-by-store shopping sequence |
| `POST /api/sessions/[viewId]/feedback` | Post-trip item status + crowdsourced `price_observation` logging |
| `GET /api/catalog`, `GET /api/catalog/search`, `GET /api/catalog/demand` | Catalog listing, variant/family search, and aggregated unmet electronics demand |
| `GET /api/stores` | Bengaluru store directory with corridor tags, GPS coordinates, and live listing/in-stock counts |
| `GET /api/bins`, `POST /api/bins/add-item`, `POST /api/bins/claim`, `PATCH/DELETE /api/bins/[viewId]` | Saved BOM bin CRUD and silent local-session sync |
| `POST /api/auth/*` & `GET /api/auth/me` | Register, login, logout, current user, forgot/reset password |
| `GET/POST/PATCH /api/retailer/shop`, `POST /api/retailer/listings`, `POST /api/retailer/variants` | Retailer store & inventory management |

---

## Project Layout

```text
src/
  app/            App Router pages + API route handlers
  components/     Header/footer, StartForm, AuthNav, SpRoadMap, ThemeToggle
  core/           Pure domain logic (normalize, confidence, compatibility, optimizer)
  db/             Drizzle schema, DB connection, catalog & session queries
  lib/            AI provider (Vertex + Mock + telemetry), auth crypto, demo data, local-bins, validation
  server/         Server-side workspace loader
scripts/          Bengaluru 29-store seed & canonical BOM verifier
test/             Unit & API integration tests (Vitest)
qa/               Playwright integration, visual audit, and 15-idea Vertex AI evaluator
docs/             Pitch, Mentor Presentation Guide (docs/MENTOR_GUIDE.md), slide decks
```

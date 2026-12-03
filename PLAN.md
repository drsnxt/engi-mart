# ENGI-MART — Master Plan to Completion

**Updated:** 2026-12-03  
**Mode:** Local-first development (Docker Postgres 17 + Next.js App Router + Vertex AI via ADC). Cloud deployment (Netlify / Neon) is deferred until all product phases are complete and verified.  
**This file is the single source of truth for forward work.** Historical status snapshots have been removed, and narrative/presentation assets live under `docs/`.

---

## 0. Local Setup & Verification

```bash
docker compose up -d db                      # Postgres 17 on localhost:5432 (engi / engi_mart)
pnpm install
cp .env.example .env                         # local Postgres + AI_PROVIDER=mock|vertex
gcloud auth application-default login        # required only when AI_PROVIDER=vertex

pnpm db:push                                 # sync Drizzle schema
pnpm db:seed                                 # seed SP Road demo catalog
pnpm dev                                     # http://localhost:3000

pnpm typecheck && pnpm test && pnpm build    # must all pass cleanly
```

---

## 1. Current Verified Baseline (2026-12-03)

| Area | State | Notes |
| --- | --- | --- |
| Start form -> session | **Working** | `POST /api/sessions`, edit token in `localStorage`, redirect to `/b/[viewId]` |
| BOM parsing & pack rounding | **Working** | `src/core/normalize.ts` |
| Catalog matching | **Working, partial UX** | Alias/keyword matching; ambiguous inputs (`esp32`, `soil sensor`) stay unmatched |
| Price confidence & compatibility | **Core working, partial UI** | `confidence.ts` wired; `compatibility.ts` tested in unit suite, not wired to live `/b/[viewId]` |
| Optimizer (fastest / cheapest) | **Working** | `src/core/optimizer.ts`; `allowSubstitutes: false` |
| Live bench / plans / run pages | **Working (read-only)** | `/b/[viewId]`, `/b/[viewId]/plans`, `/b/[viewId]/run` |
| Session edit & feedback APIs | **API only** | `PATCH /api/sessions/[viewId]` and `POST .../feedback` exist without UI |
| Substitutions & telemetry | **Schema only** | `substitution_edge`, `substitution_override`, `match_override`, `plan_selection` unused |
| AI Idea -> BOM | **Mock only** | `src/lib/ai/index.ts` always returns `MockAiProvider` |
| Auth & Saved Bins | **Not built** | Public `viewId` links only |
| Retailer Portal | **Not built** | No store login, shop claim, or listing/stock editor |
| Maps & `/catalog` | **Not built** | `shop.lat`/`lng` exist in schema, unseeded and unrendered |
| Offline run sheet | **Not built** | Checkboxes are in-memory only |

---

## 2. Parallel Agent Coordination (Herdr)

Work is split cleanly across two agents to minimize merge conflicts:

* **Stream A — Backend / DB / AI / Core (`src/db/`, `src/core/`, `src/lib/ai/`, `src/lib/auth/`, `src/server/`, `src/app/api/`, `scripts/`, `test/`)**
* **Stream B — UI / Pages / Maps / Offline / QA (`src/app/**/page.tsx`, `src/app/**/loading.tsx`, `src/app/**/error.tsx`, `src/components/`, `public/`, `qa/`)**

Both streams share typed contracts via `src/core/types.ts`, `src/lib/validation.ts`, and API route payloads. Each phase ends with `pnpm typecheck && pnpm test && pnpm build` passing on `main`.

---

## 3. Execution Phases

### Phase 0 — Local Infrastructure & Demo Guardrails
**Goal:** run 100% locally on Docker Postgres 17 with Vertex AI ready on GCP project `engi-mart`.
- [x] Update `src/db/index.ts` to auto-select `drizzle-orm/node-postgres` (`pg`) for local/TCP Postgres URLs while keeping `neon-http` support for Neon URLs.
- [x] Enable `aiplatform.googleapis.com` on GCP project `engi-mart` via `gcloud` and verify local ADC access.
- [x] Add `test/demo-data.test.ts` (referenced in `src/lib/mock-data.ts`) to lock demo plan/run-sheet invariants.
- [x] Seed realistic SP Road `lat`/`lng` coordinates and opening hours for the 10 shops in `scripts/seed.ts`.

### Phase 1 — Baseline UX Hygiene
**Goal:** clean loading/error boundaries and honest pilot documentation.
- [x] Add `loading.tsx` and `error.tsx` boundaries for `/b/[viewId]` (and `/b/[viewId]/plans`, `/run`).
- [x] Add a concise "Pilot limitations" section to `/method` (seeded prices, no live reservations, no offline cache until Phase 3).
- [x] Commit and verify Milestone 1 demo-data consistency fixes across `/b/demo`, `/b/demo/plans`, and `/b/demo/run?plan=fastest|cheapest`.

### Phase 2 — Interactive Bench Sheet (Edit + Disambiguation + Compatibility)
**Goal:** students can edit BOMs, resolve ambiguous parts, and act on electrical compatibility warnings.
- [x] Add edit mode on `/b/[viewId]` using `X-Edit-Token` (`engi-mart:edit:<viewId>`): edit raw text/qty, add/remove rows, update budget and max stops; show read-only state when token is missing.
- [x] Update `PATCH /api/sessions/[viewId]` to re-run `matchCatalogVariant` for edited rows, persist `match_override` when a user overrides a match, and re-solve plans cleanly.
- [x] Add an ambiguity resolution picker on unmatched/`ambiguous` rows backed by `GET /api/catalog/search`, persisting `userConfirmed` and `match_override`.
- [x] Wire `evaluateCompatibility` (`src/core/compatibility.ts`) into `getWorkspace()` and render live warnings on `/b/[viewId]` with 1-click "Add fix" actions (e.g., add logic level shifter).
- [x] Add API & core tests for edit auth (`401`/`403`), re-match, `match_override`, and live compatibility surfacing.

### Phase 3 — Feedback Loop, Substitutions & Persistent Run Sheet
**Goal:** close the price-observation loop, surface alternatives, and make the run sheet usable inside SP Road buildings.
- [x] Add a 3-tap feedback drawer/form on `/b/[viewId]/run` (`found`, `pricePaid`, `fair/high/cheap`, optional note) tied to the actual `shopId` of that stop.
- [x] Update `POST /api/sessions/[viewId]/feedback` to require/accept `shopId`, insert `price_observation` on that shop, and recompute listing/confidence freshness; add round-trip API tests.
- [x] Record `plan_selection` when a user picks Fastest or Cheapest.
- [x] Surface `substitution_edge` suggestions on unmatched or out-of-stock rows (`equivalent`, `pin_compatible`, `adapter_required`) with spec deltas and compatibility warnings; add optional substitute toggle to optimizer and log `substitution_override` on rejection.
- [x] Persist run-sheet checkbox state per `viewId + plan` in `localStorage`, add a clear reset action + "saved on this device" badge, and add `@media print` pocket run-sheet styles.

### Phase 4 — Vertex AI Provider (`gemini-3.5-flash-lite`)
**Goal:** real AI BOM generation and disambiguation via GCP Vertex AI with deterministic fallback.
- [x] Install `@google/genai` and implement `VertexGeminiAiProvider` in `src/lib/ai/` targeting `gemini-3.5-flash-lite` on `location: "global"` using ADC (`GOOGLE_CLOUD_PROJECT=engi-mart`).
- [x] Select provider via `AI_PROVIDER=vertex|mock` (defaulting to `mock` in tests/CI so no live GCP calls are needed in automated runs).
- [x] Enforce structured JSON output (`responseMimeType: "application/json"` + `responseJsonSchema` from Zod) and ground every returned `candidateSlug` through `matchCatalogVariant`.
- [x] Add request timeout, graceful fallback on provider failure, and user-visible "edit manually" recovery on `/`.
- [x] Add fixture-based unit tests covering schema validation, slug grounding, and fallback behavior.

### Phase 5 — User Authentication & Saved Carts / Bins
**Goal:** students and retailers can register, log in, reset passwords, and save BOM carts across devices.
- [x] Add `users`, `auth_sessions`, and `password_reset_tokens` tables (`scrypt` password hashing, HTTP-only signed session cookies, role `'student' | 'retailer'`).
- [x] Build API routes: `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`, `POST /api/auth/forgot-password`, `POST /api/auth/reset-password` (local token preview/log + optional SMTP adapter).
- [x] Link `bom_session.userId` + `status` (`draft | shopping | bought`) and build `/api/bins` + guest-session claiming (`X-Edit-Token` verification).
- [x] Build Auth UI (`/login`, `/register`, `/forgot-password`, `/reset-password`) and `/bins` saved-carts dashboard with header user menu.

### Phase 6 — Retailer / Store Portal (`/retailer`)
**Goal:** SP Road shopkeepers can manage their store profile, catalog listings, prices, and stock levels directly.
- [x] Add `shop_members` table linking retailer accounts to `shop` records, plus store onboarding/claim APIs (`/api/retailer/shop`, `/api/retailer/listings`).
- [x] Build inline inventory management UI at `/retailer`: search/add catalog variants, update ₹ price, quantity, and 1-click `in_stock` / `low` / `out` toggles, plus request/add new variant flow.
- [x] Ensure every retailer price/stock save updates `shop_listing` (`source: "shop_portal"`, `lastVerifiedAt: now()`) **and** appends an immutable `price_observation` row.
- [x] Add role-gated API tests verifying retailer edits reflect immediately in student optimizer results.

### Phase 7 — Store Maps, `/catalog` Discovery & Final QA
**Goal:** real store locations, walking route visualization, browseable catalog, and full QA sign-off.
- [x] Integrate **Leaflet + OpenStreetMap** (zero API key, light/dark tile themes) + **"Open in Google Maps"** deep links (`https://www.google.com/maps/search/?api=1&query=lat,lng`).
- [x] Build `/stores` interactive SP Road shop directory map (with indoor building/floor/stall cues) and add stop-route maps (`01 -> 02`) to `/b/[viewId]/plans` and `/b/[viewId]/run`.
- [x] Add interactive map pin picker to `/retailer` store profile editor.
- [x] Build browseable `/catalog` page with category/stock filters, shop price comparison, observation history, and **"+ Add to BOM"** action.
- [x] Run Chromium Playwright QA (`qa/integration.mjs`, `qa/visual.mjs`) across desktop & mobile light/dark themes, and verify full E2E flows with zero console/page errors and zero overflow.

---

## Document Map

| Path | Purpose |
| --- | --- |
| `PLAN.md` | **This file.** Master roadmap and parallel agent split. |
| `README.md` | Local setup, environment variables, scripts, routes, architecture. |
| `docs/pitch.md` | Product narrative and Industry 4.0 overview. |
| `docs/presentation/` | Slide decks (`EL.pptx`, `EL_Template*.pptx`) and exported `slides/`. |
| `qa/` | Playwright integration (`qa/integration.mjs`), visual QA (`qa/visual.mjs`), and `qa/screenshots/`. |
| `AGENTS.md` | Next.js agent rules maintained by `next dev`. |

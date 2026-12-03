# ENGI-MART — Engineering & Mentor Presentation Guide

**Date:** 2026-12-03  
**Scope:** End-to-end architecture, domain algorithms, AI evaluation, Bengaluru multi-corridor store expansion, security invariants, UX polish, and anticipated mentor Q&A.

---

## 1. Executive Summary (The 30-Second Pitch)

Engineering students in Bengaluru building lab or hackathon hardware face three recurring bottlenecks when sourcing parts locally:
1. **Messy, ambiguous parts lists:** Lab manuals and ideas omit quantities, logic levels (`3.3V` vs `5V`), wire lengths/gauges, or component variants (`ESP32 30-pin` vs `38-pin` vs `ESP32-CAM`), leading to incompatible purchases (e.g., plugging a `5V` peripheral directly into a `3.3V` ESP32).
2. **Opaque offline pricing across dispersed markets:** Prices and real stock vary across shops in SP Road and college corridors (RVCE, IISc/MSRIT, Jayanagar/BTM, Indiranagar/Whitefield). Sending a student across the city to save ₹15 on one resistor wastes two hours in Bengaluru traffic.
3. **Shop-floor friction:** Students show up without an organized shop-by-shop checklist, alternative part substitutes when an item is out of stock, or an easy way for neighborhood retailers to see what missing parts students actually ask for.

**ENGI-MART solves this end-to-end:**
- Accepts either a raw **parts list** (`Enter parts list`) or a natural-language project prompt (`Describe idea` powered by Vertex AI `gemini-3.5-flash-lite` with deterministic fallback).
- Normalizes messy inputs, flags genuine ambiguities inline, runs a rule-based **electrical compatibility engine**, and lets the student browse or build named BOMs directly from the **Catalog**.
- Optimizes shopping into **Fastest** (fewest stops) vs **Cheapest** (lowest total across <= 2 shops, penalized against long cross-corridor travel unless worth it), with live **Streets / Satellite** maps and **Ways to fit budget** cuts.
- Compiles a mobile **Run sheet** + printable **Shop Run PDF**, captures post-trip price reports & unmet electronics demand, and feeds top missing-part demand straight into the **Retailer Portal** with 1-click stocking.

---

## 2. Database & Multi-Corridor Store Expansion

The database uses **PostgreSQL 17** with **Drizzle ORM** (`src/db/schema.ts`, 12 normalized tables):
- `shop`, `component_family`, `component_variant`, `shop_listing`, `price_observation`, `substitution_edge`
- `bom_session`, `bom_item`, `session_plan_selection`, `substitution_override`
- `app_user`, `unmatched_query`

### Live Seeded Bengaluru Coverage (`scripts/seed.ts`)
Expanded from an initial SP-Road-only prototype into a **Bengaluru-wide multi-corridor hardware network**:

| Metric | Count | Details |
| --- | --- | --- |
| **Verified Stores (`shop`)** | **29** | Across **5 Bengaluru corridors** with real addresses, complex/floor/stall cues, phone numbers, hours, and verified GPS coordinates |
| **Component Families (`component_family`)** | **27** | Microcontrollers, sensors, displays, drivers/relays, passives, power rails, wiring/prototyping, robotics/actuators |
| **Catalog Variants (`component_variant`)** | **49** | Electrical specs (`logic_v`, `supply_v`, `output_v`, `peak_current_ma`, `regulator_max_ma`, `interfaces`), `packSize`, search aliases |
| **Shop Listings (`shop_listing`)** | **703** | Real price & stock status (`in_stock`, `low`, `out_of_stock`) across shops; 100% coverage of active catalog variants |
| **Price Observations (`price_observation`)** | **913** | Multi-source timestamped reports (`audit`, `retailer`, `checkout`, `receipt`, `crowd`) feeding confidence bands |
| **Substitution Edges (`substitution_edge`)** | **4** | Verified compatible swaps (e.g., 5V relay <-> 3.3V relay, DHT11 <-> DHT22, ESP32 30-pin <-> 38-pin) with `specDelta` |

#### The 5 Bengaluru Engineering Corridors (`clusterId`)
1. **`sp-road` — SP Road Central (10 stores):** Wholesale electronics hub (`Om Electronics`, `SP Road Robotics & Kits`, `Bangalore Circuit House`, `Mahaveer Electro Emporium`, `Silicon Components Centre`, `Vishwa Electronics & Spares`, `National Radio & Transistors`, `Balaji Components`, `RoboTech Pioneer Hub`, `Sri Krishna Sensors & Modules`).
2. **`south-west` — Mysore Rd / RR Nagar / Banashankari / Vijayanagar (5 stores; near RVCE, PESU, RNSIT):** `Probots Electronics`, `Tenet Technetronics`, `Ankith Electronics`, `Elcab Engineers`, `Darshan Electronics`.
3. **`south-east` — Jayanagar / BTM / Singasandra / Kasavanahalli (5 stores; near DSCE, IIIT-B, PES EC):** `Prakash Electronics`, `KiddyPi STEM & Robotics Lab`, `Indus Technotronics`, `Sharvi Electronics`, `Nasare Electronics & Robotics`.
4. **`north` — Mathikere / Yeshwanthpur / Sanjayanagar / Kalyan Nagar / Yelahanka (5 stores; near IISc, MSRIT, NMIT):** `Classic Electronics`, `G.M. Electricals`, `Spark Electronics`, `Robocraze`, `Centum Electronics (Yelahanka)`.
5. **`east` — Indiranagar / HAL / Mahadevapura / Whitefield (4 stores; near CMRIT, MVJ, NHCE):** `SemiComponent`, `Campus Component (HAL)`, `Star Automations (Mahadevapura)`, `RentAComponent`.

---

## 3. Core Algorithms & Engineering Architecture

### A. Two-Tier Messy BOM Normalization, Trigram Recovery & AI Cleanup (`src/core/normalize.ts`, `src/db/queries.ts`, `src/lib/ai/index.ts`)
Real student lists look like `- [ ] 220R resistor`, `• 22 AWG hookup wire, 3m`, `2xESP32`, Markdown tables `| Component | Qty |`, comma-separated lists, or raw WhatsApp messages (`"bro pls get me two esp32 30-pin and capacitive soil sensor"`).
- **Tier 1 — Deterministic Parser (`parseBomInput` / `parseBomLine`):** Strips markdown checkboxes/bullets/numbering (`- [ ]`, `1.`, `•`), parses Markdown tables, splits compound comma/semicolon item lists without breaking single-item spec commas (`2m silicone tubing, 6mm ID`), extracts all parenthetical notes (`(x2)` -> qty `2`, `(38-pin)` -> spec hint), handles word numbers (`two`), attached quantities (`2xESP32`), wire/tubing lengths (`3m`), AWG gauges, resistor shorthand (`220R` -> `220 ohm`), and guards hyphenated hardware features (`2-pin JST`, `3-wire servo`) from false quantity extraction.
- **Ambiguity Guards & Stage-4 Trigram Matching (`matchCatalogVariant`):** Reuses `parseBomLine` cleanly, stops ambiguous bare terms (`esp32`, `soil sensor`, `relay`, `arduino`, `display`, `wire`) with `method: "ambiguous"` (never polluting `unmatched_query`), and applies conservative Stage-4 `trigramSimilarity` (`>= 0.46`) for typo tolerance (`ardunio` / `capacitve`).
- **Tier 2 — Last-Resort AI BOM Cleanup (`cleanupBomWithFallback`):** When deterministic parsing yields empty output or `shouldRunAiBomCleanup` detects messy conversational prose / unsplit multi-item blobs, `POST /api/sessions` invokes the same `VertexGeminiAiProvider` (`cleanupMessyBomWithMeta`) with a dedicated strict cleanup prompt (only normalize/split items explicitly mentioned by the user, preserving ambiguities and uncatalogued demand, logging `[ENGI-MART AI] mode=cleanup ...` token telemetry).

### B. Electrical Compatibility Engine (`src/core/compatibility.ts`)
Checks electronics physics rather than naive keyword co-occurrence:
1. **Role Classification (`classifyComponentRole`):** Separates BOM items into `mcu`, `power`, and `peripheral` (using explicit family role plus structural spec fallback), avoiding false peripheral-to-peripheral or power-to-power bus checks.
2. **Logic Level Rule (`LogicLevelRule`):** Detects `5V` vs `3.3V` mismatches (`delta > 0.4V`), checks `input_5v_tolerant` flags, **exempts analog-only peripherals** (`isAdcOnlyPeripheral`: e.g. `Capacitive Soil Moisture Sensor v1.2` over `ADC`) so it does not wrongly demand an I2C digital `BSS138` shifter, and automatically clears digital `LogicLevelRule` errors when a bidirectional shifter (`level-shifter-4ch-bss138`) is present.
3. **Supply Voltage Rule (`VoltageRangeRule`):** Ensures every load's `[minV, maxV]` `supply_v` is satisfied by at least one power supply **or** a validly powered MCU dev-board's regulated onboard rail (`logic_v` + `regulator_max_ma`, e.g., ESP32 `5V VIN -> 3.3V LDO` powering a light `3.3V Relay` or `BME280`).
4. **Bus Match & Power Budget (`BusMatchRule`, `PowerBudgetRule`):** Verifies shared protocol support (`I2C`, `SPI`, `UART`, `GPIO`, `ADC`) and compares total peripheral peak draw against external supplies (or onboard MCU LDO capacity).

### C. Price Confidence & Freshness Banding (`src/core/confidence.ts`)
Computes `(priceBand, confidence, isStale)` across `price_observation` history:
- **Source weights:** `audit` (`1.0`) > `retailer` (`0.95`) > `receipt` (`0.90`) > `checkout` (`0.80`) > `crowd` (`0.55`).
- **Exponential recency decay:** Half-life weighting down older reports, interquartile (`p25–p75`) band suppression of extreme outliers, low-confidence flag (`< 0.45`), and an explicit **45-day stale cap (`confidence <= 0.30`)** shown directly in the UI.

### D. Corridor-Aware Basket Optimizer & Budget Cuts (`src/core/optimizer.ts`)
Solves every matched BOM into two competing actionable plans:
- **Pack-size rounding (`calculatePackRounding`):** Ordering `4x 5mm Red LEDs` rounds up to `1 billable pack (packSize=10)` so budget math reflects actual shop checkout prices.
- **Corridor scoping (`preferredClusterId`) & Transit Modeling:** Computes Haversine distance (`km`) and realistic intra- vs inter-corridor walking/transit minutes across shops.
- **Fastest Plan:** Minimizes number of shop visits (single-shop coverage when possible).
- **Cheapest Plan:** Evaluates 1-shop and 2-shop pairs with a **₹60 (`6000` paisa) cross-corridor penalty** whenever a split crosses different Bengaluru regions, preventing irrational cross-city trips for negligible rupee savings.
- **"Ways to fit budget" (`valueCuts`):** When total estimated cost exceeds `budgetPaisa`, automatically emits both **`drop_optional`** cuts (from `[Optional]` items with 1-click removal in workspace) and **`substitute`** savings cuts (comparing cheaper verified in-stock substitutes, with 1-click `Enable substitutes` toggle on Plans).

---

## 4. AI BOM Synthesis, Cache Optimization & Unmet Demand Loop

### Prompt Architecture & Token Telemetry (`src/lib/ai/index.ts`, `src/app/api/sessions/route.ts`)
- **Provider Abstraction:** Runs `VertexGeminiAiProvider` (`@google/genai`, `gemini-3.5-flash-lite`, `ThinkingLevel.LOW`, `temperature: 0.1`, Zod-derived `responseJsonSchema`) when `AI_PROVIDER=vertex`, seamlessly falling back to deterministic `MockAiProvider` on outage/timeout (`15s` cap).
- **Strict Electronics Scope:** `systemInstruction` explicitly bans non-electronic fabrication items (pots, soil, buckets, acrylic sheets, 3D-printed enclosures, glue guns, screws) and enforces all 5 electrical subsystems (`MCU`, `Sensors`, `Actuation/Drivers`, `Power Rail`, `Interconnects/Passives`).
- **Cache-Friendly Prefix Stability:** Catalog variants in `systemInstruction` are sorted deterministically by `canonicalSlug` with volatile runtime stock counts moved out to `userPrompt` so the `~3.4k`-token system prefix stays byte-identical across requests.
- **Telemetry Extraction & Logging (`AiUsageMetrics`):** `generateWithRetry()` extracts `usageMetadata` from Vertex (`inputTokens`, `cachedTokens`, `cacheHitPercent`, `reasoningTokens`, `outputTokens`, `totalTokens`), logs `[ENGI-MART AI] ...` server-side on every live request, and returns `ai.model` + `ai.usage` in `POST /api/sessions`.
  - *Observed live Vertex baseline (`gemini-3.5-flash-lite`, `global` endpoint, `ThinkingLevel.LOW`):* `inputTokens: 3386–3387`, `reasoningTokens: 0` (omitted by Vertex at `LOW`), `outputTokens: 654–674`, `totalTokens: 4040–4061`, `cachedTokens: 0` (`0%` — implicit caching did not hit on this `~3.4k`-token prefix yet; explicit Vertex `cachedContents` would be needed to force guaranteed cache hits).

### Unmet Electronics Demand Loop (`src/app/api/catalog/demand/route.ts` + `/retailer`)
- When a student asks for an electronic part absent from our 49-part catalog (`NEO-6M GPS Module`, `SX1278 LoRa Transceiver`, `PIR Motion Sensor`), the AI emits it cleanly with `candidateSlug` omitted and `POST /api/sessions` logs it in `unmatched_query` (while excluding ambiguous catalog terms like bare `esp32`).
- `GET /api/catalog/demand` normalizes quantities/whitespace (`normalizeDemandQuery`), filters spam/noise (`na`, `test`, `< 2` chars, non-alpha), aggregates `requestCount`, `ideaCount`, `bomCount`, `rawExamples`, and `lastRequestedAt` across up to 5,000 recent events.
- **Closed loop into `/retailer`:** Retailers see **"Top unmet student demand"** with a 1-click **"Stock this part"** action prefilling the new catalog variant & price listing form.

### 15-Idea Live Vertex AI Evaluation (`qa/ai-eval.mjs`)
Tested 15 distinct ideas (`5` Easy including 1 adversarial mechanical-trap prompt `"Plastic tub, soil, silicone tube, pump, moisture sensor"`, `5` Medium, `5` Advanced) plus `DEMAND-PROBE` against live Vertex AI:
- **AI BOM completeness & zero mechanical scope leaks:** **`15/15` (100%)**
- **Live Vertex execution (0 mock fallbacks):** **`15/15` (100%)**, avg latency **`2.65s`** (`2865ms` cold -> `2637ms` warm)
- **Catalog grounding rate:** **`109/112` (`97%`)**
- **Strict compatibility check (`0` engine errors):** Improved from `5/15` -> **`9/15`** after adding explicit level-shifter/supply prompt rules + ADC exemption + MCU onboard 3.3V LDO rail awareness (the remaining `6` caught real AI choices like `Arduino Uno` + `5V adapter` or `Arduino` + `3.3V TCRT5000` without shifter via `VoltageRangeRule` / `LogicLevelRule`).
- **`DEMAND-PROBE` verification:** Successfully emitted `NEO-6M GPS Module` and `SX1278 LoRa Transceiver Module` uncatalogued and surfaced them immediately in `GET /api/catalog/demand`.

---

## 5. Security, Auth, UX & Reliability Improvements

- **Auth & Ownership (`src/lib/auth/`):** Local `scrypt` password hashing, timing-safe comparison, HMAC-signed `HttpOnly` session cookies (`AUTH_SECRET`), `forgot-password` / `reset-password` flows, and strict account or `SHA-256` `X-Edit-Token` ownership checks on every mutation endpoint (`PATCH /api/sessions/[viewId]`, `PATCH/DELETE /api/bins/[viewId]`, `/api/retailer/*`).
- **Duplicate BOM Prevention (`/api/sessions`, `/api/bins`, `/bins`):** Signed-in identical `draft` BOM submissions reuse the existing session instead of cloning duplicates, `GET /api/bins` collapses exact duplicate `draft` signatures, and bin deletion cleans up stale `localStorage` tokens.
- **Catalog Multi-BOM Workflow (`/catalog`):** Dedicated Active BOM selector + `+ New BOM` input directly on Catalog, independent 2-column compare expansion (expanding one part no longer stretches its neighbor card), readable `14px`/`12.5px` offer rows.
- **Interactive Maps & Theme Reliability (`/stores`, `layout.tsx`, `sp-road-map.tsx`):**
  - Blocking `<head>` theme boot script + `prefers-color-scheme` CSS fallback eliminates white flash on dark-mode reload.
  - Scoped `Leaflet` canvas background & `keepBuffer: 6` eliminate zoom white flash; `lastBoundsSigRef` preserves user zoom/pan when clicking pins.
  - **`Streets | Satellite`** toggle (`OpenStreetMap` streets vs clean `Esri World_Imagery` + place labels without messy road overlays), Bengaluru region dropdown (`?corridor=` synced without Next.js 16 `useSearchParams` prerender errors), `Expand map` keyboard/wheel zoom toggle, and an eye-level **"Selected pin ... Jump to store card"** banner when a selected store card sits off-screen.
  - Clean Home page tabs (**`Enter parts list`** with soft placeholder example vs **`Describe idea`** with distinct AI quick-starter chips) and text-only `ENGI-MART` wordmark paired with the 5-corridor summary card.

---

## 6. Verification Summary

| Check | Command | Latest Result |
| --- | --- | --- |
| **Static Typecheck** | `pnpm typecheck` (`tsc --noEmit`) | **0 errors** |
| **Unit & Integration Tests** | `pnpm test` (`vitest run`) | **6/6 files, 30/30 tests passed** (`demo-data`, `core`, `ai`, `ai-demand`, `api`, `auth-retailer`) |
| **Production Build** | `pnpm build` (`next build`) | **38/38 routes** built cleanly |
| **Playwright E2E + Mobile** | `QA_BASE_URL=http://localhost:3005 node qa/integration.mjs` | **0 errors, 0 horizontal overflows** (`390px` & `320px`) across all pages |
| **Live AI Eval** | `npx tsx --env-file=.env qa/ai-eval.mjs` | **15/15** complete & leak-free, **15/15** live Vertex, **`DEMAND-PROBE` verified** |

---

## 7. Anticipated Mentor Questions & Concise Answers

1. **Why use a deterministic rules engine (`compatibility.ts`, `optimizer.ts`) alongside Vertex AI instead of letting the LLM output final prices, compatibility, and shop routes?**  
   LLMs hallucinate stock, rupee prices, and electrical pinouts. Vertex AI handles open-ended intent decomposition into candidate hardware modules, while deterministic TypeScript + Postgres owns **grounding**, **Ohm's-law / voltage / bus physics**, **exact shop inventory**, and **multi-stop cost optimization**. Even if the LLM makes a suboptimal pairing (e.g., `Arduino 5V` + `TCRT5000 3.3V`), our compatibility engine catches it deterministically before the student buys the part.

2. **How do you handle parts a student asks for that aren't in your 49-item catalog?**  
   Ambiguous queries for stocked items (`"esp32"`, `"soil sensor"`) trigger an inline choice (`Needs choice`), never false demand. Truly unstocked electronic parts (`"NEO-6M GPS"`, `"SX1278 LoRa"`) are marked `Not in catalog`, logged cleanly to `unmatched_query`, excluded from `Source separately` blockers, and surfaced in `GET /api/catalog/demand` for local retailers to stock with one click.

3. **How do you stop crowdsourced student price reports from corrupting shop prices?**  
   Every price report carries source provenance weighted by trust (`audit 1.0 > retailer 0.95 > receipt 0.90 > crowd 0.55`), exponential time decay, interquartile outlier suppression (`p25–p75`), and a hard **45-day stale confidence cap (`<= 0.30`)** that flags outdated prices visually.

4. **Why not send a student across Bengaluru (e.g., RVCE to Whitefield) if a single part is ₹10 cheaper?**  
   In `solveBasket()`, `Cheapest` applies Haversine travel-time modeling plus an explicit **₹60 (`6000` paisa) cross-corridor penalty** whenever a 2-shop split crosses Bengaluru regions, and users can filter plans directly by their preferred corridor (`sp-road`, `south-west`, `south-east`, `north`, `east`).

5. **What did you observe about Gemini prompt caching & token costs in practice?**  
   We wired `usageMetadata` capture into `src/lib/ai/index.ts` and `POST /api/sessions`. Our deterministic catalog ordering keeps the `~3,387`-token `systemInstruction` prefix byte-identical, output averages `~654–674` tokens (`~2.65s` latency), and `thoughtsTokenCount` is `0` under `ThinkingLevel.LOW`. Live telemetry also showed `cachedContentTokenCount` was `0` via implicit caching at `~3.4k` tokens on `gemini-3.5-flash-lite` (`global`) — so telemetry makes caching observable in production rather than assumed, and tells us when explicit Vertex `cachedContents` would pay off as the catalog grows.

6. **How did you solve dark-mode/map flickering and Next.js 16 static prerendering errors?**  
   Theme flash came from `next/script` hydrating after first paint; moving a minimal synchronous theme script directly into `<head>` + `@media (prefers-color-scheme: dark)` CSS sets background colors before paint. Next.js 16 `cacheComponents` disallowed un-suspensed `useSearchParams()`, which we replaced with clean `window.location.search` / `history.replaceState` sync on `/stores`, allowing all `38/38` routes to build cleanly.

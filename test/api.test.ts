import { describe, it, expect } from "vitest";
import { GET as healthGet } from "../src/app/api/health/route";
import { GET as searchGet } from "../src/app/api/catalog/search/route";
import { POST as sessionsPost } from "../src/app/api/sessions/route";
import { GET as sessionGet, PATCH as sessionsPatch } from "../src/app/api/sessions/[viewId]/route";
import { GET as runSheetGet } from "../src/app/api/sessions/[viewId]/run-sheet/route";
import { POST as feedbackPost } from "../src/app/api/sessions/[viewId]/feedback/route";
import { POST as planSelectionPost } from "../src/app/api/sessions/[viewId]/plan-selection/route";
import { POST as subOverridePost } from "../src/app/api/sessions/[viewId]/substitution-override/route";
import { getWorkspace } from "../src/server/workspace";
import { db } from "../src/db";
import { matchOverride, planSelection, priceObservation, shopListing, substitutionOverride } from "../src/db/schema";
import { and, eq } from "drizzle-orm";
import { NextRequest } from "next/server";

describe("API Route Handlers Integration", () => {
  it("GET /api/health returns database: connected", async () => {
    const res = await healthGet();
    const data = await res.json();
    expect(res.status).toBe(200);
    expect(data.status).toBe("ok");
    expect(data.database).toBe("connected");
  });

  it("GET /api/catalog/search?q=esp32 returns matching variants", async () => {
    const req = new NextRequest("http://localhost:3000/api/catalog/search?q=esp32");
    const res = await searchGet(req);
    const data = await res.json();
    expect(res.status).toBe(200);
    expect(data.count).toBeGreaterThan(0);
    expect(data.results[0].canonicalSlug).toContain("esp32");
  });

  it("Canonical 7-line BOM matches all 7 seeded variants with proper quantities and slugs", async () => {
    const canonicalBom = [
      "1x ESP32 DevKit",
      "1x capacitive soil moisture sensor",
      "1x 5V relay module",
      "1x 3-6V submersible pump",
      "2m silicone tubing 6mm ID",
      "40x jumper wires male-male",
      "1x 5V 2A DC adapter",
    ].join("\n");

    const req = new NextRequest("http://localhost:3000/api/sessions", {
      method: "POST",
      body: JSON.stringify({
        mode: "bom",
        title: "Smart Plant Watering System",
        rawText: canonicalBom,
        budgetPaisa: 150000,
      }),
    });

    const res = await sessionsPost(req);
    expect(res.status).toBe(201);
    const data = await res.json();

    expect(data.items.length).toBe(7);

    // Verify all 7 items are matched
    for (const item of data.items) {
      expect(item.matchedVariantId).not.toBeNull();
      expect(item.canonicalSlug).toBeDefined();
    }

    const slugs = data.items.map((i: any) => i.canonicalSlug);
    expect(slugs).toContain("esp32-wroom-32-30pin");
    expect(slugs).toContain("soil-sensor-capacitive-v12");
    expect(slugs).toContain("relay-module-5v-1ch");
    expect(slugs).toContain("pump-submersible-3-6v");
    expect(slugs).toContain("silicone-tubing-6mm-id");
    expect(slugs).toContain("jumper-wires-mm-40");
    expect(slugs).toContain("power-adapter-5v2a-dc");

    // Verify GET /api/sessions/[viewId] returns session metadata and price bands
    const viewId = data.viewId;
    const getReq = new NextRequest(`http://localhost:3000/api/sessions/${viewId}`);
    const getRes = await sessionGet(getReq, { params: Promise.resolve({ viewId }) });
    expect(getRes.status).toBe(200);
    const getData = await getRes.json();

    expect(getData.session.title).toBe("Smart Plant Watering System");
    expect(getData.session.budgetRupees).toBe(1500);
    expect(getData.items.length).toBe(7);
    expect(getData.items[0].displayName).toBeDefined();
    expect(getData.items[0].priceBand).toBeDefined();
    expect(getData.items[0].priceBand.priceLow).toBeGreaterThan(0);

    // Verify run-sheet returns human readable item names (NOT raw UUIDs)
    const runSheetReq = new NextRequest(`http://localhost:3000/api/sessions/${viewId}/run-sheet`);
    const runSheetRes = await runSheetGet(runSheetReq, { params: Promise.resolve({ viewId }) });
    expect(runSheetRes.status).toBe(200);
    const runSheetData = await runSheetRes.json();

    expect(runSheetData.fastestPlan).toBeDefined();
    expect(runSheetData.fastestPlan.stops.length).toBeGreaterThan(0);

    const firstStop = runSheetData.fastestPlan.stops[0];
    expect(firstStop.shopName).toBeDefined();
    expect(firstStop.items.length).toBeGreaterThan(0);

    // Check item name does NOT equal variantId UUID
    const firstItem = firstStop.items[0];
    expect(firstItem.name).not.toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
    expect(firstItem.billablePacks).toBeGreaterThanOrEqual(1);
  });

  it("Ambiguity handling: generic 'soil sensor' and 'esp32' remain ambiguous", async () => {
    const ambiguousBom = "1x soil sensor\n1x esp32";
    const req = new NextRequest("http://localhost:3000/api/sessions", {
      method: "POST",
      body: JSON.stringify({
        mode: "bom",
        title: "Ambiguous Test",
        rawText: ambiguousBom,
      }),
    });

    const res = await sessionsPost(req);
    expect(res.status).toBe(201);
    const data = await res.json();

    expect(data.items.length).toBe(2);
    // Both generic items should be flagged ambiguous without a forced match
    expect(data.items[0].matchedVariantId).toBeNull();
    expect(data.items[0].matchMethod).toBe("ambiguous");
    expect(data.items[1].matchedVariantId).toBeNull();
    expect(data.items[1].matchMethod).toBe("ambiguous");
  });

  it("GET /api/sessions/[viewId] returns 404 for unknown session", async () => {
    const req = new NextRequest("http://localhost:3000/api/sessions/nonexistent_token_999");
    const res = await sessionGet(req, {
      params: Promise.resolve({ viewId: "nonexistent_token_999" }),
    });
    expect(res.status).toBe(404);
    const data = await res.json();
    expect(data.error).toBe("Session not found");
  });

  it("Full session lifecycle: create BOM, patch session, get run-sheet, submit feedback", async () => {
    // 1. Create session with BOM text
    const createReq = new NextRequest("http://localhost:3000/api/sessions", {
      method: "POST",
      body: JSON.stringify({
        mode: "bom",
        title: "Test Line Follower Project",
        rawText: "1x ESP32 DevKit\n1x 5V relay module\n4x 5mm Red LEDs (pack of 10)",
        budgetPaisa: 50000,
      }),
    });
    const createRes = await sessionsPost(createReq);
    expect(createRes.status).toBe(201);
    const createdData = await createRes.json();
    expect(createdData.viewId).toBeDefined();
    expect(createdData.editToken).toBeDefined();
    expect(createdData.items.length).toBe(3);

    const { viewId, editToken } = createdData;

    // 2. Patch session with edit token
    const patchReq = new NextRequest(`http://localhost:3000/api/sessions/${viewId}`, {
      method: "PATCH",
      headers: {
        "x-edit-token": editToken,
      },
      body: JSON.stringify({
        title: "Updated Line Follower Project",
        budgetPaisa: 60000,
      }),
    });
    const patchRes = await sessionsPatch(patchReq, {
      params: Promise.resolve({ viewId }),
    });
    expect(patchRes.status).toBe(200);
    const patchData = await patchRes.json();
    expect(patchData.session.title).toBe("Updated Line Follower Project");

    // 3. Test unauthorized patch (wrong edit token)
    const unauthorizedReq = new NextRequest(`http://localhost:3000/api/sessions/${viewId}`, {
      method: "PATCH",
      headers: {
        "x-edit-token": "wrong-token",
      },
      body: JSON.stringify({ title: "Hack" }),
    });
    const unauthRes = await sessionsPatch(unauthorizedReq, {
      params: Promise.resolve({ viewId }),
    });
    expect(unauthRes.status).toBe(403);

    // 4. Get run-sheet
    const runSheetReq = new NextRequest(`http://localhost:3000/api/sessions/${viewId}/run-sheet`);
    const runSheetRes = await runSheetGet(runSheetReq, {
      params: Promise.resolve({ viewId }),
    });
    expect(runSheetRes.status).toBe(200);
    const runSheetData = await runSheetRes.json();
    expect(runSheetData.fastestPlan).toBeDefined();
    expect(runSheetData.cheapestPlan).toBeDefined();
    expect(runSheetData.fastestPlan.stops.length).toBeGreaterThan(0);

    // 5. Submit feedback
    const firstItemId = createdData.items[0].id;
    const feedbackReq = new NextRequest(`http://localhost:3000/api/sessions/${viewId}/feedback`, {
      method: "POST",
      body: JSON.stringify({
        bomItemId: firstItemId,
        found: true,
        pricePaidPaisa: 28000,
        priceSentiment: "fair",
        note: "Stall #14 had stock on the rack",
      }),
    });
    const feedbackRes = await feedbackPost(feedbackReq, {
      params: Promise.resolve({ viewId }),
    });
    expect(feedbackRes.status).toBe(201);
    const feedbackData = await feedbackRes.json();
    expect(feedbackData.success).toBe(true);
  });

  it("Phase 2: enforces 401 on missing token, re-matches edited rows, resolves ambiguous parts with match_override, and computes compatibility warnings", async () => {
    const createReq = new NextRequest("http://localhost:3000/api/sessions", {
      method: "POST",
      body: JSON.stringify({
        mode: "bom",
        title: "Phase 2 Edit & Compatibility Test",
        rawText: "1x esp32\n1x 5V relay module",
        budgetPaisa: 100000,
      }),
    });
    const createRes = await sessionsPost(createReq);
    expect(createRes.status).toBe(201);
    const created = await createRes.json();
    const { viewId, editToken } = created;

    // 1. Missing X-Edit-Token -> 401
    const missingTokenRes = await sessionsPatch(
      new NextRequest(`http://localhost:3000/api/sessions/${viewId}`, {
        method: "PATCH",
        body: JSON.stringify({ title: "No token" }),
      }),
      { params: Promise.resolve({ viewId }) }
    );
    expect(missingTokenRes.status).toBe(401);

    // 2. Search for ESP32 30-pin variant and resolve the ambiguous row
    const searchRes = await searchGet(
      new NextRequest("http://localhost:3000/api/catalog/search?q=esp32-wroom-32-30pin")
    );
    const searchData = await searchRes.json();
    const esp32VariantId = searchData.results[0].id as string;

    const patchRes = await sessionsPatch(
      new NextRequest(`http://localhost:3000/api/sessions/${viewId}`, {
        method: "PATCH",
        headers: { "x-edit-token": editToken },
        body: JSON.stringify({
          maxStops: 1,
          items: [
            {
              id: created.items[0].id,
              rawText: "1x esp32",
              qty: 1,
              matchedVariantId: esp32VariantId,
              userConfirmed: true,
            },
            {
              id: created.items[1].id,
              rawText: "1x 5V relay module",
              qty: 1,
            },
            {
              rawText: "1x capacitive soil moisture sensor",
              qty: 1,
            },
          ],
        }),
      }),
      { params: Promise.resolve({ viewId }) }
    );
    expect(patchRes.status).toBe(200);
    const patched = await patchRes.json();
    expect(patched.session.maxStops).toBe(1);
    expect(patched.items).toHaveLength(3);
    expect(patched.items[0].matchedVariantId).toBe(esp32VariantId);
    expect(patched.items[0].userConfirmed).toBe(true);
    expect(patched.items[2].matchedVariantId).toBeTruthy();

    // 3. Verify workspace computes LogicLevelRule warning (ESP32 3.3V + 5V relay) with fix suggestion
    const workspace = await getWorkspace(viewId);
    expect(workspace).not.toBeNull();
    expect(workspace!.compatibilityWarnings.some((w) => w.rule === "LogicLevelRule")).toBe(true);
    const logicWarning = workspace!.compatibilityWarnings.find((w) => w.rule === "LogicLevelRule");
    expect(logicWarning?.fix?.variantId).toBeTruthy();

    // 4. Verify match_override was recorded
    const overrides = await db
      .select()
      .from(matchOverride)
      .where(eq(matchOverride.sessionId, workspace!.session.id));
    expect(overrides.length).toBeGreaterThanOrEqual(1);
  });

  it("Phase 3: records shop-specific feedback updating listing confidence, records plan_selection, and resolves substitutes with overrides", async () => {
    const createRes = await sessionsPost(
      new NextRequest("http://localhost:3000/api/sessions", {
        method: "POST",
        body: JSON.stringify({
          mode: "bom",
          title: "Phase 3 Loop Test",
          rawText: "1x ESP32 DevKit (30-pin)\n1x 5V relay module",
          budgetPaisa: 100000,
        }),
      })
    );
    expect(createRes.status).toBe(201);
    const created = await createRes.json();
    const { viewId } = created;

    const wsInitial = await getWorkspace(viewId);
    expect(wsInitial).not.toBeNull();
    const espItem = wsInitial!.items[0];
    const relayItem = wsInitial!.items[1];
    expect(relayItem.substitutes.length).toBeGreaterThan(0);

    // Pick a real shop carrying the ESP32 listing
    const targetOffer = espItem.offers[0];
    expect(targetOffer).toBeDefined();

    // Submit feedback with explicit shopId and verify observation + listing update
    const fbRes = await feedbackPost(
      new NextRequest(`http://localhost:3000/api/sessions/${viewId}/feedback`, {
        method: "POST",
        body: JSON.stringify({
          bomItemId: espItem.id,
          shopId: targetOffer.shopId,
          found: true,
          pricePaidPaisa: 24500,
          priceSentiment: "fair",
          note: "Verified counter price",
        }),
      }),
      { params: Promise.resolve({ viewId }) }
    );
    expect(fbRes.status).toBe(201);
    const fbData = await fbRes.json();
    expect(fbData.observationId).toBeTruthy();
    expect(fbData.updatedListingConfidence).toBeGreaterThan(0);

    const obsRows = await db
      .select()
      .from(priceObservation)
      .where(
        and(
          eq(priceObservation.sessionId, wsInitial!.session.id),
          eq(priceObservation.shopId, targetOffer.shopId)
        )
      );
    expect(obsRows.length).toBeGreaterThanOrEqual(1);

    const [updatedListing] = await db
      .select()
      .from(shopListing)
      .where(eq(shopListing.id, targetOffer.id));
    expect(updatedListing.pricePaisa).toBe(24500);
    expect(updatedListing.source).toBe("student");

    // Record plan selection
    const planSelRes = await planSelectionPost(
      new NextRequest(`http://localhost:3000/api/sessions/${viewId}/plan-selection`, {
        method: "POST",
        body: JSON.stringify({ planType: "cheapest" }),
      }),
      { params: Promise.resolve({ viewId }) }
    );
    expect(planSelRes.status).toBe(201);
    const selRows = await db
      .select()
      .from(planSelection)
      .where(eq(planSelection.sessionId, wsInitial!.session.id));
    expect(selRows).toHaveLength(1);
    expect(selRows[0].planType).toBe("cheapest");

    // Record substitution override and verify allowSubstitutes workspace loads cleanly
    const subTarget = relayItem.substitutes[0];
    const subOverrideRes = await subOverridePost(
      new NextRequest(`http://localhost:3000/api/sessions/${viewId}/substitution-override`, {
        method: "POST",
        body: JSON.stringify({
          recommendedVariantId: subTarget.toVariantId,
          chosenVariantId: relayItem.variant!.id,
          reason: "Prefer original 5V relay",
        }),
      }),
      { params: Promise.resolve({ viewId }) }
    );
    expect(subOverrideRes.status).toBe(201);
    const subRows = await db
      .select()
      .from(substitutionOverride)
      .where(eq(substitutionOverride.sessionId, wsInitial!.session.id));
    expect(subRows).toHaveLength(1);

    const wsWithSubs = await getWorkspace(viewId, { allowSubstitutes: true });
    expect(wsWithSubs?.allowSubstitutes).toBe(true);
  });

  it("recovers ultra-messy WhatsApp prose BOMs via AI cleanup and typo trigram matching", async () => {
    const messyReq = new NextRequest("http://localhost:3000/api/sessions", {
      method: "POST",
      body: JSON.stringify({
        mode: "bom",
        title: "Messy Prose Cleanup Test",
        rawText: "bro pls get me two esp32 30-pin and one capacitive soil sensor plus 5v relay module",
      }),
    });
    const res = await sessionsPost(messyReq);
    expect(res.status).toBe(201);
    const data = await res.json();
    expect(data.ai?.mode).toBe("cleanup");
    expect(data.items.some((i: { canonicalSlug: string | null }) => i.canonicalSlug === "esp32-wroom-32-30pin")).toBe(true);
    expect(data.items.some((i: { canonicalSlug: string | null }) => i.canonicalSlug === "soil-sensor-capacitive-v12")).toBe(true);
  });
});

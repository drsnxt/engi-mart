import { describe, it, expect } from "vitest";
import { NextRequest } from "next/server";
import { eq, inArray } from "drizzle-orm";
import { db } from "../src/db";
import { bomSession, unmatchedQuery } from "../src/db/schema";
import { GET as demandGet, normalizeDemandQuery } from "../src/app/api/catalog/demand/route";
import { POST as sessionsPost } from "../src/app/api/sessions/route";

describe("Unmet Electronics Demand Analytics (GET /api/catalog/demand)", () => {
  it("normalizes quantities and spacing without corrupting electrical specs", () => {
    expect(normalizeDemandQuery("1x  555   Timer IC")).toBe("555 timer ic");
    expect(normalizeDemandQuery("2x PIR Motion Sensor")).toBe("pir motion sensor");
    expect(normalizeDemandQuery("10pcs Active Piezo Buzzer")).toBe("active piezo buzzer");
    expect(normalizeDemandQuery("2m silicone tubing")).toBe("silicone tubing");
    expect(normalizeDemandQuery("5V relay module")).toBe("5v relay module");
    expect(normalizeDemandQuery("18650 Li-ion cell")).toBe("18650 li-ion cell");
  });

  it("aggregates unmatched items across BOM/Idea sessions, filters short noise, and respects limits", async () => {
    const createdSessionIds: string[] = [];
    const createdUnmatchedIds: string[] = [];
    const uniqueTag = `demandtest-${Date.now()}`;
    const missingPartA = `1x ${uniqueTag} SX1278 LoRa Radio`;
    const missingPartAAlt = `2x   ${uniqueTag}  sx1278 lora radio `;
    const missingPartB = `1x ${uniqueTag} Rotary Encoder Module`;

    try {
      // 1. Submit a real BOM session containing ambiguous parts (esp32, soil sensor) + uncatalogued electronics parts
      const bomRes = await sessionsPost(
        new NextRequest("http://localhost:3000/api/sessions", {
          method: "POST",
          body: JSON.stringify({
            mode: "bom",
            title: "Demand Analytics Test BOM",
            rawText: `1x esp32\n1x soil sensor\n${missingPartA}\n${missingPartB}`,
          }),
        })
      );
      expect(bomRes.status).toBe(201);
      const bomData = await bomRes.json();
      const [sessionRow] = await db
        .select({ id: bomSession.id })
        .from(bomSession)
        .where(eq(bomSession.publicToken, bomData.viewId));
      expect(sessionRow).toBeDefined();
      createdSessionIds.push(sessionRow.id);

      // Ambiguous-but-stocked items must NOT be recorded in unmatched_query for this session
      const sessionUnmatched = await db
        .select({ query: unmatchedQuery.query })
        .from(unmatchedQuery)
        .where(eq(unmatchedQuery.sessionId, sessionRow.id));
      const sessionQueries = sessionUnmatched.map((r) => r.query.toLowerCase());
      expect(sessionQueries).not.toContain("1x esp32");
      expect(sessionQueries).not.toContain("1x soil sensor");

      // Give any concurrent DB writes a moment before adding synthetic idea/noise rows
      await new Promise((r) => setTimeout(r, 50));

      // 2. Insert matching idea-mode unmatched occurrences + trivial <2 char/spam noise
      const inserted = await db
        .insert(unmatchedQuery)
        .values([
          { query: missingPartAAlt, source: "idea", sessionId: sessionRow.id },
          { query: `${uniqueTag} sx1278 lora radio`, source: "idea", sessionId: sessionRow.id },
          { query: "x", source: "bom", sessionId: sessionRow.id },
          { query: "1x a", source: "bom", sessionId: sessionRow.id },
          { query: "n/a", source: "bom", sessionId: sessionRow.id },
        ])
        .returning({ id: unmatchedQuery.id });
      for (const row of inserted) {
        createdUnmatchedIds.push(row.id);
      }

      // 3. Query GET /api/catalog/demand
      const res = await demandGet(
        new NextRequest("http://localhost:3000/api/catalog/demand?limit=50")
      );
      expect(res.status).toBe(200);
      const data = await res.json();

      expect(data.totalUnmatchedEvents).toBeGreaterThanOrEqual(4);
      expect(data.uniquePartsRequested).toBeGreaterThanOrEqual(2);
      expect(Array.isArray(data.topMissingParts)).toBe(true);
      expect(data.topMissingParts.length).toBeLessThanOrEqual(50);

      const loraKey = `${uniqueTag} sx1278 lora radio`;
      const encoderKey = `${uniqueTag} rotary encoder module`;

      const loraRow = data.topMissingParts.find(
        (p: { normalizedQuery: string }) => p.normalizedQuery === loraKey
      );
      const encoderRow = data.topMissingParts.find(
        (p: { normalizedQuery: string }) => p.normalizedQuery === encoderKey
      );

      expect(loraRow).toBeDefined();
      expect(loraRow.requestCount).toBe(3);
      expect(loraRow.bomCount).toBe(1);
      expect(loraRow.ideaCount).toBe(2);
      expect(loraRow.rawExamples.length).toBeGreaterThanOrEqual(2);
      expect(typeof loraRow.lastRequestedAt).toBe("string");

      expect(encoderRow).toBeDefined();
      expect(encoderRow.requestCount).toBe(1);

      // Noise queries must be excluded
      const noiseKeys = data.topMissingParts.map(
        (p: { normalizedQuery: string }) => p.normalizedQuery
      );
      expect(noiseKeys).not.toContain("x");
      expect(noiseKeys).not.toContain("a");
      expect(noiseKeys).not.toContain("n/a");

      // Descending order check
      const counts = data.topMissingParts.map(
        (p: { requestCount: number }) => p.requestCount
      );
      for (let i = 1; i < counts.length; i++) {
        expect(counts[i - 1]).toBeGreaterThanOrEqual(counts[i]);
      }

      // Limit query parameter respected
      const limitedRes = await demandGet(
        new NextRequest("http://localhost:3000/api/catalog/demand?limit=1")
      );
      const limitedData = await limitedRes.json();
      expect(limitedData.topMissingParts.length).toBe(1);
    } finally {
      if (createdUnmatchedIds.length > 0) {
        await db
          .delete(unmatchedQuery)
          .where(inArray(unmatchedQuery.id, createdUnmatchedIds));
      }
      if (createdSessionIds.length > 0) {
        await db
          .delete(unmatchedQuery)
          .where(inArray(unmatchedQuery.sessionId, createdSessionIds));
        await db
          .delete(bomSession)
          .where(inArray(bomSession.id, createdSessionIds));
      }
    }
  });
});

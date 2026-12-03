import { describe, it, expect } from "vitest";
import {
  bomItems,
  demoSession,
  planRuns,
  plans,
  planTotal,
  stopTotal,
} from "../src/lib/mock-data";

describe("Demo dataset invariants", () => {
  it("keeps demoSession counts and recommended totals aligned with plans", () => {
    const recommended = plans.find((p) => p.recommended) ?? plans[0];
    expect(demoSession.itemCount).toBe(bomItems.length);
    expect(demoSession.mappedCount).toBe(bomItems.length);
    expect(demoSession.stops).toBe(recommended.shops);
    expect(demoSession.walkingMinutes).toBe(recommended.walkingMinutes);
    expect(demoSession.confidence).toBe(recommended.confidence);
    expect(demoSession.estimateLow).toBe(recommended.totalLow);
    expect(demoSession.estimateHigh).toBe(recommended.totalHigh);
  });

  it("derives each plan total, stops, walking time, and coverage from planRuns", () => {
    for (const plan of plans) {
      const stops = planRuns[plan.key];
      const expectedTotal = planTotal(plan.key);
      expect(plan.totalLow).toBe(expectedTotal.low);
      expect(plan.totalHigh).toBe(expectedTotal.high);
      expect(plan.shops).toBe(stops.length);
      expect(plan.walkingMinutes).toBe(
        stops.reduce((sum, stop) => sum + stop.minutes, 0)
      );

      const covered = new Set(
        stops.flatMap((stop) => stop.items.map((item) => item.id))
      );
      expect(plan.coverage).toBe(`${covered.size} / ${bomItems.length}`);
      expect(covered.size + plan.missingItems.length).toBe(bomItems.length);

      for (const stop of stops) {
        const sub = stopTotal(stop);
        expect(sub.low).toBeGreaterThan(0);
        expect(sub.high).toBeGreaterThanOrEqual(sub.low);
      }
    }
  });

  it("ensures every run-sheet item price and qty matches canonical bomItems", () => {
    const bomById = new Map(bomItems.map((item) => [item.id, item]));
    for (const stops of Object.values(planRuns)) {
      for (const stop of stops) {
        for (const item of stop.items) {
          const canonical = bomById.get(item.id);
          expect(canonical).toBeDefined();
          expect(item.qty).toBe(canonical?.qty);
          expect(item.priceLow).toBe(canonical?.priceLow);
          expect(item.priceHigh).toBe(canonical?.priceHigh);
        }
      }
    }
  });
});

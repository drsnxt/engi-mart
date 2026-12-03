import { NextRequest, NextResponse } from "next/server";
import { desc } from "drizzle-orm";
import { db } from "@/db";
import { unmatchedQuery } from "@/db/schema";

const IGNORED_NOISE_TOKENS = new Set([
  "na",
  "n/a",
  "none",
  "null",
  "nil",
  "test",
  "asdf",
  "xxx",
]);

export function normalizeDemandQuery(raw: string): string {
  const collapsed = raw.trim().replace(/\s+/g, " ").toLowerCase();
  const stripped = collapsed
    .replace(/^\d+\s*(?:x|pcs?|pieces?|nos?|units?|m)\b\s*/i, "")
    .trim();
  return stripped;
}

function isValidDemandQuery(normalized: string): boolean {
  if (normalized.length < 2) return false;
  if (!/[a-z]/i.test(normalized)) return false;
  if (IGNORED_NOISE_TOKENS.has(normalized)) return false;
  return true;
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const requestedLimit = Number(searchParams.get("limit") ?? "50");
    const topLimit =
      Number.isFinite(requestedLimit) && requestedLimit > 0
        ? Math.min(50, Math.floor(requestedLimit))
        : 50;

    // Bounded fast scan over append-only unmatched_query logs (no heavy joins)
    const rows = await db
      .select({
        query: unmatchedQuery.query,
        source: unmatchedQuery.source,
        createdAt: unmatchedQuery.createdAt,
      })
      .from(unmatchedQuery)
      .orderBy(desc(unmatchedQuery.createdAt))
      .limit(5000);

    type DemandBucket = {
      normalizedQuery: string;
      rawExamples: string[];
      rawExampleSet: Set<string>;
      requestCount: number;
      ideaCount: number;
      bomCount: number;
      lastRequestedAt: Date;
    };

    const buckets = new Map<string, DemandBucket>();
    let totalUnmatchedEvents = 0;

    for (const row of rows) {
      const normalized = normalizeDemandQuery(row.query);
      if (!isValidDemandQuery(normalized)) continue;

      totalUnmatchedEvents++;
      const trimmedRaw = row.query.trim().replace(/\s+/g, " ");
      const isIdea = row.source === "idea";

      let bucket = buckets.get(normalized);
      if (!bucket) {
        bucket = {
          normalizedQuery: normalized,
          rawExamples: [],
          rawExampleSet: new Set<string>(),
          requestCount: 0,
          ideaCount: 0,
          bomCount: 0,
          lastRequestedAt: row.createdAt,
        };
        buckets.set(normalized, bucket);
      }

      bucket.requestCount++;
      if (isIdea) {
        bucket.ideaCount++;
      } else {
        bucket.bomCount++;
      }
      if (row.createdAt > bucket.lastRequestedAt) {
        bucket.lastRequestedAt = row.createdAt;
      }
      if (!bucket.rawExampleSet.has(trimmedRaw) && bucket.rawExamples.length < 5) {
        bucket.rawExampleSet.add(trimmedRaw);
        bucket.rawExamples.push(trimmedRaw);
      }
    }

    const sorted = Array.from(buckets.values()).sort((a, b) => {
      if (b.requestCount !== a.requestCount) {
        return b.requestCount - a.requestCount;
      }
      const timeDiff = b.lastRequestedAt.getTime() - a.lastRequestedAt.getTime();
      if (timeDiff !== 0) return timeDiff;
      return a.normalizedQuery.localeCompare(b.normalizedQuery);
    });

    const topMissingParts = sorted.slice(0, topLimit).map((b) => ({
      normalizedQuery: b.normalizedQuery,
      rawExamples: b.rawExamples,
      requestCount: b.requestCount,
      ideaCount: b.ideaCount,
      bomCount: b.bomCount,
      lastRequestedAt: b.lastRequestedAt.toISOString(),
    }));

    return NextResponse.json({
      totalUnmatchedEvents,
      uniquePartsRequested: sorted.length,
      topMissingParts,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json(
      { error: "Failed to load unmet catalog demand", message },
      { status: 500 }
    );
  }
}

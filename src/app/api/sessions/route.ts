import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq, inArray } from "drizzle-orm";
import { db } from "../../../db";
import { bomSession, bomItem, unmatchedQuery } from "../../../db/schema";
import { createSessionSchema } from "../../../lib/validation";
import { generateViewId, generateEditToken, hashEditToken } from "../../../lib/tokens";
import { getCurrentUser } from "../../../lib/auth";
import { parseBomInput } from "../../../core/normalize";
import { evaluateCompatibility, type ComponentRole } from "../../../core/compatibility";
import type { ComponentSpecs } from "../../../core/types";
import {
  cleanupBomWithFallback,
  parseIdeaWithFallback,
  shouldRunAiBomCleanup,
  type AiUsageMetrics,
  type CatalogPromptHint,
} from "../../../lib/ai";
import { getFullCatalog, matchCatalogVariant, type CatalogVariantWithFamily } from "../../../db/queries";

function buildCatalogHints(catalog: CatalogVariantWithFamily[]): CatalogPromptHint[] {
  return catalog.map((c) => {
    const s = (c.specs ?? {}) as Record<string, unknown>;
    const parts: string[] = [];
    if (typeof s.logic_v === "number") parts.push(`${s.logic_v}V logic`);
    if (typeof s.output_v === "number") parts.push(`out ${s.output_v}V`);
    if (Array.isArray(s.supply_v) && s.supply_v.length === 2) {
      parts.push(`supply ${s.supply_v[0]}-${s.supply_v[1]}V`);
    }
    return {
      slug: c.canonicalSlug,
      name: c.displayName,
      category: c.category,
      packSize: c.packSize,
      unitLabel: c.unitLabel,
      inStockShopCount: c.inStockShopCount,
      electricalSpec: parts.length > 0 ? parts.join(", ") : undefined,
    };
  });
}

type DraftMatchRow = {
  rawText: string;
  qty: number;
  matchedVariantId: string | null;
  matchConfidence: string | null;
  matchMethod: string | null;
  userConfirmed: boolean;
  note: string | null;
  sortOrder: number;
};

function repairIdeaDraftCompatibility(
  items: DraftMatchRow[],
  catalog: CatalogVariantWithFamily[]
) {
  const catalogById = new Map(catalog.map((c) => [c.id, c]));
  const catalogBySlug = new Map(catalog.map((c) => [c.canonicalSlug, c]));

  for (let pass = 0; pass < 2; pass++) {
    const matched = items
      .map((it) => (it.matchedVariantId ? catalogById.get(it.matchedVariantId) : undefined))
      .filter((v): v is CatalogVariantWithFamily => Boolean(v));

    if (matched.length === 0) break;

    const violations = evaluateCompatibility(
      matched.map((variant) => {
        const role: ComponentRole =
          variant.category === "microcontroller"
            ? "mcu"
            : variant.category === "power"
              ? "power"
              : "peripheral";
        return {
          id: variant.canonicalSlug || variant.id,
          name: variant.displayName,
          specs: (variant.specs ?? {}) as ComponentSpecs,
          role,
        };
      })
    );

    const errors = violations.filter((v) => v.severity === "error");
    if (errors.length === 0) break;

    let changed = false;

    // 1. Replace incompatible 5V adapter on 7-12V Arduino VIN with 9V adapter
    const adapter5v = catalogBySlug.get("power-adapter-5v2a-dc");
    const adapter9v = catalogBySlug.get("power-adapter-9v1a-dc");
    const hasArduino = matched.some(
      (v) => v.canonicalSlug === "arduino-uno-r3-ch340" || v.canonicalSlug === "arduino-nano-v3-ch340"
    );
    const voltageErrors = errors.filter((v) => v.rule === "VoltageRangeRule");
    if (
      adapter5v &&
      adapter9v &&
      hasArduino &&
      voltageErrors.some((e) => e.componentA === adapter5v.displayName && /Arduino/i.test(e.componentB))
    ) {
      const idx = items.findIndex((it) => it.matchedVariantId === adapter5v.id);
      if (idx >= 0) {
        items[idx] = {
          ...items[idx],
          rawText: adapter9v.displayName,
          matchedVariantId: adapter9v.id,
          matchConfidence: "1.000",
          matchMethod: "exact",
          note: "Auto-matched 9V adapter for Arduino 7-12V VIN compatibility",
        };
        changed = true;
        continue;
      }
    }

    // 2. Add LDO/Buck step-down for over-voltage peripherals or batteries
    if (voltageErrors.length > 0) {
      const needs3v3Ldo = voltageErrors.some((e) => {
        const target = matched.find((m) => m.displayName === e.componentB);
        const sup = (target?.specs as ComponentSpecs | undefined)?.supply_v;
        const maxV = Array.isArray(sup) ? sup[1] : typeof sup === "number" ? sup * 1.1 : 5;
        return maxV <= 3.6;
      });
      const ldo3v3 = catalogBySlug.get("regulator-ams1117-3v3");
      const buck5v = catalogBySlug.get("buck-lm2596-dc-dc");

      if (needs3v3Ldo && ldo3v3 && !items.some((it) => it.matchedVariantId === ldo3v3.id)) {
        items.push({
          rawText: ldo3v3.displayName,
          qty: 1,
          matchedVariantId: ldo3v3.id,
          matchConfidence: "1.000",
          matchMethod: "exact",
          userConfirmed: false,
          note: "Auto-added 3.3V step-down regulator for sensor rail compatibility",
          sortOrder: items.length,
        });
        changed = true;
      } else if (buck5v && !items.some((it) => it.matchedVariantId === buck5v.id)) {
        items.push({
          rawText: buck5v.displayName,
          qty: 1,
          matchedVariantId: buck5v.id,
          matchConfidence: "1.000",
          matchMethod: "exact",
          userConfirmed: false,
          note: "Auto-added DC-DC buck regulator for voltage compatibility",
          sortOrder: items.length,
        });
        changed = true;
      }
    }

    // 3. Add bidirectional logic level shifter on mixed 3.3V/5V digital logic errors
    const logicErrors = errors.filter((v) => v.rule === "LogicLevelRule");
    const shifter = catalogBySlug.get("level-shifter-4ch-bss138");
    if (logicErrors.length > 0 && shifter && !items.some((it) => it.matchedVariantId === shifter.id)) {
      items.push({
        rawText: shifter.displayName,
        qty: 1,
        matchedVariantId: shifter.id,
        matchConfidence: "1.000",
        matchMethod: "exact",
        userConfirmed: false,
        note: "Auto-added logic level shifter for mixed 3.3V/5V signals",
        sortOrder: items.length,
      });
      changed = true;
    }

    if (!changed) break;
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = createSessionSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid request payload", details: parsed.error.issues },
        { status: 400 }
      );
    }

    const { mode, rawText, idea, title, targetBoard, maxStops, walkingTolerance } = parsed.data;
    const budgetPaisa =
      parsed.data.budgetPaisa ?? (parsed.data.budget ? Math.round(parsed.data.budget * 100) : null);

    const viewId = generateViewId();
    const editToken = generateEditToken();
    const editTokenHash = hashEditToken(editToken);
    const sessionTitle = title || (mode === "idea" ? "Smart Hardware Project" : "Bengaluru Parts List");

    // Retrieve full catalog variants with search aliases for robust matching
    const catalog = await getFullCatalog();

    let draftItems: Array<{ rawText: string; qty: number; candidateSlug?: string; note?: string }> = [];
    let aiMeta: {
      provider: "mock" | "vertex";
      mode?: "idea" | "cleanup";
      model?: string;
      usage?: AiUsageMetrics;
      fallbackReason?: string;
    } | null = null;

    if (mode === "idea" && idea) {
      const hints = buildCatalogHints(catalog);
      const aiResult = await parseIdeaWithFallback(idea, hints, undefined, {
        targetBoard,
        budgetRupees: budgetPaisa ? Math.round(budgetPaisa / 100) : null,
      });
      if (aiResult.usage) {
        console.info(
          `[ENGI-MART AI] mode=idea provider=${aiResult.provider} model=${aiResult.model ?? "unknown"} inputTokens=${aiResult.usage.inputTokens} cachedTokens=${aiResult.usage.cachedTokens} cacheHit=${aiResult.usage.cacheHitPercent}% reasoningTokens=${aiResult.usage.reasoningTokens} outputTokens=${aiResult.usage.outputTokens} totalTokens=${aiResult.usage.totalTokens}`
        );
      }
      aiMeta = {
        provider: aiResult.provider,
        mode: "idea",
        ...(aiResult.model ? { model: aiResult.model } : {}),
        ...(aiResult.usage ? { usage: aiResult.usage } : {}),
        ...(aiResult.fallbackReason ? { fallbackReason: aiResult.fallbackReason } : {}),
      };
      draftItems = aiResult.items.map((i) => ({
        rawText: i.rawText,
        qty: i.qty,
        candidateSlug: i.candidateSlug,
        note: i.optional ? `[Optional] ${i.role || "Nice-to-have"}` : i.role,
      }));
    } else if (rawText) {
      const parsedBom = parseBomInput(rawText);
      draftItems = parsedBom.map((p) => ({
        rawText: p.rawText,
        qty: p.qty,
        note: p.specHint,
      }));
    }

    const matchDrafts = (items: typeof draftItems): DraftMatchRow[] =>
      items.map((item, index) => {
        const match = matchCatalogVariant(item.rawText, catalog, item.candidateSlug);
        return {
          rawText: item.rawText,
          qty: item.qty,
          matchedVariantId: match.variantId,
          matchConfidence: match.confidence ? match.confidence.toString() : null,
          matchMethod: match.method,
          userConfirmed: false,
          note: item.note || match.reason || null,
          sortOrder: index,
        };
      });

    let matchedDrafts: DraftMatchRow[] = matchDrafts(draftItems);

    if (mode === "bom" && rawText && shouldRunAiBomCleanup(rawText, matchedDrafts)) {
      const hints = buildCatalogHints(catalog);
      const cleanupResult = await cleanupBomWithFallback(rawText, hints);
      if (cleanupResult.usage) {
        console.info(
          `[ENGI-MART AI] mode=cleanup provider=${cleanupResult.provider} model=${cleanupResult.model ?? "unknown"} inputTokens=${cleanupResult.usage.inputTokens} cachedTokens=${cleanupResult.usage.cachedTokens} cacheHit=${cleanupResult.usage.cacheHitPercent}% reasoningTokens=${cleanupResult.usage.reasoningTokens} outputTokens=${cleanupResult.usage.outputTokens} totalTokens=${cleanupResult.usage.totalTokens}`
        );
      }
      if (cleanupResult.items.length > 0) {
        draftItems = cleanupResult.items.map((i) => ({
          rawText: i.rawText,
          qty: i.qty,
          candidateSlug: i.candidateSlug,
          note: i.role,
        }));
        matchedDrafts = matchDrafts(draftItems);
        aiMeta = {
          provider: cleanupResult.provider,
          mode: "cleanup",
          ...(cleanupResult.model ? { model: cleanupResult.model } : {}),
          ...(cleanupResult.usage ? { usage: cleanupResult.usage } : {}),
          ...(cleanupResult.fallbackReason ? { fallbackReason: cleanupResult.fallbackReason } : {}),
        };
      }
    }

    if (matchedDrafts.length === 0) {
      return NextResponse.json(
        { error: "No valid components could be generated for this BOM." },
        { status: 422 }
      );
    }

    if (mode === "idea") {
      repairIdeaDraftCompatibility(matchedDrafts, catalog);
    }

    const fingerprintFor = (
      itemsList: Array<{ rawText: string; qty: number; matchedVariantId: string | null }>
    ) =>
      itemsList
        .map((it) => `${it.matchedVariantId ?? it.rawText.trim().toLowerCase()}:${it.qty}`)
        .sort()
        .join("|");

    const targetFingerprint = fingerprintFor(matchedDrafts);

    // Persist Session (auto-link if user is logged in, and reuse an identical existing draft instead of duplicating)
    const currentUser = await getCurrentUser(req);
    if (currentUser) {
      const candidateSessions = await db
        .select()
        .from(bomSession)
        .where(
          and(
            eq(bomSession.userId, currentUser.id),
            eq(bomSession.status, "draft"),
            eq(bomSession.mode, mode)
          )
        )
        .orderBy(desc(bomSession.updatedAt))
        .limit(15);

      const titleLower = sessionTitle.trim().toLowerCase();
      const matchingTitles = candidateSessions.filter(
        (s) =>
          s.title.trim().toLowerCase() === titleLower &&
          (s.budgetPaisa ?? null) === (budgetPaisa ?? null)
      );

      if (matchingTitles.length > 0) {
        const existingItems = await db
          .select()
          .from(bomItem)
          .where(
            inArray(
              bomItem.sessionId,
              matchingTitles.map((s) => s.id)
            )
          );

        for (const candidate of matchingTitles) {
          const sItems = existingItems.filter((i) => i.sessionId === candidate.id);
          if (sItems.length > 0 && fingerprintFor(sItems) === targetFingerprint) {
            await db
              .update(bomSession)
              .set({
                editTokenHash,
                isSaved: true,
                updatedAt: new Date(),
              })
              .where(eq(bomSession.id, candidate.id));

            return NextResponse.json(
              {
                viewId: candidate.publicToken,
                editToken,
                reused: true,
                title: candidate.title,
                mode: candidate.mode,
                budgetPaisa: candidate.budgetPaisa,
                maxStops: candidate.maxStops,
                ...(aiMeta ? { ai: aiMeta } : {}),
                items: sItems.map((i) => {
                  const matchedVariant = catalog.find((c) => c.id === i.matchedVariantId);
                  return {
                    id: i.id,
                    rawText: i.rawText,
                    qty: i.qty,
                    matchedVariantId: i.matchedVariantId,
                    canonicalSlug: matchedVariant?.canonicalSlug ?? null,
                    displayName: matchedVariant?.displayName ?? null,
                    matchConfidence: i.matchConfidence ? parseFloat(i.matchConfidence) : null,
                    matchMethod: i.matchMethod,
                    userConfirmed: i.userConfirmed,
                    note: i.note,
                  };
                }),
              },
              { status: 201 }
            );
          }
        }
      }
    }

    const [insertedSession] = await db
      .insert(bomSession)
      .values({
        publicToken: viewId,
        editTokenHash,
        userId: currentUser?.id ?? null,
        isSaved: Boolean(currentUser),
        title: sessionTitle,
        mode,
        budgetPaisa,
        maxStops,
        walkingTolerance,
      })
      .returning();

    // Persist BOM items with match results
    const itemsToInsert = matchedDrafts.map((item) => ({
      sessionId: insertedSession.id,
      rawText: item.rawText,
      qty: item.qty,
      matchedVariantId: item.matchedVariantId,
      matchConfidence: item.matchConfidence,
      matchMethod: item.matchMethod,
      userConfirmed: item.userConfirmed,
      note: item.note,
      sortOrder: item.sortOrder,
    }));

    const insertedItems = await db.insert(bomItem).values(itemsToInsert).returning();

    // Track genuine uncatalogued queries (exclude ambiguous queries that ARE in catalog)
    const unmatchedRows = insertedItems
      .filter((item) => !item.matchedVariantId && item.matchMethod !== "ambiguous")
      .map((item) => ({
        query: item.rawText,
        source: mode,
        sessionId: insertedSession.id,
      }));
    if (unmatchedRows.length > 0) {
      await db.insert(unmatchedQuery).values(unmatchedRows).catch(() => {});
    }

    return NextResponse.json(
      {
        viewId,
        editToken,
        title: insertedSession.title,
        mode: insertedSession.mode,
        budgetPaisa: insertedSession.budgetPaisa,
        maxStops: insertedSession.maxStops,
        ...(aiMeta ? { ai: aiMeta } : {}),
        items: insertedItems.map((i) => {
          const matchedVariant = catalog.find((c) => c.id === i.matchedVariantId);
          return {
            id: i.id,
            rawText: i.rawText,
            qty: i.qty,
            matchedVariantId: i.matchedVariantId,
            canonicalSlug: matchedVariant?.canonicalSlug ?? null,
            displayName: matchedVariant?.displayName ?? null,
            matchConfidence: i.matchConfidence ? parseFloat(i.matchConfidence) : null,
            matchMethod: i.matchMethod,
            userConfirmed: i.userConfirmed,
            note: i.note,
          };
        }),
      },
      { status: 201 }
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: "Failed to create session", message: err?.message },
      { status: 500 }
    );
  }
}

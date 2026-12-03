import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "../../../../../db";
import {
  bomItem,
  bomSession,
  feedback,
  priceObservation,
  shop,
  shopListing,
} from "../../../../../db/schema";
import { feedbackSchema } from "../../../../../lib/validation";
import { calculateConfidence } from "../../../../../core/confidence";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ viewId: string }> }
) {
  try {
    const { viewId } = await params;
    const body = await req.json();

    const parsed = feedbackSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid feedback payload", details: parsed.error.issues },
        { status: 400 }
      );
    }

    const session = await db.query.bomSession.findFirst({
      where: eq(bomSession.publicToken, viewId),
    });

    if (!session) {
      return NextResponse.json({ error: "Session not found" }, { status: 404 });
    }

    const { bomItemId, shopId, found, pricePaidPaisa, priceSentiment, note } = parsed.data;

    const [insertedFeedback] = await db
      .insert(feedback)
      .values({
        sessionId: session.id,
        bomItemId: bomItemId || null,
        found,
        pricePaidPaisa: pricePaidPaisa || null,
        priceSentiment: priceSentiment || null,
        note: note || null,
      })
      .returning();

    let updatedListingConfidence: number | null = null;
    let observationId: string | null = null;

    if (bomItemId) {
      const item = await db.query.bomItem.findFirst({
        where: and(eq(bomItem.id, bomItemId), eq(bomItem.sessionId, session.id)),
      });

      if (item && item.matchedVariantId) {
        // Resolve the target shop: explicit shopId > existing listing shop > first shop
        let targetShopId: string | null = null;
        if (shopId) {
          const explicitShop = await db.query.shop.findFirst({
            where: eq(shop.id, shopId),
          });
          if (explicitShop) targetShopId = explicitShop.id;
        }
        if (!targetShopId) {
          const existingListing = await db.query.shopListing.findFirst({
            where: eq(shopListing.variantId, item.matchedVariantId),
          });
          if (existingListing) targetShopId = existingListing.shopId;
        }
        if (!targetShopId) {
          const firstShop = await db.query.shop.findFirst();
          if (firstShop) targetShopId = firstShop.id;
        }

        if (targetShopId && (pricePaidPaisa || !found)) {
          const existingListing = await db.query.shopListing.findFirst({
            where: and(
              eq(shopListing.shopId, targetShopId),
              eq(shopListing.variantId, item.matchedVariantId)
            ),
          });

          const observedPricePaisa = pricePaidPaisa ?? existingListing?.pricePaisa ?? null;

          if (observedPricePaisa !== null) {
            const [insertedObs] = await db
              .insert(priceObservation)
              .values({
                variantId: item.matchedVariantId,
                shopId: targetShopId,
                pricePaisa: observedPricePaisa,
                stockStatus: found ? "in_stock" : "out",
                source: "student",
                sessionId: session.id,
                note: note
                  ? `Student feedback: ${note}`
                  : found
                    ? "Student post-purchase report"
                    : "Student reported out of stock",
              })
              .returning();

            observationId = insertedObs.id;

            // Recompute listing confidence & latest status from all observations for (shopId, variantId)
            const obsHistory = await db
              .select()
              .from(priceObservation)
              .where(
                and(
                  eq(priceObservation.shopId, targetShopId),
                  eq(priceObservation.variantId, item.matchedVariantId)
                )
              );

            const conf = calculateConfidence(
              obsHistory.map((o) => ({
                pricePaisa: o.pricePaisa,
                stockStatus: o.stockStatus as "in_stock" | "low" | "out" | "unknown",
                observedAt: o.observedAt,
                source: o.source as "audit" | "bill" | "student" | "shop_whatsapp" | "import",
              }))
            );

            updatedListingConfidence = conf.confidence;

            if (existingListing) {
              await db
                .update(shopListing)
                .set({
                  pricePaisa: found && pricePaidPaisa ? pricePaidPaisa : existingListing.pricePaisa,
                  stockStatus: found ? "in_stock" : "out",
                  lastVerifiedAt: insertedObs.observedAt,
                  source: "student",
                  confidence: conf.confidence.toFixed(3),
                  notes: conf.isStale ? "STALE_DATA: Last audit > 45 days ago" : null,
                  updatedAt: new Date(),
                })
                .where(eq(shopListing.id, existingListing.id));
            }
          }
        }
      }
    }

    return NextResponse.json(
      {
        success: true,
        feedbackId: insertedFeedback.id,
        observationId,
        updatedListingConfidence,
        message: "Feedback recorded. Thank you for helping keep local store data fresh!",
      },
      { status: 201 }
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json(
      { error: "Failed to record feedback", message },
      { status: 500 }
    );
  }
}

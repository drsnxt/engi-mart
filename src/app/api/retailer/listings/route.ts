import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  componentVariant,
  priceObservation,
  shop,
  shopListing,
  shopMember,
} from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { retailerListingSchema } from "@/lib/validation";
import { calculateConfidence } from "@/core/confidence";

export async function POST(req: NextRequest) {
  try {
    const user = await getCurrentUser(req);
    if (!user) {
      return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    }
    if (user.role !== "retailer" && user.role !== "admin") {
      return NextResponse.json({ error: "Retailer account required" }, { status: 403 });
    }

    const membership = await db.query.shopMember.findFirst({
      where: eq(shopMember.userId, user.id),
    });
    if (!membership) {
      return NextResponse.json(
        { error: "Register or claim a store before managing inventory." },
        { status: 400 }
      );
    }

    const body = await req.json();
    const parsed = retailerListingSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid listing update", details: parsed.error.issues },
        { status: 400 }
      );
    }

    const { variantId, priceRupees, stockStatus, quantity, notes } = parsed.data;
    const pricePaisa = Math.round(priceRupees * 100);

    const [variant, store] = await Promise.all([
      db.query.componentVariant.findFirst({ where: eq(componentVariant.id, variantId) }),
      db.query.shop.findFirst({ where: eq(shop.id, membership.shopId) }),
    ]);

    if (!variant || !store) {
      return NextResponse.json(
        { error: "Component variant or store not found" },
        { status: 404 }
      );
    }

    const now = new Date();
    await db.insert(priceObservation).values({
      variantId: variant.id,
      shopId: store.id,
      pricePaisa,
      stockStatus,
      quantity: quantity ?? null,
      observedAt: now,
      source: "shop_portal",
      reporterId: user.id,
      note: notes ?? "Retailer portal update",
    });

    const obsHistory = await db
      .select()
      .from(priceObservation)
      .where(
        and(
          eq(priceObservation.shopId, store.id),
          eq(priceObservation.variantId, variant.id)
        )
      );

    const conf = calculateConfidence(
      obsHistory.map((o) => ({
        pricePaisa: o.pricePaisa,
        stockStatus: o.stockStatus as "in_stock" | "low" | "out" | "unknown",
        observedAt: o.observedAt,
        source: o.source as
          | "audit"
          | "bill"
          | "student"
          | "shop_whatsapp"
          | "shop_portal"
          | "import",
      })),
      now
    );

    const existingListing = await db.query.shopListing.findFirst({
      where: and(
        eq(shopListing.shopId, store.id),
        eq(shopListing.variantId, variant.id)
      ),
    });

    let listing;
    if (existingListing) {
      [listing] = await db
        .update(shopListing)
        .set({
          pricePaisa,
          stockStatus,
          quantity: quantity ?? null,
          notes: notes ?? null,
          lastVerifiedAt: now,
          source: "shop_portal",
          confidence: conf.confidence.toFixed(3),
          updatedAt: now,
        })
        .where(eq(shopListing.id, existingListing.id))
        .returning();
    } else {
      [listing] = await db
        .insert(shopListing)
        .values({
          shopId: store.id,
          variantId: variant.id,
          shopItemName: `${variant.displayName} (${store.name})`,
          pricePaisa,
          stockStatus,
          quantity: quantity ?? null,
          notes: notes ?? null,
          lastVerifiedAt: now,
          source: "shop_portal",
          confidence: conf.confidence.toFixed(3),
          updatedAt: now,
        })
        .returning();
    }

    return NextResponse.json({
      success: true,
      listing,
      confidence: conf.confidence,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json(
      { error: "Failed to save listing", message },
      { status: 500 }
    );
  }
}

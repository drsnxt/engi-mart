import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import {
  componentFamily,
  componentVariant,
  priceObservation,
  shop,
  shopListing,
  shopMember,
} from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { retailerNewVariantSchema } from "@/lib/validation";
import { calculateConfidence } from "@/core/confidence";

function slugify(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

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
        { error: "Register or claim a store before adding parts." },
        { status: 400 }
      );
    }

    const store = await db.query.shop.findFirst({
      where: eq(shop.id, membership.shopId),
    });
    if (!store) {
      return NextResponse.json({ error: "Store not found" }, { status: 404 });
    }

    const body = await req.json();
    const parsed = retailerNewVariantSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid component payload", details: parsed.error.issues },
        { status: 400 }
      );
    }

    const data = parsed.data;
    let familyId = data.familyId;

    if (!familyId) {
      const familyName = data.newFamilyName || data.displayName;
      const [createdFamily] = await db
        .insert(componentFamily)
        .values({
          name: familyName,
          category: data.category,
          searchAliases: [familyName.toLowerCase(), data.displayName.toLowerCase()],
        })
        .returning();
      familyId = createdFamily.id;
    }

    const baseSlug = slugify(data.displayName) || "part";
    const uniqueSlug = `${baseSlug}-${Date.now().toString(36).slice(-4)}`;

    const [createdVariant] = await db
      .insert(componentVariant)
      .values({
        familyId,
        canonicalSlug: uniqueSlug,
        displayName: data.displayName,
        mpn: data.mpn ?? null,
        manufacturer: "Bengaluru Local Stock",
        package: data.package,
        packSize: data.packSize,
        unitLabel: data.unitLabel,
        specs: { package: data.package },
      })
      .returning();

    const pricePaisa = Math.round(data.priceRupees * 100);
    const now = new Date();

    await db.insert(priceObservation).values({
      variantId: createdVariant.id,
      shopId: store.id,
      pricePaisa,
      stockStatus: data.stockStatus,
      observedAt: now,
      source: "shop_portal",
      reporterId: user.id,
      note: "Initial listing from retailer portal",
    });

    const conf = calculateConfidence(
      [
        {
          pricePaisa,
          stockStatus: data.stockStatus,
          observedAt: now,
          source: "shop_portal",
        },
      ],
      now
    );

    const [createdListing] = await db
      .insert(shopListing)
      .values({
        shopId: store.id,
        variantId: createdVariant.id,
        shopItemName: `${createdVariant.displayName} (${store.name})`,
        pricePaisa,
        stockStatus: data.stockStatus,
        lastVerifiedAt: now,
        source: "shop_portal",
        confidence: conf.confidence.toFixed(3),
      })
      .returning();

    return NextResponse.json(
      {
        success: true,
        variant: createdVariant,
        listing: createdListing,
      },
      { status: 201 }
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json(
      { error: "Failed to add component", message },
      { status: 500 }
    );
  }
}

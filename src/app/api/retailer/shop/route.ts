import { NextRequest, NextResponse } from "next/server";
import { asc, eq, notInArray } from "drizzle-orm";
import { db } from "@/db";
import {
  componentFamily,
  componentVariant,
  shop,
  shopListing,
  shopMember,
} from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { retailerShopSchema } from "@/lib/validation";

async function loadRetailerContext(userId: string) {
  const memberships = await db
    .select({
      shopId: shopMember.shopId,
      role: shopMember.role,
    })
    .from(shopMember)
    .where(eq(shopMember.userId, userId));

  const shopId = memberships[0]?.shopId ?? null;
  if (!shopId) {
    const ownedShopIds = (await db.select({ shopId: shopMember.shopId }).from(shopMember)).map(
      (r) => r.shopId
    );
    const claimableShops =
      ownedShopIds.length > 0
        ? await db.select().from(shop).where(notInArray(shop.id, ownedShopIds)).orderBy(asc(shop.name))
        : await db.select().from(shop).orderBy(asc(shop.name));

    return { shop: null, inventory: [], claimableShops };
  }

  const [store] = await db.select().from(shop).where(eq(shop.id, shopId)).limit(1);
  const inventory = await db
    .select({
      listingId: shopListing.id,
      variantId: componentVariant.id,
      canonicalSlug: componentVariant.canonicalSlug,
      displayName: componentVariant.displayName,
      familyName: componentFamily.name,
      category: componentFamily.category,
      packSize: componentVariant.packSize,
      unitLabel: componentVariant.unitLabel,
      pricePaisa: shopListing.pricePaisa,
      stockStatus: shopListing.stockStatus,
      quantity: shopListing.quantity,
      confidence: shopListing.confidence,
      source: shopListing.source,
      lastVerifiedAt: shopListing.lastVerifiedAt,
      notes: shopListing.notes,
    })
    .from(shopListing)
    .innerJoin(componentVariant, eq(shopListing.variantId, componentVariant.id))
    .innerJoin(componentFamily, eq(componentVariant.familyId, componentFamily.id))
    .where(eq(shopListing.shopId, shopId))
    .orderBy(asc(componentVariant.displayName));

  return { shop: store ?? null, inventory, claimableShops: [] };
}

export async function GET(req: NextRequest) {
  try {
    const user = await getCurrentUser(req);
    if (!user) {
      return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    }
    if (user.role !== "retailer" && user.role !== "admin") {
      return NextResponse.json(
        { error: "Retailer account required" },
        { status: 403 }
      );
    }

    const ctx = await loadRetailerContext(user.id);
    const families = await db
      .select({
        id: componentFamily.id,
        name: componentFamily.name,
        category: componentFamily.category,
      })
      .from(componentFamily)
      .orderBy(asc(componentFamily.name));

    return NextResponse.json({ ...ctx, families });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json(
      { error: "Failed to load retailer portal", message },
      { status: 500 }
    );
  }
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

    const body = await req.json();
    const parsed = retailerShopSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid store details", details: parsed.error.issues },
        { status: 400 }
      );
    }

    const existingMembership = await db.query.shopMember.findFirst({
      where: eq(shopMember.userId, user.id),
    });

    if (existingMembership) {
      return NextResponse.json(
        { error: "Your account already manages a shop. Use PATCH to update it." },
        { status: 409 }
      );
    }

    let targetShopId: string;

    if (parsed.data.claimShopId) {
      const existingOwner = await db.query.shopMember.findFirst({
        where: eq(shopMember.shopId, parsed.data.claimShopId),
      });
      if (existingOwner) {
        return NextResponse.json(
          { error: "That shop already has a registered owner." },
          { status: 409 }
        );
      }
      const target = await db.query.shop.findFirst({
        where: eq(shop.id, parsed.data.claimShopId),
      });
      if (!target) {
        return NextResponse.json({ error: "Shop not found" }, { status: 404 });
      }
      targetShopId = target.id;
    } else {
      if (!parsed.data.name) {
        return NextResponse.json(
          { error: "Store name is required when registering a new shop." },
          { status: 400 }
        );
      }
      const [created] = await db
        .insert(shop)
        .values({
          name: parsed.data.name,
          building: parsed.data.building ?? null,
          floor: parsed.data.floor ?? null,
          stallNo: parsed.data.stallNo ?? null,
          phone: parsed.data.phone ?? null,
          lat: parsed.data.lat !== undefined && parsed.data.lat !== null ? parsed.data.lat.toFixed(6) : "12.963450",
          lng: parsed.data.lng !== undefined && parsed.data.lng !== null ? parsed.data.lng.toFixed(6) : "77.581650",
          categoryFocus: parsed.data.categoryFocus ?? [],
          openingHours: parsed.data.openingHours ?? { monSat: "10:30-20:00" },
        })
        .returning();
      targetShopId = created.id;
    }

    await db.insert(shopMember).values({
      shopId: targetShopId,
      userId: user.id,
      role: "owner",
    });

    const ctx = await loadRetailerContext(user.id);
    return NextResponse.json(ctx, { status: 201 });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json(
      { error: "Failed to link store", message },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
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
        { error: "No store linked to this retailer account yet." },
        { status: 404 }
      );
    }

    const body = await req.json();
    const parsed = retailerShopSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid store update", details: parsed.error.issues },
        { status: 400 }
      );
    }

    const updates: Partial<typeof shop.$inferInsert> = {};
    if (parsed.data.name !== undefined) updates.name = parsed.data.name;
    if (parsed.data.building !== undefined) updates.building = parsed.data.building;
    if (parsed.data.floor !== undefined) updates.floor = parsed.data.floor;
    if (parsed.data.stallNo !== undefined) updates.stallNo = parsed.data.stallNo;
    if (parsed.data.phone !== undefined) updates.phone = parsed.data.phone;
    if (parsed.data.lat !== undefined) {
      updates.lat = parsed.data.lat === null ? null : parsed.data.lat.toFixed(6);
    }
    if (parsed.data.lng !== undefined) {
      updates.lng = parsed.data.lng === null ? null : parsed.data.lng.toFixed(6);
    }
    if (parsed.data.categoryFocus !== undefined) {
      updates.categoryFocus = parsed.data.categoryFocus;
    }
    if (parsed.data.openingHours !== undefined) {
      updates.openingHours = parsed.data.openingHours;
    }

    if (Object.keys(updates).length > 0) {
      await db.update(shop).set(updates).where(eq(shop.id, membership.shopId));
    }

    const ctx = await loadRetailerContext(user.id);
    return NextResponse.json(ctx);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json(
      { error: "Failed to update store", message },
      { status: 500 }
    );
  }
}

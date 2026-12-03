import { NextResponse } from "next/server";
import { asc } from "drizzle-orm";
import { db } from "@/db";
import { shop, shopListing } from "@/db/schema";

export async function GET() {
  try {
    const [shops, listings] = await Promise.all([
      db.select().from(shop).orderBy(asc(shop.name)),
      db
        .select({
          shopId: shopListing.shopId,
          stockStatus: shopListing.stockStatus,
        })
        .from(shopListing),
    ]);

    const stores = shops.map((s) => {
      const sListings = listings.filter((l) => l.shopId === s.id);
      const inStockCount = sListings.filter((l) => l.stockStatus !== "out").length;
      return {
        id: s.id,
        name: s.name,
        clusterId: s.clusterId,
        building: s.building,
        floor: s.floor,
        stallNo: s.stallNo,
        phone: s.phone,
        categoryFocus: s.categoryFocus,
        lat: s.lat ? Number(s.lat) : null,
        lng: s.lng ? Number(s.lng) : null,
        openingHours: s.openingHours ?? {},
        listingCount: sListings.length,
        inStockCount,
      };
    });

    return NextResponse.json({ count: stores.length, stores });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json(
      { error: "Failed to load stores", message },
      { status: 500 }
    );
  }
}

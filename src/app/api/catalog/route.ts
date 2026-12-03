import { NextRequest, NextResponse } from "next/server";
import { asc, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  componentFamily,
  componentVariant,
  priceObservation,
  shop,
  shopListing,
} from "@/db/schema";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const q = (searchParams.get("q") || "").trim().toLowerCase();
    const category = (searchParams.get("category") || "").trim().toLowerCase();
    const inStockOnly = searchParams.get("inStock") === "1";

    const [variants, listings, observations] = await Promise.all([
      db
        .select({
          id: componentVariant.id,
          canonicalSlug: componentVariant.canonicalSlug,
          displayName: componentVariant.displayName,
          mpn: componentVariant.mpn,
          manufacturer: componentVariant.manufacturer,
          package: componentVariant.package,
          packSize: componentVariant.packSize,
          unitLabel: componentVariant.unitLabel,
          specs: componentVariant.specs,
          familyId: componentFamily.id,
          familyName: componentFamily.name,
          category: componentFamily.category,
          searchAliases: componentFamily.searchAliases,
        })
        .from(componentVariant)
        .innerJoin(componentFamily, eq(componentVariant.familyId, componentFamily.id))
        .orderBy(asc(componentVariant.displayName)),
      db
        .select({
          id: shopListing.id,
          variantId: shopListing.variantId,
          shopId: shopListing.shopId,
          shopName: shop.name,
          building: shop.building,
          floor: shop.floor,
          stallNo: shop.stallNo,
          phone: shop.phone,
          pricePaisa: shopListing.pricePaisa,
          stockStatus: shopListing.stockStatus,
          confidence: shopListing.confidence,
          source: shopListing.source,
          lastVerifiedAt: shopListing.lastVerifiedAt,
        })
        .from(shopListing)
        .innerJoin(shop, eq(shopListing.shopId, shop.id)),
      db
        .select({
          variantId: priceObservation.variantId,
          pricePaisa: priceObservation.pricePaisa,
          source: priceObservation.source,
          observedAt: priceObservation.observedAt,
          stockStatus: priceObservation.stockStatus,
          shopName: shop.name,
        })
        .from(priceObservation)
        .innerJoin(shop, eq(priceObservation.shopId, shop.id))
        .orderBy(desc(priceObservation.observedAt))
        .limit(300),
    ]);

    const filtered = variants
      .map((v) => {
        const vListings = listings.filter((l) => l.variantId === v.id);
        const inStockOffers = vListings.filter((l) => l.stockStatus !== "out");
        const prices = (inStockOffers.length > 0 ? inStockOffers : vListings).map(
          (l) => l.pricePaisa
        );
        const minPricePaisa = prices.length > 0 ? Math.min(...prices) : null;
        const maxPricePaisa = prices.length > 0 ? Math.max(...prices) : null;
        const bestConfidence =
          vListings.length > 0
            ? Math.max(...vListings.map((l) => Number(l.confidence ?? 0)))
            : null;
        const recentObservations = observations
          .filter((o) => o.variantId === v.id)
          .slice(0, 4);

        return {
          ...v,
          minPricePaisa,
          maxPricePaisa,
          bestConfidence,
          inStockShopCount: inStockOffers.length,
          offers: vListings,
          recentObservations,
        };
      })
      .filter((v) => {
        if (category && category !== "all" && v.category.toLowerCase() !== category) {
          return false;
        }
        if (inStockOnly && v.inStockShopCount === 0) {
          return false;
        }
        if (q) {
          const hay = [
            v.displayName,
            v.canonicalSlug,
            v.mpn ?? "",
            v.familyName,
            ...v.searchAliases,
          ]
            .join(" ")
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });

    return NextResponse.json({
      count: filtered.length,
      items: filtered,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json(
      { error: "Failed to load catalog", message },
      { status: 500 }
    );
  }
}

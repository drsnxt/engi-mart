import { asc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import {
  bomItem,
  bomSession,
  componentFamily,
  componentVariant,
  shop,
  shopListing,
  substitutionEdge,
  substitutionOverride,
} from "@/db/schema";
import { solveBasket } from "@/core/optimizer";
import { evaluateCompatibility, type ComponentRole } from "@/core/compatibility";
import type {
  BomItemRequirement,
  CatalogShop,
  ComponentSpecs,
  ShopOffer,
  SolveBasketResult,
  StockStatus,
  WorkspaceCompatibilityWarning,
} from "@/core/types";

export type WorkspaceListing = {
  id: string;
  shopId: string;
  shopName: string;
  shopItemName: string;
  variantId: string;
  pricePaisa: number;
  stockStatus: StockStatus;
  confidence: number | null;
  notes: string | null;
  lastVerifiedAt: Date | null;
  building: string | null;
  floor: string | null;
  stallNo: string | null;
  phone: string | null;
};

export type WorkspaceSubstitute = {
  edgeId: string;
  toVariantId: string;
  canonicalSlug: string;
  displayName: string;
  relationType: string;
  specDelta: Record<string, unknown>;
  note: string | null;
  confidence: number;
  minPricePaisa: number | null;
  inStockShopCount: number;
};

export type WorkspaceItem = {
  id: string;
  rawText: string;
  qty: number;
  note: string | null;
  sortOrder: number;
  matchConfidence: number | null;
  matchMethod: string | null;
  userConfirmed: boolean;
  variant: {
    id: string;
    displayName: string;
    canonicalSlug: string;
    mpn: string | null;
    manufacturer: string | null;
    package: string;
    packSize: number;
    unitLabel: string;
    familyName: string;
    category: string;
    specs: ComponentSpecs;
  } | null;
  offers: WorkspaceListing[];
  substitutes: WorkspaceSubstitute[];
};

export type Workspace = {
  session: typeof bomSession.$inferSelect;
  items: WorkspaceItem[];
  plans: SolveBasketResult;
  listings: WorkspaceListing[];
  shops: CatalogShop[];
  compatibilityWarnings: WorkspaceCompatibilityWarning[];
  allowSubstitutes: boolean;
};

function numberOrNull(value: string | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export async function getWorkspace(
  viewId: string,
  options: { allowSubstitutes?: boolean; corridor?: string | null } = {}
): Promise<Workspace | null> {
  const allowSubstitutes = options.allowSubstitutes ?? false;
  const preferredClusterId = options.corridor ?? null;
  const [session] = await db
    .select()
    .from(bomSession)
    .where(eq(bomSession.publicToken, viewId))
    .limit(1);

  if (!session) return null;

  const rows = await db
    .select()
    .from(bomItem)
    .where(eq(bomItem.sessionId, session.id))
    .orderBy(asc(bomItem.sortOrder), asc(bomItem.createdAt));

  const variantIds = rows
    .map((row) => row.matchedVariantId)
    .filter((id): id is string => Boolean(id));

  const subEdgeRows =
    variantIds.length > 0
      ? await db
          .select()
          .from(substitutionEdge)
          .where(inArray(substitutionEdge.fromVariantId, variantIds))
      : [];

  const overriddenSubRows = await db
    .select()
    .from(substitutionOverride)
    .where(eq(substitutionOverride.sessionId, session.id));
  const rejectedSubKeys = new Set(
    overriddenSubRows.map((o) => `${o.recommendedVariantId}__${o.chosenVariantId}`)
  );

  const subTargetIds = subEdgeRows.map((e) => e.toVariantId);
  const allNeededVariantIds = Array.from(new Set([...variantIds, ...subTargetIds]));

  const variantRows =
    allNeededVariantIds.length > 0
      ? await db
          .select({
            id: componentVariant.id,
            displayName: componentVariant.displayName,
            canonicalSlug: componentVariant.canonicalSlug,
            mpn: componentVariant.mpn,
            manufacturer: componentVariant.manufacturer,
            package: componentVariant.package,
            packSize: componentVariant.packSize,
            unitLabel: componentVariant.unitLabel,
            familyName: componentFamily.name,
            category: componentFamily.category,
            specs: componentVariant.specs,
          })
          .from(componentVariant)
          .innerJoin(componentFamily, eq(componentVariant.familyId, componentFamily.id))
          .where(inArray(componentVariant.id, allNeededVariantIds))
      : [];

  const listingRows =
    allNeededVariantIds.length > 0
      ? await db
          .select({
            id: shopListing.id,
            shopId: shopListing.shopId,
            shopName: shop.name,
            shopItemName: shopListing.shopItemName,
            variantId: shopListing.variantId,
            pricePaisa: shopListing.pricePaisa,
            stockStatus: shopListing.stockStatus,
            confidence: shopListing.confidence,
            notes: shopListing.notes,
            lastVerifiedAt: shopListing.lastVerifiedAt,
            building: shop.building,
            floor: shop.floor,
            stallNo: shop.stallNo,
            phone: shop.phone,
          })
          .from(shopListing)
          .innerJoin(shop, eq(shopListing.shopId, shop.id))
          .where(inArray(shopListing.variantId, allNeededVariantIds))
      : [];

  const listings: WorkspaceListing[] = listingRows.map((row) => ({
    ...row,
    stockStatus: row.stockStatus as StockStatus,
    confidence: numberOrNull(row.confidence),
  }));

  const shopRows = await db.select().from(shop);

  const shops: CatalogShop[] = shopRows.map((row) => ({
    id: row.id,
    name: row.name,
    clusterId: row.clusterId,
    building: row.building,
    floor: row.floor,
    stallNo: row.stallNo,
    phone: row.phone,
    lat: numberOrNull(row.lat),
    lng: numberOrNull(row.lng),
  }));

  const variantsById = new Map(
    variantRows.map((variant) => [
      variant.id,
      {
        ...variant,
        specs: (variant.specs ?? {}) as ComponentSpecs,
      },
    ])
  );

  const items: WorkspaceItem[] = rows.map((row) => {
    const variant = row.matchedVariantId ? variantsById.get(row.matchedVariantId) ?? null : null;
    const itemSubs: WorkspaceSubstitute[] = row.matchedVariantId
      ? subEdgeRows
          .filter((edge) => edge.fromVariantId === row.matchedVariantId)
          .map((edge) => {
            const target = variantsById.get(edge.toVariantId);
            if (!target) return null;
            const targetListings = listings.filter(
              (l) => l.variantId === target.id && l.stockStatus !== "out"
            );
            const prices = targetListings.map((l) => l.pricePaisa);
            return {
              edgeId: edge.id,
              toVariantId: target.id,
              canonicalSlug: target.canonicalSlug,
              displayName: target.displayName,
              relationType: edge.relationType,
              specDelta: (edge.specDelta ?? {}) as Record<string, unknown>,
              note: edge.note,
              confidence: numberOrNull(edge.confidence) ?? 0.9,
              minPricePaisa: prices.length > 0 ? Math.min(...prices) : null,
              inStockShopCount: targetListings.length,
            };
          })
          .filter((s): s is WorkspaceSubstitute => s !== null)
      : [];

    return {
      id: row.id,
      rawText: row.rawText,
      qty: row.qty,
      note: row.note,
      sortOrder: row.sortOrder ?? 0,
      matchConfidence: numberOrNull(row.matchConfidence),
      matchMethod: row.matchMethod,
      userConfirmed: Boolean(row.userConfirmed),
      variant,
      offers: listings.filter((listing) => listing.variantId === row.matchedVariantId),
      substitutes: itemSubs,
    };
  });

  const subSourceVariantByTarget = new Map<string, string>();
  const basketItems: BomItemRequirement[] = items.map((item) => {
    const allowedSubstituteIds = item.variant
      ? item.substitutes
          .filter((sub) => !rejectedSubKeys.has(`${item.variant!.id}__${sub.toVariantId}`))
          .map((sub) => {
            subSourceVariantByTarget.set(sub.toVariantId, item.variant!.id);
            return sub.toVariantId;
          })
      : [];
    return {
      id: item.id,
      rawText: item.rawText,
      qty: item.qty,
      variantId: item.variant?.id ?? null,
      optional: Boolean(item.note?.startsWith("[Optional]")),
      allowedSubstituteIds,
    };
  });

  const matchedVariantIdSet = new Set(variantIds);
  const shopOffers: ShopOffer[] = listings.map((listing) => ({
    shopId: listing.shopId,
    shopName: listing.shopName,
    variantId: listing.variantId,
    variantSlug: variantsById.get(listing.variantId)?.canonicalSlug ?? "",
    displayName: variantsById.get(listing.variantId)?.displayName ?? listing.shopItemName,
    isSubstitute: !matchedVariantIdSet.has(listing.variantId),
    unitPricePaisa: listing.pricePaisa,
    packSize: variantsById.get(listing.variantId)?.packSize ?? 1,
    packPricePaisa: listing.pricePaisa,
    stockStatus: listing.stockStatus,
    confidence: listing.confidence ?? 0.7,
    assumedStock: listing.stockStatus === "unknown",
  }));

  const plans = solveBasket(basketItems, shops, shopOffers, {
    budgetPaisa: session.budgetPaisa,
    allowSubstitutes,
    preferredClusterId,
  });

  // Evaluate deterministic electrical compatibility across matched variants (in BOM)
  const uniqueMatchedVariants = Array.from(
    new Set(
      items
        .map((it) => it.variant)
        .filter((v): v is NonNullable<WorkspaceItem["variant"]> => v !== null)
    )
  );
  const rawViolations = evaluateCompatibility(
    uniqueMatchedVariants.map((variant) => {
      const role: ComponentRole =
        variant.category === "microcontroller"
          ? "mcu"
          : variant.category === "power"
            ? "power"
            : "peripheral";
      return {
        id: variant.canonicalSlug || variant.id,
        name: variant.displayName,
        specs: variant.specs,
        role,
      };
    })
  );

  const hasLevelShifterInBom = uniqueMatchedVariants.some(
    (v) => v.canonicalSlug.includes("level-shifter")
  );
  const hasBuckInBom = uniqueMatchedVariants.some(
    (v) => v.canonicalSlug.includes("buck-") || v.canonicalSlug.includes("regulator-")
  );

  const fixVariants =
    rawViolations.length > 0
      ? await db
          .select({
            id: componentVariant.id,
            canonicalSlug: componentVariant.canonicalSlug,
            displayName: componentVariant.displayName,
          })
          .from(componentVariant)
          .where(inArray(componentVariant.canonicalSlug, ["level-shifter-4ch-bss138", "buck-lm2596-dc-dc"]))
      : [];
  const fixBySlug = new Map(fixVariants.map((v) => [v.canonicalSlug, v]));

  const compatibilityWarnings: WorkspaceCompatibilityWarning[] = rawViolations.map((violation) => {
    if (violation.rule === "LogicLevelRule" && !hasLevelShifterInBom) {
      const shifter = fixBySlug.get("level-shifter-4ch-bss138");
      if (shifter) {
        return {
          ...violation,
          fix: {
            label: "Add 4-Ch logic level shifter",
            variantId: shifter.id,
            displayName: shifter.displayName,
            rawText: `1x ${shifter.displayName}`,
          },
        };
      }
    }
    if (violation.rule === "VoltageRangeRule" && !hasBuckInBom) {
      const buck = fixBySlug.get("buck-lm2596-dc-dc");
      if (buck) {
        return {
          ...violation,
          fix: {
            label: "Add LM2596 buck converter",
            variantId: buck.id,
            displayName: buck.displayName,
            rawText: `1x ${buck.displayName}`,
          },
        };
      }
    }
    return violation;
  });

  return { session, items, plans, listings, shops, compatibilityWarnings, allowSubstitutes };
}

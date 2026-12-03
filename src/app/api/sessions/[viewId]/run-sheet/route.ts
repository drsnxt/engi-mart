import { NextRequest, NextResponse } from "next/server";
import { getWorkspace } from "../../../../../server/workspace";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ viewId: string }> }
) {
  try {
    const { viewId } = await params;
    const allowSubstitutes = new URL(req.url).searchParams.get("subs") === "1";

    const workspace = await getWorkspace(viewId, { allowSubstitutes });
    if (!workspace) {
      return NextResponse.json(
        { error: "Session not found" },
        { status: 404 }
      );
    }

    const { session, items, shops, plans: solved } = workspace;
    const itemsById = new Map(items.map((item) => [item.id, item]));
    const catalogShops = shops;

    const formatPlanRunSheet = (plan: typeof solved.fastest) => {
      const stops = plan.shopIds.map((sid, idx) => {
        const s = catalogShops.find((cs) => cs.id === sid);
        const shopAllocations = plan.allocations.filter((a) => a.shopId === sid);
        return {
          stopNumber: idx + 1,
          shopId: sid,
          shopName: s?.name ?? "Unknown Shop",
          building: s?.building ?? "Bengaluru",
          floor: s?.floor ?? "Ground floor",
          stallNo: s?.stallNo ?? "",
          phone: s?.phone ?? null,
          lat: s?.lat ?? null,
          lng: s?.lng ?? null,
          items: shopAllocations.map((a) => {
            const rawItem = itemsById.get(a.bomItemId);
            const itemDisplayName = a.displayName || a.rawText || rawItem?.rawText || "Electronic Component";
            const formattedName = a.isSubstitute
              ? `${itemDisplayName} (Substitute)`
              : a.requestedQty > 1 && a.packSize === 1
              ? `${a.requestedQty}x ${itemDisplayName}`
              : itemDisplayName;

            return {
              bomItemId: a.bomItemId,
              name: formattedName,
              requestedQty: a.requestedQty,
              packSize: a.packSize,
              billablePacks: a.billablePacks,
              estimatedCostRupees: (a.totalCostPaisa / 100).toFixed(0),
              confidence: Math.round(a.confidence * 100),
              stockStatus: a.stockStatus,
            };
          }),
          subtotalRupees: (
            shopAllocations.reduce((acc, a) => acc + a.totalCostPaisa, 0) / 100
          ).toFixed(0),
        };
      });

      return {
        id: plan.id,
        shopCount: plan.shopIds.length,
        totalRupees: (plan.estimatedTotalPaisa / 100).toFixed(0),
        budgetUpperBoundRupees: (plan.budgetUpperBoundPaisa / 100).toFixed(0),
        coverageRatio: `${plan.coverageCount}/${plan.totalItems}`,
        walkingMinutes: plan.walkingMinutes,
        planConfidencePercent: Math.round(plan.planConfidence * 100),
        stops,
        warnings: plan.warnings,
        valueCuts: plan.valueCuts,
      };
    };

    return NextResponse.json({
      meta: {
        viewId: session.publicToken,
        title: session.title,
        mode: session.mode,
        allowSubstitutes,
        budgetRupees: session.budgetPaisa ? (session.budgetPaisa / 100).toFixed(0) : null,
        generatedAt: new Date().toISOString(),
      },
      fastestPlan: formatPlanRunSheet(solved.fastest),
      cheapestPlan: formatPlanRunSheet(solved.cheapest),
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json(
      { error: "Failed to generate run-sheet", message },
      { status: 500 }
    );
  }
}

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getWorkspace, type Workspace, type WorkspaceItem } from "@/server/workspace";
import {
  WorkspaceClient,
  type WorkspaceClientItem,
  type WorkspaceCompatibilityWarning,
} from "./workspace-client";

export const instant = false;

export const metadata: Metadata = {
  title: "Bench sheet",
  robots: { index: false, follow: false },
};

type PageProps = { params: Promise<{ viewId: string }> };

type WorkspaceWithExtras = Workspace & {
  compatibilityWarnings?: WorkspaceCompatibilityWarning[];
};

type WorkspaceItemWithExtras = WorkspaceItem & {
  userConfirmed?: boolean;
};

export default async function WorkspacePage({ params }: PageProps) {
  const { viewId } = await params;
  const [workspace, user] = await Promise.all([
    getWorkspace(viewId) as Promise<WorkspaceWithExtras | null>,
    getCurrentUser(),
  ]);
  if (!workspace) notFound();

  const { session, items, plans } = workspace;
  const isAccountOwner = Boolean(user && session.userId === user.id);

  const clientItems: WorkspaceClientItem[] = items.map((item) => {
    const extraItem = item as WorkspaceItemWithExtras;
    return {
      id: item.id,
      rawText: item.rawText,
      qty: item.qty,
      note: item.note,
      sortOrder: item.sortOrder,
      matchConfidence: item.matchConfidence,
      matchMethod: item.matchMethod,
      userConfirmed: extraItem.userConfirmed ?? false,
      variant: item.variant,
      offers: item.offers.map((offer) => ({
        id: offer.id,
        shopId: offer.shopId,
        shopName: offer.shopName,
        shopItemName: offer.shopItemName,
        variantId: offer.variantId,
        pricePaisa: offer.pricePaisa,
        stockStatus: offer.stockStatus,
        confidence: offer.confidence,
      })),
      substitutes: item.substitutes ?? [],
    };
  });

  return (
    <WorkspaceClient
      session={{
        publicToken: session.publicToken,
        title: session.title,
        mode: session.mode,
        budgetPaisa: session.budgetPaisa,
        maxStops: session.maxStops,
        walkingTolerance: session.walkingTolerance,
      }}
      items={clientItems}
      cheapestPlan={plans.cheapest}
      compatibilityWarnings={workspace.compatibilityWarnings ?? []}
      isAccountOwner={isAccountOwner}
      isLoggedIn={Boolean(user)}
      isSaved={Boolean(session.isSaved)}
    />
  );
}

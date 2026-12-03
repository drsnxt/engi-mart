import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getWorkspace } from "@/server/workspace";
import { PlansClient } from "./plans-client";

export const instant = false;

export const metadata: Metadata = {
  title: "Compare plans",
  robots: { index: false, follow: false },
};

const VALID_CORRIDORS = new Set([
  "all",
  "sp-road",
  "south-west",
  "south-east",
  "north",
  "east",
]);

type PageProps = {
  params: Promise<{ viewId: string }>;
  searchParams: Promise<{
    subs?: string | string[];
    corridor?: string | string[];
  }>;
};

export default async function PlansPage({ params, searchParams }: PageProps) {
  const { viewId } = await params;
  const query = await searchParams;
  const subsParam = Array.isArray(query.subs) ? query.subs[0] : query.subs;
  const allowSubstitutes = subsParam === "1";
  const rawCorridor = Array.isArray(query.corridor) ? query.corridor[0] : query.corridor;
  const corridor = rawCorridor && VALID_CORRIDORS.has(rawCorridor) ? rawCorridor : "all";

  const workspace = await getWorkspace(viewId, { allowSubstitutes, corridor });
  if (!workspace) notFound();

  const { session, plans, items, shops } = workspace;

  return (
    <PlansClient
      session={{
        publicToken: session.publicToken,
        title: session.title,
        budgetPaisa: session.budgetPaisa,
        maxStops: session.maxStops,
      }}
      items={items.map((item) => ({
        id: item.id,
        rawText: item.rawText,
        variantId: item.variant?.id ?? null,
        variantName: item.variant?.displayName ?? null,
        substitutes: item.substitutes ?? [],
      }))}
      fastestPlan={plans.fastest}
      cheapestPlan={plans.cheapest}
      shops={shops}
      allowSubstitutes={allowSubstitutes}
      corridor={corridor}
    />
  );
}

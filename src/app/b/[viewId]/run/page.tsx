import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getWorkspace } from "@/server/workspace";
import { RunSheetClient } from "./run-sheet-client";

export const instant = false;

export const metadata: Metadata = {
  title: "Run sheet",
  robots: { index: false, follow: false },
};

type PageProps = {
  params: Promise<{ viewId: string }>;
  searchParams: Promise<{
    plan?: string | string[];
    subs?: string | string[];
    corridor?: string | string[];
  }>;
};

export default async function RunPage({ params, searchParams }: PageProps) {
  const { viewId } = await params;
  const query = await searchParams;
  const subsParam = Array.isArray(query.subs) ? query.subs[0] : query.subs;
  const allowSubstitutes = subsParam === "1";
  const corridor = Array.isArray(query.corridor) ? query.corridor[0] : query.corridor;

  const workspace = await getWorkspace(viewId, { allowSubstitutes, corridor });
  if (!workspace) notFound();

  const { session, plans, items, shops } = workspace;
  const requested = Array.isArray(query.plan) ? query.plan[0] : query.plan;
  const plan = requested === "fastest" ? plans.fastest : plans.cheapest;

  return (
    <RunSheetClient
      session={{
        publicToken: session.publicToken,
        title: session.title,
        budgetPaisa: session.budgetPaisa,
      }}
      plan={plan}
      items={items.map((item) => ({
        id: item.id,
        rawText: item.rawText,
        variantName: item.variant?.displayName ?? null,
        substitutes: item.substitutes ?? [],
      }))}
      shops={shops}
      allowSubstitutes={allowSubstitutes}
    />
  );
}

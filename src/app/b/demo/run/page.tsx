import { Suspense } from "react";
import type { Metadata } from "next";
import { RunSheetClient } from "./run-sheet-client";
import type { PlanKey } from "@/lib/mock-data";

export const metadata: Metadata = {
  title: "Run sheet — Smart Plant Watering",
  description: "Demo mobile-first SP Road run sheet with shop stops, checklists and price bands.",
  robots: { index: false, follow: false },
};

type PageProps = {
  searchParams: Promise<{ plan?: string | string[] }>;
};

export default function DemoRunPage({ searchParams }: PageProps) {
  return (
    <Suspense
      fallback={
        <div className="container run-page" aria-busy="true">
          <p className="mono">Loading run sheet…</p>
        </div>
      }
    >
      <RunSheetContent searchParams={searchParams} />
    </Suspense>
  );
}

async function RunSheetContent({ searchParams }: PageProps) {
  const query = await searchParams;
  const requested = Array.isArray(query.plan) ? query.plan[0] : query.plan;
  const planKey: PlanKey = requested === "fastest" ? "fastest" : "cheapest";

  return <RunSheetClient key={planKey} planKey={planKey} />;
}

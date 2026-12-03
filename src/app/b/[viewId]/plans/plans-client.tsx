"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  ExternalLink,
  MapPin,
  RefreshCw,
  XCircle,
} from "lucide-react";
import { SpRoadMap, googleMapsUrl } from "@/components/sp-road-map";
import type { CatalogShop, Plan } from "@/core/types";
import type { WorkspaceSubstitute } from "@/server/workspace";
import { inrFromPaisa, inrRange, pct } from "@/lib/format";

export type PlansClientItem = {
  id: string;
  rawText: string;
  variantId: string | null;
  variantName: string | null;
  substitutes: WorkspaceSubstitute[];
};

export type PlansClientProps = {
  session: {
    publicToken: string;
    title: string;
    budgetPaisa: number | null;
    maxStops: number;
  };
  items: PlansClientItem[];
  fastestPlan: Plan;
  cheapestPlan: Plan;
  shops: CatalogShop[];
  allowSubstitutes: boolean;
  corridor: string;
};

const CORRIDOR_OPTIONS = [
  { id: "all", label: "All Bengaluru" },
  { id: "sp-road", label: "SP Road Central" },
  { id: "south-west", label: "South-West (RVCE / RR Nagar)" },
  { id: "south-east", label: "South & EC (Jayanagar / BTM)" },
  { id: "north", label: "North (IISc / Mathikere)" },
  { id: "east", label: "East (Indiranagar / Whitefield)" },
];

function formatSpecDelta(specDelta: Record<string, unknown>): string | null {
  const entries = Object.entries(specDelta).filter(
    ([, val]) => val !== null && val !== undefined && String(val).trim().length > 0
  );
  if (entries.length === 0) return null;
  return entries
    .map(([key, val]) => `${key.replace(/_/g, " ")}: ${String(val)}`)
    .join(" · ");
}

export function PlansClient({
  session,
  items,
  fastestPlan,
  cheapestPlan,
  shops,
  allowSubstitutes,
  corridor,
}: PlansClientProps) {
  const router = useRouter();
  const [rejectingKey, setRejectingKey] = useState<string | null>(null);
  const [mapPlanId, setMapPlanId] = useState<"fastest" | "cheapest">("cheapest");
  const [error, setError] = useState<string | null>(null);

  const activeMapPlan = mapPlanId === "fastest" ? fastestPlan : cheapestPlan;
  const shopsById = new Map(shops.map((s) => [s.id, s]));
  const mapStops = activeMapPlan.shopIds
    .map((id, idx) => {
      const s = shopsById.get(id);
      if (!s) return null;
      return {
        id: s.id,
        name: s.name,
        lat: s.lat ?? null,
        lng: s.lng ?? null,
        building: s.building,
        floor: s.floor,
        stallNo: s.stallNo,
        phone: s.phone,
        stopNumber: idx + 1,
      };
    })
    .filter((s): s is NonNullable<typeof s> => s !== null);

  const rows = [fastestPlan, cheapestPlan];
  const itemsById = new Map(items.map((item) => [item.id, item]));
  const itemsWithSubstitutes = items.filter((item) => item.substitutes.length > 0);
  const subsQuery = allowSubstitutes ? "&subs=1" : "";
  const corridorQuery = corridor && corridor !== "all" ? `&corridor=${encodeURIComponent(corridor)}` : "";

  function buildPlansUrl(nextSubs: boolean, nextCorridor: string) {
    const params = new URLSearchParams();
    if (nextSubs) params.set("subs", "1");
    if (nextCorridor && nextCorridor !== "all") params.set("corridor", nextCorridor);
    const qs = params.toString();
    return `/b/${session.publicToken}/plans${qs ? `?${qs}` : ""}`;
  }

  function toggleSubstitutes() {
    router.push(buildPlansUrl(!allowSubstitutes, corridor));
  }

  function changeCorridor(nextCorridor: string) {
    router.push(buildPlansUrl(allowSubstitutes, nextCorridor));
  }

  function choosePlan(planId: "fastest" | "cheapest") {
    void fetch(`/api/sessions/${encodeURIComponent(session.publicToken)}/plan-selection`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ planType: planId }),
      keepalive: true,
    }).catch(() => {});

    router.push(`/b/${session.publicToken}/run?plan=${planId}${subsQuery}${corridorQuery}`);
  }

  async function rejectSubstitute(
    recommendedVariantId: string,
    chosenVariantId: string,
    key: string
  ) {
    if (rejectingKey) return;
    setRejectingKey(key);
    setError(null);
    try {
      const res = await fetch(
        `/api/sessions/${encodeURIComponent(session.publicToken)}/substitution-override`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            recommendedVariantId,
            chosenVariantId,
            reason: "Rejected substitute on plan comparison",
          }),
        }
      );
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data?.error || "Could not reject substitute.");
      }
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not reject substitute.");
    } finally {
      setRejectingKey(null);
    }
  }

  return (
    <div className="container page plans-page">
      <div className="crumb-row">
        <Link href={`/b/${session.publicToken}`} className="crumb-back">
          <ArrowLeft size={12} aria-hidden="true" /> Bench sheet
        </Link>
        <span className="crumb-meta">Plan comparison</span>
      </div>

      <header className="plans-head">
        <p className="eyebrow">Compare plans / Fastest vs Cheapest</p>
        <h1 className="page-title">Two ways to buy the same list.</h1>
        <p className="lede" style={{ marginTop: 10, maxWidth: 680 }}>
          Choose a plan below to open its Run sheet — your stop-by-stop shopping checklist with
          items grouped by shop, expected prices, address cues, and a printable PDF. Fastest
          minimizes stops; Cheapest checks up to 2 shops for the lowest total.
        </p>
        <div className="plans-sub">
          <span>{session.title}</span>
          <span>{items.length} items</span>
          <span>Budget {session.budgetPaisa ? inrFromPaisa(session.budgetPaisa) : "not set"}</span>
          <span>Bengaluru live catalog</span>
        </div>
      </header>

      <div className="demo-banner" style={{ marginTop: 14 }} role="note">
        <strong>Local estimates</strong>
        <span style={{ flex: 1, minWidth: 220 }}>
          Totals reflect current catalog listings and observation confidence. Confirm stock and
          final price before travel.
        </span>
        <Link href="/method" className="text-link">
          Method
        </Link>
      </div>

      <div className="subs-toggle-bar panel">
        <div className="subs-toggle-copy">
          <strong className="subs-toggle-title">
            <RefreshCw size={13} aria-hidden="true" /> Allow compatible substitutes
          </strong>
          <span className="subs-toggle-hint">
            {itemsWithSubstitutes.length > 0
              ? `${itemsWithSubstitutes.length} BOM item${itemsWithSubstitutes.length === 1 ? "" : "s"} can use equivalent or pin-compatible parts if exact stock is missing or pricier.`
              : "No substitute edges apply to the matched parts in this BOM."}
          </span>
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <label htmlFor="plans-corridor-select" className="field-label" style={{ margin: 0 }}>
              Corridor
            </label>
            <select
              id="plans-corridor-select"
              className="select"
              value={corridor}
              onChange={(e) => changeCorridor(e.target.value)}
            >
              {CORRIDOR_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={allowSubstitutes}
            className={`btn btn-sm ${allowSubstitutes ? "btn-primary" : "btn-quiet"}`}
            onClick={toggleSubstitutes}
          >
            {allowSubstitutes ? "Substitutes: ON" : "Substitutes: OFF"}
          </button>
        </div>
      </div>

      {error ? (
        <div className="action-error-banner" role="alert" style={{ marginTop: 12 }}>
          <AlertTriangle size={15} aria-hidden="true" />
          <span>{error}</span>
        </div>
      ) : null}

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 300px), 1fr))",
          gap: 14,
          marginTop: 18,
          alignItems: "start",
        }}
      >
        {rows.map((plan, index) => {
          const isBest = plan.id === "cheapest";
          const subAllocations = plan.allocations.filter((a) => a.isSubstitute);

          return (
            <article className={`plan-card ${isBest ? "is-best" : ""}`} key={plan.id}>
              <div className="plan-card-head">
                <div className="plan-above">
                  <span className="eyebrow">Option {String(index + 1).padStart(2, "0")}</span>
                  {isBest ? (
                    <span className="rec-badge">
                      <Check size={8} aria-hidden="true" /> Cheapest
                    </span>
                  ) : null}
                </div>
                <span className="plan-name">
                  {plan.id === "fastest"
                    ? `Fastest · ${plan.coverageCount} of ${plan.totalItems}`
                    : plan.coverageCount === plan.totalItems
                      ? "Cheapest · full basket"
                      : `Cheapest · ${plan.coverageCount} of ${plan.totalItems}`}
                </span>
                <span className="plan-tagline">
                  {plan.id === "fastest"
                    ? "One shop. Shortest walk."
                    : "Up to two shops. Lowest full total."}
                </span>
              </div>

              <div className="plan-card-total">
                <span>Estimated total</span>
                <strong>{inrRange(plan.estimatedTotalPaisa, plan.budgetUpperBoundPaisa)}</strong>
              </div>

              <dl className="plan-card-rows">
                <div className="plan-card-row">
                  <dt>Shops</dt>
                  <dd>
                    {plan.shopIds.length} stop{plan.shopIds.length === 1 ? "" : "s"}
                  </dd>
                </div>
                <div className="plan-card-row">
                  <dt>Walking</dt>
                  <dd>{plan.walkingMinutes} min</dd>
                </div>
                <div className="plan-card-row">
                  <dt>Coverage</dt>
                  <dd>
                    {plan.coverageCount} / {plan.totalItems}
                    {subAllocations.length > 0
                      ? ` (${subAllocations.length} sub${subAllocations.length === 1 ? "" : "s"})`
                      : ""}
                  </dd>
                </div>
                <div className="plan-card-row">
                  <dt>Confidence</dt>
                  <dd>{pct(plan.planConfidence)}</dd>
                </div>
                <div className="plan-card-row">
                  <dt>Missing</dt>
                  <dd>
                    {plan.missingItems.length === 0
                      ? "None"
                      : plan.missingItems.map((item) => item.rawText).join(", ")}
                  </dd>
                </div>
                <div className="plan-card-row">
                  <dt>Shops used</dt>
                  <dd>{plan.shopNames.length > 0 ? plan.shopNames.join(" · ") : "No full plan"}</dd>
                </div>
              </dl>

              {subAllocations.length > 0 ? (
                <div className="plan-subs-box">
                  <p className="eyebrow" style={{ marginBottom: 8 }}>
                    Substitutes in this plan
                  </p>
                  <ul className="plan-subs-list">
                    {subAllocations.map((alloc) => {
                      const item = itemsById.get(alloc.bomItemId);
                      const edge = item?.substitutes.find(
                        (sub) => sub.toVariantId === alloc.variantId
                      );
                      const specText = edge ? formatSpecDelta(edge.specDelta) : null;
                      const key = `${plan.id}-${alloc.bomItemId}-${alloc.variantId}`;

                      return (
                        <li key={key} className="plan-sub-item">
                          <div className="plan-sub-head">
                            <span className="sub-badge">
                              {edge?.relationType.replace(/_/g, " ") ?? "substitute"}
                            </span>
                            <strong className="plan-sub-name">
                              {alloc.displayName ?? alloc.variantSlug ?? "Substitute"}
                            </strong>
                            <span className="mono" style={{ fontSize: 11 }}>
                              {inrFromPaisa(alloc.totalCostPaisa)}
                            </span>
                          </div>
                          <p className="plan-sub-for">
                            Replaces: {item?.variantName ?? item?.rawText ?? alloc.rawText}
                          </p>
                          {edge?.note || specText ? (
                            <p className="plan-sub-note">
                              {[edge?.note, specText].filter(Boolean).join(" · ")}
                            </p>
                          ) : null}
                          {item?.variantId ? (
                            <button
                              type="button"
                              className="btn btn-sm btn-quiet"
                              style={{ marginTop: 6 }}
                              disabled={Boolean(rejectingKey)}
                              onClick={() =>
                                rejectSubstitute(item.variantId!, alloc.variantId, key)
                              }
                            >
                              <XCircle size={12} aria-hidden="true" />
                              {rejectingKey === key ? "Rejecting…" : "Reject substitute"}
                            </button>
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ) : null}

              {plan.valueCuts && plan.valueCuts.length > 0 ? (
                <div className="plan-subs-box">
                  <p className="eyebrow" style={{ marginBottom: 8 }}>
                    Ways to fit budget
                  </p>
                  <ul className="plan-subs-list">
                    {plan.valueCuts.slice(0, 3).map((cut) => (
                      <li key={`${plan.id}-${cut.type}-${cut.bomItemId}`} className="plan-sub-item">
                        <div className="plan-sub-head">
                          <span className="sub-badge">
                            {cut.type === "drop_optional" ? "optional" : "substitute"}
                          </span>
                          <strong className="plan-sub-name">{cut.title}</strong>
                          <span className="mono" style={{ fontSize: 11, color: "var(--accent)" }}>
                            -{inrFromPaisa(cut.savingsPaisa)}
                          </span>
                        </div>
                        <p className="plan-sub-note">{cut.tradeoff}</p>
                        {cut.type === "substitute" && !allowSubstitutes ? (
                          <button
                            type="button"
                            className="btn btn-sm btn-quiet"
                            style={{ marginTop: 6 }}
                            onClick={toggleSubstitutes}
                          >
                            <RefreshCw size={12} aria-hidden="true" /> Enable substitutes
                          </button>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {plan.warnings.length > 0 ? (
                <div style={{ padding: "0 13px 11px" }}>
                  <div className="summary-warning" style={{ margin: 0 }}>
                    <AlertTriangle size={12} aria-hidden="true" />
                    <span>{plan.warnings.join(" ").replace(/\b1 items\b/g, "1 item")}</span>
                  </div>
                </div>
              ) : null}

              <div className="plan-card-cta">
                <button
                  type="button"
                  className={`btn ${isBest ? "btn-primary" : "btn-quiet"}`}
                  onClick={() => choosePlan(plan.id)}
                >
                  Choose {plan.id} <ArrowRight size={13} aria-hidden="true" />
                </button>
              </div>
            </article>
          );
        })}
      </div>

      <div className="matrix-note">
        <span>Estimates only.</span>
        <span>·</span>
        <span>No hidden value-of-time constant.</span>
        <span>·</span>
        <span>{cheapestPlan.shopIds.length} shops on the cheapest plan.</span>
      </div>

      {mapStops.length > 0 ? (
        <section className="panel route-map-panel" style={{ marginTop: 18, padding: 14 }} aria-label="Store stop route map">
          <div className="bench-head" style={{ marginBottom: 10 }}>
            <h2 style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <MapPin size={14} aria-hidden="true" /> Walking route preview
            </h2>
            <div className="run-toolbar">
              <button
                type="button"
                className={`btn btn-sm ${mapPlanId === "fastest" ? "btn-primary" : "btn-quiet"}`}
                onClick={() => setMapPlanId("fastest")}
              >
                Fastest ({fastestPlan.shopIds.length})
              </button>
              <button
                type="button"
                className={`btn btn-sm ${mapPlanId === "cheapest" ? "btn-primary" : "btn-quiet"}`}
                onClick={() => setMapPlanId("cheapest")}
              >
                Cheapest ({cheapestPlan.shopIds.length})
              </button>
            </div>
          </div>

          <SpRoadMap
            shops={mapStops}
            routeStopIds={activeMapPlan.shopIds}
            height={260}
            ariaLabel={`Store route map for ${mapPlanId} plan`}
          />

          <ul className="route-stop-links">
            {mapStops.map((stop) => (
              <li key={stop.id} className="route-stop-link-row">
                <span className="mono" style={{ fontSize: 11.5 }}>
                  {String(stop.stopNumber).padStart(2, "0")} · <strong>{stop.name}</strong>
                  {[stop.building, stop.floor, stop.stallNo].filter(Boolean).length > 0
                    ? ` (${[stop.building, stop.floor, stop.stallNo].filter(Boolean).join(", ")})`
                    : ""}
                </span>
                {typeof stop.lat === "number" && typeof stop.lng === "number" ? (
                  <a
                    href={googleMapsUrl(stop.lat, stop.lng, stop.name)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn btn-sm btn-quiet"
                  >
                    <ExternalLink size={12} aria-hidden="true" /> Google Maps
                  </a>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <div className="plans-actions">
        <Link href={`/b/${session.publicToken}`} className="btn btn-quiet">
          <ArrowLeft size={13} aria-hidden="true" /> Back to bench sheet
        </Link>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => choosePlan("cheapest")}
        >
          Open cheapest run sheet <ArrowRight size={14} aria-hidden="true" />
        </button>
        <span className="mono" style={{ fontSize: 11.5, color: "var(--ink-muted)" }}>
          SP ROAD · LIVE CATALOG · NO RESERVATIONS
        </span>
      </div>
    </div>
  );
}

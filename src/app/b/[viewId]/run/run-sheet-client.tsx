"use client";

import Link from "next/link";
import { useEffect, useId, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  ExternalLink,
  HardDrive,
  MapPin,
  MessageSquarePlus,
  Navigation,
  Phone,
  Printer,
  RotateCcw,
  Share2,
  Sun,
} from "lucide-react";
import { SpRoadMap, googleMapsUrl } from "@/components/sp-road-map";
import type { CatalogShop, Plan } from "@/core/types";
import type { WorkspaceSubstitute } from "@/server/workspace";
import { inrFromPaisa, inrRange, pct } from "@/lib/format";

export type RunSheetItemInfo = {
  id: string;
  rawText: string;
  variantName: string | null;
  substitutes: WorkspaceSubstitute[];
};

export type RunSheetClientProps = {
  session: {
    publicToken: string;
    title: string;
    budgetPaisa: number | null;
  };
  plan: Plan;
  items: RunSheetItemInfo[];
  shops: CatalogShop[];
  allowSubstitutes: boolean;
};

type Sentiment = "cheap" | "fair" | "high";

type FeedbackDraft = {
  found: boolean;
  priceInr: string;
  sentiment: Sentiment;
  note: string;
};

type SubmittedFeedback = {
  found: boolean;
  pricePaidPaisa?: number;
  updatedListingConfidence: number | null;
};

const WhatsAppIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path
      d="M20.5 11.6a8.5 8.5 0 0 1-12.6 7.4L3.5 20.5l1.5-4.3a8.5 8.5 0 1 1 15.5-4.6Z"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinejoin="round"
    />
    <path
      d="M8.7 8.4c.2-.4.5-.4.8-.4h.3c.2 0 .4.1.5.4l.6 1.4c.1.3 0 .5-.2.7l-.4.5c-.1.2-.1.4 0 .6.4.7 1 1.3 1.8 1.7.2.1.4.1.6 0l.5-.5c.2-.2.4-.3.7-.2l1.5.7c.3.1.4.3.4.6 0 .8-.4 1.5-1 1.9-.5.4-1.2.5-2.4.1-1.9-.7-3.5-2.2-4.3-4.1-.4-1.1-.4-2.2.1-2.9Z"
      fill="currentColor"
    />
  </svg>
);

export function RunSheetClient({
  session,
  plan,
  items,
  shops,
  allowSubstitutes,
}: RunSheetClientProps) {
  const baseId = useId();
  const storageKey = `engi-mart:run:${session.publicToken}:${plan.id}`;

  const [highContrast, setHighContrast] = useState(false);
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const [hydratedStorageKey, setHydratedStorageKey] = useState<string | null>(null);
  const [shareNote, setShareNote] = useState("");

  // 3-tap feedback drawer state
  const [openFeedbackKey, setOpenFeedbackKey] = useState<string | null>(null);
  const [feedbackDraft, setFeedbackDraft] = useState<FeedbackDraft>({
    found: true,
    priceInr: "",
    sentiment: "fair",
    note: "",
  });
  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [submittingFeedback, setSubmittingFeedback] = useState(false);
  const [submittedByItem, setSubmittedByItem] = useState<Record<string, SubmittedFeedback>>({});

  // Restore checked state from localStorage for this viewId + plan
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as unknown;
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          const clean: Record<string, boolean> = {};
          for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
            if (v === true) clean[k] = true;
          }
          setChecked(clean);
        } else {
          setChecked({});
        }
      } else {
        setChecked({});
      }
    } catch {
      setChecked({});
    } finally {
      setHydratedStorageKey(storageKey);
    }
  }, [storageKey]);

  // Persist checked state to localStorage after hydration for this key
  useEffect(() => {
    if (hydratedStorageKey !== storageKey) return;
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(checked));
    } catch {
      // Ignore quota / private-browsing storage errors
    }
  }, [checked, hydratedStorageKey, storageKey]);

  const itemsById = useMemo(() => new Map(items.map((item) => [item.id, item])), [items]);
  const shopsById = useMemo(() => new Map(shops.map((shop) => [shop.id, shop])), [shops]);
  const [showMap, setShowMap] = useState(false);

  const routeMapStops = useMemo(
    () =>
      plan.shopIds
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
        .filter((s): s is NonNullable<typeof s> => s !== null),
    [plan.shopIds, shopsById]
  );

  const totals = useMemo(() => {
    const picked = plan.allocations.filter((alloc) => checked[alloc.bomItemId]);
    return {
      count: picked.length,
      costPaisa: picked.reduce((sum, alloc) => sum + alloc.totalCostPaisa, 0),
    };
  }, [plan.allocations, checked]);

  const totalAllocated = plan.allocations.length;
  const allChecked = totalAllocated > 0 && totals.count === totalAllocated;
  const subsParam = allowSubstitutes ? "&subs=1" : "";

  function triggerCleanPrint() {
    const prevTitle = document.title;
    document.title = `${session.title} — ENGI-MART Shopping Sheet`;
    const restore = () => {
      document.title = prevTitle;
      window.removeEventListener("afterprint", restore);
    };
    window.addEventListener("afterprint", restore);
    window.print();
    window.setTimeout(restore, 1500);
  }

  useEffect(() => {
    if (typeof window === "undefined") return;
    const sp = new URLSearchParams(window.location.search);
    if (sp.get("print") === "1") {
      const t = window.setTimeout(() => {
        const prevTitle = document.title;
        document.title = `${session.title} — ENGI-MART Shopping Sheet`;
        window.print();
        window.setTimeout(() => {
          document.title = prevTitle;
        }, 1500);
      }, 250);
      return () => window.clearTimeout(t);
    }
  }, [session.title]);

  function toggleItem(bomItemId: string) {
    setChecked((prev) => {
      const next = { ...prev };
      if (next[bomItemId]) {
        delete next[bomItemId];
      } else {
        next[bomItemId] = true;
      }
      return next;
    });
  }

  function resetChecks() {
    setChecked({});
  }

  function openFeedbackDrawer(key: string, defaultPaisa: number) {
    if (openFeedbackKey === key) {
      setOpenFeedbackKey(null);
      setFeedbackError(null);
      return;
    }
    setFeedbackError(null);
    setFeedbackDraft({
      found: true,
      priceInr: String(Math.max(1, Math.round(defaultPaisa / 100))),
      sentiment: "fair",
      note: "",
    });
    setOpenFeedbackKey(key);
  }

  async function submitFeedback(
    event: React.FormEvent<HTMLFormElement>,
    bomItemId: string,
    shopId: string
  ) {
    event.preventDefault();
    if (submittingFeedback) return;

    let pricePaidPaisa: number | undefined;
    const trimmedPrice = feedbackDraft.priceInr.trim();
    if (trimmedPrice.length > 0) {
      const parsedRupees = Number(trimmedPrice);
      if (!Number.isFinite(parsedRupees) || parsedRupees <= 0) {
        setFeedbackError("Enter a valid rupee price greater than 0, or clear the field.");
        return;
      }
      pricePaidPaisa = Math.round(parsedRupees * 100);
    }

    setSubmittingFeedback(true);
    setFeedbackError(null);

    try {
      const res = await fetch(
        `/api/sessions/${encodeURIComponent(session.publicToken)}/feedback`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            bomItemId,
            shopId,
            found: feedbackDraft.found,
            ...(pricePaidPaisa ? { pricePaidPaisa } : {}),
            ...(feedbackDraft.found ? { priceSentiment: feedbackDraft.sentiment } : {}),
            ...(feedbackDraft.note.trim() ? { note: feedbackDraft.note.trim() } : {}),
          }),
        }
      );

      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data?.error || "Could not submit feedback.");
      }

      setSubmittedByItem((prev) => ({
        ...prev,
        [bomItemId]: {
          found: feedbackDraft.found,
          pricePaidPaisa,
          updatedListingConfidence:
            typeof data?.updatedListingConfidence === "number"
              ? data.updatedListingConfidence
              : null,
        },
      }));
      setOpenFeedbackKey(null);
    } catch (err) {
      setFeedbackError(err instanceof Error ? err.message : "Could not submit feedback.");
    } finally {
      setSubmittingFeedback(false);
    }
  }

  function shareOnWhatsApp() {
    const stopLines = plan.shopIds.map((shopId, index) => {
      const shop = shopsById.get(shopId);
      const addr = [shop?.building, shop?.floor, shop?.stallNo].filter(Boolean).join(", ");
      const count = plan.allocations.filter((a) => a.shopId === shopId).length;
      return `${index + 1}. ${shop?.name ?? "Shop"}${addr ? ` — ${addr}` : ""} (${count} item${count === 1 ? "" : "s"})`;
    });

    const missingLines =
      plan.missingItems.length > 0
        ? [
            `Source separately (${plan.missingItems.length} not in local catalog/selected shops): ${plan.missingItems
              .map((item) => item.rawText)
              .join(", ")}`,
          ]
        : [];

    const message = [
      `ENGI-MART run sheet: ${session.title} (${plan.id} plan)`,
      `Est. ${inrRange(plan.estimatedTotalPaisa, plan.budgetUpperBoundPaisa)} · ${plan.shopIds.length} stop${plan.shopIds.length === 1 ? "" : "s"} · ${plan.coverageCount}/${plan.totalItems} items`,
      ...stopLines,
      ...missingLines,
      typeof window !== "undefined" ? window.location.href : "",
      "Local estimates — confirm stock & price at the counter.",
    ]
      .filter(Boolean)
      .join("\n");

    window.open(`https://wa.me/?text=${encodeURIComponent(message)}`, "_blank", "noopener,noreferrer");
    setShareNote("WhatsApp share opened with this run sheet.");
  }

  return (
    <div className={highContrast ? "run-hc" : undefined}>
      <div className="container run-page run-screen-only">
        <div className="run-top">
          <Link href={`/b/${session.publicToken}`} className="crumb-back">
            <ArrowLeft size={12} aria-hidden="true" /> Bench sheet
          </Link>
          <div className="run-toolbar">
            <Link
              href={`/b/${session.publicToken}/run?plan=fastest${subsParam}`}
              className={`btn btn-sm ${plan.id === "fastest" ? "btn-primary" : "btn-quiet"}`}
            >
              Fastest
            </Link>
            <Link
              href={`/b/${session.publicToken}/run?plan=cheapest${subsParam}`}
              className={`btn btn-sm ${plan.id === "cheapest" ? "btn-primary" : "btn-quiet"}`}
            >
              Cheapest
            </Link>
            <Link
              href={`/b/${session.publicToken}/run?plan=${plan.id}${allowSubstitutes ? "" : "&subs=1"}`}
              className={`btn btn-sm ${allowSubstitutes ? "btn-primary" : "btn-quiet"}`}
            >
              {allowSubstitutes ? "Subs: ON" : "Subs: OFF"}
            </Link>
            <button
              type="button"
              className="btn btn-quiet btn-sm"
              aria-pressed={highContrast}
              onClick={() => setHighContrast((v) => !v)}
            >
              <Sun size={13} aria-hidden="true" />
              {highContrast ? "Contrast: high" : "Sunlight"}
            </button>
            <button
              type="button"
              className="btn btn-quiet btn-sm"
              onClick={triggerCleanPrint}
            >
              <Printer size={13} aria-hidden="true" />
              Print / PDF
            </button>
            <button type="button" className="btn btn-sm btn-primary" onClick={shareOnWhatsApp}>
              <WhatsAppIcon />
              WhatsApp
            </button>
          </div>
        </div>

        <div className="demo-banner" style={{ marginBottom: 12 }} role="note">
          <strong>Store Run Sheet</strong>
          <span style={{ flex: 1, minWidth: 200 }}>
            Your shop-by-shop checklist for this BOM — check off items at the counter, report
            actual prices paid, or click Print / PDF to export a structured shopping sheet.
          </span>
          <Link href={`/b/${session.publicToken}/plans${allowSubstitutes ? "?subs=1" : ""}`} className="text-link">
            Compare plans
          </Link>
        </div>

        <div className="run-device-bar">
          <span className="run-saved-pill mono">
            <HardDrive size={12} aria-hidden="true" />
            Saved on this device · {totals.count}/{totalAllocated} checked
          </span>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {routeMapStops.length > 0 ? (
              <button
                type="button"
                className="btn btn-sm btn-quiet"
                aria-expanded={showMap}
                onClick={() => setShowMap((v) => !v)}
              >
                <MapPin size={12} aria-hidden="true" />
                {showMap ? "Hide route map" : "Route map"}
              </button>
            ) : null}
            <button
              type="button"
              className="btn btn-sm btn-quiet"
              disabled={totals.count === 0}
              onClick={resetChecks}
            >
              <RotateCcw size={12} aria-hidden="true" /> Reset checks
            </button>
          </div>
        </div>

        {showMap && routeMapStops.length > 0 ? (
          <div className="panel route-map-panel" style={{ padding: 10, marginBottom: 12 }}>
            <SpRoadMap
              shops={routeMapStops}
              routeStopIds={plan.shopIds}
              height={240}
              ariaLabel="Store stop route map"
            />
          </div>
        ) : null}

        <article className="run-card" aria-labelledby="run-title">
          <header className="run-card-head">
            <div className="run-kicker">
              <strong>ENGI-MART RUN SHEET</strong>
              <span>BENGALURU · {allowSubstitutes ? "WITH SUBSTITUTES" : "EXACT PARTS"}</span>
            </div>
            <h1 className="run-project" id="run-title">
              {session.title}
            </h1>
            <div className="run-sub">
              <span>
                {plan.id === "fastest" ? "Fastest" : "Cheapest"} · {plan.coverageCount} of{" "}
                {plan.totalItems} items
              </span>
              <span>
                {plan.shopIds.length} shop{plan.shopIds.length === 1 ? "" : "s"}
              </span>
            </div>
            <div className="run-head-metrics">
              <div>
                <span className="run-metric-label">Est. basket</span>
                <span className="run-metric-value">
                  {inrRange(plan.estimatedTotalPaisa, plan.budgetUpperBoundPaisa)}
                </span>
              </div>
              <div>
                <span className="run-metric-label">Budget</span>
                <span className="run-metric-value">
                  {session.budgetPaisa ? inrFromPaisa(session.budgetPaisa) : "—"}
                </span>
              </div>
              <div>
                <span className="run-metric-label">Walking</span>
                <span className="run-metric-value">{plan.walkingMinutes} min</span>
              </div>
              <div>
                <span className="run-metric-label">Confidence</span>
                <span className="run-metric-value" style={{ color: "var(--accent)" }}>
                  {pct(plan.planConfidence)}
                </span>
              </div>
            </div>
            {plan.missingItems.length > 0 ? (
              <p className="run-missing">
                Missing: {plan.missingItems.map((item) => item.rawText).join(", ")}.{" "}
                {!allowSubstitutes
                  ? "Try enabling substitutes or adding a second stop."
                  : "Consider an online source for missing items."}
              </p>
            ) : null}
          </header>

          <div className="run-stops">
            {plan.shopIds.length === 0 ? (
              <p className="table-footnote" style={{ padding: "18px 0" }}>
                No shop covers any item in this plan yet.
              </p>
            ) : null}
            {plan.shopIds.map((shopId, index) => {
              const shop = shopsById.get(shopId);
              const allocations = plan.allocations.filter((allocation) => allocation.shopId === shopId);
              const subtotal = allocations.reduce(
                (sum, allocation) => sum + allocation.totalCostPaisa,
                0
              );

              return (
                <section className="run-stop" key={shopId} aria-labelledby={`stop-${shopId}`}>
                  <div className="stop-head">
                    <span className="stop-num" aria-hidden="true">
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    <div>
                      <h2 className="stop-shop" id={`stop-${shopId}`}>
                        {shop?.name ?? "Shop"}
                      </h2>
                      <p className="stop-address">
                        {[shop?.building, shop?.floor, shop?.stallNo].filter(Boolean).join(" · ") ||
                          "Bengaluru"}
                      </p>
                      <p className="stop-walk">
                        <Navigation size={12} aria-hidden="true" /> Estimated walking route
                      </p>
                    </div>
                    <div className="stop-head-actions">
                      {shop?.phone ? (
                        <a
                          href={`tel:${shop.phone}`}
                          className="call-btn"
                          aria-label={`Call ${shop.name}`}
                        >
                          <Phone size={13} aria-hidden="true" /> Call
                        </a>
                      ) : (
                        <span className="call-btn" aria-hidden="true" title="No phone on record">
                          No phone
                        </span>
                      )}
                      {typeof shop?.lat === "number" && typeof shop?.lng === "number" ? (
                        <a
                          href={googleMapsUrl(shop.lat, shop.lng, shop.name)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="call-btn"
                          aria-label={`Open ${shop.name} in Google Maps`}
                        >
                          <ExternalLink size={12} aria-hidden="true" /> Maps
                        </a>
                      ) : null}
                    </div>
                  </div>

                  <ul className="run-items">
                    {allocations.map((allocation) => {
                      const item = itemsById.get(allocation.bomItemId);
                      const isChecked = Boolean(checked[allocation.bomItemId]);
                      const subEdge = allocation.isSubstitute
                        ? item?.substitutes.find((s) => s.toVariantId === allocation.variantId)
                        : undefined;
                      const feedbackKey = `${shopId}:${allocation.bomItemId}`;
                      const isFeedbackOpen = openFeedbackKey === feedbackKey;
                      const submitted = submittedByItem[allocation.bomItemId];
                      const drawerId = `${baseId}-fb-${allocation.bomItemId}`;

                      return (
                        <li
                          className={`run-item-wrap ${isChecked ? "is-checked" : ""}`}
                          key={allocation.bomItemId}
                        >
                          <div className="run-item">
                            <input
                              type="checkbox"
                              className="run-check"
                              id={`check-${allocation.bomItemId}`}
                              checked={isChecked}
                              onChange={() => toggleItem(allocation.bomItemId)}
                            />
                            <label
                              className="run-item-label"
                              htmlFor={`check-${allocation.bomItemId}`}
                            >
                              <span>
                                {allocation.isSubstitute && allocation.displayName
                                  ? allocation.displayName
                                  : item?.rawText ?? "Component"}
                              </span>
                              <span className="run-item-qty">
                                ×{allocation.requestedQty}
                                {allocation.packSize > 1 ? ` · pk ${allocation.packSize}` : ""}
                              </span>
                              {allocation.isSubstitute ? (
                                <span className="sub-badge">
                                  SUBSTITUTE
                                  {subEdge
                                    ? ` · ${subEdge.relationType.replace(/_/g, " ")}`
                                    : ""}
                                </span>
                              ) : null}
                            </label>
                            <div className="run-item-right">
                              <span className="run-item-price">
                                {inrFromPaisa(allocation.totalCostPaisa)}
                              </span>
                              <button
                                type="button"
                                className="feedback-trigger mono"
                                aria-expanded={isFeedbackOpen}
                                aria-controls={drawerId}
                                onClick={() =>
                                  openFeedbackDrawer(feedbackKey, allocation.totalCostPaisa)
                                }
                              >
                                <MessageSquarePlus size={11} aria-hidden="true" />
                                {submitted ? "Reported" : "Report"}
                              </button>
                            </div>
                          </div>

                          {allocation.isSubstitute ? (
                            <p className="run-sub-note">
                              Substitute for {item?.variantName ?? item?.rawText ?? "original part"}
                              {subEdge?.note ? ` — ${subEdge.note}` : ""}
                            </p>
                          ) : null}

                          {submitted ? (
                            <p className="feedback-saved-pill" role="status">
                              <Check size={11} aria-hidden="true" />
                              Feedback saved ({submitted.found ? "found" : "not found"}
                              {submitted.pricePaidPaisa
                                ? ` · ${inrFromPaisa(submitted.pricePaidPaisa)}`
                                : ""}
                              {submitted.updatedListingConfidence !== null
                                ? ` · confidence ${pct(submitted.updatedListingConfidence)}`
                                : ""}
                              )
                            </p>
                          ) : null}

                          {isFeedbackOpen ? (
                            <form
                              id={drawerId}
                              className="feedback-drawer"
                              onSubmit={(e) => submitFeedback(e, allocation.bomItemId, shopId)}
                              aria-label={`Report price and stock for ${item?.rawText ?? "item"} at ${shop?.name ?? "shop"}`}
                            >
                              <div className="feedback-row">
                                <span className="feedback-step mono">1. Stock</span>
                                <div className="feedback-pills">
                                  <button
                                    type="button"
                                    className={`chip ${feedbackDraft.found ? "chip-active" : ""}`}
                                    aria-pressed={feedbackDraft.found}
                                    onClick={() =>
                                      setFeedbackDraft((d) => ({ ...d, found: true }))
                                    }
                                  >
                                    Found
                                  </button>
                                  <button
                                    type="button"
                                    className={`chip ${!feedbackDraft.found ? "chip-active" : ""}`}
                                    aria-pressed={!feedbackDraft.found}
                                    onClick={() =>
                                      setFeedbackDraft((d) => ({ ...d, found: false }))
                                    }
                                  >
                                    Not found
                                  </button>
                                </div>
                              </div>

                              {feedbackDraft.found ? (
                                <div className="feedback-row">
                                  <label
                                    className="feedback-step mono"
                                    htmlFor={`${drawerId}-price`}
                                  >
                                    2. Paid (₹)
                                  </label>
                                  <div className="feedback-price-group">
                                    <input
                                      id={`${drawerId}-price`}
                                      type="text"
                                      inputMode="numeric"
                                      pattern="[0-9]*"
                                      className="text-input feedback-price-input mono"
                                      placeholder="₹"
                                      value={feedbackDraft.priceInr}
                                      onChange={(e) =>
                                        setFeedbackDraft((d) => ({
                                          ...d,
                                          priceInr: e.target.value.replace(/[^0-9.]/g, ""),
                                        }))
                                      }
                                    />
                                    <div className="feedback-pills" role="group" aria-label="Price sentiment">
                                      {(["cheap", "fair", "high"] as const).map((s) => (
                                        <button
                                          key={s}
                                          type="button"
                                          className={`chip ${feedbackDraft.sentiment === s ? "chip-active" : ""}`}
                                          aria-pressed={feedbackDraft.sentiment === s}
                                          onClick={() =>
                                            setFeedbackDraft((d) => ({ ...d, sentiment: s }))
                                          }
                                        >
                                          {s.charAt(0).toUpperCase() + s.slice(1)}
                                        </button>
                                      ))}
                                    </div>
                                  </div>
                                </div>
                              ) : null}

                              <div className="feedback-row">
                                <label className="feedback-step mono" htmlFor={`${drawerId}-note`}>
                                  3. Note
                                </label>
                                <input
                                  id={`${drawerId}-note`}
                                  type="text"
                                  className="text-input feedback-note-input"
                                  placeholder="Optional note (e.g. stall moved, generic brand)"
                                  value={feedbackDraft.note}
                                  onChange={(e) =>
                                    setFeedbackDraft((d) => ({ ...d, note: e.target.value }))
                                  }
                                />
                              </div>

                              {feedbackError ? (
                                <p className="field-error" role="alert">
                                  {feedbackError}
                                </p>
                              ) : null}

                              <div className="feedback-actions">
                                <button
                                  type="submit"
                                  className="btn btn-sm btn-primary"
                                  disabled={submittingFeedback}
                                >
                                  {submittingFeedback ? "Submitting…" : "Submit report"}
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-sm btn-quiet"
                                  disabled={submittingFeedback}
                                  onClick={() => setOpenFeedbackKey(null)}
                                >
                                  Cancel
                                </button>
                              </div>
                            </form>
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                  <p className="stop-note mono" style={{ fontSize: 11.5 }}>
                    SHOP SUBTOTAL {inrFromPaisa(subtotal)} · {allocations.length} ITEM
                    {allocations.length === 1 ? "" : "S"}
                  </p>
                </section>
              );
            })}
          </div>

          <div
            className="run-total"
            aria-live="polite"
            aria-label={`Checked ${totals.count} of ${totalAllocated} items, ${inrFromPaisa(totals.costPaisa)}`}
          >
            <div>
              <span className="run-total-label">
                {totals.count === 0 ? "Nothing checked yet" : `${totals.count} checked`}
              </span>
              <span className="run-total-value">
                {totals.count === 0
                  ? `Est. ${inrRange(plan.estimatedTotalPaisa, plan.budgetUpperBoundPaisa)}`
                  : `${inrFromPaisa(totals.costPaisa)} checked`}
              </span>
            </div>
            <div className="run-total-right">
              <span>
                EST. BASKET {inrRange(plan.estimatedTotalPaisa, plan.budgetUpperBoundPaisa)}
              </span>
              <span>
                {allChecked ? "LIST COMPLETE" : `${totalAllocated - totals.count} REMAIN`}
              </span>
            </div>
          </div>

          {plan.missingItems.length > 0 ? (
            <section
              aria-label="Items not available in selected stores"
              style={{
                marginTop: 14,
                padding: "12px 14px",
                borderRadius: 8,
                border: "1px solid var(--warn-border)",
                background: "var(--warn-surface)",
                color: "var(--warn-ink)",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 600, fontSize: 13 }}>
                <AlertTriangle size={14} aria-hidden="true" />
                <span>
                  Source separately ({plan.missingItems.length} not in catalog or selected corridor)
                </span>
              </div>
              <ul
                style={{
                  margin: "8px 0 0",
                  paddingLeft: 18,
                  fontSize: 13,
                  lineHeight: 1.5,
                }}
              >
                {plan.missingItems.map((item) => (
                  <li key={item.id}>{item.rawText}</li>
                ))}
              </ul>
              <p style={{ margin: "8px 0 0", fontSize: 12 }}>
                Not included in the store totals above. Order online, ask on SP Road directly, or
                check another corridor on Compare plans.
              </p>
            </section>
          ) : plan.warnings.length > 0 ? (
            <div className="run-foot">
              <p>
                <AlertTriangle
                  size={10}
                  aria-hidden="true"
                  style={{ display: "inline", marginRight: 4 }}
                />
                {plan.warnings[0].replace(/\b1 items\b/g, "1 item")}
              </p>
            </div>
          ) : null}

          <div className="run-actions">
            <button type="button" className="btn btn-primary" onClick={shareOnWhatsApp}>
              <Share2 size={14} aria-hidden="true" />
              Share on WhatsApp
            </button>
            <button
              type="button"
              className="btn btn-quiet"
              onClick={triggerCleanPrint}
            >
              <Printer size={14} aria-hidden="true" />
              Save / Print PDF
            </button>
            <button
              type="button"
              className="btn btn-quiet"
              aria-pressed={highContrast}
              onClick={() => setHighContrast((v) => !v)}
            >
              <Sun size={14} aria-hidden="true" />
              {highContrast ? "Turn off high contrast" : "Sunlight mode"}
            </button>
          </div>

          <footer className="run-foot">
            <p>
              Local shop estimates — not a binding reservation. Call ahead and verify the exact
              part before paying.
            </p>
            <p className="mono" style={{ fontSize: 11.5 }}>
              SESSION {session.publicToken} · {plan.shopIds.length} STOP
              {plan.shopIds.length === 1 ? "" : "S"} · {plan.walkingMinutes} MIN WALKING
            </p>
            {shareNote ? (
              <p role="status" className="mono" style={{ color: "var(--accent)" }}>
                <Check size={10} aria-hidden="true" style={{ display: "inline", marginRight: 3 }} />
                {shareNote}
              </p>
            ) : null}
          </footer>
        </article>

        <p className="hc-note">
          CHECKBOX STATE IS SAVED ON THIS DEVICE FOR {session.publicToken} ({plan.id.toUpperCase()}).
        </p>

        <div className="plans-actions">
          <Link
            href={`/b/${session.publicToken}/plans${allowSubstitutes ? "?subs=1" : ""}`}
            className="btn btn-quiet"
          >
            <ArrowLeft size={13} aria-hidden="true" /> Back to plans
          </Link>
          <Link href={`/b/${session.publicToken}`} className="btn btn-primary">
            Bench sheet <ArrowRight size={14} aria-hidden="true" />
          </Link>
        </div>
      </div>

      {/* Dedicated structured shopping list layout rendered exclusively for Print / Save PDF */}
      <section className="pdf-sheet" aria-label="Printable shopping list">
        <table className="pdf-page-frame" role="presentation">
          <thead>
            <tr>
              <td className="pdf-page-pad" />
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className="pdf-page-body">
        <header className="pdf-header">
          <div>
            <p className="pdf-kicker">
              ENGI-MART · BENGALURU SHOPPING LIST (BILL OF MATERIALS) ·{" "}
              {plan.id === "fastest" ? "FASTEST PLAN" : "CHEAPEST PLAN"}
              {allowSubstitutes ? " · WITH SUBSTITUTES" : ""}
            </p>
            <h1 className="pdf-title">{session.title}</h1>
          </div>
          <div className="pdf-date">
            <span>Generated</span>
            <strong>{new Date().toLocaleDateString("en-IN", { dateStyle: "medium" })}</strong>
          </div>
        </header>

        <div className="pdf-summary-grid">
          <div className="pdf-stat">
            <span>Expected Basket Total</span>
            <strong>{inrRange(plan.estimatedTotalPaisa, plan.budgetUpperBoundPaisa)}</strong>
          </div>
          <div className="pdf-stat">
            <span>Budget Cap</span>
            <strong>{session.budgetPaisa ? inrFromPaisa(session.budgetPaisa) : "No cap"}</strong>
          </div>
          <div className="pdf-stat">
            <span>Parts Covered</span>
            <strong>
              {plan.coverageCount} of {plan.totalItems} items
            </strong>
          </div>
          <div className="pdf-stat">
            <span>Shops &amp; Est. Walk</span>
            <strong>
              {plan.shopIds.length} shop{plan.shopIds.length === 1 ? "" : "s"} ·{" "}
              {plan.walkingMinutes} min
            </strong>
          </div>
        </div>

        <div className="pdf-stops">
          {plan.shopIds.map((shopId, index) => {
            const shop = shopsById.get(shopId);
            const allocations = plan.allocations.filter((a) => a.shopId === shopId);
            const subtotal = allocations.reduce((sum, a) => sum + a.totalCostPaisa, 0);
            const address =
              [shop?.building, shop?.floor, shop?.stallNo].filter(Boolean).join(" · ") ||
              "Bengaluru";

            return (
              <div className="pdf-shop-block" key={shopId}>
                <div className="pdf-shop-head">
                  <div>
                    <div className="pdf-shop-name">
                      <span className="pdf-stop-badge">STOP {String(index + 1).padStart(2, "0")}</span>
                      <strong>{shop?.name ?? "Shop"}</strong>
                    </div>
                    <p className="pdf-shop-meta">
                      {address}
                      {shop?.phone ? ` · Tel: ${shop.phone}` : ""}
                    </p>
                  </div>
                  <div className="pdf-shop-subtotal">
                    <span>Shop subtotal ({allocations.length} item{allocations.length === 1 ? "" : "s"})</span>
                    <strong>{inrFromPaisa(subtotal)}</strong>
                  </div>
                </div>

                <table className="pdf-table">
                  <thead>
                    <tr>
                      <th style={{ width: "26px" }}>Got</th>
                      <th>Material / Component</th>
                      <th style={{ width: "110px" }}>Qty to buy</th>
                      <th style={{ width: "85px", textAlign: "right" }}>Unit est.</th>
                      <th style={{ width: "95px", textAlign: "right" }}>Expected</th>
                    </tr>
                  </thead>
                  <tbody>
                    {allocations.map((allocation) => {
                      const item = itemsById.get(allocation.bomItemId);
                      const subEdge = allocation.isSubstitute
                        ? item?.substitutes.find((s) => s.toVariantId === allocation.variantId)
                        : undefined;
                      const primaryName =
                        allocation.displayName || item?.variantName || item?.rawText || "Component";
                      const rawInput = item?.rawText;

                      return (
                        <tr key={allocation.bomItemId}>
                          <td>
                            <span className="pdf-checkbox" aria-hidden="true" />
                          </td>
                          <td>
                            <strong className="pdf-item-name">{primaryName}</strong>
                            {rawInput && rawInput.toLowerCase() !== primaryName.toLowerCase() ? (
                              <span className="pdf-item-sub">Requested: {rawInput}</span>
                            ) : null}
                            {allocation.isSubstitute ? (
                              <span className="pdf-item-sub">
                                Substitute ({subEdge?.relationType.replace(/_/g, " ") ?? "compatible"}
                                {subEdge?.note ? ` — ${subEdge.note}` : ""})
                              </span>
                            ) : null}
                          </td>
                          <td>
                            {allocation.billablePacks > 1 || allocation.packSize > 1
                              ? `${allocation.billablePacks} × pack of ${allocation.packSize} (need ${allocation.requestedQty})`
                              : `${allocation.requestedQty} pc`}
                          </td>
                          <td style={{ textAlign: "right" }}>
                            {inrFromPaisa(allocation.packPricePaisa)}
                          </td>
                          <td style={{ textAlign: "right" }}>
                            <strong>{inrFromPaisa(allocation.totalCostPaisa)}</strong>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            );
          })}
        </div>

        {plan.missingItems.length > 0 ? (
          <div className="pdf-missing-block">
            <h2>Items not covered in these stops ({plan.missingItems.length})</h2>
            <table className="pdf-table">
              <thead>
                <tr>
                  <th style={{ width: "26px" }}>Got</th>
                  <th>Unassigned Component</th>
                  <th>Notes</th>
                </tr>
              </thead>
              <tbody>
                {plan.missingItems.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <span className="pdf-checkbox" aria-hidden="true" />
                    </td>
                    <td>
                      <strong>{item.rawText}</strong>
                    </td>
                    <td>Check other local electronics stores or order online</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}

        <footer className="pdf-footer">
          <div className="pdf-grand-total">
            <span>Grand Total Expected Across All Stops:</span>
            <strong>{inrRange(plan.estimatedTotalPaisa, plan.budgetUpperBoundPaisa)}</strong>
          </div>
          <p className="pdf-note">
            Local store estimates combine audited baselines, retailer updates, and student price
            reports. Verify part numbers, voltages, and final counter pricing before paying.
          </p>
        </footer>
              </td>
            </tr>
          </tbody>
          <tfoot>
            <tr>
              <td className="pdf-page-pad" />
            </tr>
          </tfoot>
        </table>
      </section>
    </div>
  );
}

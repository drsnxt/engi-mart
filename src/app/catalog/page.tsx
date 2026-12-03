"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
  Plus,
  Search,
} from "lucide-react";
import { inrFromPaisa, inrRange } from "@/lib/format";
import { claimLocalSessionsSilently, listLocalEditEntries } from "@/lib/local-bins";

type CatalogOffer = {
  id: string;
  shopId: string;
  shopName: string;
  building: string | null;
  floor: string | null;
  stallNo: string | null;
  phone: string | null;
  pricePaisa: number;
  stockStatus: string;
  confidence: string | null;
  source: string;
  lastVerifiedAt: string | null;
};

type CatalogObservation = {
  pricePaisa: number;
  source: string;
  observedAt: string;
  stockStatus: string;
  shopName: string;
};

type CatalogItem = {
  id: string;
  canonicalSlug: string;
  displayName: string;
  mpn: string | null;
  manufacturer: string | null;
  package: string;
  packSize: number;
  unitLabel: string;
  familyName: string;
  category: string;
  minPricePaisa: number | null;
  maxPricePaisa: number | null;
  bestConfidence: number | null;
  inStockShopCount: number;
  offers: CatalogOffer[];
  recentObservations: CatalogObservation[];
};

type BinTarget = {
  viewId: string;
  title: string;
  itemCount?: number;
  editToken?: string;
};

const CATEGORY_OPTIONS = [
  { id: "all", label: "All" },
  { id: "microcontroller", label: "Microcontrollers" },
  { id: "sensor", label: "Sensors" },
  { id: "actuator", label: "Actuators" },
  { id: "power", label: "Power" },
  { id: "passive", label: "Passives" },
  { id: "tool", label: "Tools" },
  { id: "consumable", label: "Consumables" },
] as const;

function formatPackLabel(packSize: number, unitLabel: string): string {
  const unit = unitLabel.trim();
  if (!unit) return packSize > 1 ? `pack of ${packSize}` : "1 piece";
  if (/^pack/i.test(unit) || unit.includes(String(packSize))) {
    return unit;
  }
  return packSize > 1 ? `${packSize} ${unit}` : unit;
}

export default function CatalogPage() {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");
  const [inStockOnly, setInStockOnly] = useState(false);

  const [items, setItems] = useState<CatalogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [isTwoCol, setIsTwoCol] = useState(false);
  const [binTargets, setBinTargets] = useState<BinTarget[]>([]);

  useEffect(() => {
    const mq = window.matchMedia("(min-width: 920px)");
    const syncCols = () => setIsTwoCol(mq.matches);
    syncCols();
    mq.addEventListener("change", syncCols);
    return () => mq.removeEventListener("change", syncCols);
  }, []);
  const [selectedBinViewId, setSelectedBinViewId] = useState<string>("");
  const [creatingNewBom, setCreatingNewBom] = useState(false);
  const [newBomTitleInput, setNewBomTitleInput] = useState("");
  const [pendingNewTitle, setPendingNewTitle] = useState<string | null>(null);
  const [addingId, setAddingId] = useState<string | null>(null);
  const [addedFeedback, setAddedFeedback] = useState<Record<string, string>>({});

  const loadCatalog = useCallback(async (q: string, cat: string, inStock: boolean) => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set("q", q.trim());
      if (cat && cat !== "all") params.set("category", cat);
      if (inStock) params.set("inStock", "1");

      const res = await fetch(`/api/catalog?${params.toString()}`, { cache: "no-store" });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || "Could not load catalog.");
      setItems(Array.isArray(data?.items) ? data.items : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load catalog.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadCatalog(query, category, inStockOnly);
    }, 160);
    return () => window.clearTimeout(timer);
  }, [query, category, inStockOnly, loadCatalog]);

  const loadBinTargets = useCallback(async () => {
    const localEntries = listLocalEditEntries();
    const localTokenMap = new Map(localEntries.map((e) => [e.viewId, e.editToken]));
    const resolved: BinTarget[] = [];

    try {
      const authRes = await fetch("/api/auth/me", { cache: "no-store" });
      const authData = authRes.ok ? await authRes.json().catch(() => null) : null;

      if (authData?.user) {
        const res = await fetch("/api/bins", { cache: "no-store" });
        if (res.ok) {
          const data = await res.json().catch(() => null);
          let binsList: Array<{ viewId: string; title: string; itemCount?: number }> =
            Array.isArray(data?.bins) ? data.bins : [];

          // Silently sync any anonymous browser BOMs into this account
          const claimed = await claimLocalSessionsSilently(
            new Set(binsList.map((b) => b.viewId))
          );
          if (claimed > 0) {
            const refreshed = await fetch("/api/bins", { cache: "no-store" });
            if (refreshed.ok) {
              const refreshedData = await refreshed.json().catch(() => null);
              if (Array.isArray(refreshedData?.bins)) {
                binsList = refreshedData.bins;
              }
            }
          }

          for (const b of binsList) {
            resolved.push({
              viewId: b.viewId,
              title: b.title,
              itemCount: b.itemCount,
              editToken: localTokenMap.get(b.viewId),
            });
          }
        }
      } else if (localEntries.length > 0) {
        // Signed out: resolve human-readable titles quietly instead of showing raw IDs
        const fetched = await Promise.all(
          localEntries.slice(0, 6).map(async (entry): Promise<BinTarget | null> => {
            try {
              const sRes = await fetch(`/api/sessions/${encodeURIComponent(entry.viewId)}`, {
                cache: "no-store",
              });
              if (!sRes.ok) return null;
              const sData = await sRes.json().catch(() => null);
              const title = sData?.session?.title;
              if (!title) return null;
              return {
                viewId: entry.viewId,
                title,
                itemCount: Array.isArray(sData?.items) ? sData.items.length : undefined,
                editToken: entry.editToken,
              };
            } catch {
              return null;
            }
          })
        );
        for (const target of fetched) {
          if (target) resolved.push(target);
        }
      }
    } catch {
      // Ignore network errors while discovering active BOMs
    }

    setBinTargets(resolved);
    setSelectedBinViewId((prev) => {
      if (prev && resolved.some((b) => b.viewId === prev)) return prev;
      return resolved[0]?.viewId ?? "";
    });
  }, []);

  useEffect(() => {
    void loadBinTargets();
    const onAuthChange = () => {
      void loadBinTargets();
    };
    window.addEventListener("engi-mart:auth-change", onAuthChange);
    return () => window.removeEventListener("engi-mart:auth-change", onAuthChange);
  }, [loadBinTargets]);

  async function handleAddToBom(variantId: string) {
    if (addingId) return;
    setAddingId(variantId);
    setError(null);
    try {
      const chosen = binTargets.find((b) => b.viewId === selectedBinViewId);
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (chosen?.editToken) {
        headers["X-Edit-Token"] = chosen.editToken;
      }

      const res = await fetch("/api/bins/add-item", {
        method: "POST",
        headers,
        body: JSON.stringify({
          ...(selectedBinViewId
            ? { viewId: selectedBinViewId }
            : pendingNewTitle
              ? { title: pendingNewTitle }
              : {}),
          variantId,
          qty: 1,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || "Could not add part to BOM.");

      if (data.createdNewBin && data.viewId && data.editToken) {
        try {
          window.localStorage.setItem(`engi-mart:edit:${data.viewId}`, data.editToken);
        } catch {
          // ignore
        }
        setBinTargets((prev) => [
          {
            viewId: data.viewId,
            title: data.title || pendingNewTitle || "Catalog Parts BOM",
            itemCount: 1,
            editToken: data.editToken,
          },
          ...prev,
        ]);
        setSelectedBinViewId(data.viewId);
        setPendingNewTitle(null);
      } else if (selectedBinViewId) {
        setBinTargets((prev) =>
          prev.map((b) =>
            b.viewId === selectedBinViewId && typeof b.itemCount === "number"
              ? { ...b, itemCount: b.itemCount + 1 }
              : b
          )
        );
      }

      setAddedFeedback((prev) => ({ ...prev, [variantId]: data.viewId }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add part to BOM.");
    } finally {
      setAddingId(null);
    }
  }

  return (
    <div className="container page">
      <div className="crumb-row">
        <Link href="/" className="crumb-back">
          <ArrowLeft size={12} aria-hidden="true" /> Start
        </Link>
        <span className="crumb-meta">Bengaluru component catalog</span>
      </div>

      <header className="workspace-titlebar" style={{ marginBottom: 16 }}>
        <div>
          <p className="eyebrow">Bengaluru catalog</p>
          <h1>Browse electronics catalog</h1>
          <p className="lede" style={{ marginTop: 6, fontSize: 14.5 }}>
            Check live local shop prices and stock, then add components directly to your active
            Bill of Materials (BOM).
          </p>
        </div>
      </header>

      <section className="panel catalog-bom-bar" aria-label="Active BOM selection">
        <div className="catalog-bom-copy">
          <span className="eyebrow" style={{ color: "var(--accent)" }}>
            {pendingNewTitle && !selectedBinViewId
              ? `New BOM: ${pendingNewTitle}`
              : "Active BOM (Parts list)"}
          </span>
          <p className="catalog-bom-hint">
            {creatingNewBom
              ? "Give your new Bill of Materials a clear name (optional):"
              : pendingNewTitle && !selectedBinViewId
                ? "Click + Add to BOM on any component below to create and populate this new list."
                : binTargets.length > 0
                  ? "Parts you add below are saved into the selected BOM — switch lists or start a new one anytime:"
                  : "Name a new BOM or click + Add to BOM on any part to start one automatically."}
          </p>
        </div>

        <div className="catalog-bom-controls">
          {creatingNewBom ? (
            <form
              className="catalog-new-bom-form"
              onSubmit={(e) => {
                e.preventDefault();
                const cleaned = newBomTitleInput.trim() || "Catalog Parts BOM";
                setPendingNewTitle(cleaned);
                setSelectedBinViewId("");
                setCreatingNewBom(false);
                setNewBomTitleInput("");
              }}
            >
              <label className="sr-only" htmlFor="new-bom-name-input">
                New BOM name
              </label>
              <input
                id="new-bom-name-input"
                type="text"
                className="text-input catalog-new-bom-input"
                placeholder="e.g. Line Follower Robot"
                value={newBomTitleInput}
                onChange={(e) => setNewBomTitleInput(e.target.value)}
                autoFocus
              />
              <button type="submit" className="btn btn-sm btn-primary catalog-open-bom-btn">
                Start adding parts
              </button>
              <button
                type="button"
                className="btn btn-sm btn-quiet catalog-open-bom-btn"
                onClick={() => {
                  setCreatingNewBom(false);
                  setNewBomTitleInput("");
                }}
              >
                Cancel
              </button>
            </form>
          ) : (
            <>
              {binTargets.length > 0 ? (
                <>
                  <label className="sr-only" htmlFor="active-bin-select">
                    Select active BOM
                  </label>
                  <select
                    id="active-bin-select"
                    className="select catalog-bom-select"
                    value={selectedBinViewId}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val === "__new__") {
                        setCreatingNewBom(true);
                      } else {
                        setPendingNewTitle(null);
                        setSelectedBinViewId(val);
                      }
                    }}
                  >
                    {!selectedBinViewId && pendingNewTitle ? (
                      <option value="">New: {pendingNewTitle} (pending first part)</option>
                    ) : null}
                    {binTargets.map((b) => (
                      <option key={b.viewId} value={b.viewId}>
                        {b.title}
                        {typeof b.itemCount === "number"
                          ? ` — ${b.itemCount} part${b.itemCount === 1 ? "" : "s"}`
                          : ""}
                      </option>
                    ))}
                    <option value="__new__">+ Create a new BOM…</option>
                  </select>
                  {selectedBinViewId ? (
                    <Link
                      href={`/b/${selectedBinViewId}`}
                      className="btn btn-sm btn-primary catalog-open-bom-btn"
                    >
                      Open BOM <ArrowRight size={13} aria-hidden="true" />
                    </Link>
                  ) : null}
                </>
              ) : null}

              <button
                type="button"
                className="btn btn-sm btn-quiet catalog-open-bom-btn"
                onClick={() => setCreatingNewBom(true)}
              >
                <Plus size={13} aria-hidden="true" /> New BOM
              </button>

              {binTargets.length > 0 ? (
                <Link href="/bins" className="btn btn-sm btn-quiet catalog-open-bom-btn">
                  All BOMs
                </Link>
              ) : null}
            </>
          )}
        </div>
      </section>

      <section className="panel catalog-controls" aria-label="Catalog filters">
        <search>
          <div className="catalog-search-row">
            <label className="sr-only" htmlFor="catalog-q">
              Search components
            </label>
            <div className="resolve-search-row" style={{ flex: 1 }}>
              <Search size={15} aria-hidden="true" style={{ color: "var(--ink-muted)" }} />
              <input
                id="catalog-q"
                type="search"
                className="text-input"
                placeholder="Search ESP32, DHT22, relay, OLED, buck converter…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>

            <label
              className={`catalog-stock-pill ${inStockOnly ? "is-active" : ""}`}
              htmlFor="catalog-instock-toggle"
            >
              <input
                id="catalog-instock-toggle"
                type="checkbox"
                checked={inStockOnly}
                onChange={(e) => setInStockOnly(e.target.checked)}
                {...({ switch: "" } as Record<string, string>)}
              />
              <span className="catalog-stock-indicator" aria-hidden="true" />
              <span>In stock only</span>
            </label>
          </div>
        </search>

        <div className="catalog-cat-chips" role="group" aria-label="Filter by category">
          {CATEGORY_OPTIONS.map((cat) => (
            <button
              key={cat.id}
              type="button"
              className={`chip ${category === cat.id ? "chip-active" : ""}`}
              aria-pressed={category === cat.id}
              onClick={() => setCategory(cat.id)}
            >
              {cat.label}
            </button>
          ))}
        </div>
      </section>

      {error ? (
        <div className="action-error-banner" role="alert" style={{ marginTop: 14 }}>
          <AlertTriangle size={15} aria-hidden="true" />
          <span>{error}</span>
        </div>
      ) : null}

      <div className="bench-head" style={{ marginTop: 20 }}>
        <h2>
          {category === "all"
            ? "All components"
            : CATEGORY_OPTIONS.find((c) => c.id === category)?.label ?? "Components"}
        </h2>
        <span className="mono" style={{ fontSize: 12, color: "var(--ink-muted)" }}>
          {loading ? "Loading…" : `${items.length} part${items.length === 1 ? "" : "s"}`}
        </span>
      </div>

      {loading && items.length === 0 ? (
        <div className="panel" style={{ padding: 20 }}>
          <p className="mono" style={{ fontSize: 12, color: "var(--ink-muted)" }}>
            Loading Bengaluru catalog…
          </p>
        </div>
      ) : items.length === 0 ? (
        <div className="panel" style={{ padding: 24 }}>
          <p className="lede" style={{ fontSize: 14 }}>
            No catalog parts matched your current search or filter.
          </p>
        </div>
      ) : (
        (() => {
          const renderCard = (item: CatalogItem) => {
            const isExpanded = expandedId === item.id;
            const addedViewId = addedFeedback[item.id];
            const packText = formatPackLabel(item.packSize, item.unitLabel);
            const metaLine = [item.familyName, item.mpn, packText].filter(Boolean).join(" · ");

            return (
              <article
                key={item.id}
                className={`panel catalog-card ${isExpanded ? "is-expanded" : ""}`}
              >
                <div className="catalog-card-head">
                  <div className="catalog-card-info">
                    <h3 className="catalog-card-title">{item.displayName}</h3>
                    <p className="catalog-card-meta">{metaLine}</p>
                  </div>
                  <div className="catalog-price-col">
                    <strong className="catalog-price mono">
                      {item.minPricePaisa !== null && item.maxPricePaisa !== null
                        ? inrRange(item.minPricePaisa, item.maxPricePaisa)
                        : "No quotes"}
                    </strong>
                    <span
                      className={`catalog-stock-meta ${
                        item.inStockShopCount > 0 ? "in-stock" : "out-stock"
                      }`}
                    >
                      {item.inStockShopCount > 0
                        ? `${item.inStockShopCount} shop${item.inStockShopCount === 1 ? "" : "s"} in stock`
                        : "Out of stock"}
                    </span>
                  </div>
                </div>

                <div className="catalog-card-actions">
                  <button
                    type="button"
                    className="btn btn-sm catalog-add-btn"
                    disabled={addingId === item.id}
                    onClick={() => handleAddToBom(item.id)}
                  >
                    <Plus size={13} aria-hidden="true" />
                    {addingId === item.id ? "Adding…" : "Add to BOM"}
                  </button>

                  <button
                    type="button"
                    className="btn btn-sm btn-quiet"
                    aria-expanded={isExpanded}
                    onClick={() => setExpandedId(isExpanded ? null : item.id)}
                  >
                    {isExpanded ? (
                      <>
                        <ChevronUp size={13} aria-hidden="true" /> Hide shops
                      </>
                    ) : (
                      <>
                        <ChevronDown size={13} aria-hidden="true" /> Compare {item.offers.length}{" "}
                        shop{item.offers.length === 1 ? "" : "s"}
                      </>
                    )}
                  </button>

                  {addedViewId ? (
                    <Link
                      href={`/b/${addedViewId}`}
                      className="feedback-saved-pill"
                      style={{ margin: 0 }}
                    >
                      <Check size={11} aria-hidden="true" /> Added · Open BOM
                    </Link>
                  ) : null}
                </div>

                {isExpanded ? (
                  <div className="catalog-details">
                    {item.offers.length > 0 ? (
                      <div className="catalog-details-block">
                        <p className="catalog-details-heading">
                          Shop listings ({item.offers.length})
                        </p>
                        <ul className="catalog-sublist">
                          {item.offers.map((offer) => (
                            <li key={offer.id} className="catalog-offer-row">
                              <div className="catalog-offer-main">
                                <strong className="catalog-offer-shop">{offer.shopName}</strong>
                                <span className="catalog-offer-loc">
                                  {[offer.building, offer.floor, offer.stallNo]
                                    .filter(Boolean)
                                    .join(" · ") || "Bengaluru"}
                                </span>
                              </div>
                              <div className="catalog-offer-pricecol">
                                <strong className="catalog-offer-price mono">
                                  {inrFromPaisa(offer.pricePaisa)}
                                </strong>
                                <span
                                  className={`catalog-offer-stock ${
                                    offer.stockStatus === "in_stock"
                                      ? "is-in"
                                      : offer.stockStatus === "low"
                                        ? "is-low"
                                        : "is-out"
                                  }`}
                                >
                                  {offer.stockStatus.replace(/_/g, " ")}
                                </span>
                              </div>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : (
                      <p className="field-help">No shop listings recorded yet.</p>
                    )}

                    {item.recentObservations.length > 0 ? (
                      <div className="catalog-details-block" style={{ marginTop: 14 }}>
                        <p className="catalog-details-heading">
                          Recent price reports
                        </p>
                        <ul className="catalog-sublist">
                          {item.recentObservations.map((obs, idx) => (
                            <li key={idx} className="catalog-offer-row">
                              <span className="catalog-report-shop">{obs.shopName}</span>
                              <span className="catalog-report-meta mono">
                                {inrFromPaisa(obs.pricePaisa)} ·{" "}
                                {new Date(obs.observedAt).toLocaleDateString("en-IN")}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </article>
            );
          };

          if (isTwoCol && items.length > 1) {
            const leftCol = items.filter((_, idx) => idx % 2 === 0);
            const rightCol = items.filter((_, idx) => idx % 2 === 1);
            return (
              <div className="catalog-columns">
                <div className="catalog-col">{leftCol.map(renderCard)}</div>
                <div className="catalog-col">{rightCol.map(renderCard)}</div>
              </div>
            );
          }

          return <div className="catalog-grid">{items.map(renderCard)}</div>;
        })()
      )}
    </div>
  );
}

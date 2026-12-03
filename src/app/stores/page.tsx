"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Clock3,
  ExternalLink,
  MapPin,
  Maximize2,
  Minimize2,
  Phone,
  Search,
  X,
} from "lucide-react";
import { SpRoadMap, googleMapsUrl } from "@/components/sp-road-map";

type StoreRecord = {
  id: string;
  name: string;
  clusterId: string | null;
  building: string | null;
  floor: string | null;
  stallNo: string | null;
  phone: string | null;
  categoryFocus: string[] | null;
  lat: number | null;
  lng: number | null;
  openingHours: Record<string, string>;
  listingCount: number;
  inStockCount: number;
};

type RegionFilterId =
  | "all"
  | "sp-road"
  | "south-west"
  | "south-east"
  | "north"
  | "east";

const REGION_FILTERS: Array<{ id: RegionFilterId; label: string }> = [
  { id: "all", label: "All Bengaluru" },
  { id: "sp-road", label: "SP Road Central" },
  { id: "south-west", label: "South-West (RVCE / RR Nagar)" },
  { id: "south-east", label: "South & EC (Jayanagar / BTM)" },
  { id: "north", label: "North (IISc / Mathikere)" },
  { id: "east", label: "East (Indiranagar / Whitefield)" },
];

const REGION_BADGE_LABELS: Record<string, string> = {
  "sp-road": "SP Road Central",
  "south-west": "South-West · RVCE / RR Nagar",
  "south-east": "South & EC · Jayanagar / BTM",
  north: "North · IISc / Mathikere",
  east: "East · Indiranagar / Whitefield",
};

const HOURS_KEY_LABELS: Record<string, string> = {
  monSat: "Mon–Sat",
  monFri: "Mon–Fri",
  sun: "Sun",
  sat: "Sat",
  daily: "Daily",
};

function formatHoursKey(key: string): string {
  if (HOURS_KEY_LABELS[key]) return HOURS_KEY_LABELS[key];
  return key
    .replace(/([a-z])([A-Z])/g, "$1–$2")
    .replace(/^./, (c) => c.toUpperCase());
}

export default function StoresPage() {
  const [stores, setStores] = useState<StoreRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [region, setRegion] = useState<RegionFilterId>("all");
  const [selectedShopId, setSelectedShopId] = useState<string | null>(null);
  const [mapExpanded, setMapExpanded] = useState(false);
  const [focusTrigger, setFocusTrigger] = useState(0);
  const [outOfFrameDir, setOutOfFrameDir] = useState<"above" | "below" | null>(null);
  const cardRefs = useRef<Map<string, HTMLElement>>(new Map());
  const buttonRefs = useRef<Map<string, HTMLButtonElement>>(new Map());

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return stores.filter((s) => {
      if (region !== "all" && (s.clusterId ?? "sp-road") !== region) {
        return false;
      }
      if (!q) return true;
      const regionLabel = REGION_BADGE_LABELS[s.clusterId ?? ""] ?? s.clusterId ?? "";
      return [s.name, s.building, s.floor, s.stallNo, regionLabel, ...(s.categoryFocus ?? [])]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [stores, query, region]);

  function handleSelectRegion(nextRegion: RegionFilterId) {
    setRegion(nextRegion);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      if (nextRegion === "all") {
        url.searchParams.delete("corridor");
      } else {
        url.searchParams.set("corridor", nextRegion);
      }
      window.history.replaceState({}, "", `${url.pathname}${url.search}`);
    }
    if (selectedShopId) {
      const stillVisible = stores.some(
        (s) =>
          s.id === selectedShopId &&
          (nextRegion === "all" || (s.clusterId ?? "sp-road") === nextRegion)
      );
      if (!stillVisible) {
        setSelectedShopId(null);
      }
    }
  }

  const countsByRegion = useMemo(() => {
    const counts = new Map<RegionFilterId, number>();
    counts.set("all", stores.length);
    for (const s of stores) {
      const cid = (s.clusterId ?? "sp-road") as RegionFilterId;
      counts.set(cid, (counts.get(cid) ?? 0) + 1);
    }
    return counts;
  }, [stores]);

  const selectedStore = useMemo(
    () => filtered.find((s) => s.id === selectedShopId) ?? null,
    [filtered, selectedShopId]
  );

  // Track whether the selected store card is currently out of the viewport so a clear Scroll button appears
  useEffect(() => {
    if (!selectedShopId) {
      setOutOfFrameDir(null);
      return;
    }

    function checkVisibility() {
      const el = selectedShopId ? cardRefs.current.get(selectedShopId) : undefined;
      if (!el) {
        setOutOfFrameDir(null);
        return;
      }
      const rect = el.getBoundingClientRect();
      const headerOffset = 74;
      if (rect.bottom < headerOffset + 8) {
        setOutOfFrameDir("above");
      } else if (rect.top > window.innerHeight - 24) {
        setOutOfFrameDir("below");
      } else {
        setOutOfFrameDir(null);
      }
    }

    checkVisibility();
    window.addEventListener("scroll", checkVisibility, { passive: true });
    window.addEventListener("resize", checkVisibility, { passive: true });
    return () => {
      window.removeEventListener("scroll", checkVisibility);
      window.removeEventListener("resize", checkVisibility);
    };
  }, [selectedShopId, filtered, mapExpanded]);

  function scrollToSelectedStore() {
    if (!selectedShopId) return;
    const el = cardRefs.current.get(selectedShopId);
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    window.setTimeout(() => {
      buttonRefs.current.get(selectedShopId)?.focus({ preventScroll: true });
    }, 350);
  }

  useEffect(() => {
    if (!mapExpanded) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setMapExpanded(false);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mapExpanded]);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const initial = new URLSearchParams(window.location.search).get("corridor");
      if (initial && REGION_FILTERS.some((opt) => opt.id === initial)) {
        setRegion(initial as RegionFilterId);
      }
    }
    async function load() {
      setLoading(true);
      try {
        const res = await fetch("/api/stores", { cache: "no-store" });
        const data = await res.json().catch(() => null);
        if (!res.ok) throw new Error(data?.error || "Could not load stores.");
        setStores(Array.isArray(data?.stores) ? data.stores : []);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not load stores.");
      } finally {
        setLoading(false);
      }
    }
    void load();
  }, []);

  return (
    <div className="container page">
      <div className="crumb-row">
        <Link href="/" className="crumb-back">
          <ArrowLeft size={12} aria-hidden="true" /> Start
        </Link>
        <span className="crumb-meta">Bengaluru store directory</span>
      </div>

      <header className="workspace-titlebar">
        <div>
          <p className="eyebrow">Bengaluru / corridor store map</p>
          <h1>Local electronics stores</h1>
          <p className="lede" style={{ marginTop: 6, fontSize: 14.5 }}>
            Street, complex, floor, and stall cues across SP Road and Bengaluru engineering
            corridors with OpenStreetMap pins and Google Maps links.
          </p>
        </div>
        <div className="title-actions">
          <Link href="/catalog" className="btn btn-quiet">
            Browse parts
          </Link>
          <Link href="/retailer" className="btn btn-primary">
            Retailer portal
          </Link>
        </div>
      </header>

      {error ? (
        <div className="action-error-banner" role="alert" style={{ marginTop: 14 }}>
          <AlertTriangle size={15} aria-hidden="true" />
          <span>{error}</span>
        </div>
      ) : null}

      <section className="panel catalog-bom-bar" style={{ marginTop: 16 }} aria-label="Filter stores by region and keyword">
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 12, flex: "1 1 280px" }}>
          <div style={{ minWidth: 240, flex: "1 1 240px", maxWidth: 340 }}>
            <label className="field-label" htmlFor="store-region-select" style={{ marginBottom: 4 }}>
              Bengaluru region (focus map)
            </label>
            <select
              id="store-region-select"
              className="select"
              value={region}
              onChange={(e) => handleSelectRegion(e.target.value as RegionFilterId)}
            >
              {REGION_FILTERS.map((opt) => {
                const count = countsByRegion.get(opt.id);
                return (
                  <option key={opt.id} value={opt.id}>
                    {stores.length > 0 && count !== undefined
                      ? `${opt.label} (${count})`
                      : opt.label}
                  </option>
                );
              })}
            </select>
          </div>

          <search style={{ flex: "1 1 260px" }}>
            <label className="field-label" htmlFor="store-search" style={{ marginBottom: 4 }}>
              Search stores or parts
            </label>
            <div className="resolve-search-row">
              <Search size={14} aria-hidden="true" style={{ color: "var(--ink-muted)" }} />
              <input
                id="store-search"
                type="search"
                className="text-input"
                placeholder="Shop, area, building, or focus (e.g. Banashankari, ESP32)…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
          </search>
        </div>

        <span className="mono" style={{ fontSize: 12, color: "var(--ink-muted)", whiteSpace: "nowrap" }}>
          {loading ? "Loading…" : `${filtered.length} store${filtered.length === 1 ? "" : "s"}`}
        </span>
      </section>

      <div className={`stores-layout ${mapExpanded ? "stores-layout--expanded" : ""}`}>
        <section aria-label="Interactive Bengaluru store map">
          <div className={`panel store-map-panel ${mapExpanded ? "is-expanded" : ""}`}>
            <div className="store-map-toolbar">
              <span className="mono store-map-hint">
                {mapExpanded
                  ? "Focus mode · Scroll wheel to zoom · Drag or arrow keys to pan"
                  : "Click Expand map to pan & zoom freely with mouse wheel and keyboard"}
              </span>
              <button
                type="button"
                className={`btn btn-sm ${mapExpanded ? "btn-primary" : "btn-quiet"}`}
                aria-expanded={mapExpanded}
                onClick={() => {
                  const next = !mapExpanded;
                  setMapExpanded(next);
                  if (next) {
                    setFocusTrigger((n) => n + 1);
                  }
                }}
              >
                {mapExpanded ? (
                  <>
                    <Minimize2 size={13} aria-hidden="true" /> Collapse map
                  </>
                ) : (
                  <>
                    <Maximize2 size={13} aria-hidden="true" /> Expand map
                  </>
                )}
              </button>
            </div>
            {selectedStore ? (
              <div className="store-map-selected-bar" role="status">
                <div className="store-map-selected-info">
                  <span className="eyebrow" style={{ color: "var(--accent)" }}>
                    Selected pin
                  </span>
                  <strong>{selectedStore.name}</strong>
                  <span className="mono" style={{ fontSize: 12, color: "var(--ink-muted)" }}>
                    {[selectedStore.building, selectedStore.floor, selectedStore.stallNo]
                      .filter(Boolean)
                      .join(" · ") || "Bengaluru"}{" "}
                    · {selectedStore.inStockCount} in stock
                  </span>
                </div>
                <div className="store-map-selected-actions">
                  {outOfFrameDir ? (
                    <button
                      type="button"
                      className="btn btn-sm btn-primary"
                      onClick={scrollToSelectedStore}
                    >
                      {outOfFrameDir === "above" ? (
                        <ArrowUp size={13} aria-hidden="true" />
                      ) : (
                        <ArrowDown size={13} aria-hidden="true" />
                      )}
                      Jump to store card
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="btn btn-sm btn-quiet"
                    aria-label="Clear selected store"
                    onClick={() => setSelectedShopId(null)}
                  >
                    <X size={13} aria-hidden="true" />
                  </button>
                </div>
              </div>
            ) : null}
            <SpRoadMap
              shops={filtered.map((s) => ({
                id: s.id,
                name: s.name,
                lat: s.lat,
                lng: s.lng,
                building: s.building,
                floor: s.floor,
                stallNo: s.stallNo,
                phone: s.phone,
                subtitle: `${
                  REGION_BADGE_LABELS[s.clusterId ?? ""] ?? "Bengaluru"
                } · ${s.inStockCount} in stock · ${s.listingCount} listed`,
              }))}
              selectedShopId={selectedShopId}
              onSelectShop={setSelectedShopId}
              height={mapExpanded ? 560 : 460}
              interactiveZoom={mapExpanded}
              focusTrigger={focusTrigger}
              ariaLabel="Interactive map of Bengaluru electronics stores"
            />
          </div>
        </section>

        <section aria-label="Store list">

          {loading ? (
            <div className="panel" style={{ padding: 18 }}>
              <p className="mono" style={{ fontSize: 12, color: "var(--ink-muted)" }}>
                Loading Bengaluru stores…
              </p>
            </div>
          ) : filtered.length === 0 ? (
            <div className="panel" style={{ padding: 18 }}>
              <p style={{ fontSize: 14, color: "var(--ink-muted)" }}>
                No stores match this corridor or search filter.
              </p>
              <button
                type="button"
                className="btn btn-sm btn-quiet"
                style={{ marginTop: 10 }}
                onClick={() => {
                  setRegion("all");
                  setQuery("");
                }}
              >
                Show all Bengaluru stores
              </button>
            </div>
          ) : (
            <div className={`stores-list ${mapExpanded ? "stores-list--expanded" : ""}`}>
              {filtered.map((store) => {
                const isSelected = selectedShopId === store.id;
                const regionLabel =
                  REGION_BADGE_LABELS[store.clusterId ?? "sp-road"] ??
                  store.clusterId ??
                  "Bengaluru";
                const hours = store.openingHours
                  ? Object.entries(store.openingHours)
                      .map(([k, v]) => `${formatHoursKey(k)}: ${v}`)
                      .join(" · ")
                  : "";
                return (
                  <article
                    key={store.id}
                    ref={(el) => {
                      if (el) cardRefs.current.set(store.id, el);
                      else cardRefs.current.delete(store.id);
                    }}
                    className={`panel store-card ${isSelected ? "is-selected" : ""}`}
                  >
                    <div className="store-card-head">
                      <div>
                        <span className="eyebrow" style={{ display: "block", marginBottom: 2 }}>
                          {regionLabel}
                        </span>
                        <h2>
                          <button
                            ref={(el) => {
                              if (el) buttonRefs.current.set(store.id, el);
                              else buttonRefs.current.delete(store.id);
                            }}
                            type="button"
                            className="store-select-btn"
                            onClick={() => setSelectedShopId(store.id)}
                          >
                            {store.name}
                          </button>
                        </h2>
                        <p className="mono store-card-loc">
                          <MapPin size={11} aria-hidden="true" />
                          {[store.building, store.floor, store.stallNo]
                            .filter(Boolean)
                            .join(" · ") || "Bengaluru"}
                        </p>
                      </div>
                      <span className="status-chip status-chip--ok">
                        {store.inStockCount} in stock
                      </span>
                    </div>

                    {store.categoryFocus && store.categoryFocus.length > 0 ? (
                      <p className="store-focus">
                        Focus: {store.categoryFocus.join(", ")}
                      </p>
                    ) : null}

                    {hours ? (
                      <p className="mono store-hours">
                        <Clock3 size={11} aria-hidden="true" /> {hours}
                      </p>
                    ) : null}

                    <div className="store-card-actions">
                      {store.phone ? (
                        <a href={`tel:${store.phone}`} className="btn btn-sm btn-quiet">
                          <Phone size={12} aria-hidden="true" /> {store.phone}
                        </a>
                      ) : null}
                      {store.lat !== null && store.lng !== null ? (
                        <a
                          href={googleMapsUrl(store.lat, store.lng, store.name)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn btn-sm btn-quiet"
                        >
                          <ExternalLink size={12} aria-hidden="true" /> Open in Google Maps
                        </a>
                      ) : null}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

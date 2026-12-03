"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  MapPin,
  Plus,
  Search,
  Store,
} from "lucide-react";
import { SpRoadMap, googleMapsUrl } from "@/components/sp-road-map";
import { inrFromPaisa, pct } from "@/lib/format";

type ShopRecord = {
  id: string;
  name: string;
  building: string | null;
  floor: string | null;
  stallNo: string | null;
  phone: string | null;
  lat: string | number | null;
  lng: string | number | null;
  categoryFocus: string[] | null;
  openingHours: Record<string, string> | null;
};

type InventoryRow = {
  listingId: string;
  variantId: string;
  canonicalSlug: string;
  displayName: string;
  familyName: string;
  category: string;
  packSize: number;
  unitLabel: string;
  pricePaisa: number;
  stockStatus: "in_stock" | "low" | "out" | "unknown";
  quantity: number | null;
  confidence: string | null;
  source: string;
  lastVerifiedAt: string | null;
  notes: string | null;
};

type FamilyOption = {
  id: string;
  name: string;
  category: string;
};

type CatalogSearchHit = {
  id: string;
  canonicalSlug: string;
  displayName: string;
  mpn: string | null;
  package: string;
  unitLabel: string;
  familyName: string;
  category: string;
};

type InventoryDraft = {
  priceRupees: string;
  stockStatus: "in_stock" | "low" | "out" | "unknown";
  quantity: string;
  notes: string;
};

type MissingDemandItem = {
  normalizedQuery: string;
  rawExamples: string[];
  requestCount: number;
  ideaCount: number;
  bomCount: number;
};

const DEFAULT_LAT = 12.96345;
const DEFAULT_LNG = 77.58165;

export default function RetailerPage() {
  const [loading, setLoading] = useState(true);
  const [authState, setAuthState] = useState<"ok" | "unauth" | "forbidden">("ok");
  const [shop, setShop] = useState<ShopRecord | null>(null);
  const [inventory, setInventory] = useState<InventoryRow[]>([]);
  const [claimableShops, setClaimableShops] = useState<ShopRecord[]>([]);
  const [families, setFamilies] = useState<FamilyOption[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Onboarding: new shop form
  const [newShopName, setNewShopName] = useState("");
  const [newBuilding, setNewBuilding] = useState("");
  const [newFloor, setNewFloor] = useState("");
  const [newStall, setNewStall] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [newPin, setNewPin] = useState({ lat: DEFAULT_LAT, lng: DEFAULT_LNG });

  // Store profile editor state
  const [profileOpen, setProfileOpen] = useState(false);
  const [editName, setEditName] = useState("");
  const [editBuilding, setEditBuilding] = useState("");
  const [editFloor, setEditFloor] = useState("");
  const [editStall, setEditStall] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [editPin, setEditPin] = useState({ lat: DEFAULT_LAT, lng: DEFAULT_LNG });

  // Inventory row drafts keyed by variantId
  const [rowDrafts, setRowDrafts] = useState<Record<string, InventoryDraft>>({});
  const [savingVariantId, setSavingVariantId] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  // Add existing catalog part to store
  const [partQuery, setPartQuery] = useState("");
  const [partResults, setPartResults] = useState<CatalogSearchHit[]>([]);
  const [searchingParts, setSearchingParts] = useState(false);
  const [addPartPrice, setAddPartPrice] = useState("150");
  const [addPartStock, setAddPartStock] = useState<"in_stock" | "low" | "out">("in_stock");

  // Add brand new variant form
  const [showNewVariant, setShowNewVariant] = useState(false);
  const [missingDemand, setMissingDemand] = useState<MissingDemandItem[]>([]);
  const [nvFamilyId, setNvFamilyId] = useState("");
  const [nvNewFamily, setNvNewFamily] = useState("");
  const [nvCategory, setNvCategory] = useState("sensor");
  const [nvDisplayName, setNvDisplayName] = useState("");
  const [nvMpn, setNvMpn] = useState("");
  const [nvPackage, setNvPackage] = useState("module");
  const [nvPackSize, setNvPackSize] = useState("1");
  const [nvUnitLabel, setNvUnitLabel] = useState("piece");
  const [nvPrice, setNvPrice] = useState("120");
  const [nvStock, setNvStock] = useState<"in_stock" | "low" | "out">("in_stock");

  const hydrateState = useCallback(
    (data: {
      shop: ShopRecord | null;
      inventory: InventoryRow[];
      claimableShops: ShopRecord[];
      families: FamilyOption[];
    }) => {
      setShop(data.shop);
      setInventory(data.inventory || []);
      setClaimableShops(data.claimableShops || []);
      setFamilies(data.families || []);

      if (data.shop) {
        setEditName(data.shop.name);
        setEditBuilding(data.shop.building ?? "");
        setEditFloor(data.shop.floor ?? "");
        setEditStall(data.shop.stallNo ?? "");
        setEditPhone(data.shop.phone ?? "");
        const lat = Number(data.shop.lat);
        const lng = Number(data.shop.lng);
        setEditPin({
          lat: Number.isFinite(lat) && lat !== 0 ? lat : DEFAULT_LAT,
          lng: Number.isFinite(lng) && lng !== 0 ? lng : DEFAULT_LNG,
        });
      }

      const drafts: Record<string, InventoryDraft> = {};
      for (const row of data.inventory || []) {
        drafts[row.variantId] = {
          priceRupees: String(Math.round(row.pricePaisa / 100)),
          stockStatus: row.stockStatus,
          quantity: row.quantity !== null && row.quantity !== undefined ? String(row.quantity) : "",
          notes: row.notes ?? "",
        };
      }
      setRowDrafts(drafts);
    },
    []
  );

  const loadContext = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const authRes = await fetch("/api/auth/me", { cache: "no-store" });
      const authData = authRes.ok ? await authRes.json().catch(() => null) : null;
      if (!authData?.user) {
        setAuthState("unauth");
        return;
      }
      if (authData.user.role !== "retailer" && authData.user.role !== "admin") {
        setAuthState("forbidden");
        return;
      }

      const res = await fetch("/api/retailer/shop", { cache: "no-store" });
      if (res.status === 401) {
        setAuthState("unauth");
        return;
      }
      if (res.status === 403) {
        setAuthState("forbidden");
        return;
      }
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data?.error || "Could not load retailer portal.");
      }
      setAuthState("ok");
      hydrateState(data);

      const demandRes = await fetch("/api/catalog/demand?limit=6", { cache: "no-store" });
      if (demandRes.ok) {
        const demandData = await demandRes.json().catch(() => null);
        setMissingDemand(
          Array.isArray(demandData?.topMissingParts) ? demandData.topMissingParts : []
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load retailer portal.");
    } finally {
      setLoading(false);
    }
  }, [hydrateState]);

  useEffect(() => {
    void loadContext();
  }, [loadContext]);

  useEffect(() => {
    const q = partQuery.trim();
    if (!q) {
      setPartResults([]);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setSearchingParts(true);
      try {
        const res = await fetch(
          `/api/catalog/search?q=${encodeURIComponent(q)}&limit=8`,
          { signal: controller.signal }
        );
        const data = await res.json().catch(() => null);
        setPartResults(Array.isArray(data?.results) ? data.results : []);
      } catch {
        // ignore abort
      } finally {
        setSearchingParts(false);
      }
    }, 200);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [partQuery]);

  async function handleClaimShop(shopId: string) {
    setBusyAction(`claim:${shopId}`);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/retailer/shop", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ claimShopId: shopId }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || "Could not claim store.");
      hydrateState(data);
      setNotice("Store linked to your retailer account.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not claim store.");
    } finally {
      setBusyAction(null);
    }
  }

  async function handleCreateShop(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusyAction("create-shop");
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/retailer/shop", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newShopName.trim(),
          building: newBuilding.trim() || null,
          floor: newFloor.trim() || null,
          stallNo: newStall.trim() || null,
          phone: newPhone.trim() || null,
          lat: newPin.lat,
          lng: newPin.lng,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || "Could not register store.");
      hydrateState(data);
      setNotice("New store registered and linked.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not register store.");
    } finally {
      setBusyAction(null);
    }
  }

  async function handleSaveProfile(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusyAction("save-profile");
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/retailer/shop", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: editName.trim(),
          building: editBuilding.trim() || null,
          floor: editFloor.trim() || null,
          stallNo: editStall.trim() || null,
          phone: editPhone.trim() || null,
          lat: editPin.lat,
          lng: editPin.lng,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || "Could not update store profile.");
      hydrateState(data);
      setProfileOpen(false);
      setNotice("Store profile and map pin saved.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update store profile.");
    } finally {
      setBusyAction(null);
    }
  }

  async function handleSaveListing(variantId: string, override?: Partial<InventoryDraft>) {
    const current = rowDrafts[variantId];
    if (!current) return;
    const merged = { ...current, ...override };
    const priceNum = Number(merged.priceRupees);
    if (!Number.isFinite(priceNum) || priceNum <= 0) {
      setError("Price must be greater than ₹0.");
      return;
    }

    setSavingVariantId(variantId);
    setError(null);
    setNotice(null);
    try {
      const qtyVal = merged.quantity.trim() ? parseInt(merged.quantity.trim(), 10) : null;
      const res = await fetch("/api/retailer/listings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          variantId,
          priceRupees: priceNum,
          stockStatus: merged.stockStatus,
          quantity: qtyVal !== null && Number.isFinite(qtyVal) ? qtyVal : null,
          notes: merged.notes.trim() || null,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || "Could not update listing.");
      setNotice(
        `Saved listing (${inrFromPaisa(Math.round(priceNum * 100))}) · confidence ${pct(data.confidence ?? 0.85)}.`
      );
      await loadContext();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update listing.");
    } finally {
      setSavingVariantId(null);
    }
  }

  async function handleAddExistingVariant(hit: CatalogSearchHit) {
    const priceNum = Number(addPartPrice);
    if (!Number.isFinite(priceNum) || priceNum <= 0) {
      setError("Enter a valid initial rupee price before adding.");
      return;
    }
    setBusyAction(`add-var:${hit.id}`);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/retailer/listings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          variantId: hit.id,
          priceRupees: priceNum,
          stockStatus: addPartStock,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || "Could not add part to inventory.");
      setPartQuery("");
      setPartResults([]);
      setNotice(`Added ${hit.displayName} to your store inventory.`);
      await loadContext();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add part to inventory.");
    } finally {
      setBusyAction(null);
    }
  }

  async function handleCreateNewVariant(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const priceNum = Number(nvPrice);
    const packNum = Math.max(1, parseInt(nvPackSize, 10) || 1);
    if (!Number.isFinite(priceNum) || priceNum <= 0) {
      setError("Enter a valid price in rupees.");
      return;
    }

    setBusyAction("new-variant");
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/retailer/variants", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(nvFamilyId ? { familyId: nvFamilyId } : { newFamilyName: nvNewFamily.trim() || nvDisplayName.trim() }),
          category: nvCategory,
          displayName: nvDisplayName.trim(),
          mpn: nvMpn.trim() || null,
          package: nvPackage.trim() || "module",
          packSize: packNum,
          unitLabel: nvUnitLabel.trim() || "piece",
          priceRupees: priceNum,
          stockStatus: nvStock,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || "Could not create component variant.");
      setNvDisplayName("");
      setNvMpn("");
      setNvNewFamily("");
      setShowNewVariant(false);
      setNotice(`Created and stocked "${data.variant?.displayName ?? "new part"}".`);
      await loadContext();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create component variant.");
    } finally {
      setBusyAction(null);
    }
  }

  return (
    <div className="container page">
      <div className="crumb-row">
        <Link href="/" className="crumb-back">
          <ArrowLeft size={12} aria-hidden="true" /> Start
        </Link>
        <span className="crumb-meta">Retailer portal</span>
      </div>

      <header className="workspace-titlebar">
        <div>
          <p className="eyebrow">Bengaluru shopkeeper portal</p>
          <h1>{shop ? shop.name : "Manage your store"}</h1>
          <p className="lede" style={{ marginTop: 6, fontSize: 14.5 }}>
            {shop
              ? `${[shop.building, shop.floor, shop.stallNo].filter(Boolean).join(" · ") || "Bengaluru"} · ${inventory.length} listed component${inventory.length === 1 ? "" : "s"}`
              : "Claim your existing store or register a new Bengaluru shop to publish live prices and stock."}
          </p>
        </div>
        {shop ? (
          <div className="title-actions">
            <button
              type="button"
              className="btn btn-quiet"
              aria-expanded={profileOpen}
              onClick={() => setProfileOpen((v) => !v)}
            >
              <MapPin size={13} aria-hidden="true" />
              {profileOpen ? "Close profile & pin" : "Edit store & pin"}
            </button>
            <Link href="/stores" className="btn btn-primary">
              View on /stores
            </Link>
          </div>
        ) : null}
      </header>

      {error ? (
        <div className="action-error-banner" role="alert" style={{ marginTop: 14 }}>
          <AlertTriangle size={15} aria-hidden="true" />
          <span>{error}</span>
        </div>
      ) : null}

      {notice ? (
        <div className="auth-success-box" role="status" style={{ marginTop: 14 }}>
          <Check size={14} aria-hidden="true" style={{ display: "inline", marginRight: 6 }} />
          {notice}
        </div>
      ) : null}

      {loading ? (
        <div className="panel" style={{ padding: 20, marginTop: 18 }}>
          <p className="mono" style={{ fontSize: 12, color: "var(--ink-muted)" }}>
            Loading retailer portal…
          </p>
        </div>
      ) : authState === "unauth" ? (
        <section className="panel auth-card" style={{ marginTop: 18 }}>
          <p className="eyebrow">RETAILER SIGN IN</p>
          <h2 className="section-title" style={{ marginTop: 6 }}>
            Sign in with a retailer account
          </h2>
          <p className="lede" style={{ marginTop: 8, fontSize: 13.5 }}>
            Shopkeepers can sign in or register a retailer account to update prices, stock
            levels, and store coordinates.
          </p>
          <div className="error-card-actions">
            <Link href="/login?next=/retailer" className="btn btn-primary">
              Sign in
            </Link>
            <Link href="/register" className="btn btn-quiet">
              Register as retailer
            </Link>
          </div>
        </section>
      ) : authState === "forbidden" ? (
        <section className="panel auth-card" style={{ marginTop: 18 }}>
          <p className="eyebrow">RETAILER ROLE REQUIRED</p>
          <h2 className="section-title" style={{ marginTop: 6 }}>
            This account is registered as a student
          </h2>
          <p className="lede" style={{ marginTop: 8, fontSize: 13.5 }}>
            Inventory management requires a retailer account. Sign out and register with the
            <strong> Retailer</strong> account type to claim or create a shop.
          </p>
          <div className="error-card-actions">
            <Link href="/bins" className="btn btn-primary">
              Go to student bins
            </Link>
            <Link href="/register" className="btn btn-quiet">
              Register retailer account
            </Link>
          </div>
        </section>
      ) : !shop ? (
        <div className="retailer-onboard-grid">
          <section className="panel retailer-panel">
            <p className="eyebrow">Option 01</p>
            <h2 className="section-title" style={{ marginTop: 4 }}>
              Claim an existing store
            </h2>
            <p className="lede" style={{ marginTop: 6, fontSize: 13 }}>
              Pick your store from the Bengaluru directory to take ownership of its listings.
            </p>
            <ul className="claim-shop-list">
              {claimableShops.map((candidate) => (
                <li key={candidate.id} className="claim-shop-row">
                  <div>
                    <strong>{candidate.name}</strong>
                    <span className="mono" style={{ display: "block", fontSize: 11, color: "var(--ink-muted)" }}>
                      {[candidate.building, candidate.floor, candidate.stallNo]
                        .filter(Boolean)
                        .join(" · ") || "Bengaluru"}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    disabled={busyAction === `claim:${candidate.id}`}
                    onClick={() => handleClaimShop(candidate.id)}
                  >
                    <Store size={12} aria-hidden="true" />
                    {busyAction === `claim:${candidate.id}` ? "Claiming…" : "Claim"}
                  </button>
                </li>
              ))}
            </ul>
          </section>

          <section className="panel retailer-panel">
            <p className="eyebrow">Option 02</p>
            <h2 className="section-title" style={{ marginTop: 4 }}>
              Register a new Bengaluru shop
            </h2>
            <form className="auth-form" onSubmit={handleCreateShop}>
              <div className="auth-field">
                <label className="field-label" htmlFor="new-shop-name">
                  Shop name <span aria-hidden="true">*</span>
                </label>
                <input
                  id="new-shop-name"
                  type="text"
                  required
                  minLength={2}
                  className="text-input"
                  placeholder="e.g. Sri Venkateswara Electronics"
                  value={newShopName}
                  onChange={(e) => setNewShopName(e.target.value)}
                />
              </div>
              <div className="edit-meta-grid" style={{ borderBottom: 0, paddingBottom: 0 }}>
                <div className="auth-field">
                  <label className="field-label" htmlFor="new-shop-bldg">Building</label>
                  <input
                    id="new-shop-bldg"
                    type="text"
                    className="text-input"
                    value={newBuilding}
                    onChange={(e) => setNewBuilding(e.target.value)}
                  />
                </div>
                <div className="auth-field">
                  <label className="field-label" htmlFor="new-shop-floor">Floor</label>
                  <input
                    id="new-shop-floor"
                    type="text"
                    className="text-input"
                    value={newFloor}
                    onChange={(e) => setNewFloor(e.target.value)}
                  />
                </div>
                <div className="auth-field">
                  <label className="field-label" htmlFor="new-shop-stall">Stall</label>
                  <input
                    id="new-shop-stall"
                    type="text"
                    className="text-input"
                    value={newStall}
                    onChange={(e) => setNewStall(e.target.value)}
                  />
                </div>
              </div>
              <div className="auth-field">
                <label className="field-label" htmlFor="new-shop-phone">Phone</label>
                <input
                  id="new-shop-phone"
                  type="tel"
                  className="text-input"
                  value={newPhone}
                  onChange={(e) => setNewPhone(e.target.value)}
                />
              </div>
              <div>
                <p className="field-label">
                  Drag pin or click map ({newPin.lat.toFixed(5)}, {newPin.lng.toFixed(5)})
                </p>
                <SpRoadMap
                  shops={[]}
                  pickerPin={newPin}
                  onPickLocation={setNewPin}
                  height={230}
                  ariaLabel="Pick new store location on Bengaluru map"
                />
              </div>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={busyAction === "create-shop"}
              >
                {busyAction === "create-shop" ? "Creating store…" : "Create & link store"}
              </button>
            </form>
          </section>
        </div>
      ) : (
        <div className="retailer-stack">
          {profileOpen ? (
            <section className="panel retailer-panel" aria-label="Edit store profile and map pin">
              <div className="bench-head">
                <h2 className="section-title">Store profile & location pin</h2>
                <a
                  href={googleMapsUrl(editPin.lat, editPin.lng, editName)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-link"
                >
                  Open in Google Maps &rarr;
                </a>
              </div>
              <form className="auth-form" onSubmit={handleSaveProfile}>
                <div className="edit-meta-grid" style={{ borderBottom: 0, paddingBottom: 0 }}>
                  <div className="auth-field">
                    <label className="field-label" htmlFor="edit-shop-name">Store name</label>
                    <input
                      id="edit-shop-name"
                      type="text"
                      required
                      className="text-input"
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                    />
                  </div>
                  <div className="auth-field">
                    <label className="field-label" htmlFor="edit-shop-bldg">Building</label>
                    <input
                      id="edit-shop-bldg"
                      type="text"
                      className="text-input"
                      value={editBuilding}
                      onChange={(e) => setEditBuilding(e.target.value)}
                    />
                  </div>
                  <div className="auth-field">
                    <label className="field-label" htmlFor="edit-shop-floor">Floor</label>
                    <input
                      id="edit-shop-floor"
                      type="text"
                      className="text-input"
                      value={editFloor}
                      onChange={(e) => setEditFloor(e.target.value)}
                    />
                  </div>
                  <div className="auth-field">
                    <label className="field-label" htmlFor="edit-shop-stall">Stall</label>
                    <input
                      id="edit-shop-stall"
                      type="text"
                      className="text-input"
                      value={editStall}
                      onChange={(e) => setEditStall(e.target.value)}
                    />
                  </div>
                  <div className="auth-field">
                    <label className="field-label" htmlFor="edit-shop-phone">Phone</label>
                    <input
                      id="edit-shop-phone"
                      type="tel"
                      className="text-input"
                      value={editPhone}
                      onChange={(e) => setEditPhone(e.target.value)}
                    />
                  </div>
                </div>
                <div>
                  <p className="field-label">
                    Map pin ({editPin.lat.toFixed(6)}, {editPin.lng.toFixed(6)}) — click or drag
                  </p>
                  <SpRoadMap
                    shops={[]}
                    pickerPin={editPin}
                    onPickLocation={setEditPin}
                    height={250}
                    ariaLabel="Drag store pin to exact location"
                  />
                </div>
                <div className="edit-panel-actions" style={{ marginTop: 4 }}>
                  <button
                    type="submit"
                    className="btn btn-primary"
                    disabled={busyAction === "save-profile"}
                  >
                    {busyAction === "save-profile" ? "Saving…" : "Save store profile"}
                  </button>
                  <button
                    type="button"
                    className="btn btn-quiet"
                    onClick={() => setProfileOpen(false)}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            </section>
          ) : null}

          <section className="panel retailer-panel" aria-label="Add parts to inventory">
            <div className="bench-head" style={{ marginBottom: 10 }}>
              <h2 className="section-title">Stock existing or new parts</h2>
              <button
                type="button"
                className="btn btn-sm btn-quiet"
                aria-expanded={showNewVariant}
                onClick={() => setShowNewVariant((v) => !v)}
              >
                <Plus size={13} aria-hidden="true" />
                {showNewVariant ? "Hide new part form" : "New catalog variant"}
              </button>
            </div>

            <search>
              <div className="retailer-add-bar">
                <div className="auth-field" style={{ flex: 2, minWidth: 220 }}>
                  <label className="field-label" htmlFor="retailer-part-search">
                    Search catalog parts
                  </label>
                  <div className="resolve-search-row">
                    <Search size={14} aria-hidden="true" style={{ color: "var(--ink-muted)" }} />
                    <input
                      id="retailer-part-search"
                      type="search"
                      className="text-input"
                      placeholder="e.g. esp32, relay, dht22, lm2596"
                      value={partQuery}
                      onChange={(e) => setPartQuery(e.target.value)}
                    />
                  </div>
                </div>
                <div className="auth-field" style={{ width: 110 }}>
                  <label className="field-label" htmlFor="retailer-add-price">Price (₹)</label>
                  <input
                    id="retailer-add-price"
                    type="text"
                    inputMode="numeric"
                    className="text-input mono"
                    value={addPartPrice}
                    onChange={(e) => setAddPartPrice(e.target.value.replace(/[^0-9.]/g, ""))}
                  />
                </div>
                <div className="auth-field" style={{ width: 130 }}>
                  <label className="field-label" htmlFor="retailer-add-stock">Stock</label>
                  <select
                    id="retailer-add-stock"
                    className="select"
                    value={addPartStock}
                    onChange={(e) => setAddPartStock(e.target.value as "in_stock" | "low" | "out")}
                  >
                    <option value="in_stock">In stock</option>
                    <option value="low">Low</option>
                    <option value="out">Out</option>
                  </select>
                </div>
              </div>
            </search>

            {searchingParts ? (
              <p className="resolve-state mono">Searching catalog…</p>
            ) : partResults.length > 0 ? (
              <ul className="resolve-results" style={{ marginTop: 10 }}>
                {partResults.map((hit) => (
                  <li key={hit.id} className="retailer-search-hit">
                    <div>
                      <strong style={{ fontSize: 13 }}>{hit.displayName}</strong>
                      <span className="mono" style={{ display: "block", fontSize: 11, color: "var(--ink-muted)" }}>
                        {hit.familyName} · {hit.package} · {hit.unitLabel}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="btn btn-sm btn-primary"
                      disabled={busyAction === `add-var:${hit.id}`}
                      onClick={() => handleAddExistingVariant(hit)}
                    >
                      {busyAction === `add-var:${hit.id}` ? "Adding…" : "+ Stock at ₹" + addPartPrice}
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}

            {missingDemand.length > 0 ? (
              <div
                style={{
                  marginTop: 14,
                  paddingTop: 12,
                  borderTop: "1px solid var(--row-border)",
                }}
              >
                <p className="eyebrow" style={{ marginBottom: 8 }}>
                  Top unmet student demand ({missingDemand.length})
                </p>
                <ul className="resolve-results">
                  {missingDemand.map((d) => (
                    <li key={d.normalizedQuery} className="retailer-search-hit">
                      <div>
                        <strong style={{ fontSize: 13 }}>
                          {d.rawExamples[0] ?? d.normalizedQuery}
                        </strong>
                        <span
                          className="mono"
                          style={{ display: "block", fontSize: 11, color: "var(--ink-muted)" }}
                        >
                          {d.requestCount} request{d.requestCount === 1 ? "" : "s"} ·{" "}
                          {d.ideaCount} idea / {d.bomCount} BOM
                        </span>
                      </div>
                      <button
                        type="button"
                        className="btn btn-sm btn-quiet"
                        onClick={() => {
                          setShowNewVariant(true);
                          setNvFamilyId("");
                          setNvDisplayName(d.rawExamples[0] ?? d.normalizedQuery);
                          setNvNewFamily(d.rawExamples[0] ?? d.normalizedQuery);
                          window.setTimeout(() => {
                            document.getElementById("nv-name")?.focus();
                          }, 50);
                        }}
                      >
                        <Plus size={12} aria-hidden="true" /> Stock this part
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {showNewVariant ? (
              <form className="retailer-new-variant" onSubmit={handleCreateNewVariant}>
                <h3 className="eyebrow" style={{ marginBottom: 10 }}>
                  Request & stock a new catalog part
                </h3>
                <div className="edit-meta-grid" style={{ borderBottom: 0, paddingBottom: 0 }}>
                  <div className="auth-field">
                    <label className="field-label" htmlFor="nv-name">Part display name *</label>
                    <input
                      id="nv-name"
                      type="text"
                      required
                      minLength={2}
                      className="text-input"
                      placeholder="e.g. BME280 Barometric Sensor"
                      value={nvDisplayName}
                      onChange={(e) => setNvDisplayName(e.target.value)}
                    />
                  </div>
                  <div className="auth-field">
                    <label className="field-label" htmlFor="nv-family">Component family</label>
                    <select
                      id="nv-family"
                      className="select"
                      value={nvFamilyId}
                      onChange={(e) => setNvFamilyId(e.target.value)}
                    >
                      <option value="">Create new family…</option>
                      {families.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.name} ({f.category})
                        </option>
                      ))}
                    </select>
                  </div>
                  {!nvFamilyId ? (
                    <div className="auth-field">
                      <label className="field-label" htmlFor="nv-new-fam">New family name</label>
                      <input
                        id="nv-new-fam"
                        type="text"
                        className="text-input"
                        placeholder="Defaults to part name"
                        value={nvNewFamily}
                        onChange={(e) => setNvNewFamily(e.target.value)}
                      />
                    </div>
                  ) : null}
                  <div className="auth-field">
                    <label className="field-label" htmlFor="nv-cat">Category</label>
                    <select
                      id="nv-cat"
                      className="select"
                      value={nvCategory}
                      onChange={(e) => setNvCategory(e.target.value)}
                    >
                      {["microcontroller", "sensor", "actuator", "power", "passive", "tool", "consumable"].map(
                        (c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        )
                      )}
                    </select>
                  </div>
                  <div className="auth-field">
                    <label className="field-label" htmlFor="nv-mpn">MPN</label>
                    <input
                      id="nv-mpn"
                      type="text"
                      className="text-input"
                      value={nvMpn}
                      onChange={(e) => setNvMpn(e.target.value)}
                    />
                  </div>
                  <div className="auth-field">
                    <label className="field-label" htmlFor="nv-pkg">Package</label>
                    <input
                      id="nv-pkg"
                      type="text"
                      required
                      className="text-input"
                      value={nvPackage}
                      onChange={(e) => setNvPackage(e.target.value)}
                    />
                  </div>
                  <div className="auth-field">
                    <label className="field-label" htmlFor="nv-pack-size">Pack size</label>
                    <input
                      id="nv-pack-size"
                      type="text"
                      inputMode="numeric"
                      className="text-input mono"
                      value={nvPackSize}
                      onChange={(e) => setNvPackSize(e.target.value.replace(/[^0-9]/g, ""))}
                    />
                  </div>
                  <div className="auth-field">
                    <label className="field-label" htmlFor="nv-unit">Unit label</label>
                    <input
                      id="nv-unit"
                      type="text"
                      required
                      className="text-input"
                      value={nvUnitLabel}
                      onChange={(e) => setNvUnitLabel(e.target.value)}
                    />
                  </div>
                  <div className="auth-field">
                    <label className="field-label" htmlFor="nv-price">Price (₹) *</label>
                    <input
                      id="nv-price"
                      type="text"
                      inputMode="numeric"
                      required
                      className="text-input mono"
                      value={nvPrice}
                      onChange={(e) => setNvPrice(e.target.value.replace(/[^0-9.]/g, ""))}
                    />
                  </div>
                  <div className="auth-field">
                    <label className="field-label" htmlFor="nv-stock">Stock</label>
                    <select
                      id="nv-stock"
                      className="select"
                      value={nvStock}
                      onChange={(e) => setNvStock(e.target.value as "in_stock" | "low" | "out")}
                    >
                      <option value="in_stock">In stock</option>
                      <option value="low">Low</option>
                      <option value="out">Out</option>
                    </select>
                  </div>
                </div>
                <div style={{ marginTop: 12 }}>
                  <button
                    type="submit"
                    className="btn btn-primary btn-sm"
                    disabled={busyAction === "new-variant"}
                  >
                    {busyAction === "new-variant" ? "Creating…" : "Create & publish listing"}
                  </button>
                </div>
              </form>
            ) : null}
          </section>

          <section aria-labelledby="inv-heading">
            <div className="bench-head">
              <h2 id="inv-heading">Current store inventory ({inventory.length})</h2>
              <span className="mono" style={{ fontSize: 11, color: "var(--ink-muted)" }}>
                Updates write directly to live catalog &amp; price observations
              </span>
            </div>

            {inventory.length === 0 ? (
              <div className="panel" style={{ padding: 20 }}>
                <p className="lede" style={{ fontSize: 13.5 }}>
                  No parts stocked yet. Use the search box above to add catalog components to your
                  store.
                </p>
              </div>
            ) : (
              <div className="retailer-inv-list">
                {inventory.map((row) => {
                  const draft = rowDrafts[row.variantId] ?? {
                    priceRupees: String(Math.round(row.pricePaisa / 100)),
                    stockStatus: row.stockStatus,
                    quantity: row.quantity !== null ? String(row.quantity) : "",
                    notes: row.notes ?? "",
                  };
                  const saving = savingVariantId === row.variantId;
                  return (
                    <div key={row.listingId} className="panel retailer-inv-row">
                      <div className="retailer-inv-info">
                        <strong>{row.displayName}</strong>
                        <span className="mono" style={{ fontSize: 11, color: "var(--ink-muted)" }}>
                          {row.familyName} · {row.category} · {row.unitLabel}
                          {row.confidence ? ` · ${pct(Number(row.confidence))} conf` : ""}
                        </span>
                      </div>

                      <div className="retailer-inv-controls">
                        <div>
                          <label className="sr-only" htmlFor={`price-${row.variantId}`}>
                            Price in rupees for {row.displayName}
                          </label>
                          <input
                            id={`price-${row.variantId}`}
                            type="text"
                            inputMode="numeric"
                            className="text-input mono retailer-num-input"
                            value={draft.priceRupees}
                            onChange={(e) =>
                              setRowDrafts((prev) => ({
                                ...prev,
                                [row.variantId]: {
                                  ...draft,
                                  priceRupees: e.target.value.replace(/[^0-9.]/g, ""),
                                },
                              }))
                            }
                          />
                        </div>

                        <div>
                          <label className="sr-only" htmlFor={`qty-${row.variantId}`}>
                            Quantity for {row.displayName}
                          </label>
                          <input
                            id={`qty-${row.variantId}`}
                            type="text"
                            inputMode="numeric"
                            placeholder="Qty"
                            className="text-input mono retailer-num-input"
                            value={draft.quantity}
                            onChange={(e) =>
                              setRowDrafts((prev) => ({
                                ...prev,
                                [row.variantId]: {
                                  ...draft,
                                  quantity: e.target.value.replace(/[^0-9]/g, ""),
                                },
                              }))
                            }
                          />
                        </div>

                        <div className="feedback-pills" role="group" aria-label={`Stock status for ${row.displayName}`}>
                          {(
                            [
                              ["in_stock", "In stock"],
                              ["low", "Low"],
                              ["out", "Out"],
                            ] as const
                          ).map(([val, label]) => (
                            <button
                              key={val}
                              type="button"
                              className={`chip ${draft.stockStatus === val ? "chip-active" : ""}`}
                              aria-pressed={draft.stockStatus === val}
                              onClick={() => {
                                setRowDrafts((prev) => ({
                                  ...prev,
                                  [row.variantId]: { ...draft, stockStatus: val },
                                }));
                              }}
                            >
                              {label}
                            </button>
                          ))}
                        </div>

                        <button
                          type="button"
                          className="btn btn-sm btn-primary"
                          disabled={saving}
                          onClick={() => handleSaveListing(row.variantId)}
                        >
                          {saving ? "Saving…" : "Save"}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

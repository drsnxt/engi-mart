"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { inrFromPaisa } from "@/lib/format";
import { claimLocalSessionsSilently } from "@/lib/local-bins";

type BinSummary = {
  id: string;
  viewId: string;
  title: string;
  mode: string;
  status: "draft" | "shopping" | "bought";
  isSaved: boolean;
  budgetPaisa: number | null;
  maxStops: number;
  itemCount: number;
  matchedCount: number;
  createdAt: string;
  updatedAt: string;
};

export default function BinsPage() {
  const [loading, setLoading] = useState(true);
  const [unauthenticated, setUnauthenticated] = useState(false);
  const [bins, setBins] = useState<BinSummary[]>([]);
  const [statusFilter, setStatusFilter] = useState<"all" | BinSummary["status"]>("all");
  const [editingViewId, setEditingViewId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState("");
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const syncedLocalRef = useRef(false);

  const loadBins = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const authRes = await fetch("/api/auth/me", { cache: "no-store" });
      const authData = authRes.ok ? await authRes.json().catch(() => null) : null;
      if (!authData?.user) {
        setUnauthenticated(true);
        setBins([]);
        return;
      }

      const res = await fetch("/api/bins", { cache: "no-store" });
      if (res.status === 401) {
        setUnauthenticated(true);
        setBins([]);
        return;
      }
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data?.error || "Could not load saved bins.");
      }
      let nextBins: BinSummary[] = Array.isArray(data?.bins) ? data.bins : [];

      if (!syncedLocalRef.current) {
        syncedLocalRef.current = true;
        const ownedIds = new Set(nextBins.map((b) => b.viewId));
        const claimedCount = await claimLocalSessionsSilently(ownedIds);
        if (claimedCount > 0) {
          const refreshed = await fetch("/api/bins", { cache: "no-store" });
          if (refreshed.ok) {
            const refreshedData = await refreshed.json().catch(() => null);
            if (Array.isArray(refreshedData?.bins)) {
              nextBins = refreshedData.bins;
            }
          }
        }
      }

      const uniqueByViewId = Array.from(
        new Map(nextBins.map((b) => [b.viewId, b])).values()
      );
      setUnauthenticated(false);
      setBins(uniqueByViewId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load saved bins.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadBins();
    const onAuthChange = () => {
      syncedLocalRef.current = false;
      void loadBins();
    };
    window.addEventListener("engi-mart:auth-change", onAuthChange);
    return () => window.removeEventListener("engi-mart:auth-change", onAuthChange);
  }, [loadBins]);

  const visibleBins =
    statusFilter === "all" ? bins : bins.filter((bin) => bin.status === statusFilter);

  async function handleStatusChange(viewId: string, status: BinSummary["status"]) {
    setBusyKey(`status:${viewId}`);
    setError(null);
    try {
      const res = await fetch(`/api/bins/${encodeURIComponent(viewId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || "Could not update status.");
      setBins((prev) => prev.map((b) => (b.viewId === viewId ? { ...b, status } : b)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update status.");
    } finally {
      setBusyKey(null);
    }
  }

  async function handleSaveRename(viewId: string) {
    if (!draftTitle.trim()) return;
    setBusyKey(`rename:${viewId}`);
    setError(null);
    try {
      const res = await fetch(`/api/bins/${encodeURIComponent(viewId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: draftTitle.trim() }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || "Could not rename bin.");
      setBins((prev) =>
        prev.map((b) => (b.viewId === viewId ? { ...b, title: draftTitle.trim() } : b))
      );
      setEditingViewId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not rename bin.");
    } finally {
      setBusyKey(null);
    }
  }

  async function handleDelete(viewId: string, title: string) {
    setBusyKey(`del:${viewId}`);
    setError(null);
    try {
      const res = await fetch(`/api/bins/${encodeURIComponent(viewId)}`, {
        method: "DELETE",
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || "Could not delete bin.");
      setBins((prev) => prev.filter((b) => b.viewId !== viewId));
      try {
        window.localStorage.removeItem(`engi-mart:edit:${viewId}`);
        if (window.localStorage.getItem("engi-mart:active-bin") === viewId) {
          window.localStorage.removeItem("engi-mart:active-bin");
        }
      } catch {
        // ignore storage cleanup errors
      }
      setNotice(`Deleted "${title}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete bin.");
    } finally {
      setBusyKey(null);
    }
  }

  return (
    <div className="container page">
      <div className="crumb-row">
        <Link href="/" className="crumb-back">
          <ArrowLeft size={12} aria-hidden="true" /> Start
        </Link>
        <span className="crumb-meta">Saved BOM bins</span>
      </div>

      <header className="workspace-titlebar">
        <div>
          <p className="eyebrow">Saved BOMs (Bills of Materials)</p>
          <h1>Your saved BOMs</h1>
          <p className="lede" style={{ marginTop: 6, fontSize: 14.5 }}>
            Each BOM is a parts list for a build. Open one to edit parts, compare Fastest vs
            Cheapest shop plans, or print a stop-by-stop Run sheet PDF.
          </p>
        </div>
        <div className="title-actions">
          <Link href="/catalog" className="btn btn-quiet">
            Browse catalog
          </Link>
          <Link href="/" className="btn btn-primary">
            <Plus size={14} aria-hidden="true" /> New BOM
          </Link>
        </div>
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
            Loading your saved bins…
          </p>
        </div>
      ) : unauthenticated ? (
        <section className="panel auth-card" style={{ marginTop: 18 }}>
          <p className="eyebrow">SIGN IN REQUIRED</p>
          <h2 className="section-title" style={{ marginTop: 6 }}>
            Sign in to access saved bins
          </h2>
          <p className="lede" style={{ marginTop: 8, fontSize: 13.5 }}>
            Sign in to save, organize, and access your BOM bins across devices.
          </p>
          <div className="error-card-actions">
            <Link href="/login?next=/bins" className="btn btn-primary">
              Sign in <ArrowRight size={14} aria-hidden="true" />
            </Link>
            <Link href="/register" className="btn btn-quiet">
              Create account
            </Link>
          </div>
        </section>
      ) : (
        <div className="bins-stack">
          {bins.length > 1 ? (
            <div className="catalog-cat-chips" role="group" aria-label="Filter BOMs by status">
              {(
                [
                  { id: "all", label: `All (${bins.length})` },
                  { id: "draft", label: "Draft" },
                  { id: "shopping", label: "Shopping" },
                  { id: "bought", label: "Bought" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  className={`chip ${statusFilter === tab.id ? "chip-active" : ""}`}
                  aria-pressed={statusFilter === tab.id}
                  onClick={() => setStatusFilter(tab.id)}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          ) : null}

          {bins.length === 0 ? (
            <section className="panel" style={{ padding: 24 }}>
              <h2 className="section-title">No saved BOMs yet</h2>
              <p className="lede" style={{ marginTop: 6, fontSize: 13.5 }}>
                Start a BOM on the home page or add parts from the catalog to build your first
                list.
              </p>
              <div className="error-card-actions">
                <Link href="/" className="btn btn-primary">
                  Start a BOM
                </Link>
                <Link href="/catalog" className="btn btn-quiet">
                  Browse catalog
                </Link>
              </div>
            </section>
          ) : visibleBins.length === 0 ? (
            <section className="panel" style={{ padding: 20 }}>
              <p className="lede" style={{ fontSize: 14 }}>
                No BOMs match this status filter.
              </p>
            </section>
          ) : (
            <div className="bins-grid">
              {visibleBins.map((bin) => {
                const isRenaming = editingViewId === bin.viewId;
                return (
                  <article key={bin.id} className="panel bin-card">
                    <div className="bin-card-kicker">
                      <span className="eyebrow">
                        {bin.mode === "idea" ? "AI-generated BOM" : "Parts list BOM"}
                      </span>

                      <div className="bin-status-wrap">
                        <label className="sr-only" htmlFor={`status-${bin.viewId}`}>
                          Status for {bin.title}
                        </label>
                        <select
                          id={`status-${bin.viewId}`}
                          className="select bin-status-select"
                          value={bin.status}
                          disabled={busyKey === `status:${bin.viewId}`}
                          onChange={(e) =>
                            handleStatusChange(bin.viewId, e.target.value as BinSummary["status"])
                          }
                        >
                          <option value="draft">Draft</option>
                          <option value="shopping">Shopping</option>
                          <option value="bought">Bought</option>
                        </select>
                      </div>
                    </div>

                    {isRenaming ? (
                      <div className="bin-rename-row">
                        <label className="sr-only" htmlFor={`rename-${bin.viewId}`}>
                          BOM title
                        </label>
                        <input
                          id={`rename-${bin.viewId}`}
                          type="text"
                          className="text-input"
                          value={draftTitle}
                          onChange={(e) => setDraftTitle(e.target.value)}
                        />
                        <button
                          type="button"
                          className="btn btn-sm btn-primary"
                          disabled={busyKey === `rename:${bin.viewId}`}
                          onClick={() => handleSaveRename(bin.viewId)}
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm btn-quiet"
                          onClick={() => setEditingViewId(null)}
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <div className="bin-title-row">
                        <h2>
                          <Link href={`/b/${bin.viewId}`}>{bin.title}</Link>
                        </h2>
                        <button
                          type="button"
                          className="bin-icon-btn"
                          aria-label={`Rename ${bin.title}`}
                          title="Rename BOM"
                          onClick={() => {
                            setEditingViewId(bin.viewId);
                            setDraftTitle(bin.title);
                          }}
                        >
                          <Pencil size={13} aria-hidden="true" />
                        </button>
                      </div>
                    )}

                    <div className="bin-meta mono">
                      <span>
                        {bin.matchedCount} / {bin.itemCount} matched
                      </span>
                      <span>
                        Budget {bin.budgetPaisa ? inrFromPaisa(bin.budgetPaisa) : "not set"}
                      </span>
                      <span>
                        Updated {new Date(bin.updatedAt).toLocaleDateString("en-IN")}
                      </span>
                    </div>

                    <div className="bin-card-actions">
                      <Link href={`/b/${bin.viewId}`} className="btn btn-sm btn-primary">
                        Open BOM
                      </Link>
                      <Link href={`/b/${bin.viewId}/plans`} className="btn btn-sm btn-quiet">
                        Compare plans
                      </Link>
                      <Link href={`/b/${bin.viewId}/run`} className="btn btn-sm btn-quiet">
                        Run sheet
                      </Link>
                      <button
                        type="button"
                        className="btn btn-sm btn-quiet"
                        aria-label={`Delete ${bin.title}`}
                        disabled={busyKey === `del:${bin.viewId}`}
                        onClick={() => handleDelete(bin.viewId, bin.title)}
                      >
                        <Trash2 size={13} aria-hidden="true" />
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

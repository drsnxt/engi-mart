"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  Check,
  Clock3,
  Footprints,
  Info,
  Lock,
  Pencil,
  Plus,
  Printer,
  Search,
  Store,
  Trash2,
  Wrench,
  X,
} from "lucide-react";
import type { CompatibilityViolation, Plan, StockStatus } from "@/core/types";
import type { WorkspaceSubstitute } from "@/server/workspace";
import { inrFromPaisa, inrRange, pct } from "@/lib/format";

export type CompatibilityFix = {
  label: string;
  variantId: string;
  displayName: string;
  rawText: string;
};

export type WorkspaceCompatibilityWarning = CompatibilityViolation & {
  fix?: CompatibilityFix;
};

export type WorkspaceClientListing = {
  id: string;
  shopId: string;
  shopName: string;
  shopItemName: string;
  variantId: string;
  pricePaisa: number;
  stockStatus: StockStatus;
  confidence: number | null;
};

export type WorkspaceClientItem = {
  id: string;
  rawText: string;
  qty: number;
  note: string | null;
  sortOrder: number;
  matchConfidence: number | null;
  matchMethod: string | null;
  userConfirmed: boolean;
  variant: {
    id: string;
    displayName: string;
    canonicalSlug: string;
    mpn: string | null;
    manufacturer: string | null;
    package: string;
    packSize: number;
    unitLabel: string;
    familyName: string;
  } | null;
  offers: WorkspaceClientListing[];
  substitutes?: WorkspaceSubstitute[];
};

export type WorkspaceClientSession = {
  publicToken: string;
  title: string;
  mode: string;
  budgetPaisa: number | null;
  maxStops: number;
  walkingTolerance: string;
};

export type WorkspaceClientProps = {
  session: WorkspaceClientSession;
  items: WorkspaceClientItem[];
  cheapestPlan: Plan;
  compatibilityWarnings: WorkspaceCompatibilityWarning[];
  isAccountOwner?: boolean;
  isLoggedIn?: boolean;
  isSaved?: boolean;
};

type CatalogSearchHit = {
  id: string;
  canonicalSlug: string;
  displayName: string;
  mpn: string | null;
  package: string;
  packSize: number;
  unitLabel: string;
  familyName: string;
  category: string;
};

type DraftItem = {
  clientKey: string;
  id?: string;
  rawText: string;
  originalRawText: string;
  qty: number;
  matchedVariantId: string | null;
  matchedLabel: string | null;
  userConfirmed: boolean;
  note: string | null;
};

type PatchItemPayload = {
  id?: string;
  rawText: string;
  qty: number;
  matchedVariantId?: string;
  userConfirmed?: boolean;
  note?: string | null;
};

function listingBand(item: WorkspaceClientItem) {
  const inStock = item.offers.filter((offer) => offer.stockStatus !== "out");
  const pool = inStock.length > 0 ? inStock : item.offers;
  if (pool.length === 0) return null;
  const prices = pool.map((offer) => offer.pricePaisa);
  return { low: Math.min(...prices), high: Math.max(...prices) };
}

function itemConfidence(item: WorkspaceClientItem): number | null {
  if (item.matchConfidence !== null) return item.matchConfidence;
  if (item.offers.length === 0) return null;
  return Math.max(...item.offers.map((offer) => offer.confidence ?? 0));
}

function statusFor(item: WorkspaceClientItem) {
  if (!item.variant) {
    if (item.matchMethod === "ambiguous") {
      return { label: "Needs choice", kind: "warn" as const };
    }
    return { label: "Not in catalog", kind: "warn" as const };
  }
  if (item.matchMethod === "ambiguous" && !item.userConfirmed) {
    return { label: "Ambiguous", kind: "warn" as const };
  }
  if (item.offers.length === 0) return { label: "No local listing", kind: "warn" as const };
  if (item.offers.every((offer) => offer.stockStatus === "out")) {
    return { label: "Out of stock", kind: "warn" as const };
  }
  if (item.offers.every((offer) => (offer.confidence ?? 0) < 0.35)) {
    return { label: "Low confidence", kind: "warn" as const };
  }
  return { label: "Matched", kind: "ok" as const };
}

function stripQtyPrefix(rawText: string): string {
  const cleaned = rawText
    .replace(/^\s*\d+(?:\.\d+)?\s*(?:x|×|pcs|pc|units?|nos?|m|meters?)?\s+/i, "")
    .trim();
  return cleaned || rawText.trim();
}

function buildPreserveItemPayload(item: WorkspaceClientItem): PatchItemPayload {
  // Omit matchedVariantId so PATCH preserves existing matchConfidence and matchMethod
  return {
    id: item.id,
    rawText: item.rawText,
    qty: item.qty,
    userConfirmed: item.userConfirmed,
    note: item.note,
  };
}

export function WorkspaceClient({
  session,
  items,
  cheapestPlan,
  compatibilityWarnings,
  isAccountOwner = false,
  isLoggedIn = false,
  isSaved = false,
}: WorkspaceClientProps) {
  const router = useRouter();
  const baseId = useId();
  const titleInputRef = useRef<HTMLInputElement | null>(null);
  const errorBannerRef = useRef<HTMLDivElement | null>(null);
  const nextClientKey = useRef(1);

  const [tokenChecked, setTokenChecked] = useState(false);
  const [editToken, setEditToken] = useState<string | null>(null);
  const [tokenRejected, setTokenRejected] = useState(false);
  const [savedToBins, setSavedToBins] = useState(isSaved);
  const [claimingBin, setClaimingBin] = useState(false);
  const [aiNotice, setAiNotice] = useState<string | null>(null);

  const [isEditing, setIsEditing] = useState(false);
  const [draftTitle, setDraftTitle] = useState(session.title);
  const [draftBudgetInr, setDraftBudgetInr] = useState(
    session.budgetPaisa ? String(Math.round(session.budgetPaisa / 100)) : ""
  );
  const [draftMaxStops, setDraftMaxStops] = useState(session.maxStops || 2);
  const [draftItems, setDraftItems] = useState<DraftItem[]>([]);
  const [formErrors, setFormErrors] = useState<{
    title?: string;
    budget?: string;
    rows?: Record<string, string>;
    summary?: string;
  }>({});
  const [touchedFields, setTouchedFields] = useState<Record<string, boolean>>({});

  const [mutating, setMutating] = useState(false);
  const [resolvingItemId, setResolvingItemId] = useState<string | null>(null);
  const [applyingFixKey, setApplyingFixKey] = useState<string | null>(null);
  const [droppingCutId, setDroppingCutId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [statusAnnouncement, setStatusAnnouncement] = useState("");

  // Inline disambiguation search state
  const [openPickerItemId, setOpenPickerItemId] = useState<string | null>(null);
  const [pickerQuery, setPickerQuery] = useState("");
  const [pickerResults, setPickerResults] = useState<CatalogSearchHit[]>([]);
  const [pickerLoading, setPickerLoading] = useState(false);
  const [pickerError, setPickerError] = useState<string | null>(null);

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(`engi-mart:edit:${session.publicToken}`);
      setEditToken(stored && stored.trim().length > 0 ? stored : null);
    } catch {
      setEditToken(null);
    } finally {
      setTokenChecked(true);
    }
    try {
      const fallbackMsg = window.sessionStorage.getItem(
        `engi-mart:ai-notice:${session.publicToken}`
      );
      if (fallbackMsg) setAiNotice(fallbackMsg);
    } catch {
      // ignore storage errors
    }
  }, [session.publicToken]);

  useEffect(() => {
    setSavedToBins(isSaved);
  }, [isSaved]);

  const canEdit = !tokenRejected && (Boolean(editToken) || isAccountOwner);

  // Fetch catalog search results when disambiguation picker is open
  useEffect(() => {
    if (!openPickerItemId) return;
    const trimmed = pickerQuery.trim();
    if (!trimmed) {
      setPickerResults([]);
      setPickerLoading(false);
      setPickerError(null);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setPickerLoading(true);
      setPickerError(null);
      try {
        const res = await fetch(
          `/api/catalog/search?q=${encodeURIComponent(trimmed)}&limit=8`,
          { signal: controller.signal }
        );
        const data = await res.json().catch(() => null);
        if (!res.ok) {
          throw new Error(data?.error || "Catalog search failed.");
        }
        setPickerResults(Array.isArray(data?.results) ? data.results : []);
      } catch (err) {
        if ((err as Error).name === "AbortError") return;
        setPickerError(err instanceof Error ? err.message : "Could not search catalog.");
      } finally {
        setPickerLoading(false);
      }
    }, 180);

    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [openPickerItemId, pickerQuery]);

  async function sendPatch(body: Record<string, unknown>, successMessage: string) {
    if (!editToken && !isAccountOwner) {
      setTokenRejected(true);
      setActionError("No edit token found in this browser. Read-only mode is active.");
      return false;
    }

    setActionError(null);
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (editToken) {
      headers["X-Edit-Token"] = editToken;
    }

    const res = await fetch(`/api/sessions/${encodeURIComponent(session.publicToken)}`, {
      method: "PATCH",
      headers,
      body: JSON.stringify(body),
    });

    const payload = await res.json().catch(() => null);
    if (res.status === 401 || res.status === 403) {
      setTokenRejected(true);
      setIsEditing(false);
      setOpenPickerItemId(null);
      setActionError(
        "Edit token was rejected by the server. This session is now read-only in this browser."
      );
      return false;
    }

    if (!res.ok) {
      setActionError(payload?.error || "Could not update the bench sheet. Try again.");
      return false;
    }

    setStatusAnnouncement(successMessage);
    router.refresh();
    return true;
  }

  async function handleSaveToBins() {
    if (!isLoggedIn || claimingBin) return;
    setClaimingBin(true);
    setActionError(null);
    try {
      const res = await fetch("/api/bins/claim", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          viewId: session.publicToken,
          ...(editToken ? { editToken } : {}),
          status: "draft",
        }),
      });
      const payload = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(payload?.error || "Could not save this bin to your account.");
      }
      setSavedToBins(true);
      setStatusAnnouncement("Saved this BOM to your account bins.");
      router.refresh();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Could not save bin.");
    } finally {
      setClaimingBin(false);
    }
  }

  function dismissAiNotice() {
    setAiNotice(null);
    try {
      window.sessionStorage.removeItem(`engi-mart:ai-notice:${session.publicToken}`);
    } catch {
      // ignore
    }
  }

  function enterEditMode() {
    if (!canEdit) return;
    setActionError(null);
    setOpenPickerItemId(null);
    setDraftTitle(session.title);
    setDraftBudgetInr(session.budgetPaisa ? String(Math.round(session.budgetPaisa / 100)) : "");
    setDraftMaxStops(Math.min(5, Math.max(1, session.maxStops || 2)));
    setDraftItems(
      items.map((item) => ({
        clientKey: item.id,
        id: item.id,
        rawText: item.rawText,
        originalRawText: item.rawText,
        qty: item.qty,
        matchedVariantId: item.variant?.id ?? null,
        matchedLabel: item.variant ? item.variant.displayName : null,
        userConfirmed: item.userConfirmed,
        note: item.note,
      }))
    );
    setFormErrors({});
    setTouchedFields({});
    setIsEditing(true);
    window.setTimeout(() => titleInputRef.current?.focus(), 0);
  }

  function cancelEditMode() {
    setIsEditing(false);
    setFormErrors({});
    setActionError(null);
  }

  function addDraftRow() {
    const key = `new-${nextClientKey.current++}`;
    setDraftItems((prev) => [
      ...prev,
      {
        clientKey: key,
        rawText: "",
        originalRawText: "",
        qty: 1,
        matchedVariantId: null,
        matchedLabel: null,
        userConfirmed: false,
        note: null,
      },
    ]);
  }

  function removeDraftRow(clientKey: string) {
    setDraftItems((prev) => prev.filter((row) => row.clientKey !== clientKey));
    setFormErrors((prev) => {
      if (!prev.rows?.[clientKey]) return prev;
      const nextRows = { ...prev.rows };
      delete nextRows[clientKey];
      return { ...prev, rows: nextRows };
    });
  }

  function updateDraftRow(clientKey: string, patch: Partial<DraftItem>) {
    setDraftItems((prev) =>
      prev.map((row) => (row.clientKey === clientKey ? { ...row, ...patch } : row))
    );
  }

  function validateDraft(): {
    valid: boolean;
    errors: typeof formErrors;
    firstErrorElementId?: string;
  } {
    const errors: typeof formErrors = { rows: {} };
    let firstErrorElementId: string | undefined;

    if (draftTitle.trim().length === 0) {
      errors.title = "Enter a project or BOM title.";
      firstErrorElementId = `${baseId}-title`;
    }

    const budgetText = draftBudgetInr.trim();
    if (budgetText.length > 0) {
      const parsedBudget = Number(budgetText);
      if (!Number.isFinite(parsedBudget) || parsedBudget <= 0 || !Number.isInteger(parsedBudget)) {
        errors.budget = "Budget must be a whole rupee amount greater than 0, or leave blank.";
        if (!firstErrorElementId) firstErrorElementId = `${baseId}-budget`;
      }
    }

    if (draftItems.length === 0) {
      errors.summary = "Add at least one component row before saving.";
    } else {
      for (const row of draftItems) {
        if (row.rawText.trim().length === 0) {
          errors.rows![row.clientKey] = "Enter a component name or remove this row.";
          if (!firstErrorElementId) firstErrorElementId = `${baseId}-row-${row.clientKey}`;
        } else if (!Number.isInteger(row.qty) || row.qty < 1) {
          errors.rows![row.clientKey] = "Quantity must be 1 or more.";
          if (!firstErrorElementId) firstErrorElementId = `${baseId}-qty-${row.clientKey}`;
        }
      }
    }

    const hasRowErrors = Object.keys(errors.rows ?? {}).length > 0;
    if (!hasRowErrors) delete errors.rows;

    const valid = !errors.title && !errors.budget && !errors.summary && !hasRowErrors;
    return { valid, errors, firstErrorElementId };
  }

  async function handleSaveEdit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (mutating) return;

    const { valid, errors, firstErrorElementId } = validateDraft();
    setFormErrors(errors);
    if (!valid) {
      if (firstErrorElementId) {
        document.getElementById(firstErrorElementId)?.focus();
      } else {
        errorBannerRef.current?.focus();
      }
      return;
    }

    setMutating(true);
    try {
      const budgetText = draftBudgetInr.trim();
      const budgetPaisa = budgetText.length > 0 ? Math.round(Number(budgetText) * 100) : null;

      const payloadItems: PatchItemPayload[] = draftItems.map((row) => {
        const trimmedRaw = row.rawText.trim();
        const rawChanged = !row.id || trimmedRaw !== row.originalRawText.trim();
        if (rawChanged) {
          // Omit matchedVariantId so server runs matchCatalogVariant on new/edited rows
          return {
            ...(row.id ? { id: row.id } : {}),
            rawText: trimmedRaw,
            qty: row.qty,
            userConfirmed: false,
            note: row.note,
          };
        }
        return {
          id: row.id,
          rawText: trimmedRaw,
          qty: row.qty,
          userConfirmed: row.userConfirmed,
          note: row.note,
        };
      });

      const ok = await sendPatch(
        {
          title: draftTitle.trim(),
          budgetPaisa,
          maxStops: draftMaxStops,
          items: payloadItems,
        },
        "Bench sheet saved and plans re-solved."
      );
      if (ok) {
        setIsEditing(false);
      }
    } catch {
      setActionError("Network error while saving changes. Try again.");
    } finally {
      setMutating(false);
    }
  }

  function openResolvePicker(item: WorkspaceClientItem) {
    if (!canEdit || isEditing) return;
    if (openPickerItemId === item.id) {
      setOpenPickerItemId(null);
      return;
    }
    setActionError(null);
    setPickerError(null);
    setPickerQuery(stripQtyPrefix(item.rawText));
    setOpenPickerItemId(item.id);
  }

  async function handleSelectCandidate(itemId: string, candidate: CatalogSearchHit) {
    if (!canEdit || mutating) return;
    setMutating(true);
    setResolvingItemId(itemId);
    try {
      const nextItems: PatchItemPayload[] = items.map((row) => {
        if (row.id !== itemId) return buildPreserveItemPayload(row);
        return {
          id: row.id,
          rawText: row.rawText,
          qty: row.qty,
          matchedVariantId: candidate.id,
          userConfirmed: true,
          note: row.note,
        };
      });

      const ok = await sendPatch(
        { items: nextItems },
        `Matched part to ${candidate.displayName}.`
      );
      if (ok) {
        setOpenPickerItemId(null);
      }
    } catch {
      setActionError("Network error while confirming part match. Try again.");
    } finally {
      setMutating(false);
      setResolvingItemId(null);
    }
  }

  async function handleApplyFix(warning: WorkspaceCompatibilityWarning, key: string) {
    if (!warning.fix || !canEdit || mutating) return;
    setMutating(true);
    setApplyingFixKey(key);
    try {
      const nextItems: PatchItemPayload[] = [
        ...items.map(buildPreserveItemPayload),
        {
          rawText: warning.fix.rawText,
          qty: 1,
          matchedVariantId: warning.fix.variantId,
          userConfirmed: true,
        },
      ];

      await sendPatch(
        { items: nextItems },
        `Added ${warning.fix.displayName} to resolve compatibility check.`
      );
    } catch {
      setActionError("Network error while adding compatibility fix. Try again.");
    } finally {
      setMutating(false);
      setApplyingFixKey(null);
    }
  }

  async function handleDropOptionalCut(bomItemId: string, label: string) {
    if (!canEdit || mutating || isEditing) return;
    const remaining = items.filter((item) => item.id !== bomItemId);
    if (remaining.length === 0) return;

    setMutating(true);
    setDroppingCutId(bomItemId);
    try {
      await sendPatch(
        { items: remaining.map(buildPreserveItemPayload) },
        `Removed ${label} to reduce basket total.`
      );
    } catch {
      setActionError("Network error while removing optional item. Try again.");
    } finally {
      setMutating(false);
      setDroppingCutId(null);
    }
  }

  const matched = items.filter((item) => item.variant).length;
  const unresolvedCount = items.filter(
    (item) => !item.variant || (item.matchMethod === "ambiguous" && !item.userConfirmed)
  ).length;
  const budget = session.budgetPaisa;
  const budgetFill = budget
    ? Math.min(100, Math.round((cheapestPlan.budgetUpperBoundPaisa / budget) * 100))
    : 0;
  const headroom = budget ? budget - cheapestPlan.budgetUpperBoundPaisa : null;
  const variantIdsInBom = new Set(
    items.map((item) => item.variant?.id).filter((id): id is string => Boolean(id))
  );

  return (
    <div className="container page">
      <div className="sr-only" aria-live="polite">
        {statusAnnouncement}
      </div>

      <div className="crumb-row">
        <Link href="/" className="crumb-back">
          <ArrowLeft size={12} aria-hidden="true" /> Start
        </Link>
        <span className="crumb-meta">
          BOM workspace ·{" "}
          {!tokenChecked ? "checking access" : canEdit ? "editable" : "read-only"} ·{" "}
          {session.mode === "bom" ? "pasted BOM" : "project idea"}
        </span>
      </div>

      <header className="workspace-titlebar">
        <div>
          <p className="eyebrow">BOM workspace / live plan</p>
          <h1>{session.title}</h1>
          <p className="lede" style={{ marginTop: 6, fontSize: 15 }}>
            {items.length} component{items.length === 1 ? "" : "s"} · max {session.maxStops} stop
            {session.maxStops === 1 ? "" : "s"} · budget{" "}
            {budget ? inrFromPaisa(budget) : "not set"}
          </p>
        </div>
        <div className="title-actions">
          {tokenChecked && !canEdit ? (
            <span className="access-pill access-pill--readonly">
              <Lock size={11} aria-hidden="true" /> READ-ONLY
            </span>
          ) : null}
          {isLoggedIn && canEdit && !savedToBins ? (
            <button
              type="button"
              className="btn btn-quiet"
              disabled={claimingBin}
              onClick={handleSaveToBins}
            >
              <Bookmark size={13} aria-hidden="true" />
              {claimingBin ? "Saving…" : "Save to my bins"}
            </button>
          ) : isLoggedIn && isAccountOwner && savedToBins ? (
            <Link href="/bins" className="access-pill" style={{ color: "var(--accent)" }}>
              <BookmarkCheck size={12} aria-hidden="true" /> SAVED IN BOMS
            </Link>
          ) : !isLoggedIn && tokenChecked && Boolean(editToken) ? (
            <Link
              href={`/login?next=${encodeURIComponent(`/b/${session.publicToken}`)}`}
              className="btn btn-quiet"
            >
              <Bookmark size={13} aria-hidden="true" /> Sign in to save
            </Link>
          ) : null}
          {tokenChecked && canEdit && !isEditing ? (
            <button type="button" className="btn btn-quiet" onClick={enterEditMode}>
              <Pencil size={13} aria-hidden="true" /> Edit BOM
            </button>
          ) : null}
          <Link href={`/b/${session.publicToken}/plans`} className="btn btn-primary">
            Compare plans <ArrowRight size={14} aria-hidden="true" />
          </Link>
        </div>
      </header>

      {tokenChecked && !canEdit ? (
        <div
          className={`demo-banner demo-strip ${tokenRejected ? "banner-danger" : ""}`}
          role={tokenRejected ? "alert" : "note"}
        >
          <strong>{tokenRejected ? "Edit access denied" : "Read-only view"}</strong>
          <span style={{ flex: 1, minWidth: 220 }}>
            {tokenRejected
              ? "The saved edit token for this session was rejected. You can still view parts, compare plans, or start a new editable copy."
              : "No edit token is stored in this browser. Anyone with this link can inspect the plan; editing requires the creator browser."}
          </span>
          <Link href="/" className="text-link">
            New BOM
          </Link>
        </div>
      ) : (
        <div className="demo-banner demo-strip" role="note">
          <strong>Live catalog · Bengaluru</strong>
          <span style={{ flex: 1, minWidth: 220 }}>
            Price bands combine audited baselines, shopkeeper updates, and student reports.
            Confirm stock and counter price before travel.
          </span>
          <Link href="/method" className="text-link">
            Method
          </Link>
        </div>
      )}

      {aiNotice ? (
        <div className="demo-banner demo-strip" role="status">
          <strong>AI fallback</strong>
          <span style={{ flex: 1, minWidth: 220 }}>{aiNotice}</span>
          <button
            type="button"
            className="btn btn-sm btn-quiet"
            aria-label="Dismiss AI fallback notice"
            onClick={dismissAiNotice}
          >
            <X size={12} aria-hidden="true" /> Dismiss
          </button>
        </div>
      ) : null}

      {actionError ? (
        <div
          ref={errorBannerRef}
          tabIndex={-1}
          className="action-error-banner"
          role="alert"
        >
          <AlertTriangle size={15} aria-hidden="true" />
          <span>{actionError}</span>
        </div>
      ) : null}

      <div className="workspace">
        <section className="bench" aria-labelledby="live-bom-heading">
          {compatibilityWarnings.length > 0 ? (
            <div
              className="compat-stack"
              aria-label="Electrical compatibility checks"
            >
              {compatibilityWarnings.map((warning, idx) => {
                const key = `${warning.rule}-${warning.componentA}-${warning.componentB}-${idx}`;
                const fixAlreadyInBom = warning.fix
                  ? variantIdsInBom.has(warning.fix.variantId)
                  : false;
                const isError = warning.severity === "error";
                const isInfo = warning.severity === "info";
                return (
                  <div
                    key={key}
                    className={`compat-card ${
                      isError
                        ? "compat-card--error"
                        : isInfo
                          ? "compat-card--info"
                          : "compat-card--warning"
                    }`}
                  >
                    <div className="compat-card-icon" aria-hidden="true">
                      {isInfo ? <Info size={16} /> : <AlertTriangle size={16} />}
                    </div>
                    <div className="compat-card-body">
                      <div className="compat-card-meta">
                        <span className="compat-severity">{warning.severity.toUpperCase()}</span>
                        <span className="mono">{warning.rule}</span>
                        <span className="mono">
                          {warning.componentA} ↔ {warning.componentB}
                        </span>
                      </div>
                      <p className="compat-message">{warning.message}</p>
                      {warning.remedy ? (
                        <p className="compat-remedy">{warning.remedy}</p>
                      ) : null}
                      {warning.fix ? (
                        <div className="compat-actions">
                          {fixAlreadyInBom ? (
                            <span className="status-chip status-chip--ok">
                              <Check size={11} aria-hidden="true" /> {warning.fix.displayName} in BOM
                            </span>
                          ) : canEdit ? (
                            <button
                              type="button"
                              className="btn btn-sm btn-primary"
                              disabled={mutating || isEditing}
                              onClick={() => handleApplyFix(warning, key)}
                            >
                              <Wrench size={12} aria-hidden="true" />
                              {applyingFixKey === key ? "Adding fix…" : warning.fix.label}
                            </button>
                          ) : (
                            <span className="mono" style={{ fontSize: 11, color: "var(--ink-muted)" }}>
                              Suggested fix: {warning.fix.displayName}
                            </span>
                          )}
                        </div>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : null}

          <div className="bench-head">
            <h2 id="live-bom-heading">
              {isEditing ? "Edit Bill of Materials (BOM)" : "Bill of Materials (BOM — parts list)"}
            </h2>
            <span className="bench-mapped">
              <span className="mapped-ok">
                {matched} of {items.length}
              </span>{" "}
              matched
              {unresolvedCount > 0 ? ` · ${unresolvedCount} need review` : ""}
            </span>
          </div>

          {isEditing ? (
            <form
              className="edit-panel panel"
              onSubmit={handleSaveEdit}
              aria-labelledby="edit-bom-heading"
              noValidate
            >
              <h3 id="edit-bom-heading" className="sr-only">
                Edit BOM settings and component rows
              </h3>

              {formErrors.summary ? (
                <div className="action-error-banner" role="alert" style={{ marginBottom: 14 }}>
                  <AlertTriangle size={15} aria-hidden="true" />
                  <span>{formErrors.summary}</span>
                </div>
              ) : null}

              <div className="edit-meta-grid">
                <div className="edit-field">
                  <label className="field-label" htmlFor={`${baseId}-title`}>
                    Session title <span aria-hidden="true">*</span>
                  </label>
                  <input
                    ref={titleInputRef}
                    id={`${baseId}-title`}
                    name="title"
                    type="text"
                    className="text-input"
                    required
                    value={draftTitle}
                    aria-invalid={Boolean(formErrors.title)}
                    aria-describedby={formErrors.title ? `${baseId}-title-err` : undefined}
                    onChange={(e) => {
                      setDraftTitle(e.target.value);
                      if (formErrors.title && e.target.value.trim().length > 0) {
                        setFormErrors((prev) => ({ ...prev, title: undefined }));
                      }
                    }}
                    onBlur={() => {
                      setTouchedFields((prev) => ({ ...prev, title: true }));
                      if (draftTitle.trim().length === 0) {
                        setFormErrors((prev) => ({
                          ...prev,
                          title: "Enter a project or BOM title.",
                        }));
                      }
                    }}
                  />
                  {formErrors.title ? (
                    <span id={`${baseId}-title-err`} className="field-error">
                      {formErrors.title}
                    </span>
                  ) : null}
                </div>

                <div className="edit-field">
                  <label className="field-label" htmlFor={`${baseId}-budget`}>
                    Budget (INR)
                  </label>
                  <input
                    id={`${baseId}-budget`}
                    name="budgetInr"
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    placeholder="e.g. 1500"
                    className="text-input"
                    value={draftBudgetInr}
                    aria-invalid={Boolean(formErrors.budget)}
                    aria-describedby={`${baseId}-budget-hint${formErrors.budget ? ` ${baseId}-budget-err` : ""}`}
                    onChange={(e) => {
                      setDraftBudgetInr(e.target.value);
                      if (formErrors.budget) {
                        setFormErrors((prev) => ({ ...prev, budget: undefined }));
                      }
                    }}
                    onBlur={() => {
                      const val = draftBudgetInr.trim();
                      if (val.length > 0) {
                        const num = Number(val);
                        if (!Number.isFinite(num) || num <= 0 || !Number.isInteger(num)) {
                          setFormErrors((prev) => ({
                            ...prev,
                            budget: "Enter a whole rupee amount > 0, or leave blank.",
                          }));
                        }
                      }
                    }}
                  />
                  <span id={`${baseId}-budget-hint`} className="field-help">
                    Leave blank for no budget cap.
                  </span>
                  {formErrors.budget ? (
                    <span id={`${baseId}-budget-err`} className="field-error">
                      {formErrors.budget}
                    </span>
                  ) : null}
                </div>

                <div className="edit-field">
                  <label className="field-label" htmlFor={`${baseId}-stops`}>
                    Max stops
                  </label>
                  <select
                    id={`${baseId}-stops`}
                    name="maxStops"
                    className="select"
                    value={draftMaxStops}
                    onChange={(e) => setDraftMaxStops(Number(e.target.value))}
                  >
                    {[1, 2, 3, 4, 5].map((n) => (
                      <option key={n} value={n}>
                        {n} shop{n === 1 ? "" : "s"}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="edit-rows-head">
                <span className="field-label" style={{ marginBottom: 0 }}>
                  Components ({draftItems.length})
                </span>
                <button
                  type="button"
                  className="btn btn-sm btn-quiet"
                  onClick={addDraftRow}
                >
                  <Plus size={13} aria-hidden="true" /> Add part
                </button>
              </div>

              <div className="edit-rows-list">
                {draftItems.map((row, idx) => {
                  const rowError = formErrors.rows?.[row.clientKey];
                  const rawChanged =
                    !row.id || row.rawText.trim() !== row.originalRawText.trim();
                  return (
                    <div key={row.clientKey} className="edit-row">
                      <span className="edit-row-idx mono">
                        {String(idx + 1).padStart(2, "0")}
                      </span>

                      <div className="edit-row-main">
                        <label
                          className="sr-only"
                          htmlFor={`${baseId}-row-${row.clientKey}`}
                        >
                          Component {idx + 1} name
                        </label>
                        <input
                          id={`${baseId}-row-${row.clientKey}`}
                          type="text"
                          className="text-input"
                          placeholder="e.g. 1x ESP32 DevKit 30-pin"
                          required
                          value={row.rawText}
                          aria-invalid={Boolean(rowError)}
                          aria-describedby={
                            rowError ? `${baseId}-row-err-${row.clientKey}` : undefined
                          }
                          onChange={(e) => {
                            const val = e.target.value;
                            updateDraftRow(row.clientKey, { rawText: val });
                            if (rowError && val.trim().length > 0) {
                              setFormErrors((prev) => {
                                const nextRows = { ...(prev.rows ?? {}) };
                                delete nextRows[row.clientKey];
                                return { ...prev, rows: nextRows };
                              });
                            }
                          }}
                          onBlur={() => {
                            if (
                              touchedFields[row.clientKey] &&
                              row.rawText.trim().length === 0
                            ) {
                              setFormErrors((prev) => ({
                                ...prev,
                                rows: {
                                  ...(prev.rows ?? {}),
                                  [row.clientKey]: "Enter a component name or remove this row.",
                                },
                              }));
                            }
                            setTouchedFields((prev) => ({
                              ...prev,
                              [row.clientKey]: true,
                            }));
                          }}
                        />
                        <span className="edit-row-sub mono">
                          {rawChanged
                            ? "Will re-match catalog on save"
                            : row.matchedLabel
                              ? `Matched: ${row.matchedLabel}`
                              : "Unmatched (can resolve after saving)"}
                        </span>
                        {rowError ? (
                          <span id={`${baseId}-row-err-${row.clientKey}`} className="field-error">
                            {rowError}
                          </span>
                        ) : null}
                      </div>

                      <div className="edit-row-qty">
                        <label
                          className="sr-only"
                          htmlFor={`${baseId}-qty-${row.clientKey}`}
                        >
                          Quantity for row {idx + 1}
                        </label>
                        <input
                          id={`${baseId}-qty-${row.clientKey}`}
                          type="text"
                          inputMode="numeric"
                          pattern="[0-9]*"
                          className="text-input edit-qty-input mono"
                          value={String(row.qty)}
                          onChange={(e) => {
                            const digits = e.target.value.replace(/[^0-9]/g, "");
                            const parsed = digits ? Math.max(1, parseInt(digits, 10)) : 1;
                            updateDraftRow(row.clientKey, { qty: parsed });
                          }}
                        />
                      </div>

                      <button
                        type="button"
                        className="btn btn-sm btn-quiet edit-row-del"
                        aria-label={`Remove ${row.rawText.trim() || `row ${idx + 1}`}`}
                        onClick={() => removeDraftRow(row.clientKey)}
                      >
                        <Trash2 size={13} aria-hidden="true" />
                      </button>
                    </div>
                  );
                })}
              </div>

              <div className="edit-panel-actions">
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={mutating}
                >
                  {mutating ? "Saving & re-solving…" : "Save & re-solve"}
                </button>
                <button
                  type="button"
                  className="btn btn-quiet"
                  disabled={mutating}
                  onClick={cancelEditMode}
                >
                  Cancel
                </button>
              </div>
            </form>
          ) : (
            <div className="table-wrap">
              <table className="bench-table" aria-label="Bill of materials and local estimates">
                <caption className="sr-only">
                  Bill of materials with quantity, estimate, confidence and match status.
                </caption>
                <thead>
                  <tr>
                    <th scope="col" className="col-idx">
                      #
                    </th>
                    <th scope="col" className="col-item">
                      Component
                    </th>
                    <th scope="col" className="col-qty">
                      Qty
                    </th>
                    <th scope="col" className="col-price">
                      Est. price
                    </th>
                    <th scope="col" className="col-status">
                      Status
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item, index) => {
                    const band = listingBand(item);
                    const status = statusFor(item);
                    const confidence = itemConfidence(item);
                    const needsResolution =
                      !item.variant ||
                      (item.matchMethod === "ambiguous" && !item.userConfirmed);
                    const isPickerOpen = openPickerItemId === item.id;
                    const pickerId = `${baseId}-picker-${item.id}`;

                    return (
                      <tr
                        key={item.id}
                        className={needsResolution ? "row-needs-review" : undefined}
                      >
                        <td className="col-idx">{String(index + 1).padStart(2, "0")}</td>
                        <td className="col-item">
                          <span className="item-name">{item.rawText}</span>
                          <span className="item-variant">
                            {item.variant
                              ? `${item.variant.displayName} · ${item.variant.familyName}`
                              : item.matchMethod === "ambiguous"
                                ? "Multiple catalog parts match this description"
                                : "Not in local store catalog"}
                          </span>
                          <span className="row-note">
                            {!item.variant
                              ? item.matchMethod === "ambiguous"
                                ? "Pick an exact variant below so it can enter a local store plan."
                                : "Not carried by partnered Bengaluru stores yet — excluded from local plans (source online / ask on SP Road). Demand logged for retailers."
                              : band === null
                                ? "No local listing found. Consider an online source."
                                : item.note ||
                                  `${item.offers.length} listing${item.offers.length === 1 ? "" : "s"} · ${item.variant.unitLabel}`}
                          </span>

                          {item.substitutes && item.substitutes.length > 0 ? (
                            <div className="sub-hint-row">
                              <span className="sub-badge">
                                {item.substitutes.length} compatible alt
                                {item.substitutes.length === 1 ? "" : "s"}
                              </span>
                              <span className="sub-hint-text">
                                {item.substitutes[0].displayName} ({item.substitutes[0].relationType.replace(/_/g, " ")}
                                {item.substitutes[0].minPricePaisa !== null
                                  ? ` · from ${inrFromPaisa(item.substitutes[0].minPricePaisa)}`
                                  : ""}
                                )
                              </span>
                              <Link
                                href={`/b/${session.publicToken}/plans?subs=1`}
                                className="text-link"
                              >
                                Compare with subs
                              </Link>
                            </div>
                          ) : null}

                          {needsResolution ? (
                            <div className="resolve-wrap">
                              {tokenChecked && canEdit ? (
                                <button
                                  type="button"
                                  className="btn btn-sm btn-quiet resolve-trigger"
                                  aria-expanded={isPickerOpen}
                                  aria-controls={pickerId}
                                  disabled={mutating}
                                  onClick={() => openResolvePicker(item)}
                                >
                                  <Search size={12} aria-hidden="true" />
                                  {isPickerOpen
                                    ? "Hide matches"
                                    : item.matchMethod === "ambiguous"
                                      ? "Choose catalog match"
                                      : "Resolve part"}
                                </button>
                              ) : tokenChecked ? (
                                <span className="resolve-ro-hint mono">
                                  Needs creator browser to resolve
                                </span>
                              ) : null}

                              {isPickerOpen && canEdit ? (
                                <div
                                  id={pickerId}
                                  className="resolve-picker"
                                  onKeyDown={(e) => {
                                    if (e.key === "Escape") {
                                      setOpenPickerItemId(null);
                                    }
                                  }}
                                >
                                  <search>
                                    <div className="resolve-search-row">
                                      <label
                                        className="sr-only"
                                        htmlFor={`${pickerId}-input`}
                                      >
                                        Search catalog for {item.rawText}
                                      </label>
                                      <input
                                        id={`${pickerId}-input`}
                                        type="search"
                                        className="text-input resolve-search-input"
                                        placeholder="Search Bengaluru catalog (e.g. esp32, relay, dht22)"
                                        value={pickerQuery}
                                        autoCorrect="off"
                                        autoCapitalize="none"
                                        spellCheck={false}
                                        autoFocus
                                        onChange={(e) => setPickerQuery(e.target.value)}
                                      />
                                      <button
                                        type="button"
                                        className="btn btn-sm btn-quiet"
                                        aria-label="Close part picker"
                                        onClick={() => setOpenPickerItemId(null)}
                                      >
                                        <X size={13} aria-hidden="true" />
                                      </button>
                                    </div>
                                  </search>

                                  {pickerLoading ? (
                                    <p className="resolve-state mono">Searching catalog…</p>
                                  ) : pickerError ? (
                                    <p className="resolve-state resolve-state--err" role="alert">
                                      {pickerError}
                                    </p>
                                  ) : pickerQuery.trim().length === 0 ? (
                                    <p className="resolve-state">
                                      Type a part name, MPN, or keyword to search.
                                    </p>
                                  ) : pickerResults.length === 0 ? (
                                    <p className="resolve-state">
                                      No catalog parts matched &ldquo;{pickerQuery.trim()}&rdquo;.
                                      Try a shorter term.
                                    </p>
                                  ) : (
                                    <ul
                                      className="resolve-results"
                                      aria-label="Matching catalog parts"
                                    >
                                      {pickerResults.map((candidate) => (
                                        <li key={candidate.id}>
                                          <button
                                            type="button"
                                            className="resolve-option"
                                            disabled={mutating}
                                            onClick={() =>
                                              handleSelectCandidate(item.id, candidate)
                                            }
                                          >
                                            <span className="resolve-option-title">
                                              <strong>{candidate.displayName}</strong>
                                              <span className="resolve-option-family">
                                                {candidate.familyName} · {candidate.category}
                                              </span>
                                            </span>
                                            <span className="resolve-option-meta mono">
                                              {resolvingItemId === item.id
                                                ? "Saving…"
                                                : [
                                                    candidate.mpn,
                                                    candidate.package,
                                                    candidate.unitLabel,
                                                  ]
                                                    .filter(Boolean)
                                                    .join(" · ")}
                                            </span>
                                          </button>
                                        </li>
                                      ))}
                                    </ul>
                                  )}
                                </div>
                              ) : null}
                            </div>
                          ) : null}
                        </td>
                        <td className="col-qty">
                          <span className="qty-val">×{item.qty}</span>
                        </td>
                        <td className="col-price">
                          <span className="price-cell">
                            {band ? inrRange(band.low, band.high) : "unmatched"}
                            {confidence !== null ? (
                              <span className="conf">{pct(confidence)} match</span>
                            ) : null}
                          </span>
                        </td>
                        <td className="col-status">
                          <span
                            className={`status-chip ${status.kind === "ok" ? "status-chip--ok" : "status-chip--warn"}`}
                          >
                            {status.kind === "ok" ? (
                              <Check size={11} aria-hidden="true" />
                            ) : (
                              <AlertTriangle size={11} aria-hidden="true" />
                            )}
                            {status.label}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          <p className="table-footnote">
            {canEdit
              ? "Edits are saved to this session and immediately re-solve Fastest and Cheapest plans."
              : "Read-only session view. Price bands show the local listing range; confidence reflects match and observation freshness."}
          </p>
        </section>

        <aside className="summary" aria-labelledby="live-summary-heading">
          <div className="summary-head">
            <div className="summary-head-row">
              <h2 className="summary-title" id="live-summary-heading">
                Plan summary
              </h2>
              <span className="demo-tag">CHEAPEST</span>
            </div>
            <p className="summary-range">
              {inrRange(cheapestPlan.estimatedTotalPaisa, cheapestPlan.budgetUpperBoundPaisa)}
            </p>
            <p className="summary-range-label">Estimated basket · not a reservation</p>

            {budget ? (
              <div className="ruler" aria-label="Estimate against budget">
                <div className="ruler-track">
                  <div className="ruler-fill" style={{ width: `${budgetFill}%` }} />
                  <div
                    className="ruler-marker"
                    style={{ left: `${budgetFill}%` }}
                    aria-hidden="true"
                  />
                </div>
                <div className="ruler-labels">
                  <span>₹0</span>
                  <span>BUDGET {inrFromPaisa(budget)}</span>
                </div>
                <div className="ruler-caption">
                  <span>Budget headroom</span>
                  <strong
                    style={{
                      color: headroom !== null && headroom < 0 ? "var(--danger)" : undefined,
                    }}
                  >
                    {headroom !== null && headroom >= 0
                      ? inrFromPaisa(headroom)
                      : headroom !== null
                        ? `${inrFromPaisa(Math.abs(headroom))} over`
                        : "—"}
                  </strong>
                </div>
              </div>
            ) : null}
          </div>

          <div className="summary-stats">
            <div className="summary-stat">
              <span>
                <Store size={13} aria-hidden="true" /> Shops
              </span>
              <strong>
                {cheapestPlan.shopIds.length} stop{cheapestPlan.shopIds.length === 1 ? "" : "s"}
              </strong>
            </div>
            <div className="summary-stat">
              <span>
                <Footprints size={13} aria-hidden="true" /> Walking
              </span>
              <strong>{cheapestPlan.walkingMinutes} min</strong>
            </div>
            <div className="summary-stat">
              <span>
                <Check size={13} aria-hidden="true" /> Coverage
              </span>
              <strong>
                {cheapestPlan.coverageCount} / {cheapestPlan.totalItems}
              </strong>
            </div>
            <div className="summary-stat">
              <span>
                <Clock3 size={13} aria-hidden="true" /> Confidence
              </span>
              <strong>{pct(cheapestPlan.planConfidence)}</strong>
            </div>
          </div>

          {cheapestPlan.missingItems.length > 0 || cheapestPlan.warnings.length > 0 ? (
            <div className="summary-warning">
              <AlertTriangle size={13} aria-hidden="true" />
              <span>
                {[
                  cheapestPlan.missingItems.length > 0
                    ? `${cheapestPlan.missingItems.length} ${
                        cheapestPlan.missingItems.length === 1 ? "item" : "items"
                      } missing: ${cheapestPlan.missingItems.map((item) => item.rawText).join(", ")}.`
                    : null,
                  ...cheapestPlan.warnings.filter(
                    (w) => !w.includes("not available in this shop selection")
                  ),
                ]
                  .filter(Boolean)
                  .join(" ")}
              </span>
            </div>
          ) : null}

          {cheapestPlan.valueCuts.length > 0 ? (
            <div className="plan-subs-box" style={{ margin: "12px 0 0", borderRadius: 8 }}>
              <p className="eyebrow" style={{ marginBottom: 8 }}>
                Ways to fit budget ({cheapestPlan.valueCuts.length})
              </p>
              <ul className="plan-subs-list">
                {cheapestPlan.valueCuts.slice(0, 3).map((cut) => (
                  <li key={`${cut.type}-${cut.bomItemId}`} className="plan-sub-item">
                    <div className="plan-sub-head">
                      <strong className="plan-sub-name">{cut.title}</strong>
                      <span className="mono" style={{ fontSize: 11, color: "var(--accent)" }}>
                        -{inrFromPaisa(cut.savingsPaisa)}
                      </span>
                    </div>
                    <p className="plan-sub-note">{cut.tradeoff}</p>
                    {cut.type === "drop_optional" && canEdit && !isEditing && items.length > 1 ? (
                      <button
                        type="button"
                        className="btn btn-sm btn-quiet"
                        style={{ marginTop: 6 }}
                        disabled={mutating}
                        onClick={() => handleDropOptionalCut(cut.bomItemId, cut.title)}
                      >
                        {droppingCutId === cut.bomItemId ? "Removing…" : "Drop item"}
                      </button>
                    ) : cut.type === "substitute" ? (
                      <Link
                        href={`/b/${session.publicToken}/plans?subs=1`}
                        className="text-link"
                        style={{ display: "inline-block", marginTop: 4, fontSize: 12 }}
                      >
                        Compare with subs →
                      </Link>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <div className="summary-actions">
            <Link href={`/b/${session.publicToken}/plans`} className="btn btn-primary btn-block">
              Compare plans <ArrowRight size={14} aria-hidden="true" />
            </Link>
            <p className="summary-action-note">
              Weigh Fastest (minimum stops) vs Cheapest (lowest cost across up to 2 shops).
            </p>
          </div>
          <div className="summary-actions" style={{ borderTop: 0, paddingTop: 0 }}>
            <Link
              href={`/b/${session.publicToken}/run?plan=cheapest`}
              className="btn btn-quiet btn-block"
            >
              Open run sheet
            </Link>
            <Link
              href={`/b/${session.publicToken}/run?plan=cheapest&print=1`}
              className="btn btn-quiet btn-block"
              style={{ marginTop: 6 }}
            >
              <Printer size={14} aria-hidden="true" /> Print shopping PDF
            </Link>
            <p className="summary-action-note">
              Stop-by-stop shopping checklist grouped by shop, stall, expected price, and printable PDF.
            </p>
          </div>
          <p className="summary-provenance">
            CHEAPEST PLAN · ESTIMATE + UPPER BAND
            <br />
            BENGALURU · LIVE CATALOG
          </p>
        </aside>
      </div>
    </div>
  );
}

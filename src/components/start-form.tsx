"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowRight, ClipboardList, Lightbulb, RotateCcw } from "lucide-react";
import { starterChips, ideaStarterChips } from "@/lib/mock-data";

function deriveSessionTitle(
  mode: "paste" | "idea",
  ideaText: string,
  pasteText: string,
  activeChipId: string | null
): string {
  if (mode === "paste") {
    if (activeChipId) {
      const chip = starterChips.find((c) => c.id === activeChipId);
      if (chip) return `${chip.label} BOM`;
    }
    const lines = pasteText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) return "Parts List BOM";
    const firstPart = lines[0]
      .replace(/^\d+\s*[x×*]?\s*/i, "")
      .replace(/^[\d.]+\s*(m|metres?|meters?|pcs?)\s+/i, "")
      .trim()
      .slice(0, 42);
    if (!firstPart) return "Parts List BOM";
    return lines.length > 1 ? `${firstPart} + ${lines.length - 1} more` : firstPart;
  }

  if (mode === "idea" && activeChipId) {
    const ideaChip = ideaStarterChips.find((c) => c.id === activeChipId);
    if (ideaChip) return `${ideaChip.label} BOM`;
  }

  const words = ideaText
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean)
    .slice(0, 6)
    .map((word) =>
      word
        .replace(/^[^A-Za-z0-9]+/, "")
        .replace(/[^A-Za-z0-9]+$/, "")
    )
    .filter(Boolean);

  if (words.length === 0) return "Project BOM";

  const title = words
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ")
    .slice(0, 80);

  return title || "Project BOM";
}

export function StartForm() {
  const router = useRouter();
  const [mode, setMode] = useState<"paste" | "idea">("paste");
  const [pasteText, setPasteText] = useState("");
  const [ideaText, setIdeaText] = useState("");
  const [budgetInr, setBudgetInr] = useState("");
  const [activeChip, setActiveChip] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [signedIn, setSignedIn] = useState(false);

  useEffect(() => {
    async function checkAuth() {
      try {
        const res = await fetch("/api/auth/me", { cache: "no-store" });
        const data = await res.json().catch(() => null);
        setSignedIn(Boolean(res.ok && data?.user));
      } catch {
        setSignedIn(false);
      }
    }
    void checkAuth();
    window.addEventListener("engi-mart:auth-change", checkAuth);
    return () => window.removeEventListener("engi-mart:auth-change", checkAuth);
  }, []);

  function chooseStarter(chip: (typeof starterChips)[number]) {
    setMode("paste");
    setPasteText(chip.text);
    setActiveChip(chip.id);
    setError(null);
    setAnnouncement(`${chip.label} template loaded.`);
  }

  function chooseIdeaStarter(chip: (typeof ideaStarterChips)[number]) {
    setMode("idea");
    setIdeaText(chip.text);
    setActiveChip(chip.id);
    setError(null);
    setAnnouncement(`${chip.label} idea template loaded.`);
  }

  function clearForm() {
    setPasteText("");
    setIdeaText("");
    setActiveChip(null);
    setError(null);
    setAnnouncement("Input cleared.");
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    const trimmedPaste = pasteText.trim();
    const trimmedIdea = ideaText.trim();
    if (mode === "paste" && !trimmedPaste) {
      setError("Paste at least one component line or choose a starter template below.");
      return;
    }
    if (mode === "idea" && !trimmedIdea) {
      setError("Describe what you are building so AI can draft a parts list.");
      return;
    }

    const parsedBudget = budgetInr.trim() ? Number(budgetInr.trim()) : undefined;
    if (parsedBudget !== undefined && (!Number.isFinite(parsedBudget) || parsedBudget <= 0)) {
      setError("Budget must be a positive rupee amount, or leave it blank.");
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      const response = await fetch("/api/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: mode === "paste" ? "bom" : "idea",
          rawText: trimmedPaste,
          idea: trimmedIdea,
          title: deriveSessionTitle(mode, trimmedIdea, trimmedPaste, activeChip),
          ...(parsedBudget ? { budget: Math.round(parsedBudget) } : {}),
          maxStops: 2,
        }),
      });

      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(payload?.error || "Could not build the bench sheet. Try again.");
      }
      if (response.status !== 201 || !payload?.viewId || !payload?.editToken) {
        throw new Error("The server returned an incomplete plan. Try again.");
      }

      window.localStorage.setItem(`engi-mart:edit:${payload.viewId}`, payload.editToken);
      window.localStorage.setItem("engi-mart:active-bin", payload.viewId);
      if (payload.ai?.fallbackReason) {
        try {
          window.sessionStorage.setItem(
            `engi-mart:ai-notice:${payload.viewId}`,
            payload.ai.fallbackReason
          );
        } catch {
          // Ignore storage errors in restricted browsing modes
        }
      }
      router.push(`/b/${payload.viewId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not build the bench sheet. Try again.");
      setSubmitting(false);
    }
  }

  return (
    <form className="start-form" onSubmit={submit} aria-label="Start a purchase plan">
      <div className="tab-row" role="tablist" aria-label="Input mode">
        <button
          type="button"
          role="tab"
          id="tab-paste"
          aria-selected={mode === "paste"}
          aria-controls="panel-paste"
          className="tab"
          onClick={() => {
            setMode("paste");
            setError(null);
          }}
        >
          <ClipboardList size={15} aria-hidden="true" />
          Enter parts list
        </button>
        <button
          type="button"
          role="tab"
          id="tab-idea"
          aria-selected={mode === "idea"}
          aria-controls="panel-idea"
          className="tab"
          onClick={() => {
            setMode("idea");
            setError(null);
          }}
        >
          <Lightbulb size={15} aria-hidden="true" />
          Describe idea
        </button>
      </div>

      <div className="form-body">
        {mode === "paste" ? (
          <div role="tabpanel" id="panel-paste" aria-labelledby="tab-paste">
            <p className="form-hint" id="paste-hint">
              Enter or paste the components you need (one per line) to check Bengaluru store prices.
            </p>
            <textarea
              className="form-textarea"
              aria-labelledby="paste-hint"
              value={pasteText}
              onChange={(event) => {
                setPasteText(event.target.value);
                setActiveChip(null);
                if (error) setError(null);
              }}
              placeholder={
                "e.g. 1x ESP32 DevKit (30-pin)\n2x 220 Ohm resistors, 2m hookup wire..."
              }
              spellCheck={false}
            />
          </div>
        ) : (
          <div role="tabpanel" id="panel-idea" aria-labelledby="tab-idea">
            <p className="form-hint" id="idea-hint">
              Describe your project — AI generates an electronics BOM grounded against local Bengaluru stock.
            </p>
            <textarea
              className="form-textarea"
              aria-labelledby="idea-hint"
              value={ideaText}
              onChange={(event) => {
                setIdeaText(event.target.value);
                setActiveChip(null);
                if (error) setError(null);
              }}
              placeholder={
                "e.g. Balcony plant watering monitor using ESP32, soil sensor, mini pump..."
              }
            />
          </div>
        )}

        <div className="form-row">
          <div className="field">
            <label className="field-label" htmlFor="target-budget">
              Target budget (₹, optional)
            </label>
            <input
              id="target-budget"
              type="number"
              inputMode="numeric"
              min={1}
              step={1}
              className="text-input"
              value={budgetInr}
              onChange={(event) => setBudgetInr(event.target.value)}
              placeholder="e.g. 1500"
            />
          </div>
          <div style={{ flex: "1 1 220px" }}>
            <p className="form-fineprint" style={{ paddingBottom: 3 }}>
              {signedIn ? (
                <>
                  Saved automatically to{" "}
                  <Link href="/bins" className="text-link">
                    your BOMs
                  </Link>
                  .
                </>
              ) : (
                <>
                  <Link href="/login" className="text-link">
                    Sign in
                  </Link>{" "}
                  to save and manage BOMs across devices.
                </>
              )}
            </p>
          </div>
        </div>

        <div className="starter-row">
          <div className="starter-label">
            <span className="eyebrow">Quick templates</span>
            <span className="mono" style={{ fontSize: 11.5, color: "var(--ink-muted)" }}>
              {mode === "idea" ? "3 AI PROMPTS" : "3 STARTERS"}
            </span>
          </div>
          <div className="starter-chips">
            {mode === "idea"
              ? ideaStarterChips.map((chip) => (
                  <button
                    type="button"
                    key={chip.id}
                    className="chip"
                    data-active={activeChip === chip.id}
                    onClick={() => chooseIdeaStarter(chip)}
                    aria-pressed={activeChip === chip.id}
                    title={chip.detail}
                  >
                    {chip.label}
                    <small aria-hidden="true">↗</small>
                  </button>
                ))
              : starterChips.map((chip) => (
                  <button
                    type="button"
                    key={chip.id}
                    className="chip"
                    data-active={activeChip === chip.id}
                    onClick={() => chooseStarter(chip)}
                    aria-pressed={activeChip === chip.id}
                    title={chip.detail}
                  >
                    {chip.label}
                    <small aria-hidden="true">↗</small>
                  </button>
                ))}
          </div>
        </div>

        <div className="form-actions">
          <button type="submit" className="btn btn-primary" disabled={submitting}>
            {submitting
              ? "Building BOM plan…"
              : mode === "paste"
                ? "Build bench sheet"
                : "Draft BOM with AI"}
            <ArrowRight size={15} aria-hidden="true" />
          </button>
          {(pasteText || ideaText) ? (
            <button type="button" className="btn btn-quiet" onClick={clearForm} disabled={submitting}>
              <RotateCcw size={14} aria-hidden="true" />
              Clear
            </button>
          ) : null}
        </div>
        {error ? (
          <p
            role="alert"
            className="mono"
            style={{
              marginTop: 10,
              border: "1px solid var(--danger)",
              borderLeft: "3px solid var(--danger)",
              background: "var(--danger-surface)",
              color: "var(--danger)",
              padding: "8px 10px",
              fontSize: 11.5,
              lineHeight: 1.5,
            }}
          >
            {error}
          </p>
        ) : null}
        <p aria-live="polite" className="sr-only" style={{ position: "absolute", left: -9999 }}>
          {announcement}
        </p>
      </div>
    </form>
  );
}

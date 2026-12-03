"use client";

import Link from "next/link";
import { useEffect } from "react";
import { AlertTriangle, ArrowLeft, RotateCcw } from "lucide-react";

type WorkspaceErrorProps = {
  error: Error & { digest?: string };
  reset: () => void;
};

export default function WorkspaceError({ error, reset }: WorkspaceErrorProps) {
  useEffect(() => {
    console.error("Workspace route error:", error);
  }, [error]);

  return (
    <div className="container page">
      <div className="crumb-row">
        <Link href="/" className="crumb-back">
          <ArrowLeft size={12} aria-hidden="true" /> Start
        </Link>
        <span className="crumb-meta">Workspace error</span>
      </div>

      <section className="panel error-card" role="alert" aria-labelledby="workspace-error-title">
        <div className="error-card-head">
          <AlertTriangle size={18} aria-hidden="true" />
          <p className="eyebrow">Session unavailable</p>
        </div>
        <h1 className="section-title" id="workspace-error-title">
          Could not load this bench sheet.
        </h1>
        <p className="lede" style={{ marginTop: 8, fontSize: 14 }}>
          A database or network error interrupted loading this workspace. Your saved edit token
          in this browser has not been modified.
        </p>
        {error.digest ? (
          <p className="mono error-digest">Reference: {error.digest}</p>
        ) : null}
        <div className="error-card-actions">
          <button type="button" className="btn btn-primary" onClick={reset}>
            <RotateCcw size={14} aria-hidden="true" /> Retry
          </button>
          <Link href="/" className="btn btn-quiet">
            <ArrowLeft size={14} aria-hidden="true" /> Back to start
          </Link>
        </div>
      </section>
    </div>
  );
}

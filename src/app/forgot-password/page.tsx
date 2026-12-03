"use client";

import Link from "next/link";
import { useState } from "react";
import { AlertTriangle, ArrowLeft, Check, KeyRound } from "lucide-react";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ message: string; devResetUrl?: string } | null>(null);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError(null);

    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      });

      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data?.error || "Could not process password reset.");
      }

      setResult({
        message: data.message || "Reset link generated if the account exists.",
        devResetUrl: data.devResetUrl,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not process password reset.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="container page auth-page">
      <div className="crumb-row">
        <Link href="/login" className="crumb-back">
          <ArrowLeft size={12} aria-hidden="true" /> Sign in
        </Link>
        <span className="crumb-meta">Password recovery</span>
      </div>

      <section className="panel auth-card" aria-labelledby="forgot-heading">
        <p className="eyebrow">ACCOUNT RECOVERY</p>
        <h1 className="section-title" id="forgot-heading" style={{ marginTop: 6 }}>
          Reset your password
        </h1>
        <p className="lede" style={{ marginTop: 6, fontSize: 13.5 }}>
          Enter your account email to generate a 30-minute password reset link.
        </p>

        {error ? (
          <div className="action-error-banner" role="alert" style={{ marginTop: 14, marginBottom: 0 }}>
            <AlertTriangle size={15} aria-hidden="true" />
            <span>{error}</span>
          </div>
        ) : null}

        {result ? (
          <div className="auth-success-box" role="status">
            <p>
              <Check size={14} aria-hidden="true" style={{ display: "inline", marginRight: 6 }} />
              {result.message}
            </p>
            {result.devResetUrl ? (
              <div className="dev-reset-preview">
                <span className="eyebrow">Local dev reset link</span>
                <Link href={result.devResetUrl.replace(/^https?:\/\/[^/]+/, "")} className="text-link">
                  Open reset link &rarr;
                </Link>
              </div>
            ) : null}
          </div>
        ) : (
          <form className="auth-form" onSubmit={handleSubmit} aria-labelledby="forgot-heading">
            <div className="auth-field">
              <label className="field-label" htmlFor="forgot-email">
                Email <span aria-hidden="true">*</span>
              </label>
              <input
                id="forgot-email"
                name="email"
                type="email"
                autoComplete="username"
                spellCheck={false}
                required
                className="text-input"
                placeholder="student@rvce.edu.in"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>

            <button type="submit" className="btn btn-primary btn-block" disabled={submitting}>
              <KeyRound size={14} aria-hidden="true" />
              {submitting ? "Generating link…" : "Send reset link"}
            </button>
          </form>
        )}
      </section>
    </div>
  );
}

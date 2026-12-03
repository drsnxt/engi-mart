"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { AlertTriangle, ArrowLeft, Check, Eye, EyeOff, KeyRound } from "lucide-react";

function ResetPasswordInner() {
  const searchParams = useSearchParams();
  const initialToken = searchParams.get("token") ?? "";

  const [token, setToken] = useState(initialToken);
  const [newPassword, setNewPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [doneMessage, setDoneMessage] = useState<string | null>(null);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError(null);

    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: token.trim(), newPassword }),
      });

      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data?.error || "Could not reset password.");
      }

      setDoneMessage(data?.message || "Password updated.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not reset password.");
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
        <span className="crumb-meta">Choose new password</span>
      </div>

      <section className="panel auth-card" aria-labelledby="reset-heading">
        <p className="eyebrow">PASSWORD RESET</p>
        <h1 className="section-title" id="reset-heading" style={{ marginTop: 6 }}>
          Set a new password
        </h1>

        {error ? (
          <div className="action-error-banner" role="alert" style={{ marginTop: 14, marginBottom: 0 }}>
            <AlertTriangle size={15} aria-hidden="true" />
            <span>{error}</span>
          </div>
        ) : null}

        {doneMessage ? (
          <div className="auth-success-box" role="status">
            <p>
              <Check size={14} aria-hidden="true" style={{ display: "inline", marginRight: 6 }} />
              {doneMessage}
            </p>
            <div style={{ marginTop: 12 }}>
              <Link href="/login" className="btn btn-primary btn-sm">
                Sign in with new password
              </Link>
            </div>
          </div>
        ) : (
          <form className="auth-form" onSubmit={handleSubmit} aria-labelledby="reset-heading">
            {!initialToken ? (
              <div className="auth-field">
                <label className="field-label" htmlFor="reset-token">
                  Reset token <span aria-hidden="true">*</span>
                </label>
                <input
                  id="reset-token"
                  name="token"
                  type="text"
                  required
                  className="text-input mono"
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                />
              </div>
            ) : null}

            <div className="auth-field">
              <label className="field-label" htmlFor="reset-password">
                New password <span aria-hidden="true">*</span>
              </label>
              <div className="password-wrap">
                <input
                  id="reset-password"
                  name="new-password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  minLength={8}
                  required
                  aria-describedby="reset-pwd-hint"
                  className="text-input"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                />
                <button
                  type="button"
                  className="btn btn-sm btn-quiet password-toggle"
                  aria-pressed={showPassword}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  onClick={() => setShowPassword((v) => !v)}
                >
                  {showPassword ? <EyeOff size={14} aria-hidden="true" /> : <Eye size={14} aria-hidden="true" />}
                  <span>{showPassword ? "Hide" : "Show"}</span>
                </button>
              </div>
              <span id="reset-pwd-hint" className="field-help">
                At least 8 characters. All older sessions will be signed out.
              </span>
            </div>

            <button type="submit" className="btn btn-primary btn-block" disabled={submitting}>
              <KeyRound size={14} aria-hidden="true" />
              {submitting ? "Updating password…" : "Update password"}
            </button>
          </form>
        )}
      </section>
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<div className="container page auth-page"><p className="lede">Loading…</p></div>}>
      <ResetPasswordInner />
    </Suspense>
  );
}

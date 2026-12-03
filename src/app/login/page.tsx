"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { AlertTriangle, ArrowLeft, Eye, EyeOff, LogIn } from "lucide-react";
import { dispatchAuthChange } from "@/components/auth-nav";

function LoginFormInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = searchParams.get("next");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError(null);

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), password }),
      });

      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data?.error || "Could not sign in.");
      }

      dispatchAuthChange();
      const safeNext =
        nextPath && nextPath.startsWith("/") && !nextPath.startsWith("//")
          ? nextPath
          : data?.user?.role === "retailer"
            ? "/retailer"
            : "/bins";
      router.push(safeNext);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not sign in.");
      setSubmitting(false);
    }
  }

  return (
    <div className="container page auth-page">
      <div className="crumb-row">
        <Link href="/" className="crumb-back">
          <ArrowLeft size={12} aria-hidden="true" /> Start
        </Link>
        <span className="crumb-meta">Account sign in</span>
      </div>

      <section className="panel auth-card" aria-labelledby="login-heading">
        <p className="eyebrow">ENGI-MART ACCOUNT</p>
        <h1 className="section-title" id="login-heading" style={{ marginTop: 6 }}>
          Sign in to your account
        </h1>
        <p className="lede" style={{ marginTop: 6, fontSize: 13.5 }}>
          Access your saved BOMs across devices or manage your Bengaluru store inventory.
        </p>

        {error ? (
          <div className="action-error-banner" role="alert" style={{ marginTop: 14, marginBottom: 0 }}>
            <AlertTriangle size={15} aria-hidden="true" />
            <span>{error}</span>
          </div>
        ) : null}

        <form className="auth-form" onSubmit={handleSubmit} aria-labelledby="login-heading">
          <div className="auth-field">
            <label className="field-label" htmlFor="login-email">
              Email <span aria-hidden="true">*</span>
            </label>
            <input
              id="login-email"
              name="email"
              type="email"
              autoComplete="username"
              spellCheck={false}
              enterKeyHint="next"
              required
              className="text-input"
              placeholder="student@rvce.edu.in"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>

          <div className="auth-field">
            <div className="auth-label-row">
              <label className="field-label" htmlFor="login-password" style={{ marginBottom: 0 }}>
                Password <span aria-hidden="true">*</span>
              </label>
              <Link href="/forgot-password" className="text-link" style={{ fontSize: 11.5 }}>
                Forgot password?
              </Link>
            </div>
            <div className="password-wrap">
              <input
                id="login-password"
                name="password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                enterKeyHint="done"
                required
                className="text-input"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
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
          </div>

          <button type="submit" className="btn btn-primary btn-block" disabled={submitting}>
            <LogIn size={14} aria-hidden="true" />
            {submitting ? "Signing in…" : "Sign in"}
          </button>
        </form>

        <p className="auth-foot">
          New to ENGI-MART?{" "}
          <Link href="/register" className="text-link">
            Create a student or retailer account
          </Link>
        </p>
      </section>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="container page auth-page"><p className="lede">Loading…</p></div>}>
      <LoginFormInner />
    </Suspense>
  );
}

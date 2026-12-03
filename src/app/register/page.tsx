"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { AlertTriangle, ArrowLeft, Eye, EyeOff, UserPlus } from "lucide-react";
import { dispatchAuthChange } from "@/components/auth-nav";

export default function RegisterPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<"student" | "retailer">("student");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError(null);

    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          password,
          role,
        }),
      });

      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data?.error || "Could not create account.");
      }

      dispatchAuthChange();
      router.push(role === "retailer" ? "/retailer" : "/bins");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create account.");
      setSubmitting(false);
    }
  }

  return (
    <div className="container page auth-page">
      <div className="crumb-row">
        <Link href="/" className="crumb-back">
          <ArrowLeft size={12} aria-hidden="true" /> Start
        </Link>
        <span className="crumb-meta">Create account</span>
      </div>

      <section className="panel auth-card" aria-labelledby="register-heading">
        <p className="eyebrow">ENGI-MART ACCOUNT</p>
        <h1 className="section-title" id="register-heading" style={{ marginTop: 6 }}>
          Create an account
        </h1>
        <p className="lede" style={{ marginTop: 6, fontSize: 13.5 }}>
          Students can save BOMs across devices; Bengaluru electronics shopkeepers can claim and
          manage live catalog prices and stock.
        </p>

        {error ? (
          <div className="action-error-banner" role="alert" style={{ marginTop: 14, marginBottom: 0 }}>
            <AlertTriangle size={15} aria-hidden="true" />
            <span>{error}</span>
          </div>
        ) : null}

        <form className="auth-form" onSubmit={handleSubmit} aria-labelledby="register-heading">
          <div className="auth-field">
            <label className="field-label" htmlFor="reg-name">
              Full name <span aria-hidden="true">*</span>
            </label>
            <input
              id="reg-name"
              name="name"
              type="text"
              autoComplete="name"
              enterKeyHint="next"
              minLength={2}
              required
              className="text-input"
              placeholder="Aarav Sharma"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>

          <div className="auth-field">
            <label className="field-label" htmlFor="reg-email">
              Email <span aria-hidden="true">*</span>
            </label>
            <input
              id="reg-email"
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
            <label className="field-label" htmlFor="reg-password">
              Password <span aria-hidden="true">*</span>
            </label>
            <div className="password-wrap">
              <input
                id="reg-password"
                name="new-password"
                type={showPassword ? "text" : "password"}
                autoComplete="new-password"
                enterKeyHint="done"
                minLength={8}
                required
                aria-describedby="reg-pwd-hint"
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
            <span id="reg-pwd-hint" className="field-help">
              At least 8 characters.
            </span>
          </div>

          <fieldset className="role-fieldset">
            <legend className="field-label">Account type</legend>
            <div className="role-options">
              <label className={`role-option ${role === "student" ? "is-active" : ""}`}>
                <input
                  type="radio"
                  name="role"
                  value="student"
                  checked={role === "student"}
                  onChange={() => setRole("student")}
                />
                <span>
                  <strong>Student / Maker</strong>
                  <small>Save BOM bins & track trips</small>
                </span>
              </label>
              <label className={`role-option ${role === "retailer" ? "is-active" : ""}`}>
                <input
                  type="radio"
                  name="role"
                  value="retailer"
                  checked={role === "retailer"}
                  onChange={() => setRole("retailer")}
                />
                <span>
                  <strong>Retailer / Store owner</strong>
                  <small>Manage shop stock & prices</small>
                </span>
              </label>
            </div>
          </fieldset>

          <button type="submit" className="btn btn-primary btn-block" disabled={submitting}>
            <UserPlus size={14} aria-hidden="true" />
            {submitting ? "Creating account…" : "Create account"}
          </button>
        </form>

        <p className="auth-foot">
          Already registered?{" "}
          <Link href="/login" className="text-link">
            Sign in
          </Link>
        </p>
      </section>
    </div>
  );
}

"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import {
  Bookmark,
  ChevronDown,
  LogOut,
  Moon,
  Store,
  Sun,
  User,
} from "lucide-react";

export type HeaderAuthUser = {
  id: string;
  name: string;
  email: string;
  role: "student" | "retailer" | "admin";
};

export function dispatchAuthChange() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("engi-mart:auth-change"));
  }
}

type AuthNavProps = {
  user: HeaderAuthUser | null;
  loaded: boolean;
  onLoggedOut: () => void;
};

const ROLE_LABELS: Record<HeaderAuthUser["role"], string> = {
  student: "Student account",
  retailer: "Retailer account",
  admin: "Admin account",
};

export function AuthNav({ user, loaded, onLoggedOut }: AuthNavProps) {
  const router = useRouter();
  const menuId = useId();
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const [open, setOpen] = useState(false);
  const [theme, setTheme] = useState<"light" | "dark">("dark");

  useEffect(() => {
    if (typeof document !== "undefined") {
      setTheme(document.documentElement.dataset.theme === "light" ? "light" : "dark");
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    }
    function handlePointerDown(e: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    document.addEventListener("mousedown", handlePointerDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("mousedown", handlePointerDown);
    };
  }, [open]);

  function toggleTheme() {
    const root = document.documentElement;
    const next = root.dataset.theme === "dark" ? "light" : "dark";
    root.dataset.theme = next;
    root.style.colorScheme = next;
    root.style.backgroundColor = next === "dark" ? "#090d16" : "#f8fafc";
    setTheme(next);
    try {
      window.localStorage.setItem("engi-mart:theme", next);
    } catch {
      // Storage can be unavailable in restricted contexts.
    }
  }

  async function handleLogout() {
    setOpen(false);
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
    onLoggedOut();
    dispatchAuthChange();
    router.refresh();
  }

  if (!loaded) {
    return (
      <span className="auth-nav-slot mono" aria-hidden="true">
        ···
      </span>
    );
  }

  if (!user) {
    return (
      <div className="auth-nav">
        <Link href="/login" className="btn btn-sm btn-quiet auth-login-link">
          Sign in
        </Link>
      </div>
    );
  }

  const firstName = user.name.trim().split(/\s+/)[0] || user.email;
  const isDark = theme === "dark";

  return (
    <div ref={wrapRef} className="auth-dropdown-wrap">
      <button
        ref={triggerRef}
        type="button"
        className="auth-user-pill"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen((prev) => !prev)}
      >
        <User size={13} aria-hidden="true" />
        <span className="auth-user-name">{firstName}</span>
        <ChevronDown
          size={13}
          aria-hidden="true"
          className={`auth-chevron ${open ? "is-open" : ""}`}
        />
      </button>

      {open ? (
        <div id={menuId} className="auth-dropdown-menu" aria-label="Account menu">
          <div className="auth-dropdown-head">
            <strong className="auth-dropdown-fullname">{user.name}</strong>
            <span className="auth-dropdown-role">{ROLE_LABELS[user.role]}</span>
          </div>

          <div className="auth-dropdown-items">
            <Link
              href="/bins"
              className="auth-dropdown-item"
              onClick={() => setOpen(false)}
            >
              <Bookmark size={14} aria-hidden="true" />
              <span>Saved BOMs</span>
            </Link>

            {user.role === "retailer" ? (
              <Link
                href="/retailer"
                className="auth-dropdown-item"
                onClick={() => setOpen(false)}
              >
                <Store size={14} aria-hidden="true" />
                <span>Retailer portal</span>
              </Link>
            ) : null}

            <button
              type="button"
              className="auth-dropdown-item"
              onClick={toggleTheme}
            >
              {isDark ? <Sun size={14} aria-hidden="true" /> : <Moon size={14} aria-hidden="true" />}
              <span>{isDark ? "Switch to light mode" : "Switch to dark mode"}</span>
            </button>

            <div className="auth-dropdown-sep" role="separator" />

            <button
              type="button"
              className="auth-dropdown-item auth-dropdown-logout"
              onClick={handleLogout}
            >
              <LogOut size={14} aria-hidden="true" />
              <span>Sign out</span>
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

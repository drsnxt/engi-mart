"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Menu, X } from "lucide-react";
import { ThemeToggle } from "./theme-toggle";
import { AuthNav, type HeaderAuthUser } from "./auth-nav";

const BASE_NAV_LINKS = [
  { href: "/", label: "Start" },
  { href: "/catalog", label: "Catalog" },
  { href: "/stores", label: "Stores" },
  { href: "/bins", label: "Bins" },
];

export function Wordmark() {
  return (
    <Link href="/" className="wordmark" aria-label="ENGI-MART home">
      <span>
        <span className="wordmark-text">ENGI-MART</span>
        <span className="wordmark-sub">BENGALURU · HARDWARE</span>
      </span>
    </Link>
  );
}

export function SiteHeader() {
  const pathname = usePathname();
  const menuId = useId();
  const navRef = useRef<HTMLElement | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [user, setUser] = useState<HeaderAuthUser | null>(null);
  const [authLoaded, setAuthLoaded] = useState(false);

  const loadUser = useCallback(async () => {
    try {
      const res = await fetch("/api/auth/me", { cache: "no-store" });
      if (!res.ok) {
        setUser(null);
        return;
      }
      const data = await res.json().catch(() => null);
      setUser(data?.user ?? null);
    } catch {
      setUser(null);
    } finally {
      setAuthLoaded(true);
    }
  }, []);

  useEffect(() => {
    void loadUser();
    const handler = () => {
      void loadUser();
    };
    window.addEventListener("engi-mart:auth-change", handler);
    return () => window.removeEventListener("engi-mart:auth-change", handler);
  }, [loadUser]);

  // Close mobile menu on Escape or outside click
  useEffect(() => {
    if (!menuOpen) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setMenuOpen(false);
    }
    function handlePointerDown(e: MouseEvent) {
      if (navRef.current && !navRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    document.addEventListener("mousedown", handlePointerDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("mousedown", handlePointerDown);
    };
  }, [menuOpen]);

  const navLinks =
    user?.role === "retailer"
      ? [...BASE_NAV_LINKS, { href: "/retailer", label: "Retailer" }]
      : BASE_NAV_LINKS;

  return (
    <header className="site-header">
      <div className="container header-inner">
        <Wordmark />

        <nav ref={navRef} className="header-nav-wrap" aria-label="Primary">
          <button
            type="button"
            className="btn btn-sm btn-quiet header-menu-btn"
            aria-expanded={menuOpen}
            aria-controls={menuId}
            onClick={() => setMenuOpen((prev) => !prev)}
          >
            {menuOpen ? <X size={14} aria-hidden="true" /> : <Menu size={14} aria-hidden="true" />}
            <span>Menu</span>
          </button>

          <ul id={menuId} className={`header-nav ${menuOpen ? "is-open" : ""}`}>
            {navLinks.map((item) => {
              const active =
                item.href === "/" ? pathname === "/" : pathname?.startsWith(item.href);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    onClick={() => setMenuOpen(false)}
                  >
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>

        <div className="header-controls">
          <AuthNav user={user} loaded={authLoaded} onLoggedOut={() => setUser(null)} />
          {!user ? <ThemeToggle /> : null}
        </div>
      </div>
    </header>
  );
}

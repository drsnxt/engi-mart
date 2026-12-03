import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, CheckCircle2, MapPin, Store } from "lucide-react";
import { StartForm } from "@/components/start-form";

const CORRIDOR_SUMMARY = [
  { name: "SP Road Central", note: "Wholesale & IC clusters" },
  { name: "South-West", note: "RVCE · RR Nagar" },
  { name: "South & EC", note: "Jayanagar · BTM" },
  { name: "North", note: "IISc · Mathikere" },
  { name: "East", note: "Indiranagar · Whitefield" },
] as const;

export const metadata: Metadata = {
  title: "Bengaluru electronics, optimized",
  description:
    "Paste a Bill of Materials (BOM) or describe a project. Compare Bengaluru shop plans and print a structured shopping checklist.",
};

export default function StartPage() {
  return (
    <div className="container start-main">
      <div className="start-grid">
        <section className="start-primary" aria-labelledby="start-heading">
          <div className="start-intro">
            <p className="eyebrow">Bengaluru Electronics Corridors</p>
            <h1 className="start-compact-title" id="start-heading">
              Turn your parts list into a local Bengaluru shopping plan.
            </h1>
            <p className="lede start-compact-lede">
              Paste your <strong>Bill of Materials (BOM)</strong> — the list of components for your
              project — or describe an idea for AI to generate one.
            </p>
          </div>

          <StartForm />
        </section>

        <aside className="side-stack" aria-label="How ENGI-MART works">
          <div className="route-card" aria-label="Bengaluru corridor directory">
            <div className="route-card-head">
              <span>BENGALURU STORE NETWORK</span>
              <span>29 SHOPS · 5 CORRIDORS</span>
            </div>
            <div style={{ padding: "12px 14px" }}>
              <ul
                style={{
                  listStyle: "none",
                  margin: 0,
                  padding: 0,
                  display: "grid",
                  gap: 8,
                }}
              >
                {CORRIDOR_SUMMARY.map((c) => (
                  <li
                    key={c.name}
                    style={{
                      display: "flex",
                      alignItems: "baseline",
                      justifyContent: "space-between",
                      gap: 10,
                      fontSize: 13,
                    }}
                  >
                    <strong style={{ fontWeight: 550 }}>{c.name}</strong>
                    <span
                      className="mono"
                      style={{ fontSize: 11.5, color: "var(--ink-muted)" }}
                    >
                      {c.note}
                    </span>
                  </li>
                ))}
              </ul>
              <div
                style={{
                  display: "flex",
                  gap: 12,
                  marginTop: 12,
                  paddingTop: 10,
                  borderTop: "1px solid var(--hairline)",
                }}
              >
                <Link
                  href="/stores"
                  className="btn btn-quiet"
                  style={{ fontSize: 12, minHeight: 30, padding: "0 10px" }}
                >
                  Open store map <ArrowRight size={12} aria-hidden="true" />
                </Link>
                <Link
                  href="/catalog"
                  className="btn btn-quiet"
                  style={{ fontSize: 12, minHeight: 30, padding: "0 10px" }}
                >
                  Browse 45 parts
                </Link>
              </div>
            </div>
          </div>

          <div className="brief-block">
            <h2>From parts list to shop counter</h2>
            <ol className="brief-steps">
              <li>
                <span className="step-num">01</span>
                <div>
                  <p className="step-title">Build your BOM (parts list)</p>
                  <p className="step-copy">
                    Paste lines, load a starter template, or describe your build for AI. We check
                    voltage and logic compatibility automatically.
                  </p>
                </div>
              </li>
              <li>
                <span className="step-num">02</span>
                <div>
                  <p className="step-title">Compare plans</p>
                  <p className="step-copy">
                    Weigh <strong>Fastest</strong> (fewest shop stops) against{" "}
                    <strong>Cheapest</strong> (lowest total across up to 2 shops).
                  </p>
                </div>
              </li>
              <li>
                <span className="step-num">03</span>
                <div>
                  <p className="step-title">Walk or print your Run sheet</p>
                  <p className="step-copy">
                    Get a stop-by-stop shopping checklist grouped by shop, address, phone number,
                    expected price, and printable PDF.
                  </p>
                </div>
              </li>
            </ol>
          </div>

          <div className="start-meta-card" aria-label="Catalog coverage">
            <span>
              <Store size={13} aria-hidden="true" /> 29 stores across 5 Bengaluru corridors
            </span>
            <span>
              <MapPin size={13} aria-hidden="true" /> Regional store &amp; stop route maps
            </span>
            <span>
              <CheckCircle2 size={13} aria-hidden="true" /> Compatibility &amp; live local pricing
            </span>
          </div>
        </aside>
      </div>
    </div>
  );
}

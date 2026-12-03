import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";

export const metadata: Metadata = {
  title: "Legal",
  description: "Legal notes, safety warnings, privacy and corrections for ENGI-MART.",
};

export default function LegalPage() {
  return (
    <div className="container read-page">
      <Link href="/" className="crumb-back">
        <ArrowLeft size={12} aria-hidden="true" /> Start
      </Link>
      <p className="eyebrow" style={{ marginTop: 18 }}>
        Legal / plain language
      </p>
      <h1 className="page-title">Estimates, safety, corrections.</h1>
      <p className="lede">
        ENGI-MART is an independent student project and local planning aid — not a shop,
        marketplace, broker, or authority on component authenticity.
      </p>
      <p className="read-meta">BENGALURU ELECTRONICS CORRIDORS</p>

      <div className="read-note">
        Listings combine seeded Bengaluru shop baselines, shopkeeper updates, and student feedback.
        Prices are planning estimates, not binding quotes or stock reservations.
      </div>

      <section className="read-section">
        <h2>No affiliation</h2>
        <p>
          ENGI-MART is not affiliated with any university administration, local merchants,
          component manufacturers, or online marketplaces.
        </p>
      </section>

      <section className="read-section">
        <h2>Prices are estimates</h2>
        <p>
          Price bands and totals are derived from audited baselines, retailer portal updates,
          and student observations. They are not quotations, reservations or guarantees of
          stock. Shops may charge more, less, or run out of an item. Confirm the part,
          specification and price before paying.
        </p>
      </section>

      <section className="read-section">
        <h2>Electrical safety</h2>
        <p>
          Electronics work can be dangerous. Mains AC (230 V), lithium-ion packs, high-current
          supplies, soldering irons and moving pumps can cause injury, fire or damage. Use
          isolation, fusing and appropriate enclosures. If you are unsure, ask a lab instructor
          or qualified engineer. This site does not provide electrical certification.
        </p>
        <p>
          Compatibility warnings are rule-based planning hints, not a safety review of your
          circuit. You remain responsible for wiring, isolation and testing.
        </p>
      </section>

      <section className="read-section">
        <h2>Clones and authenticity</h2>
        <p>
          Local electronics shops stock original, licensed and clone parts. ENGI-MART does not certify
          authenticity. Check markings, ratings, pinouts and manufacturer documentation.
          “Pin-compatible” does not mean “identical” in every respect.
        </p>
      </section>

      <section className="read-section">
        <h2>Privacy &amp; accounts</h2>
        <p>
          ENGI-MART stores only the account details (name, email, hashed password, role),
          saved BOM bins, retailer store listings, and post-trip price feedback needed to run
          the planner. Edit tokens and run-sheet check states are also kept locally in your
          browser&apos;s <span className="mono">localStorage</span>.
        </p>
        <p>
          Shared <span className="mono">/b/&lt;viewId&gt;</span> links are publicly readable so
          teammates can view a plan. Do not put personal, sensitive or exam-related
          information inside a BOM title or item note.
        </p>
      </section>

      <section className="read-section">
        <h2>Corrections and removal</h2>
        <p>
          Store owners can claim and update their own shop profile, coordinates, stock
          status, and prices directly through the{" "}
          <Link href="/retailer" className="text-link">
            Retailer portal
          </Link>
          . If a listing or store entry is inaccurate and needs manual removal, contact the
          pilot maintainers via the repository.
        </p>
      </section>

      <section className="read-section">
        <h2>Licences</h2>
        <ul>
          <li>IBM Plex Sans and IBM Plex Mono — SIL Open Font License.</li>
          <li>Lucide icons — ISC License.</li>
          <li>Leaflet &amp; OpenStreetMap map tiles — BSD-2-Clause / ODbL contributors.</li>
          <li>Component datasheets and trademarks belong to their respective owners.</li>
        </ul>
      </section>

      <p className="read-meta" style={{ marginTop: 24 }}>
        READ THE <Link href="/method" className="text-link">METHOD</Link> FOR HOW ESTIMATES ARE BUILT.
      </p>
    </div>
  );
}

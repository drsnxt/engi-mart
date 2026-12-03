import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";

export const metadata: Metadata = {
  title: "Method",
  description: "How ENGI-MART estimates prices, confidence, walking time and plan trade-offs.",
};

export default function MethodPage() {
  return (
    <div className="container read-page">
      <Link href="/" className="crumb-back">
        <ArrowLeft size={12} aria-hidden="true" /> Start
      </Link>
      <p className="eyebrow" style={{ marginTop: 18 }}>
        Method / version 0.2
      </p>
      <h1 className="page-title">How the numbers work.</h1>
      <p className="lede">
        ENGI-MART is a local component planner, not a marketplace. This page explains the
        price bands, confidence numbers, store maps, and plan trade-offs behind each bench sheet.
      </p>
      <p className="read-meta">BENGALURU ELECTRONICS CORRIDORS</p>

      <div className="read-note">
        Listings combine audited local store baselines, shopkeeper updates from the retailer
        portal, and student post-trip feedback. Confirm final availability and counter price
        before paying.
      </div>

      <section className="read-section">
        <h2>Estimates, not offers</h2>
        <p>
          A price band is a range built from price observations, not a reservation. Bands use
          the interquartile range when there are enough observations; with fewer reports the
          band is the observed minimum–maximum, widened when confidence is low.
        </p>
        <p>
          We do not display fake precision. A band is honest about uncertainty; a single
          rupee value with no provenance is not.
        </p>
      </section>

      <section className="read-section">
        <h2>Confidence</h2>
        <p>
          Confidence combines three plain inputs: how recent the observations are, how
          reliable the source is (audits and shop portal updates rank higher than older
          notes), and how many independent reports exist. If the newest observation is more
          than 45 days old, the estimate is flagged stale and capped.
        </p>
        <p>
          Confidence is a communication tool, not a guarantee that a shop will honour a
          price. Stock and quotes can change before you arrive.
        </p>
      </section>

      <section className="read-section">
        <h2>Matching and compatibility</h2>
        <p>
          Parts are matched to a canonical component family first, then to a variant. Exact
          aliases and part numbers win; fuzzy catalog search and an inline disambiguation picker
          cover the rest. Ambiguous input stays visible until you confirm the right part.
        </p>
        <p>
          Compatibility checks are deterministic rules over voltage, logic level, interface
          and package, with 1-click BOM fixes (such as adding a logic level shifter). When AI
          idea parsing is enabled, it proposes candidate slugs that are still grounded through
          the catalog matcher and never invents prices or overrides electrical rules.
        </p>
      </section>

      <section className="read-section">
        <h2>Fastest vs Cheapest &amp; maps</h2>
        <p>
          Fastest favours one shop and short walking. Cheapest allows up to two shops and
          chooses the lowest estimated total that still covers the list. Each item independently
          uses the cheapest available offer inside the chosen shop set, with optional
          compatible substitutes when enabled.
        </p>
        <p>
          Store coordinates are plotted on interactive OpenStreetMap maps (via Leaflet) with
          Google Maps deep links alongside building, floor, and stall cues. Walking minutes
          between buildings and floors remain heuristic estimates — confirm the stall before
          travel.
        </p>
      </section>

      <section className="read-section" aria-labelledby="pilot-limitations">
        <h2 id="pilot-limitations">Pilot scope &amp; limitations</h2>
        <ul>
          <li>
            <strong>No reservations or checkout:</strong> ENGI-MART prepares a shopping plan and
            run sheet; it does not hold inventory, book orders, or process payments.
          </li>
          <li>
            <strong>Accounts, saved BOMs &amp; retailer updates:</strong> students can sign in to
            save BOMs across devices, while verified Bengaluru shopkeepers can update prices
            and stock via the retailer portal. Shared <span className="mono">/b/&lt;viewId&gt;</span>{" "}
            links remain publicly readable, with edits restricted to the owner account or the
            creator browser&apos;s <span className="mono">X-Edit-Token</span>.
          </li>
          <li>
            <strong>Device-persisted run sheet:</strong> checked items on{" "}
            <span className="mono">/b/&lt;viewId&gt;/run</span> are saved in browser{" "}
            <span className="mono">localStorage</span> and formatted for printing, though
            unvisited routes still require connectivity.
          </li>
        </ul>
      </section>

      <p className="read-meta" style={{ marginTop: 24 }}>
        QUESTIONS · see{" "}
        <Link href="/legal" className="text-link">
          Legal
        </Link>{" "}
        or browse{" "}
        <Link href="/catalog" className="text-link">
          Catalog
        </Link>
        .
      </p>
    </div>
  );
}

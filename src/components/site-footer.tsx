import Link from "next/link";
import { Wordmark } from "./site-header";

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="container footer-inner">
        <div>
          <div className="footer-brand">
            <Wordmark />
          </div>
          <p className="footer-note" style={{ marginTop: 9 }}>
            Bengaluru electronics discovery, BOM optimization, and local store routing.
            Confirm availability and final counter price before paying.
          </p>
        </div>
        <nav className="footer-links" aria-label="Footer">
          <Link href="/">Start</Link>
          <Link href="/catalog">Catalog</Link>
          <Link href="/stores">Stores</Link>
          <Link href="/bins">Saved BOMs</Link>
          <Link href="/retailer">Retailer portal</Link>
          <Link href="/method">Method</Link>
          <Link href="/legal">Legal</Link>
        </nav>
      </div>
    </footer>
  );
}

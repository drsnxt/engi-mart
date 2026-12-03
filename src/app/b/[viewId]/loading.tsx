export default function WorkspaceLoading() {
  return (
    <div className="container page" aria-busy="true">
      <div className="crumb-row">
        <span className="skeleton skeleton-line" style={{ width: 72, height: 14 }} />
        <span className="skeleton skeleton-line" style={{ width: 210, height: 14 }} />
      </div>

      <div className="workspace-titlebar">
        <div style={{ flex: "1 1 280px" }}>
          <span className="skeleton skeleton-line" style={{ width: 140, height: 12 }} />
          <span
            className="skeleton skeleton-line"
            style={{ width: "min(360px, 85%)", height: 32, marginTop: 8 }}
          />
          <span
            className="skeleton skeleton-line"
            style={{ width: "min(290px, 75%)", height: 16, marginTop: 10 }}
          />
        </div>
        <div className="title-actions">
          <span className="skeleton skeleton-line" style={{ width: 96, height: 36 }} />
          <span className="skeleton skeleton-line" style={{ width: 132, height: 40 }} />
        </div>
      </div>

      <div className="demo-banner demo-strip" style={{ minHeight: 38 }}>
        <progress aria-label="Loading bench sheet" className="skeleton-progress" />
        <span className="mono" style={{ fontSize: 11, color: "var(--ink-muted)" }}>
          Loading BOM session and Bengaluru catalog estimates…
        </span>
      </div>

      <div className="workspace">
        <section className="bench" aria-label="Loading bill of materials">
          <div className="bench-head">
            <span className="skeleton skeleton-line" style={{ width: 130, height: 18 }} />
            <span className="skeleton skeleton-line" style={{ width: 110, height: 14 }} />
          </div>
          <div className="panel" style={{ padding: "8px 12px" }}>
            {Array.from({ length: 6 }).map((_, index) => (
              <div key={index} className="skeleton-row">
                <span className="skeleton skeleton-line" style={{ width: 22, height: 14 }} />
                <div style={{ flex: 1, display: "grid", gap: 6 }}>
                  <span
                    className="skeleton skeleton-line"
                    style={{ width: index % 2 === 0 ? "58%" : "44%", height: 14 }}
                  />
                  <span className="skeleton skeleton-line" style={{ width: "36%", height: 11 }} />
                </div>
                <span className="skeleton skeleton-line" style={{ width: 42, height: 14 }} />
                <span className="skeleton skeleton-line" style={{ width: 74, height: 14 }} />
              </div>
            ))}
          </div>
        </section>

        <aside className="summary" aria-label="Loading plan summary">
          <div className="summary-head">
            <span className="skeleton skeleton-line" style={{ width: 96, height: 12 }} />
            <span
              className="skeleton skeleton-line"
              style={{ width: 160, height: 30, marginTop: 12 }}
            />
            <span
              className="skeleton skeleton-line"
              style={{ width: "100%", height: 8, marginTop: 16 }}
            />
          </div>
          <div className="summary-stats" style={{ padding: "10px 15px" }}>
            {Array.from({ length: 4 }).map((_, index) => (
              <div key={index} className="summary-stat">
                <span className="skeleton skeleton-line" style={{ width: 78, height: 12 }} />
                <span className="skeleton skeleton-line" style={{ width: 54, height: 12 }} />
              </div>
            ))}
          </div>
          <div className="summary-actions">
            <span className="skeleton skeleton-line" style={{ width: "100%", height: 42 }} />
          </div>
        </aside>
      </div>
    </div>
  );
}

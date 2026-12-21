"use client";

/**
 * Per-interface shimmer: mimics the fetched-data region of each screen
 * (KPI grid, list rows, plan cards, form fields) while static chrome,
 * titles, buttons and text render immediately. No loading text.
 */
export function PlatformShimmer({
  variant = "rows",
  rows = 4,
}: {
  variant?: "kpis" | "rows" | "cards" | "form" | "detail";
  rows?: number;
}) {
  if (variant === "kpis") {
    return (
      <div className="wdp-shimmer" aria-hidden="true">
        <div className="wdp-kpis">
          {[0, 1, 2, 3].map((i) => (
            <div className="wdp-kpi" key={i}>
              <span className="wdp-sh wdp-sh-label" />
              <strong className="wdp-sh wdp-sh-value" />
              <small className="wdp-sh wdp-sh-label" />
            </div>
          ))}
        </div>
        <div className="wdp-grid2">
          {[0, 1].map((col) => (
            <div key={col}>
              {[0, 1, 2].map((i) => (
                <div className="wdp-row" key={i}>
                  <div className="wdp-row-main">
                    <span className="wdp-sh wdp-sh-line" />
                    <span className="wdp-sh wdp-sh-line wdp-sh-short" />
                  </div>
                  <span className="wdp-sh wdp-sh-pill" />
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    );
  }
  if (variant === "cards") {
    return (
      <div className="wdp-shimmer wdp-plan-grid" aria-hidden="true">
        {[0, 1, 2, 3].map((i) => (
          <div className="wdp-plan" key={i}>
            <span className="wdp-sh wdp-sh-line" />
            <span className="wdp-sh wdp-sh-value" />
            <span className="wdp-sh wdp-sh-line" />
            <span className="wdp-sh wdp-sh-line wdp-sh-short" />
            <span className="wdp-sh wdp-sh-pill" />
          </div>
        ))}
      </div>
    );
  }
  if (variant === "form") {
    return (
      <div className="wdp-shimmer wdp-form" aria-hidden="true">
        {[0, 1, 2].map((i) => (
          <span className="wdp-sh wdp-sh-field" key={i} />
        ))}
        <span className="wdp-sh wdp-sh-pill" />
      </div>
    );
  }
  if (variant === "detail") {
    return (
      <div className="wdp-shimmer" aria-hidden="true">
        <div className="wdp-facts">
          {[0, 1, 2, 3].map((i) => (
            <div className="wdp-fact" key={i}>
              <span className="wdp-sh wdp-sh-label" />
              <span className="wdp-sh wdp-sh-line" />
            </div>
          ))}
        </div>
        {Array.from({ length: rows }).map((_, i) => (
          <div className="wdp-row" key={i}>
            <div className="wdp-row-main">
              <span className="wdp-sh wdp-sh-line" />
              <span className="wdp-sh wdp-sh-line wdp-sh-short" />
            </div>
          </div>
        ))}
      </div>
    );
  }
  return (
    <div className="wdp-shimmer" aria-hidden="true">
      {Array.from({ length: rows }).map((_, i) => (
        <div className="wdp-row" key={i}>
          <span className="wdp-sh wdp-sh-avatar" />
          <div className="wdp-row-main">
            <span className="wdp-sh wdp-sh-line" />
            <span className="wdp-sh wdp-sh-line wdp-sh-short" />
          </div>
          <span className="wdp-sh wdp-sh-pill" />
        </div>
      ))}
    </div>
  );
}

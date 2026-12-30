"use client";

import { useLocale } from "./locale-provider";
import { SkeletonLoader } from "./skeleton-loader";

/** Visible while a files route is changing, before the folder listing paints. */
export function FilesRouteLoading() {
  const { label } = useLocale();
  return (
    <section
      className="wd-file-browser flex min-h-0 flex-1 flex-col w-full max-w-full"
      aria-busy="true"
      aria-live="polite"
    >
      <div className="flex items-center gap-3 border-b border-[color:var(--imkan-color-border)] px-4 py-3 sm:px-5 md:px-6">
        <span className="imkan-skeleton h-4 w-40" />
        <span className="sr-only" role="status">{label("common.loading")}</span>
        <span className="text-[12px] text-[color:var(--imkan-color-muted)]">{label("common.loading")}</span>
      </div>
      <div className="min-h-0 flex-1 bg-white p-3">
        <SkeletonLoader rows={8} columns={6} />
      </div>
    </section>
  );
}

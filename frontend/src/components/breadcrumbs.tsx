"use client";

import Link from "next/link";
import { useLocale } from "./locale-provider";

export type BreadcrumbSegment = {
  /** Display name (never a raw id). */
  name: string;
  href?: string;
};

/**
 * Modern hierarchical breadcrumb: root → … → current folder, joined by a
 * slanted "/" separator (Zoho-style), instead of the old "." divider.
 *
 * Mobile: the trail never wraps or overlaps — middle segments collapse
 * behind an ellipsis and the current folder truncates, so root + current
 * always stay readable at phone widths.
 */
export function Breadcrumbs({
  folderId,
  folderName,
  segments,
}: {
  folderId?: string;
  folderName?: string;
  /** Ancestor chain (excluding root), when the caller knows it. */
  segments?: BreadcrumbSegment[];
}) {
  const { label } = useLocale();
  const trail: BreadcrumbSegment[] =
    segments && segments.length > 0
      ? segments
      : folderId
        ? [{ name: folderName ?? "…" }]
        : [];
  const hasMiddle = trail.length > 1;

  return (
    <nav className="wd-file-path mb-3 min-w-0 px-4 text-[length:var(--imkan-font-size-secondary)] sm:px-5 md:px-6" aria-label={label("files.breadcrumb.root")}>
      <ol className="flex min-w-0 flex-nowrap items-center gap-1.5">
        <li className="shrink-0">
          <Link href="/files" className="rounded-sm text-[color:var(--imkan-color-muted)] transition-colors hover:text-[color:var(--imkan-color-foreground)] hover:underline">
            {label("files.breadcrumb.root")}
          </Link>
        </li>
        {hasMiddle ? (
          <li className="flex shrink-0 items-center gap-1.5 sm:hidden" aria-hidden="true">
            <span className="text-[color:var(--imkan-color-muted)] opacity-50">/</span>
            <span className="text-[color:var(--imkan-color-muted)]">…</span>
          </li>
        ) : null}
        {trail.map((segment, index) => {
          const isCurrent = index === trail.length - 1;
          const isMiddle = !isCurrent;
          return (
            <li
              key={`${segment.name}-${index}`}
              className={`${isMiddle ? "hidden sm:flex" : "flex"} min-w-0 items-center gap-1.5 ${isCurrent ? "flex-1" : "shrink"}`}
            >
              <span className="shrink-0 text-[color:var(--imkan-color-muted)] opacity-50" aria-hidden="true">
                /
              </span>
              {segment.href && !isCurrent ? (
                <Link
                  href={segment.href}
                  title={segment.name}
                  className="block max-w-[12rem] truncate rounded-sm text-[color:var(--imkan-color-muted)] transition-colors hover:text-[color:var(--imkan-color-foreground)] hover:underline"
                >
                  {segment.name}
                </Link>
              ) : (
                <span
                  className={`block min-w-0 truncate ${isCurrent ? "font-medium text-[color:var(--imkan-color-foreground)]" : "max-w-[12rem] text-[color:var(--imkan-color-muted)]"}`}
                  title={segment.name}
                  aria-current={isCurrent ? "page" : undefined}
                >
                  {segment.name}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

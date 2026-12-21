"use client";

import { useEffect, useState } from "react";
import { useLocale } from "@/components/locale-provider";
import { listPlatformAudit, type PlatformAuditRow } from "@/lib/api/platform";
import type { MessageKey } from "@/i18n";

export default function PlatformAuditPage() {
  const { label, locale } = useLocale();
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<PlatformAuditRow[] | null>(null);
  const [total, setTotal] = useState(0);
  const [scope, setScope] = useState<"all" | "own">("all");
  const [failed, setFailed] = useState(false);
  const pageSize = 25;

  useEffect(() => {
    let cancelled = false;
    listPlatformAudit({ page, pageSize })
      .then((value) => {
        if (cancelled) return;
        setItems(value.items);
        setTotal(value.total);
        setScope(value.scope);
        setFailed(false);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [page]);

  const num = (value: number) =>
    new Intl.NumberFormat(locale === "ar" ? "ar" : "en").format(value);
  const when = (value: string) =>
    new Intl.DateTimeFormat(locale === "ar" ? "ar" : "en", {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(value));
  const pages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <main>
      <h1 className="wdp-title">{label("platform.nav.audit")}</h1>
      <p className="wdp-sub">
        {label("platform.audit.hint")}
        {scope === "own" ? ` ${label("platform.audit.ownOnly")}` : ""}
      </p>
      {failed ? (
        <div className="wdp-state">{label("platform.error")}</div>
      ) : items === null ? (
        <div className="wdp-skel" aria-label={label("platform.loading")}>
          <i />
          <i />
          <i />
        </div>
      ) : items.length === 0 ? (
        <div className="wdp-empty">{label("platform.audit.empty")}</div>
      ) : (
        <section className="wdp-section">
          {items.map((row) => (
            <div key={row.id} className="wdp-row">
              <div className="wdp-row-main">
                <b dir="ltr" style={{ textAlign: "start" }}>
                  {row.action}
                </b>
                <span>
                  {label("platform.audit.actor")}:{" "}
                  {row.actor.name || row.actor.email} ·{" "}
                  {label(`platform.role.${row.actorRole}` as MessageKey)}
                  {row.reason
                    ? ` · ${label("platform.audit.reason")}: ${row.reason}`
                    : ""}
                </span>
                <span>
                  {label("platform.audit.target")}: {row.targetType}
                  {row.orgId ? ` · ${row.orgId}` : ""}
                </span>
              </div>
              <div className="wdp-row-side">{when(row.createdAt)}</div>
            </div>
          ))}
        </section>
      )}
      {pages > 1 ? (
        <div className="wdp-pager">
          <button
            className="wdp-btn wdp-btn-ghost"
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
          >
            {label("platform.prev")}
          </button>
          <span>
            {label("platform.page")} {num(page)} / {num(pages)}
          </span>
          <button
            className="wdp-btn wdp-btn-ghost"
            type="button"
            disabled={page >= pages}
            onClick={() => setPage((p) => Math.min(pages, p + 1))}
          >
            {label("platform.next")}
          </button>
        </div>
      ) : null}
    </main>
  );
}

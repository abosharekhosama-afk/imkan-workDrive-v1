"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useLocale } from "@/components/locale-provider";
import {
  listPlatformOrganizations,
  type PlatformOrgSummary,
} from "@/lib/api/platform";
import { formatBytes } from "@/lib/platform-logic";

export default function PlatformOrganizationsPage() {
  const { label, locale } = useLocale();
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<PlatformOrgSummary[] | null>(null);
  const [total, setTotal] = useState(0);
  const [failed, setFailed] = useState(false);
  const pageSize = 25;

  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(() => {
      listPlatformOrganizations({ search: search.trim() || undefined, page, pageSize })
        .then((value) => {
          if (cancelled) return;
          setItems(value.items);
          setTotal(value.total);
          setFailed(false);
        })
        .catch(() => {
          if (!cancelled) setFailed(true);
        });
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [search, page]);

  const num = (value: number) =>
    new Intl.NumberFormat(locale === "ar" ? "ar" : "en").format(value);
  const pages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <main>
      <h1 className="wdp-title">{label("platform.nav.organizations")}</h1>
      <p className="wdp-sub">
        {num(total)} {label("platform.kpi.organizations")}
      </p>
      <input
        className="wdp-search"
        type="search"
        value={search}
        placeholder={label("platform.organizations.search")}
        aria-label={label("platform.organizations.search")}
        onChange={(event) => {
          setSearch(event.target.value);
          setPage(1);
        }}
      />
      {failed ? (
        <div className="wdp-state">{label("platform.error")}</div>
      ) : items === null ? (
        <div className="wdp-skel" aria-label={label("platform.loading")}>
          <i />
          <i />
          <i />
        </div>
      ) : items.length === 0 ? (
        <div className="wdp-empty">{label("platform.organizations.empty")}</div>
      ) : (
        <section className="wdp-section">
          {items.map((org) => (
            <Link
              key={org.id}
              className="wdp-row"
              href={`/platform/organizations/${org.id}`}
            >
              <div className="wdp-row-main">
                <b>{org.name}</b>
                <span>
                  {label("platform.org.owner")}: {org.owner?.email ?? "—"}
                </span>
              </div>
              <div className="wdp-row-side">
                {num(org.membersCount)} {label("platform.org.members")} ·{" "}
                {num(org.filesCount)} {label("platform.org.files")}
                <span>
                  {org.storage
                    ? <><span className="wdp-bytes">{formatBytes(org.storage.usedBytes)}</span> {label("platform.kpi.storageOf")} <span className="wdp-bytes">{formatBytes(org.storage.limitBytes)}</span></>
                    : label("platform.org.noQuota")}
                </span>
              </div>
            </Link>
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

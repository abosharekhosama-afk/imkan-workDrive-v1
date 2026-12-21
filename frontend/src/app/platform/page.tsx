"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useLocale } from "@/components/locale-provider";
import {
  getPlatformDashboard,
  type PlatformDashboard,
} from "@/lib/api/platform";
import { formatBytes, storagePercent } from "@/lib/platform-logic";

export default function PlatformDashboardPage() {
  const { label, locale } = useLocale();
  const [data, setData] = useState<PlatformDashboard | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getPlatformDashboard()
      .then((value) => {
        if (!cancelled) setData(value);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const num = (value: number) =>
    new Intl.NumberFormat(locale === "ar" ? "ar" : "en").format(value);

  return (
    <main>
      <h1 className="wdp-title">{label("platform.nav.dashboard")}</h1>
      <p className="wdp-sub">{label("platform.subtitle")}</p>
      {failed ? (
        <div className="wdp-state">
          <p>{label("platform.error")}</p>
          <button
            className="wdp-btn wdp-btn-ghost"
            type="button"
            onClick={() => window.location.reload()}
          >
            {label("platform.retry")}
          </button>
        </div>
      ) : !data ? (
        <div className="wdp-skel" aria-label={label("platform.loading")}>
          <i />
          <i />
          <i />
        </div>
      ) : (
        <>
          <section className="wdp-kpis">
            <div className="wdp-kpi">
              <span>{label("platform.kpi.organizations")}</span>
              <strong>{num(data.organizationsTotal)}</strong>
            </div>
            <div className="wdp-kpi">
              <span>{label("platform.kpi.users")}</span>
              <strong>{num(data.usersTotal)}</strong>
            </div>
            <div className="wdp-kpi">
              <span>{label("platform.kpi.files")}</span>
              <strong>{num(data.filesTotal)}</strong>
            </div>
            <div className="wdp-kpi">
              <span>{label("platform.kpi.storage")}</span>
              <strong><span className="wdp-bytes">{formatBytes(data.storageUsedBytes)}</span></strong>
              <small>
                {label("platform.kpi.storageOf")}{" "}
                <span className="wdp-bytes">{formatBytes(data.storageLimitBytes)}</span>
              </small>
            </div>
          </section>

          <div className="wdp-grid2">
            <section className="wdp-section">
              <h2>{label("platform.recentOrganizations")}</h2>
              {data.recentOrganizations.map((org) => (
                <Link
                  key={org.id}
                  className="wdp-row"
                  href={`/platform/organizations/${org.id}`}
                >
                  <div className="wdp-row-main">
                    <b>{org.name}</b>
                    <span>{org.owner?.email ?? "—"}</span>
                  </div>
                  <div className="wdp-row-side">
                    {num(org.membersCount)} {label("platform.org.members")}
                    <span>
                      {org.storage
                        ? <span className="wdp-bytes">{formatBytes(org.storage.usedBytes)}</span>
                        : label("platform.org.noQuota")}
                    </span>
                  </div>
                </Link>
              ))}
            </section>
            <section className="wdp-section">
              <h2>{label("platform.largestStorage")}</h2>
              {data.largestStorageOrganizations.map((org) => {
                const percent = storagePercent(org.usedBytes, org.limitBytes);
                return (
                  <Link
                    key={org.id}
                    className="wdp-row"
                    href={`/platform/organizations/${org.id}`}
                  >
                    <div className="wdp-row-main">
                      <b>{org.name}</b>
                      <span>
                        <span className="wdp-bytes">{formatBytes(org.usedBytes)}</span>{" "}
                        {label("platform.kpi.storageOf")}{" "}
                        <span className="wdp-bytes">{formatBytes(org.limitBytes)}</span>
                      </span>
                      {percent !== null ? (
                        <div className="wdp-bar">
                          <i style={{ width: `${percent}%` }} />
                        </div>
                      ) : null}
                    </div>
                  </Link>
                );
              })}
            </section>
          </div>
        </>
      )}
    </main>
  );
}

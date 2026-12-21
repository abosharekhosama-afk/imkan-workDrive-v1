"use client";
import { PlatformShimmer } from "@/components/platform/platform-shimmer";

/**
 * Platform operations console (/platform/operations).
 * Each section loads independently: a missing/failing backend section
 * renders an honest unavailable state, empty data renders empty — no
 * mock numbers anywhere. Write controls are role-gated in the UI as a
 * hint only; the backend guard + audit log are the real boundary.
 */
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useLocale } from "@/components/locale-provider";
import { usePlatformMe } from "@/components/platform/platform-shell";
import {
  acknowledgeOpsAlert,
  addOpsIpRule,
  createOpsAnnouncement,
  createOpsCreditNote,
  createOpsFeatureFlag,
  createOpsRefund,
  decideOpsImpersonation,
  deleteOpsAnnouncement,
  disableOpsMfa,
  endOpsImpersonation,
  enrollOpsMfa,
  getOpsBillingSummary,
  getOpsGateway,
  getOpsHealth,
  getOpsImpersonation,
  getOpsSecurity,
  getOpsUsage,
  listOpsAnnouncements,
  listOpsFeatureFlags,
  removeOpsIpRule,
  requestOpsImpersonation,
  respondOpsDispute,
  retryOpsDunning,
  setOpsMaintenance,
  updateOpsAnnouncement,
  updateOpsFeatureFlag,
  verifyOpsMfa,
  type OpsAnnouncement,
  type OpsBillingSummary,
  type OpsFeatureFlag,
  type OpsGateway,
  type OpsHealth,
  type OpsImpersonation,
  type OpsSecurity,
  type OpsUsage,
} from "@/lib/api/platform";
import { formatBytes, storagePercent } from "@/lib/platform-logic";
import {
  canOperateBilling,
  canOperatePlatform,
  canRequestImpersonation,
  chartPercents,
  type OpsMoneyRow,
} from "@/lib/platform-operations-logic";

type Section<T> = { data: T | null; failed: boolean };
const emptySection = <T,>(): Section<T> => ({ data: null, failed: false });

export default function PlatformOperationsPage() {
  const { label, locale } = useLocale();
  const me = usePlatformMe();
  const operate = canOperatePlatform(me.role);
  const billing = canOperateBilling(me.role);
  const canRequest = canRequestImpersonation(me.role);

  const [usage, setUsage] = useState<Section<OpsUsage>>(emptySection);
  const [imp, setImp] = useState<Section<OpsImpersonation>>(emptySection);
  const [security, setSecurity] = useState<Section<OpsSecurity>>(emptySection);
  const [flags, setFlags] = useState<Section<OpsFeatureFlag[]>>(emptySection);
  const [announcements, setAnnouncements] = useState<Section<OpsAnnouncement[]>>(emptySection);
  const [health, setHealth] = useState<Section<OpsHealth>>(emptySection);
  const [gateway, setGateway] = useState<Section<OpsGateway>>(emptySection);
  const [summary, setSummary] = useState<Section<OpsBillingSummary>>(emptySection);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    const run = <T,>(fn: () => Promise<T>, set: (s: Section<T>) => void) =>
      fn()
        .then((data) => set({ data, failed: false }))
        .catch(() => set({ data: null, failed: true }));
    void run(getOpsUsage, setUsage);
    void run(getOpsImpersonation, setImp);
    void run(getOpsSecurity, setSecurity);
    void run(listOpsFeatureFlags, setFlags);
    void run(listOpsAnnouncements, setAnnouncements);
    void run(getOpsHealth, setHealth);
    void run(getOpsGateway, setGateway);
    void run(getOpsBillingSummary, setSummary);
  }, []);
  useEffect(load, [load]);

  const act = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setNotice(null);
    setError(null);
    try {
      await fn();
      setNotice(label("platform.ops.done"));
      load();
    } catch {
      setError(label("platform.ops.failed"));
    } finally {
      setBusy(false);
    }
  };

  const num = (v: number | null | undefined) =>
    v === null || v === undefined
      ? "—"
      : new Intl.NumberFormat(locale === "ar" ? "ar" : "en").format(v);
  const when = (v: string | null) =>
    v ? new Intl.DateTimeFormat(locale === "ar" ? "ar" : "en", { dateStyle: "medium" }).format(new Date(v)) : "—";
  const money = (cents: number | null, currency = "USD") =>
    cents === null
      ? "—"
      : new Intl.NumberFormat(locale === "ar" ? "ar" : "en", { style: "currency", currency }).format(cents / 100);

  const section = <T,>(s: Section<T>, render: (data: T) => ReactNode) =>
    s.failed ? (
      <p className="wdp-empty">{label("platform.ops.unavailable")}</p>
    ) : s.data === null ? (
      <PlatformShimmer variant="kpis" />
    ) : (
      render(s.data)
    );

  const moneyRows = (rows: OpsMoneyRow[], extra?: (r: OpsMoneyRow) => ReactNode) =>
    rows.length === 0 ? (
      <p className="wdp-empty">{label("platform.ops.empty")}</p>
    ) : (
      rows.map((r) => (
        <div className="wdp-row" key={r.id}>
          <div className="wdp-row-main">
            <b>{r.orgName ?? r.reference ?? r.id}</b>
            <span>
              {[r.reference, r.reason, r.attempts !== null ? `${num(r.attempts)} ${label("platform.ops.attempts")}` : null,
                r.dueAt ? `${label("platform.ops.due")} ${when(r.dueAt)}` : null, when(r.createdAt)]
                .filter(Boolean).join(" · ")}
            </span>
          </div>
          <div className="wdp-row-side">
            <span className="wdp-bytes">{money(r.amountCents, r.currency)}</span>
            <span><span className="wdp-badge">{r.status}</span></span>
            {extra?.(r)}
          </div>
        </div>
      ))
    );

  return (
    <main>
      <h1 className="wdp-title">{label("platform.ops.title")}</h1>
      <p className="wdp-sub">{label("platform.ops.sub")}</p>
      {!operate && !billing && !canRequest ? <p className="wdp-pending">{label("platform.ops.readOnly")}</p> : null}
      {notice ? <p className="wdp-pending" role="status">{notice}</p> : null}
      {error ? <p className="wdp-error" role="alert">{error}</p> : null}

      {/* Impersonation active banner */}
      {imp.data?.active ? (
        <div className="wdp-banner" role="alert">
          <div>
            <strong>{label("platform.ops.impActive")}</strong>
            <span>
              {label("platform.ops.impActiveBody")}{" "}
              {[imp.data.active.orgName, imp.data.active.targetEmail,
                imp.data.active.expiresAt ? when(imp.data.active.expiresAt) : null]
                .filter(Boolean).join(" · ")}
            </span>
          </div>
          <button className="wdp-btn" type="button" disabled={busy}
            onClick={() => void act(() => endOpsImpersonation())}>
            {label("platform.ops.impEnd")}
          </button>
        </div>
      ) : null}

      {/* Usage */}
      <section className="wdp-section wdp-ops-section">
        <h2>{label("platform.ops.usage")}</h2>
        {section(usage, (u) => (
          <>
            <div className="wdp-kpis wdp-ops-kpis">
              <div className="wdp-kpi"><span>{label("platform.kpi.organizations")}</span><strong>{num(u.organizations)}</strong></div>
              <div className="wdp-kpi"><span>{label("platform.kpi.users")}</span><strong>{num(u.users)}</strong></div>
              <div className="wdp-kpi"><span>{label("platform.kpi.files")}</span><strong>{num(u.files)}</strong></div>
              <div className="wdp-kpi">
                <span>{label("platform.kpi.storage")}</span>
                <strong><span className="wdp-bytes">{formatBytes(u.storageUsedBytes)}</span></strong>
                <small>{label("platform.kpi.storageOf")} <span className="wdp-bytes">{formatBytes(u.storageLimitBytes)}</span></small>
              </div>
            </div>
            {u.series.length > 0 ? (
              <>
                <h3 className="wdp-ops-h3">{label("platform.ops.usageChart")}</h3>
                <div className="wdp-chart" role="img" aria-label={label("platform.ops.usageChart")}>
                  {chartPercents(u.series).map((pct, i) => (
                    <div className="wdp-chart-col" key={`${u.series[i].label}-${i}`} title={`${u.series[i].label}: ${formatBytes(u.series[i].value)}`}>
                      <i style={{ height: `${pct}%` }} />
                      <span>{u.series[i].label.slice(5)}</span>
                    </div>
                  ))}
                </div>
              </>
            ) : null}
            <h3 className="wdp-ops-h3">{label("platform.ops.perOrg")}</h3>
            {u.perOrganization.length === 0 ? (
              <p className="wdp-empty">{label("platform.ops.empty")}</p>
            ) : (
              u.perOrganization.map((org) => {
                const pct = storagePercent(org.storageUsedBytes, org.storageLimitBytes);
                return (
                  <div className="wdp-row" key={org.id}>
                    <div className="wdp-row-main">
                      <b>{org.name}</b>
                      <span>
                        {num(org.users)} {label("platform.org.members")} · {num(org.files)} {label("platform.org.files")} ·{" "}
                        <span className="wdp-bytes">{formatBytes(org.storageUsedBytes)}</span>{" "}
                        {label("platform.kpi.storageOf")}{" "}
                        <span className="wdp-bytes">{formatBytes(org.storageLimitBytes)}</span>
                      </span>
                      {pct !== null ? <div className="wdp-bar"><i style={{ width: `${pct}%` }} /></div> : null}
                    </div>
                  </div>
                );
              })
            )}
            <h3 className="wdp-ops-h3">{label("platform.ops.alerts")}</h3>
            {u.alerts.length === 0 ? (
              <p className="wdp-empty">{label("platform.ops.empty")}</p>
            ) : (
              u.alerts.map((a) => (
                <div className="wdp-row" key={a.id}>
                  <div className="wdp-row-main">
                    <b>{a.message || a.kind}</b>
                    <span>{[a.kind, a.orgName, when(a.createdAt)].filter(Boolean).join(" · ")}</span>
                  </div>
                  <div className="wdp-row-side">
                    <span className="wdp-badge wdp-badge-dark">{a.severity}</span>
                    {a.acknowledged ? (
                      <span>{label("platform.ops.alertAcked")}</span>
                    ) : operate ? (
                      <span>
                        <button className="wdp-btn wdp-btn-ghost wdp-btn-sm" type="button" disabled={busy}
                          onClick={() => void act(() => acknowledgeOpsAlert(a.id))}>
                          {label("platform.ops.alertAck")}
                        </button>
                      </span>
                    ) : null}
                  </div>
                </div>
              ))
            )}
          </>
        ))}
      </section>

      {/* Impersonation */}
      <section className="wdp-section wdp-ops-section">
        <h2>{label("platform.ops.impersonation")}</h2>
        {section(imp, (d) => (
          <>
            {!d.active ? <p className="wdp-empty">{label("platform.ops.impNone")}</p> : null}
            <h3 className="wdp-ops-h3">{label("platform.ops.impRequests")}</h3>
            {d.requests.length === 0 ? (
              <p className="wdp-empty">{label("platform.ops.empty")}</p>
            ) : (
              d.requests.map((r) => (
                <div className="wdp-row" key={r.id}>
                  <div className="wdp-row-main">
                    <b>{r.orgName ?? r.id}</b>
                    <span>{[r.targetEmail, r.requestedByEmail, r.reason, when(r.createdAt)].filter(Boolean).join(" · ")}</span>
                  </div>
                  <div className="wdp-row-side">
                    <span className="wdp-badge">{r.status}</span>
                    {operate && r.status.toUpperCase() === "PENDING" ? (
                      <span className="wdp-actions wdp-actions-sm">
                        <button className="wdp-btn wdp-btn-sm" type="button" disabled={busy}
                          onClick={() => void act(() => decideOpsImpersonation(r.id, "approve"))}>
                          {label("platform.ops.impApprove")}
                        </button>
                        <button className="wdp-btn wdp-btn-ghost wdp-btn-sm" type="button" disabled={busy}
                          onClick={() => void act(() => decideOpsImpersonation(r.id, "reject"))}>
                          {label("platform.ops.impReject")}
                        </button>
                      </span>
                    ) : null}
                    {operate && ["APPROVED", "ACTIVE"].includes(r.status.toUpperCase()) ? (
                      <span>
                        <button className="wdp-btn wdp-btn-ghost wdp-btn-sm" type="button" disabled={busy}
                          onClick={() => void act(() => decideOpsImpersonation(r.id, "revoke"))}>
                          {label("platform.ops.impRevoke")}
                        </button>
                      </span>
                    ) : null}
                  </div>
                </div>
              ))
            )}
            {canRequest ? <ImpersonationForm busy={busy} act={act} /> : null}
          </>
        ))}
      </section>

      {/* Security */}
      <section className="wdp-section wdp-ops-section">
        <h2>{label("platform.ops.security")}</h2>
        {section(security, (s) => (
          <SecurityPanel data={s} busy={busy} act={act} when={when} />
        ))}
      </section>

      {/* Feature flags */}
      <section className="wdp-section wdp-ops-section">
        <h2>{label("platform.ops.flags")}</h2>
        {section(flags, (rows) => (
          <>
            {rows.length === 0 ? <p className="wdp-empty">{label("platform.ops.empty")}</p> : rows.map((f) => (
              <div className="wdp-row" key={f.id}>
                <div className="wdp-row-main">
                  <b dir="ltr">{f.key}</b>
                  <span>{[f.description, f.rolloutPercent !== null ? `${num(f.rolloutPercent)}%` : null].filter(Boolean).join(" · ") || "—"}</span>
                </div>
                <div className="wdp-row-side">
                  <span className={`wdp-badge${f.enabled ? " wdp-badge-dark" : ""}`}>
                    {label(f.enabled ? "platform.ops.on" : "platform.ops.off")}
                  </span>
                  {operate ? (
                    <span>
                      <button className="wdp-btn wdp-btn-ghost wdp-btn-sm" type="button" disabled={busy}
                        onClick={() => void act(() => updateOpsFeatureFlag(f.id, { enabled: !f.enabled }))}>
                        {label(f.enabled ? "platform.ops.off" : "platform.ops.on")}
                      </button>
                    </span>
                  ) : null}
                </div>
              </div>
            ))}
            {operate ? <FlagForm busy={busy} act={act} /> : null}
          </>
        ))}
      </section>

      {/* Announcements */}
      <section className="wdp-section wdp-ops-section">
        <h2>{label("platform.ops.announcements")}</h2>
        {section(announcements, (rows) => (
          <>
            {rows.length === 0 ? <p className="wdp-empty">{label("platform.ops.empty")}</p> : rows.map((a) => (
              <div className="wdp-row" key={a.id}>
                <div className="wdp-row-main">
                  <b>{locale === "ar" ? a.titleAr || a.titleEn : a.titleEn || a.titleAr}</b>
                  <span>{locale === "ar" ? a.bodyAr || a.bodyEn : a.bodyEn || a.bodyAr}</span>
                  <span>{[a.severity, when(a.startsAt), a.endsAt ? when(a.endsAt) : null].filter(Boolean).join(" · ")}</span>
                </div>
                <div className="wdp-row-side">
                  <span className={`wdp-badge${a.active ? " wdp-badge-dark" : ""}`}>
                    {label(a.active ? "platform.ops.on" : "platform.ops.off")}
                  </span>
                  {operate ? (
                    <span className="wdp-actions wdp-actions-sm">
                      <button className="wdp-btn wdp-btn-ghost wdp-btn-sm" type="button" disabled={busy}
                        onClick={() => void act(() => updateOpsAnnouncement(a.id, { active: !a.active }))}>
                        {label(a.active ? "platform.ops.annDeactivate" : "platform.ops.annActivate")}
                      </button>
                      <button className="wdp-btn wdp-btn-ghost wdp-btn-sm" type="button" disabled={busy}
                        onClick={() => void act(() => deleteOpsAnnouncement(a.id))}>
                        {label("platform.ops.remove")}
                      </button>
                    </span>
                  ) : null}
                </div>
              </div>
            ))}
            {operate ? <AnnouncementForm busy={busy} act={act} /> : null}
          </>
        ))}
      </section>

      {/* Health / backup / maintenance */}
      <section className="wdp-section wdp-ops-section">
        <h2>{label("platform.ops.health")}</h2>
        {section(health, (h) => (
          <>
            <div className="wdp-facts wdp-ops-kpis">
              <div className="wdp-fact"><span>{label("platform.ops.healthStatus")}</span><b>{h.status}</b></div>
              <div className="wdp-fact"><span>{label("platform.ops.backup")}</span><b>{h.backup.status ?? "—"}</b></div>
              <div className="wdp-fact"><span>{label("platform.ops.backupLast")}</span><b>{when(h.backup.lastBackupAt)}</b></div>
              <div className="wdp-fact"><span>{label("platform.ops.backupNext")}</span><b>{when(h.backup.nextBackupAt)}</b></div>
              <div className="wdp-fact"><span>{label("platform.ops.backupRetention")}</span><b>{num(h.backup.retentionDays)}</b></div>
            </div>
            {!h.backup.status && !h.backup.lastBackupAt ? (
              <p className="wdp-empty">{label("platform.ops.backupUnknown")}</p>
            ) : null}
            {h.checks.map((c) => (
              <div className="wdp-row" key={c.name}>
                <div className="wdp-row-main"><b dir="ltr">{c.name}</b><span>{c.detail ?? "—"}</span></div>
                <div className="wdp-row-side">
                  <span className="wdp-badge">{c.status}</span>
                  {c.latencyMs !== null ? <span className="wdp-bytes">{num(c.latencyMs)} ms</span> : null}
                </div>
              </div>
            ))}
            <h3 className="wdp-ops-h3">{label("platform.ops.maintenance")}</h3>
            <p className={h.maintenance.enabled ? "wdp-pending" : "wdp-empty"}>
              {label(h.maintenance.enabled ? "platform.ops.maintenanceOn" : "platform.ops.maintenanceOff")}
              {h.maintenance.enabled
                ? ` ${(locale === "ar" ? h.maintenance.messageAr : h.maintenance.messageEn) ?? ""}`
                : ""}
            </p>
            {operate ? <MaintenanceForm enabled={h.maintenance.enabled} busy={busy} act={act} /> : null}
          </>
        ))}
      </section>

      {/* Gateway */}
      <section className="wdp-section wdp-ops-section">
        <h2>{label("platform.ops.gateway")}</h2>
        {section(gateway, (g) => (
          <>
            <p className={g.configured ? "wdp-pending" : "wdp-empty"}>
              {g.configured
                ? `${label("platform.ops.gatewayOn")}: ${[g.provider, g.mode, g.status].filter(Boolean).join(" · ")}`
                : label("platform.ops.gatewayOff")}
            </p>
            <h3 className="wdp-ops-h3">{label("platform.ops.refunds")}</h3>
            {moneyRows(g.refunds)}
            <h3 className="wdp-ops-h3">{label("platform.ops.disputes")}</h3>
            {moneyRows(g.disputes, (r) =>
              billing && g.configured ? <DisputeRespond id={r.id} busy={busy} act={act} /> : null,
            )}
            {billing ? <RefundForm disabled={!g.configured} busy={busy} act={act} /> : null}
          </>
        ))}
      </section>

      {/* Dunning / invoices / credit notes */}
      <section className="wdp-section wdp-ops-section">
        <h2>{label("platform.ops.billingSummary")}</h2>
        {section(summary, (s) => (
          <>
            <div className="wdp-kpis wdp-ops-kpis">
              <div className="wdp-kpi">
                <span>{label("platform.ops.outstanding")}</span>
                <strong><span className="wdp-bytes">{money(s.outstandingCents, s.currency)}</span></strong>
              </div>
              <div className="wdp-kpi"><span>{label("platform.ops.overdue")}</span><strong>{num(s.overdueCount)}</strong></div>
              <div className="wdp-kpi"><span>{label("platform.ops.invoices")}</span><strong>{num(s.invoices.length)}</strong></div>
              <div className="wdp-kpi"><span>{label("platform.ops.creditNotes")}</span><strong>{num(s.creditNotes.length)}</strong></div>
            </div>
            <h3 className="wdp-ops-h3">{label("platform.ops.dunning")}</h3>
            {moneyRows(s.dunning, (r) =>
              billing ? (
                <span>
                  <button className="wdp-btn wdp-btn-ghost wdp-btn-sm" type="button" disabled={busy}
                    onClick={() => void act(() => retryOpsDunning(r.id))}>
                    {label("platform.ops.dunningRetry")}
                  </button>
                </span>
              ) : null,
            )}
            <h3 className="wdp-ops-h3">{label("platform.ops.invoices")}</h3>
            {moneyRows(s.invoices)}
            <h3 className="wdp-ops-h3">{label("platform.ops.creditNotes")}</h3>
            {moneyRows(s.creditNotes)}
            {billing ? <CreditNoteForm busy={busy} act={act} /> : null}
          </>
        ))}
      </section>
    </main>
  );
}

type Act = (fn: () => Promise<unknown>) => Promise<void>;

function ImpersonationForm({ busy, act }: { busy: boolean; act: Act }) {
  const { label } = useLocale();
  const [orgId, setOrgId] = useState("");
  const [targetUserId, setTargetUserId] = useState("");
  const [reason, setReason] = useState("");
  const [duration, setDuration] = useState("30");
  return (
    <form className="wdp-form" onSubmit={(e) => {
      e.preventDefault();
      void act(() => requestOpsImpersonation({
        orgId: orgId.trim(),
        targetUserId: targetUserId.trim() || undefined,
        reason: reason.trim(),
        durationMinutes: Math.max(1, Number(duration) || 30),
      }));
    }}>
      <div className="wdp-form-row">
        <label className="wdp-label">{label("platform.ops.impOrgId")}
          <input className="wdp-input" required value={orgId} onChange={(e) => setOrgId(e.target.value)} dir="ltr" /></label>
        <label className="wdp-label">{label("platform.ops.impTarget")}
          <input className="wdp-input" value={targetUserId} onChange={(e) => setTargetUserId(e.target.value)} dir="ltr" /></label>
        <label className="wdp-label">{label("platform.ops.impDuration")}
          <input className="wdp-input" type="number" min={1} max={480} value={duration} onChange={(e) => setDuration(e.target.value)} /></label>
      </div>
      <label className="wdp-label">{label("platform.ops.impReason")}
        <input className="wdp-input" required value={reason} onChange={(e) => setReason(e.target.value)} /></label>
      <div><button className="wdp-btn" type="submit" disabled={busy}>{label("platform.ops.impRequest")}</button></div>
    </form>
  );
}

function SecurityPanel({ data, busy, act, when }: {
  data: OpsSecurity; busy: boolean; act: Act; when: (v: string | null) => string;
}) {
  const { label } = useLocale();
  const [secret, setSecret] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [cidr, setCidr] = useState("");
  const [ipLabel, setIpLabel] = useState("");
  const [localError, setLocalError] = useState(false);
  return (
    <>
      <div className="wdp-row">
        <div className="wdp-row-main">
          <b>{label("platform.ops.mfa")}</b>
          <span>
            {[data.mfaRequired ? label("platform.ops.mfaRequired") : null,
              data.mfaEnrolledAt ? when(data.mfaEnrolledAt) : null].filter(Boolean).join(" · ") || "—"}
          </span>
        </div>
        <div className="wdp-row-side">
          <span className={`wdp-badge${data.mfaEnrolled ? " wdp-badge-dark" : ""}`}>
            {label(data.mfaEnrolled ? "platform.ops.mfaOn" : "platform.ops.mfaOff")}
          </span>
        </div>
      </div>
      {secret ? (
        <p className="wdp-pending">
          {label("platform.ops.mfaSecret")} <code className="wdp-secret" dir="ltr">{secret}</code>
        </p>
      ) : null}
      {localError ? <p className="wdp-error" role="alert">{label("platform.ops.failed")}</p> : null}
      <div className="wdp-form">
        <div className="wdp-form-row">
          <label className="wdp-label">{label("platform.ops.mfaCode")}
            <input className="wdp-input" inputMode="numeric" autoComplete="one-time-code" dir="ltr"
              value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} /></label>
        </div>
        <div className="wdp-actions">
          {!data.mfaEnrolled && !secret ? (
            <button className="wdp-btn" type="button" disabled={busy} onClick={async () => {
              setLocalError(false);
              try {
                const r = await enrollOpsMfa();
                setSecret(r.secret ?? r.otpauthUrl ?? null);
                if (!r.secret && !r.otpauthUrl) setLocalError(true);
              } catch { setLocalError(true); }
            }}>{label("platform.ops.mfaEnroll")}</button>
          ) : null}
          {!data.mfaEnrolled && secret ? (
            <button className="wdp-btn" type="button" disabled={busy || code.length !== 6}
              onClick={() => void act(() => verifyOpsMfa(code))}>{label("platform.ops.mfaVerify")}</button>
          ) : null}
          {data.mfaEnrolled ? (
            <button className="wdp-btn wdp-btn-ghost" type="button" disabled={busy || code.length !== 6}
              onClick={() => void act(() => disableOpsMfa(code))}>{label("platform.ops.mfaDisable")}</button>
          ) : null}
        </div>
      </div>
      <h3 className="wdp-ops-h3">{label("platform.ops.ipAllowlist")}</h3>
      {data.currentIp ? (
        <p className="wdp-empty">{label("platform.ops.ipCurrent")}: <span className="wdp-bytes">{data.currentIp}</span></p>
      ) : null}
      {data.ipAllowlist.length === 0 ? (
        <p className="wdp-empty">{label("platform.ops.ipEmpty")}</p>
      ) : data.ipAllowlist.map((r) => (
        <div className="wdp-row" key={r.id}>
          <div className="wdp-row-main"><b dir="ltr">{r.cidr}</b><span>{r.label ?? when(r.createdAt)}</span></div>
          <div className="wdp-row-side">
            <button className="wdp-btn wdp-btn-ghost wdp-btn-sm" type="button" disabled={busy}
              onClick={() => void act(() => removeOpsIpRule(r.id))}>{label("platform.ops.remove")}</button>
          </div>
        </div>
      ))}
      <form className="wdp-form" onSubmit={(e) => {
        e.preventDefault();
        void act(() => addOpsIpRule({ cidr: cidr.trim(), label: ipLabel.trim() || undefined }));
      }}>
        <div className="wdp-form-row">
          <label className="wdp-label">{label("platform.ops.ipCidr")}
            <input className="wdp-input" required dir="ltr" value={cidr} onChange={(e) => setCidr(e.target.value)} /></label>
          <label className="wdp-label">{label("platform.ops.ipLabel")}
            <input className="wdp-input" value={ipLabel} onChange={(e) => setIpLabel(e.target.value)} /></label>
        </div>
        <div><button className="wdp-btn" type="submit" disabled={busy}>{label("platform.ops.ipAdd")}</button></div>
      </form>
    </>
  );
}

function FlagForm({ busy, act }: { busy: boolean; act: Act }) {
  const { label } = useLocale();
  const [key, setKey] = useState("");
  const [description, setDescription] = useState("");
  const [rollout, setRollout] = useState("");
  return (
    <form className="wdp-form" onSubmit={(e) => {
      e.preventDefault();
      void act(() => createOpsFeatureFlag({
        key: key.trim(),
        description: description.trim() || undefined,
        rolloutPercent: rollout === "" ? undefined : Math.min(100, Math.max(0, Number(rollout))),
      }));
    }}>
      <div className="wdp-form-row">
        <label className="wdp-label">{label("platform.ops.flagKey")}
          <input className="wdp-input" required dir="ltr" value={key} onChange={(e) => setKey(e.target.value)} /></label>
        <label className="wdp-label">{label("platform.ops.flagDesc")}
          <input className="wdp-input" value={description} onChange={(e) => setDescription(e.target.value)} /></label>
        <label className="wdp-label">{label("platform.ops.flagRollout")}
          <input className="wdp-input" type="number" min={0} max={100} value={rollout} onChange={(e) => setRollout(e.target.value)} /></label>
      </div>
      <div><button className="wdp-btn" type="submit" disabled={busy}>{label("platform.ops.flagCreate")}</button></div>
    </form>
  );
}

function AnnouncementForm({ busy, act }: { busy: boolean; act: Act }) {
  const { label } = useLocale();
  const [f, setF] = useState({ titleAr: "", titleEn: "", bodyAr: "", bodyEn: "", severity: "INFO" });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) =>
    setF((v) => ({ ...v, [k]: e.target.value }));
  return (
    <form className="wdp-form" onSubmit={(e) => { e.preventDefault(); void act(() => createOpsAnnouncement(f)); }}>
      <div className="wdp-form-row">
        <label className="wdp-label">{label("platform.ops.annTitleAr")}
          <input className="wdp-input" required value={f.titleAr} onChange={set("titleAr")} /></label>
        <label className="wdp-label">{label("platform.ops.annTitleEn")}
          <input className="wdp-input" required value={f.titleEn} onChange={set("titleEn")} /></label>
        <label className="wdp-label">{label("platform.ops.annSeverity")}
          <select className="wdp-select" value={f.severity} onChange={set("severity")}>
            <option value="INFO">INFO</option><option value="WARNING">WARNING</option><option value="CRITICAL">CRITICAL</option>
          </select></label>
      </div>
      <div className="wdp-form-row">
        <label className="wdp-label">{label("platform.ops.annBodyAr")}
          <textarea className="wdp-textarea" required value={f.bodyAr} onChange={set("bodyAr")} /></label>
        <label className="wdp-label">{label("platform.ops.annBodyEn")}
          <textarea className="wdp-textarea" required value={f.bodyEn} onChange={set("bodyEn")} /></label>
      </div>
      <div><button className="wdp-btn" type="submit" disabled={busy}>{label("platform.ops.annCreate")}</button></div>
    </form>
  );
}

function MaintenanceForm({ enabled, busy, act }: { enabled: boolean; busy: boolean; act: Act }) {
  const { label } = useLocale();
  const [messageAr, setMessageAr] = useState("");
  const [messageEn, setMessageEn] = useState("");
  return (
    <form className="wdp-form" onSubmit={(e) => {
      e.preventDefault();
      void act(() => setOpsMaintenance({
        enabled: !enabled,
        messageAr: messageAr.trim() || undefined,
        messageEn: messageEn.trim() || undefined,
      }));
    }}>
      {!enabled ? (
        <div className="wdp-form-row">
          <label className="wdp-label">{label("platform.ops.maintenanceMsgAr")}
            <input className="wdp-input" value={messageAr} onChange={(e) => setMessageAr(e.target.value)} /></label>
          <label className="wdp-label">{label("platform.ops.maintenanceMsgEn")}
            <input className="wdp-input" value={messageEn} onChange={(e) => setMessageEn(e.target.value)} /></label>
        </div>
      ) : null}
      <div>
        <button className={enabled ? "wdp-btn" : "wdp-btn wdp-btn-ghost"} type="submit" disabled={busy}>
          {label(enabled ? "platform.ops.maintenanceDisable" : "platform.ops.maintenanceEnable")}
        </button>
      </div>
    </form>
  );
}

function RefundForm({ disabled, busy, act }: { disabled: boolean; busy: boolean; act: Act }) {
  const { label } = useLocale();
  const [paymentId, setPaymentId] = useState("");
  const [amountCents, setAmountCents] = useState("");
  const [reason, setReason] = useState("");
  return (
    <form className="wdp-form" onSubmit={(e) => {
      e.preventDefault();
      if (disabled) return;
      void act(() => createOpsRefund({
        paymentId: paymentId.trim(),
        amountCents: Math.max(1, Math.round(Number(amountCents) || 0)),
        reason: reason.trim(),
      }));
    }}>
      <div className="wdp-form-row">
        <label className="wdp-label">{label("platform.ops.refundPayment")}
          <input className="wdp-input" required dir="ltr" disabled={disabled} value={paymentId} onChange={(e) => setPaymentId(e.target.value)} /></label>
        <label className="wdp-label">{label("platform.ops.amountCents")}
          <input className="wdp-input" required type="number" min={1} disabled={disabled} value={amountCents} onChange={(e) => setAmountCents(e.target.value)} /></label>
        <label className="wdp-label">{label("platform.ops.reason")}
          <input className="wdp-input" required disabled={disabled} value={reason} onChange={(e) => setReason(e.target.value)} /></label>
      </div>
      <div>
        <button className="wdp-btn" type="submit" disabled={busy || disabled}>
          {label("platform.ops.refundCreate")}
        </button>
      </div>
    </form>
  );
}

function DisputeRespond({ id, busy, act }: { id: string; busy: boolean; act: Act }) {
  const { label } = useLocale();
  const [note, setNote] = useState("");
  return (
    <span className="wdp-inline-form">
      <input className="wdp-input wdp-input-sm" aria-label={label("platform.ops.disputeNote")}
        placeholder={label("platform.ops.disputeNote")} value={note} onChange={(e) => setNote(e.target.value)} />
      <button className="wdp-btn wdp-btn-ghost wdp-btn-sm" type="button" disabled={busy || !note.trim()}
        onClick={() => void act(() => respondOpsDispute(id, note.trim()))}>
        {label("platform.ops.disputeRespond")}
      </button>
    </span>
  );
}

function CreditNoteForm({ busy, act }: { busy: boolean; act: Act }) {
  const { label } = useLocale();
  const [orgId, setOrgId] = useState("");
  const [amountCents, setAmountCents] = useState("");
  const [reason, setReason] = useState("");
  return (
    <form className="wdp-form" onSubmit={(e) => {
      e.preventDefault();
      void act(() => createOpsCreditNote({
        orgId: orgId.trim(),
        amountCents: Math.max(1, Math.round(Number(amountCents) || 0)),
        reason: reason.trim(),
      }));
    }}>
      <div className="wdp-form-row">
        <label className="wdp-label">{label("platform.ops.impOrgId")}
          <input className="wdp-input" required dir="ltr" value={orgId} onChange={(e) => setOrgId(e.target.value)} /></label>
        <label className="wdp-label">{label("platform.ops.amountCents")}
          <input className="wdp-input" required type="number" min={1} value={amountCents} onChange={(e) => setAmountCents(e.target.value)} /></label>
        <label className="wdp-label">{label("platform.ops.reason")}
          <input className="wdp-input" required value={reason} onChange={(e) => setReason(e.target.value)} /></label>
      </div>
      <div><button className="wdp-btn" type="submit" disabled={busy}>{label("platform.ops.creditCreate")}</button></div>
    </form>
  );
}

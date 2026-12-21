"use client";
import { PlatformShimmer } from "@/components/platform/platform-shimmer";
import { useCallback, useEffect, useState } from "react";
import { useLocale } from "@/components/locale-provider";
import { StatusBadge } from "@/components/billing/billing-ui";
import {
  assignSubscription, platformLimitRaise, platformOverrides, platformSubscriptions,
  reviewLimitRaise, revokeOverride, setOverride, transitionSubscription, usd,
} from "@/lib/api/billing";

const STATUSES = ["TRIALING", "ACTIVE", "PAST_DUE", "GRACE", "READ_ONLY", "CANCELLED"];

export default function PlatformSubscriptionsPage() {
  const { label, locale } = useLocale();
  const [items, setItems] = useState<any[] | null>(null);
  const [overrides, setOverrides] = useState<any[]>([]);
  const [raises, setRaises] = useState<any[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [assign, setAssign] = useState({ orgId: "", planCode: "starter", seats: 3, extraStorageGb: 0, months: 1, reason: "" });
  const [override, setOverrideForm] = useState({ orgId: "", key: "storage_bytes", value: "", reason: "", expiresAt: "" });
  const [transition, setTransition] = useState<Record<string, { to: string; reason: string; extendDays: string }>>({});
  const reload = useCallback(async () => {
    try {
      setItems((await platformSubscriptions()).items);
      setOverrides((await platformOverrides()).items);
      setRaises((await platformLimitRaise()).items);
    } catch (e) { setError(e instanceof Error ? e.message : label("platform.error")); }
  }, [label]);
  useEffect(() => { void reload(); }, [reload]);
  const run = async (fn: () => Promise<unknown>) => {
    setError(null);
    try { await fn(); await reload(); }
    catch (e) { setError(e instanceof Error ? e.message : label("platform.error")); }
  };
  return (
    <main>
      <h1 className="wdp-title">{label("platform.billing.subsTitle")}</h1>
      <p className="wdp-sub">{label("platform.billing.subsSub")}</p>
      {error ? <p className="wdp-error">{error}</p> : null}

      <div className="wdp-form">
        <strong>{label("platform.billing.assign")}</strong>
        <div className="wdp-form-row">
          <label className="wdp-label">{label("platform.billing.orgId")}<input className="wdp-input" value={assign.orgId} onChange={(e) => setAssign({ ...assign, orgId: e.target.value })} /></label>
          <label className="wdp-label">{label("platform.billing.plan")}
            <select className="wdp-select" value={assign.planCode} onChange={(e) => setAssign({ ...assign, planCode: e.target.value })}>
              <option value="free">free</option><option value="starter">starter</option><option value="team">team</option><option value="business">business</option>
            </select></label>
          <label className="wdp-label">{label("billing.seats")}<input className="wdp-input" type="number" value={assign.seats} onChange={(e) => setAssign({ ...assign, seats: Number(e.target.value) })} /></label>
          <label className="wdp-label">{label("platform.billing.months")}<input className="wdp-input" type="number" value={assign.months} onChange={(e) => setAssign({ ...assign, months: Number(e.target.value) })} /></label>
          <label className="wdp-label">{label("platform.billing.reason")}<input className="wdp-input" value={assign.reason} onChange={(e) => setAssign({ ...assign, reason: e.target.value })} /></label>
        </div>
        <button type="button" className="wdp-btn" onClick={() => run(() => assignSubscription(assign))}>{label("platform.billing.assign")}</button>
      </div>

      {items === null ? <PlatformShimmer variant="rows" rows={4} /> : items.length === 0 ? <p className="wdp-empty">{label("platform.billing.empty")}</p> : items.map((sub) => (
        <div key={sub.id} className="wdp-note">
          <p><b>{sub.organization?.name ?? sub.orgId}</b> — {locale === "ar" ? sub.plan?.nameAr : sub.plan?.nameEn} · {sub.seats} {label("billing.seats")} · <span className="wdp-bytes">{usd(sub.amountMinor)}</span> <StatusBadge status={sub.status} /></p>
          <span>{sub.currentPeriodEnd ? `${label("billing.periodEnd")}: ${new Date(sub.currentPeriodEnd).toLocaleDateString(locale)}` : ""}</span>
          <div className="wdp-form-row" style={{ marginTop: 10 }}>
            <select className="wdp-select" value={transition[sub.id]?.to ?? "ACTIVE"} aria-label={label("platform.billing.transition")}
              onChange={(e) => setTransition({ ...transition, [sub.id]: { to: e.target.value, reason: transition[sub.id]?.reason ?? "", extendDays: transition[sub.id]?.extendDays ?? "" } })}>
              {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
            <input className="wdp-input" type="number" placeholder={label("platform.billing.extendDays")} value={transition[sub.id]?.extendDays ?? ""}
              onChange={(e) => setTransition({ ...transition, [sub.id]: { to: transition[sub.id]?.to ?? "ACTIVE", reason: transition[sub.id]?.reason ?? "", extendDays: e.target.value } })} />
            <input className="wdp-input" placeholder={label("platform.billing.reason")} value={transition[sub.id]?.reason ?? ""}
              onChange={(e) => setTransition({ ...transition, [sub.id]: { to: transition[sub.id]?.to ?? "ACTIVE", reason: e.target.value, extendDays: transition[sub.id]?.extendDays ?? "" } })} />
            <button type="button" className="wdp-btn wdp-btn-ghost" onClick={() => run(() => transitionSubscription(sub.id, {
              to: transition[sub.id]?.to ?? "ACTIVE",
              reason: transition[sub.id]?.reason,
              extendDays: Number(transition[sub.id]?.extendDays || 0),
            }))}>{label("platform.billing.transition")}</button>
          </div>
        </div>
      ))}

      <section className="wdp-section">
        <h2>{label("platform.billing.override")}</h2>
        <div className="wdp-form">
          <div className="wdp-form-row">
            <label className="wdp-label">{label("platform.billing.orgId")}<input className="wdp-input" value={override.orgId} onChange={(e) => setOverrideForm({ ...override, orgId: e.target.value })} /></label>
            <label className="wdp-label">{label("platform.billing.limitKey")}
              <select className="wdp-select" value={override.key} onChange={(e) => setOverrideForm({ ...override, key: e.target.value })}>
                <option value="storage_bytes">storage_bytes</option><option value="seats">seats</option><option value="extra_storage_gb">extra_storage_gb</option>
              </select></label>
            <label className="wdp-label">{label("platform.billing.value")}<input className="wdp-input" type="number" value={override.value} onChange={(e) => setOverrideForm({ ...override, value: e.target.value })} /></label>
            <label className="wdp-label">{label("platform.billing.expiresAt")}<input className="wdp-input" type="date" value={override.expiresAt} onChange={(e) => setOverrideForm({ ...override, expiresAt: e.target.value })} /></label>
            <label className="wdp-label">{label("platform.billing.reason")}<input className="wdp-input" value={override.reason} onChange={(e) => setOverrideForm({ ...override, reason: e.target.value })} /></label>
          </div>
          <button type="button" className="wdp-btn" onClick={() => run(() => setOverride({
            orgId: override.orgId, key: override.key, value: Number(override.value),
            reason: override.reason, expiresAt: override.expiresAt || null,
          }))}>{label("platform.billing.override")}</button>
        </div>
        <h2>{label("platform.billing.overridesTitle")}</h2>
        {overrides.filter((o) => !o.revokedAt).map((o) => (
          <div key={o.id} className="wdp-row">
            <div className="wdp-row-main"><b>{o.organization?.name ?? o.orgId} — {o.key}: {o.value}</b><span>{o.reason}{o.expiresAt ? ` · ${new Date(o.expiresAt).toLocaleDateString(locale)}` : ""}</span></div>
            <button type="button" className="wdp-btn wdp-btn-ghost" onClick={() => run(() => revokeOverride(o.id, { reason: "Revoked from platform subscriptions" }))}>×</button>
          </div>
        ))}
      </section>

      <section className="wdp-section">
        <h2>{label("platform.billing.limitRaiseTitle")}</h2>
        {raises.length === 0 ? <p className="wdp-empty">{label("platform.billing.empty")}</p> : raises.map((r) => (
          <div key={r.id} className="wdp-row">
            <div className="wdp-row-main"><b>{r.organization?.name ?? r.orgId} — {r.key}: {r.requestedValue}</b><span>{r.reason}</span></div>
            <div className="wdp-row-side">
              <StatusBadge status={r.status} />
              {r.status === "PENDING" ? (
                <span className="wdp-actions">
                  <button type="button" className="wdp-btn" onClick={() => run(() => reviewLimitRaise(r.id, { action: "approve" }))}>{label("platform.billing.approve")}</button>
                  <button type="button" className="wdp-btn wdp-btn-ghost" onClick={() => run(() => reviewLimitRaise(r.id, { action: "reject", note: "Declined by platform billing" }))}>{label("platform.billing.reject")}</button>
                </span>
              ) : null}
            </div>
          </div>
        ))}
      </section>
    </main>
  );
}

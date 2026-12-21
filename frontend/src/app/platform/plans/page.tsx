"use client";
import { PlatformShimmer } from "@/components/platform/platform-shimmer";
import { useCallback, useEffect, useState } from "react";
import { useLocale } from "@/components/locale-provider";
import { PlanCards } from "@/components/billing/billing-ui";
import { platformPlans, updatePlanPrice, usd, type PlanView } from "@/lib/api/billing";

export default function PlatformPlansPage() {
  const { label, locale } = useLocale();
  const [plans, setPlans] = useState<PlanView[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [draft, setDraft] = useState<Record<string, { amount: string; reason: string }>>({});
  const reload = useCallback(async () => {
    try { setPlans((await platformPlans()).items); }
    catch (e) { setPlans([]); setError(e instanceof Error ? e.message : label("platform.error")); }
  }, [label]);
  useEffect(() => { void reload(); }, [reload]);
  return (
    <main>
      <h1 className="wdp-title">{label("platform.billing.plansTitle")}</h1>
      <p className="wdp-sub">{label("platform.billing.plansSub")}</p>
      {error ? <p className="wdp-error">{error}</p> : null}
      {notice ? <p>{notice}</p> : null}
      {plans === null ? <PlatformShimmer variant="cards" /> : <PlanCards plans={plans} />}
      {(plans ?? []).map((plan) => (
        <section key={plan.id} className="wdp-section">
          <h2>{locale === "ar" ? plan.nameAr : plan.nameEn} — <span className="wdp-bytes">{usd(plan.price?.amountMinor ?? 0)}</span></h2>
          {(plan.priceHistory ?? []).map((price) => (
            <div key={price.id} className="wdp-row">
              <div className="wdp-row-main"><b className="wdp-bytes">{usd(price.amountMinor)}</b>
                <span>{new Date(price.effectiveFrom).toLocaleString(locale)}{price.effectiveTo ? ` → ${new Date(price.effectiveTo).toLocaleString(locale)}` : ""}</span></div>
            </div>
          ))}
          <div className="wdp-form">
            <div className="wdp-form-row">
              <label className="wdp-label">{label("platform.billing.price")}
                <input className="wdp-input" type="number" min={0} value={draft[plan.id]?.amount ?? ""}
                  onChange={(e) => setDraft({ ...draft, [plan.id]: { amount: e.target.value, reason: draft[plan.id]?.reason ?? "" } })} />
              </label>
              <label className="wdp-label">{label("platform.billing.reason")}
                <input className="wdp-input" value={draft[plan.id]?.reason ?? ""}
                  onChange={(e) => setDraft({ ...draft, [plan.id]: { amount: draft[plan.id]?.amount ?? "", reason: e.target.value } })} />
              </label>
            </div>
            <button type="button" className="wdp-btn" onClick={async () => {
              try {
                await updatePlanPrice(plan.id, { amountMinor: Number(draft[plan.id]?.amount), reason: draft[plan.id]?.reason });
                setNotice(label("platform.saved")); await reload();
              } catch (e) { setPlans([]); setError(e instanceof Error ? e.message : label("platform.error")); }
            }}>{label("platform.billing.updatePrice")}</button>
          </div>
        </section>
      ))}
    </main>
  );
}

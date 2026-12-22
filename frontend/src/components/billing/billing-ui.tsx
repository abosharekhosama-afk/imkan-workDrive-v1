"use client";
import { useLocale } from "@/components/locale-provider";
import { gb, storageGbLabel, usd, type PlanView } from "@/lib/api/billing";
import type { MessageKey } from "@/i18n";

export function StatusBadge({ status }: { status: string }) {
  const { label } = useLocale();
  const key = `billing.status.${status}` as MessageKey;
  let text: string = status;
  try { text = label(key) || status; } catch { text = status; }
  return <span className="wdp-badge">{text}</span>;
}

export function PlanCards({
  plans,
  currentCode,
  actionLabel,
  onChoose,
}: {
  plans: PlanView[];
  currentCode?: string | null;
  actionLabel?: string;
  onChoose?: (plan: PlanView) => void;
}) {
  const { label, locale } = useLocale();
  return (
    <div className="wdp-plan-grid">
      {plans.map((plan) => (
        <article key={plan.id} className="wdp-plan" data-current={plan.code === currentCode}>
          <h3>{locale === "ar" ? plan.nameAr : plan.nameEn}</h3>
          <p className="wdp-plan-desc">{locale === "ar" ? plan.descriptionAr : plan.descriptionEn}</p>
          <p className="wdp-plan-price">
            <strong>{plan.isDefaultFree ? label("pricing.free") : usd(plan.price?.amountMinor ?? 0)}</strong>
            {!plan.isDefaultFree ? <span> {label("pricing.perUserMonth")}</span> : null}
          </p>
          <ul className="wdp-plan-list">
            <li><b className="wdp-bytes">{plan.storageGb !== null ? storageGbLabel(plan.storageGb) : gb(plan.storageBytes)}</b> {label("pricing.storage")}</li>
            {plan.minSeats > 1 ? <li>{label("pricing.minSeats").replace("{n}", String(plan.minSeats))}</li> : null}
            {plan.seatsEntitlement ? <li>{plan.seatsEntitlement} {label("billing.seats")}</li> : null}
            {!plan.isDefaultFree ? <li>{label("pricing.trial")}</li> : null}
            <li>{label("pricing.guestsFree")}</li>
            {!plan.isDefaultFree ? <li>{label("pricing.extraStorage")}</li> : null}
          </ul>
          {plan.code === currentCode ? (
            <span className="wdp-badge wdp-badge-dark">{label("pricing.current")}</span>
          ) : onChoose ? (
            <button type="button" className="wdp-btn" onClick={() => onChoose(plan)}>
              {actionLabel ?? label("pricing.choose")}
            </button>
          ) : null}
        </article>
      ))}
    </div>
  );
}

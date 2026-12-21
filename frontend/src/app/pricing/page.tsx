"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useLocale } from "@/components/locale-provider";
import { PlanCards } from "@/components/billing/billing-ui";
import { PlatformShimmer } from "@/components/platform/platform-shimmer";
import { getPublicPricing, type Pricing } from "@/lib/api/billing";
import "../platform/platform.css";

/** Public pricing, rendered from the same plan data the platform edits. */
export default function PricingPage() {
  const { label } = useLocale();
  const [pricing, setPricing] = useState<Pricing | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    getPublicPricing().then(setPricing).catch(() => setError(label("pricing.error")));
  }, [label]);
  return (
    <div className="wd-platform">
      <div className="wdp-wrap">
        <main>
          <h1 className="wdp-title">{label("pricing.title")}</h1>
          <p className="wdp-sub">{label("pricing.subtitle")}</p>
          {error ? <p className="wdp-error">{error}</p> : null}
          {!pricing && !error ? (
            <PlatformShimmer variant="cards" />
          ) : pricing ? (
            <>
              <PlanCards plans={pricing.plans} onChoose={(plan) => { window.location.href = `/auth/signup?plan=${plan.code}`; }} />
              <p className="wdp-sub">{label("pricing.grace")}</p>
              <div className="wdp-actions">
                <Link className="wdp-btn" href="/auth/signup?plan=starter">{label("pricing.startTrial")}</Link>
              </div>
            </>
          ) : null}
        </main>
      </div>
    </div>
  );
}

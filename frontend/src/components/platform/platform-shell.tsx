"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { useLocale } from "@/components/locale-provider";
import { ApiError } from "@/lib/api/client";
import {
  endOpsImpersonation,
  getOpsImpersonation,
  getPlatformMe,
  type OpsImpersonation,
  type PlatformMe,
} from "@/lib/api/platform";
import type { MessageKey } from "@/i18n";

const PlatformMeContext = createContext<PlatformMe | null>(null);

export function usePlatformMe(): PlatformMe {
  const me = useContext(PlatformMeContext);
  if (!me) throw new Error("Platform shell context missing");
  return me;
}

const NAV: { href: string; key: MessageKey; billing?: boolean }[] = [
  { href: "/platform", key: "platform.nav.dashboard" },
  { href: "/platform/organizations", key: "platform.nav.organizations" },
  { href: "/platform/plans", key: "platform.nav.plans", billing: true },
  { href: "/platform/subscriptions", key: "platform.nav.subscriptions", billing: true },
  { href: "/platform/activations", key: "platform.nav.activations", billing: true },
  { href: "/platform/billing-settings", key: "platform.nav.billingSettings", billing: true },
  { href: "/platform/support", key: "platform.nav.support" },
  { href: "/platform/operations", key: "platform.nav.operations" },
  { href: "/platform/staff", key: "platform.nav.staff" },
  { href: "/platform/audit", key: "platform.nav.audit" },
];

/**
 * Platform admin shell. Direct /platform only — never linked from the
 * organization UI. Non-staff get a forbidden state; the backend guard
 * (403) is the real boundary either way.
 */
export function PlatformShell({ children }: { children: ReactNode }) {
  const { label } = useLocale();
  const pathname = usePathname();
  const [me, setMe] = useState<PlatformMe | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "forbidden" | "error">(
    "loading",
  );
  const [impersonation, setImpersonation] = useState<OpsImpersonation["active"]>(null);

  useEffect(() => {
    let cancelled = false;
    getPlatformMe()
      .then((value) => {
        if (cancelled) return;
        setMe(value);
        setState("ready");
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        if (error instanceof ApiError && (error.status === 403 || error.status === 401)) {
          setState("forbidden");
        } else {
          setState("error");
        }
      });
    getOpsImpersonation()
      .then((value) => {
        if (!cancelled) setImpersonation(value.active);
      })
      .catch(() => {
        // Operations backend may not be deployed yet — no banner, no error.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (state === "forbidden") {
    return (
      <div className="wd-platform">
        <div className="wdp-wrap">
          <div className="wdp-state-card">
            <h1>{label("platform.forbidden.title")}</h1>
            <p>{label("platform.forbidden.body")}</p>
            <Link className="wdp-btn" href="/auth/login">
              {label("platform.signIn")}
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="wd-platform">
      <div className="wdp-wrap">
        <header className="wdp-header">
          <div className="wdp-brand">
            <strong>{label("platform.title")}</strong>
            <span>{label("platform.subtitle")}</span>
          </div>
          <nav className="wdp-nav" aria-label={label("platform.title")}>
            {NAV.filter((item) => !item.billing || !me || ['PLATFORM_OWNER', 'PLATFORM_ADMIN', 'BILLING'].includes(me.role)).map((item) => {
              const active =
                item.href === "/platform"
                  ? pathname === "/platform"
                  : pathname.startsWith(item.href);
              return (
                <Link key={item.href} href={item.href} data-active={active}>
                  {label(item.key)}
                </Link>
              );
            })}
          </nav>
          {me ? (
            <div className="wdp-actor">
              <b>{me.name || me.email}</b>
              {label(`platform.role.${me.role}` as MessageKey)}
            </div>
          ) : null}
        </header>
        {impersonation && pathname !== "/platform/operations" ? (
          <div className="wdp-banner" role="alert">
            <div>
              <strong>{label("platform.ops.impActive")}</strong>
              <span>
                {label("platform.ops.impActiveBody")}{" "}
                {[impersonation.orgName, impersonation.targetEmail]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </div>
            <Link className="wdp-btn" href="/platform/operations">
              {label("platform.nav.operations")}
            </Link>
            <button
              className="wdp-btn"
              type="button"
              onClick={() =>
                endOpsImpersonation()
                  .then(() => setImpersonation(null))
                  .catch(() => undefined)
              }
            >
              {label("platform.ops.impEnd")}
            </button>
          </div>
        ) : null}
        {state === "loading" ? (
          <div className="wdp-skel" aria-label={label("platform.loading")}>
            <i />
            <i />
            <i />
          </div>
        ) : state === "error" || !me ? (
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
        ) : (
          <PlatformMeContext.Provider value={me}>{children}</PlatformMeContext.Provider>
        )}
      </div>
    </div>
  );
}

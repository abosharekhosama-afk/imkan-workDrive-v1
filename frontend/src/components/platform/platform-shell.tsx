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
import { useAppearance } from "@/components/appearance-provider";
import { Icons, type IconName } from "@/components/layout/icons";
import { ApiError } from "@/lib/api/client";
import {
  endOpsImpersonation,
  getOpsImpersonation,
  getPlatformMe,
  type OpsImpersonation,
  type PlatformMe,
} from "@/lib/api/platform";
import type { MessageKey } from "@/i18n";
import { PlatformShimmer } from "./platform-shimmer";

const PlatformMeContext = createContext<PlatformMe | null>(null);

export function usePlatformMe(): PlatformMe {
  const me = useContext(PlatformMeContext);
  if (!me) throw new Error("Platform shell context missing");
  return me;
}

const NAV: { href: string; key: MessageKey; icon: IconName; billing?: boolean }[] = [
  { href: "/platform", key: "platform.nav.dashboard", icon: "grid" },
  { href: "/platform/organizations", key: "platform.nav.organizations", icon: "users" },
  { href: "/platform/plans", key: "platform.nav.plans", icon: "tag", billing: true },
  { href: "/platform/subscriptions", key: "platform.nav.subscriptions", icon: "clock", billing: true },
  { href: "/platform/activations", key: "platform.nav.activations", icon: "check", billing: true },
  { href: "/platform/billing-settings", key: "platform.nav.billingSettings", icon: "gear", billing: true },
  { href: "/platform/support", key: "platform.nav.support", icon: "headset" },
  { href: "/platform/operations", key: "platform.nav.operations", icon: "act" },
  { href: "/platform/staff", key: "platform.nav.staff", icon: "shield" },
  { href: "/platform/audit", key: "platform.nav.audit", icon: "list" },
];

const COLLAPSE_KEY = "workdrive_platform_sidebar_collapsed";

/**
 * Platform admin shell: side sidebar (desktop open, foldable to icons;
 * mobile overlay drawer via menu icon) + header (logo, profile, theme,
 * language). Entry is linked from the main app only for platform staff;
 * the backend guard (403) remains the real boundary for direct visits.
 */
export function PlatformShell({ children }: { children: ReactNode }) {
  const { label, locale, setLocale } = useLocale();
  const appearance = useAppearance();
  const pathname = usePathname();
  const [me, setMe] = useState<PlatformMe | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "forbidden" | "error" | "notReady">("loading");
  const [impersonation, setImpersonation] = useState<OpsImpersonation["active"]>(null);
  const [collapsed, setCollapsed] = useState(false);
  const [drawer, setDrawer] = useState(false);

  useEffect(() => {
    try {
      setCollapsed(localStorage.getItem(COLLAPSE_KEY) === "1");
    } catch { /* private mode */ }
  }, []);

  useEffect(() => setDrawer(false), [pathname]);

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
        } else if (error instanceof ApiError && (error.status === 503 || error.status === 404 || error.status === 405 || error.status === 501)) {
          // Backend not deployed / platform tables not pushed yet.
          setState("notReady");
        } else {
          setState("error");
        }
      });
    getOpsImpersonation()
      .then((value) => {
        if (!cancelled) setImpersonation(value.active);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const toggleCollapsed = () => {
    setCollapsed((value) => {
      try {
        localStorage.setItem(COLLAPSE_KEY, value ? "0" : "1");
      } catch { /* private mode */ }
      return !value;
    });
  };

  const dark =
    appearance.themeMode === "dark" ||
    (appearance.themeMode === "system" &&
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-color-scheme: dark)").matches);

  const navItems = NAV.filter(
    (item) =>
      !item.billing ||
      !me ||
      ["PLATFORM_OWNER", "PLATFORM_ADMIN", "BILLING"].includes(me.role),
  );

  const sidebar = (
    <aside className="wdp-sidebar" data-collapsed={collapsed} data-open={drawer}>
      <nav className="wdp-side-nav" aria-label={label("platform.title")}>
        {navItems.map((item) => {
          const active =
            item.href === "/platform"
              ? pathname === "/platform"
              : pathname.startsWith(item.href);
          const Icon = Icons[item.icon];
          return (
            <Link
              key={item.href}
              href={item.href}
              data-active={active}
              aria-current={active ? "page" : undefined}
              title={collapsed ? label(item.key) : undefined}
              aria-label={label(item.key)}
            >
              <Icon size={19} />
              <span>{label(item.key)}</span>
            </Link>
          );
        })}
      </nav>
      <div className="wdp-side-foot">
        {me ? (
          <Link
            href="/settings"
            className="wdp-side-profile"
            title={collapsed ? me.name || me.email : undefined}
            aria-label={me.name || me.email}
          >
            <span className="wdp-avatar" aria-hidden="true">
              {(me.name || me.email).trim().charAt(0).toUpperCase()}
            </span>
            <span className="wdp-side-profile-text">
              <b>{me.name || me.email}</b>
              <small>{label(`platform.role.${me.role}` as MessageKey)}</small>
            </span>
          </Link>
        ) : null}
        <Link
          href="/files"
          className="wdp-side-back"
          title={collapsed ? label("platform.backToApp") : undefined}
          aria-label={label("platform.backToApp")}
        >
          <Icons.folder size={19} />
          <span>{label("platform.backToApp")}</span>
        </Link>
      </div>
    </aside>
  );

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
    <div className="wd-platform" data-collapsed={collapsed}>
      <header className="wdp-topbar">
        <button
          type="button"
          className="wdp-icon-btn wdp-menu-btn"
          aria-label={label("platform.menu")}
          aria-expanded={drawer}
          onClick={() => setDrawer((v) => !v)}
        >
          <Icons.menu size={20} />
        </button>
        <button
          type="button"
          className="wdp-icon-btn wdp-fold-btn"
          aria-label={label(collapsed ? "platform.expandSidebar" : "platform.collapseSidebar")}
          aria-expanded={!collapsed}
          onClick={toggleCollapsed}
        >
          <Icons.columns size={19} />
        </button>
        <Link href="/platform" className="wdp-logo" aria-label={label("platform.title")}>
          <span className="wdp-logo-mark" aria-hidden="true">IMKAN</span>
          <span className="wdp-logo-text">
            <strong>{label("platform.title")}</strong>
            <small>{label("platform.subtitle")}</small>
          </span>
        </Link>
        <div className="wdp-top-actions">
          <button
            type="button"
            className="wdp-icon-btn"
            aria-label={label("platform.theme")}
            title={label("platform.theme")}
            onClick={() =>
              appearance.setAppearance({ themeMode: dark ? "light" : "dark" }).catch(() => undefined)
            }
          >
            {dark ? <Icons.sun size={19} /> : <Icons.moon size={19} />}
          </button>
          <button
            type="button"
            className="wdp-icon-btn wdp-lang-btn"
            aria-label={label("platform.language")}
            title={label("platform.language")}
            onClick={() => setLocale(locale === "ar" ? "en" : "ar")}
          >
            <Icons.globe size={19} />
            <span>{locale === "ar" ? "EN" : "عربي"}</span>
          </button>
          {me ? (
            <Link href="/settings" className="wdp-top-profile" aria-label={me.name || me.email}>
              <span className="wdp-avatar" aria-hidden="true">
                {(me.name || me.email).trim().charAt(0).toUpperCase()}
              </span>
              <span className="wdp-top-profile-text">
                <b>{me.name || me.email}</b>
                <small>{label(`platform.role.${me.role}` as MessageKey)}</small>
              </span>
            </Link>
          ) : null}
        </div>
      </header>
      {drawer ? (
        <button
          type="button"
          className="wdp-scrim"
          aria-label={label("platform.menu")}
          onClick={() => setDrawer(false)}
        />
      ) : null}
      <div className="wdp-body">
        {sidebar}
        <main className="wdp-main">
          <div className="wdp-wrap">
            {impersonation && pathname !== "/platform/operations" ? (
              <div className="wdp-banner" role="alert">
                <div>
                  <strong>{label("platform.ops.impActive")}</strong>
                  <span>
                    {label("platform.ops.impActiveBody")}{" "}
                    {[impersonation.orgName, impersonation.targetEmail].filter(Boolean).join(" · ")}
                  </span>
                </div>
                <Link className="wdp-btn" href="/platform/operations">
                  {label("platform.nav.operations")}
                </Link>
                <button
                  className="wdp-btn"
                  type="button"
                  onClick={() =>
                    endOpsImpersonation().then(() => setImpersonation(null)).catch(() => undefined)
                  }
                >
                  {label("platform.ops.impEnd")}
                </button>
              </div>
            ) : null}
            {state === "loading" ? (
              <PlatformShimmer variant="kpis" />
            ) : state === "error" || state === "notReady" || !me ? (
              <div className="wdp-state">
                <p>{label(state === "notReady" ? "platform.error.notReady" : "platform.error")}</p>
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
        </main>
      </div>
    </div>
  );
}

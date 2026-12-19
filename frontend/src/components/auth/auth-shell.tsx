"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { useLocale } from "../locale-provider";
import { HairlineGrid, SilkLines } from "../public/illustrations";

/**
 * Auth shell in the public reference style (charcoal / off-white / IMKAN blue
 * diagonal-cut blocks, oversized headline, pill CTAs, hairline grid + silk
 * lines). Presentation only — every page keeps its own logic, validation,
 * Google sign-in and OTP flow through the wd-auth-* classes.
 */
const COPY = {
  en: {
    headA: "Your team's files.",
    headB: "One place.",
    panel: "Team folders with real permissions, an office suite beside your files, and sharing you stay in control of.",
    back: "Back to site",
  },
  ar: {
    headA: "ملفات فريقك.",
    headB: "مكان واحد.",
    panel: "مجلدات فريق بصلاحيات حقيقية، ومكتب بجانب ملفاتك، ومشاركة تبقى أنت المسيطر عليها.",
    back: "عودة إلى الموقع",
  },
} as const;

export function AuthShell({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const { locale } = useLocale();
  const ar = locale === "ar";
  const c = COPY[ar ? "ar" : "en"];
  return (
    <main className="wd-auth-page" dir={ar ? "rtl" : "ltr"}>
      <aside className="wd-auth-panel" aria-hidden={false}>
        <HairlineGrid />
        <SilkLines opacity={0.4} />
        <div className="wd-auth-panel-inner">
          <Link href="/" className="wd-auth-brand" aria-label="IMKAN WorkDrive">
            <span className="wd-auth-brand-seg wd-auth-brand-seg-blue">
              <span className="wd-auth-mark" aria-hidden>I</span>
              <span>IMKAN</span>
            </span>
            <span className="wd-auth-brand-seg wd-auth-brand-seg-char">WorkDrive</span>
          </Link>
          <div className="wd-auth-panel-copy">
            <p className="wd-auth-panel-head">
              {c.headA}
              <br />
              <span>{c.headB}</span>
            </p>
            <div className="wd-auth-panel-diag">
              <p>{c.panel}</p>
            </div>
          </div>
          <Link href="/" className="wd-auth-back">
            {ar ? "→" : "←"} {c.back}
          </Link>
        </div>
      </aside>
      <section className="wd-auth-main">
        <div className="wd-auth-card">
          <h1>{title}</h1>
          {subtitle ? <p className="wd-auth-sub">{subtitle}</p> : null}
          {children}
          {footer ? <div className="wd-auth-footer">{footer}</div> : null}
        </div>
      </section>
    </main>
  );
}

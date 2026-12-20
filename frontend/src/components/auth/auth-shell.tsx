"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { useLocale } from "../locale-provider";

/**
 * Auth shell in the second-reference system (proVantage, Osama's order):
 * black panel with gold eyebrow and sentence-case headline, warm
 * off-white form side, rectangular black primary, blue for focus only.
 * Presentation only — every page keeps its own logic, validation,
 * Google sign-in and OTP flow through the wd-auth-* classes.
 */
const COPY = {
  en: {
    eyebrow: "IMKAN WorkDrive",
    headA: "Your team's files,",
    headB: "in one secure workspace.",
    panel: "Team folders with real permissions, an office suite beside your files, and sharing you stay in control of.",
    checks: ["Tailored team folders", "Comprehensive permissions", "Audited sharing"],
    back: "Back to site",
  },
  ar: {
    eyebrow: "IMKAN WorkDrive",
    headA: "ملفات فريقك،",
    headB: "في مساحة عمل آمنة واحدة.",
    panel: "مجلدات فريق بصلاحيات حقيقية، ومكتب بجانب ملفاتك، ومشاركة تبقى أنت المسيطر عليها.",
    checks: ["مجلدات فريق على المقاس", "صلاحيات شاملة", "مشاركة مدققة"],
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
      <aside className="wd-auth-panel">
        <div className="wd-auth-panel-inner">
          <Link href="/" className="wd-auth-brand" aria-label="IMKAN WorkDrive">
            <span className="wd-auth-mark" aria-hidden>I</span>
            <span>IMKAN WorkDrive</span>
          </Link>
          <div className="wd-auth-panel-copy">
            <p className="wd-auth-eyebrow">{c.eyebrow}</p>
            <p className="wd-auth-panel-head">
              {c.headA}
              <br />
              {c.headB}
            </p>
            <p className="wd-auth-panel-sub">{c.panel}</p>
            <ul className="wd-auth-checks">
              {c.checks.map((item) => (
                <li key={item}>
                  <span className="wd-auth-tick" aria-hidden>
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round"><path d="M4.5 12.5l5 5L19.5 7" /></svg>
                  </span>
                  {item}
                </li>
              ))}
            </ul>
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

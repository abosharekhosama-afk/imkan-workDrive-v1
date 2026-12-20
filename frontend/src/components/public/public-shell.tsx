"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useLocale } from "../locale-provider";
import { UI, type Lang } from "./content";

/**
 * Public design system — second reference (proVantage consulting reel,
 * frame-studied 2026-12-20, Osama's order to apply it fully):
 * warm off-white/white dominant, near-black large sections/cards/buttons,
 * royal blue EXTREMELY sparingly (small uppercase eyebrows + dot,
 * focus/active only — blue is for focus elements, never abundant),
 * gold/mustard third colour in small touches (eyebrow on black, badges),
 * pale lime + warm beige soft card fills. Rectangular small-radius
 * uppercase buttons, sentence-case semibold headings, radius 16-24 cards,
 * flat, generous whitespace. No gradients (except photo label scrims),
 * no glass, no invented proof.
 */
export const CSS = `
.wdpub{--ink:#121212;--black:#101010;--black2:#1A1A18;--off:#FAF9F6;--paper:#FFFFFF;--muted:#6B7280;--muted-d:#A8A29A;--line:#E5E2DA;--line-d:#2C2C29;--blue:#2F6FDE;--gold:#D9A441;--lime:#D8EBC0;--beige:#DCCDB4;--soft:#F3F0E8;background:var(--off);color:var(--ink);font-family:"IBM Plex Sans Arabic","Zoho Puvi",Arial,system-ui,sans-serif;overflow-x:clip}
[data-theme="dark"] .wdpub{--off:#131311;--paper:#1C1C19;--ink:#F4F1EA;--muted:#A8A29A;--line:#2E2E2A;--soft:#201F1C;--lime:#33402A;--beige:#453B2C}
.wdpub *{box-sizing:border-box}
.wdpub a{color:inherit;text-decoration:none}
.wdpub .pub-wrap{max-width:1280px;margin:0 auto;padding-inline:clamp(20px,4vw,48px)}
.wdpub h1,.wdpub h2,.wdpub h3{margin:0;text-wrap:balance;font-weight:600}
.wdpub p{text-wrap:pretty}
.wdpub .pub-display{font-weight:600;line-height:1.08;letter-spacing:-.02em}
[dir="rtl"] .wdpub .pub-display{line-height:1.3;letter-spacing:0}
.wdpub .pub-eyebrow{display:flex;align-items:center;gap:9px;font-size:12px;font-weight:700;letter-spacing:.16em;text-transform:uppercase;color:var(--blue);margin:0 0 22px}
.wdpub .pub-eyebrow::before{content:"";width:7px;height:7px;border-radius:50%;background:var(--blue);flex:none}
.wdpub .pub-eyebrow.is-gold{color:var(--gold)}
.wdpub .pub-eyebrow.is-gold::before{background:var(--gold)}
.wdpub .pub-eyebrow.is-centre{justify-content:center}
[dir="rtl"] .wdpub .pub-eyebrow{letter-spacing:0;text-transform:none;font-size:14px}
.wdpub .pub-label{font-size:11.5px;font-weight:700;letter-spacing:.18em;text-transform:uppercase}
[dir="rtl"] .wdpub .pub-label{letter-spacing:0;font-size:13.5px;text-transform:none}
.wdpub .pub-body{font-size:15.5px;line-height:1.8;color:var(--muted)}
.wdpub .pub-body-d{font-size:15.5px;line-height:1.8;color:var(--muted-d)}
.wdpub .pub-btn{white-space:nowrap;display:inline-flex;align-items:center;justify-content:center;gap:9px;border-radius:9px;padding:15px 30px;font-weight:700;font-size:12.5px;letter-spacing:.1em;text-transform:uppercase;cursor:pointer;border:1.5px solid transparent;font-family:inherit;transition:background .3s,color .3s,border-color .3s,transform .3s cubic-bezier(.22,1,.36,1)}
[dir="rtl"] .wdpub .pub-btn{letter-spacing:0;font-size:15px;text-transform:none;padding:13px 28px}
.wdpub .pub-btn:active{transform:scale(.98)}
.wdpub .pub-btn:focus-visible,.wdpub a:focus-visible,.wdpub button:focus-visible,.wdpub input:focus-visible{outline:2.5px solid var(--blue);outline-offset:3px}
.wdpub .pub-btn-black{background:var(--black);color:#fff}
.wdpub .pub-btn-black:hover{background:#2B2B28}
.wdpub .pub-btn-white{background:#fff;color:#121212}
.wdpub .pub-btn-white:hover{background:var(--beige)}
.wdpub .pub-btn-outline{background:transparent;color:var(--ink);border-color:var(--line)}
.wdpub .pub-btn-outline:hover{border-color:var(--ink)}
.wdpub .pub-btn-outline-d{background:transparent;color:#fff;border-color:#4A4A45}
.wdpub .pub-btn-outline-d:hover{border-color:#fff}
.wdpub .pub-arrow-link{display:inline-flex;align-items:center;gap:9px;font-weight:700;font-size:13px;letter-spacing:.08em;text-transform:uppercase;border-bottom:1.5px solid var(--ink);padding-bottom:4px;transition:gap .3s}
[dir="rtl"] .wdpub .pub-arrow-link{letter-spacing:0;font-size:15px;text-transform:none}
.wdpub .pub-arrow-link:hover{gap:14px}
.wdpub .pub-check{list-style:none;padding:0;margin:0;display:grid;gap:14px}
.wdpub .pub-check li{display:flex;gap:12px;align-items:center;font-weight:600;font-size:15px}
.wdpub .pub-check .pub-tick{flex:none;width:24px;height:24px;border-radius:50%;background:var(--black);color:#fff;display:grid;place-items:center}
.wdpub .pub-check .pub-tick svg{width:12px;height:12px}
.wdpub .pub-check.is-light .pub-tick{background:#fff;color:#121212}
.wdpub .pub-reveal{opacity:0;transform:translateY(28px);transition:opacity .8s cubic-bezier(.22,1,.36,1),transform .8s cubic-bezier(.22,1,.36,1)}
.wdpub .pub-reveal.is-in{opacity:1;transform:none}
@media (prefers-reduced-motion:reduce){.wdpub .pub-reveal{opacity:1;transform:none;transition:none}.wdpub .pub-btn,.wdpub .pub-arrow-link{transition:none}}
.wdpub .pub-menu{position:relative}
.wdpub .pub-menu-panel{position:absolute;top:calc(100% + 12px);inset-inline-start:0;min-width:252px;background:var(--paper);border:1px solid var(--line);border-radius:16px;padding:8px;opacity:0;visibility:hidden;transform:translateY(8px);transition:opacity .25s,transform .25s,visibility .25s;z-index:60}
.wdpub .pub-menu:hover .pub-menu-panel,.wdpub .pub-menu:focus-within .pub-menu-panel{opacity:1;visibility:visible;transform:none}
.wdpub .pub-menu-panel a{display:flex;justify-content:space-between;align-items:center;gap:16px;padding:12px 14px;font-weight:600;font-size:14.5px;border-radius:10px}
.wdpub .pub-menu-panel a:hover{background:var(--soft)}
.wdpub .pub-nav-link{font-weight:600;font-size:14px;padding:10px 14px;border-radius:9px;display:inline-block}
.wdpub .pub-nav-link:hover{background:var(--soft)}
.wdpub .pub-card{border-radius:20px;display:flex;flex-direction:column;transition:transform .45s cubic-bezier(.22,1,.36,1)}
@media (hover:hover) and (prefers-reduced-motion:no-preference){.wdpub a.pub-card:hover{transform:translateY(-5px)}}
.wdpub .pub-badge{display:inline-block;font-size:10px;font-weight:800;letter-spacing:.1em;padding:2.5px 8px;border-radius:999px;background:var(--gold);color:#1A1408;vertical-align:2px;margin-inline-start:8px}
.wdpub .pub-badge.is-soft{background:#33332F;color:#CFC9BB}
[dir="rtl"] .wdpub .pub-badge{letter-spacing:0;font-size:11px}
.wdpub .pub-email{display:flex;gap:10px;flex-wrap:wrap;justify-content:center}
.wdpub .pub-email input{height:54px;flex:1 1 300px;max-width:440px;border-radius:9px;border:1.5px solid #3A3A36;background:#232320;color:#fff;padding:0 18px;font-size:15px;font-family:inherit}
.wdpub .pub-email input::placeholder{color:#8F8B82}
.wdpub .pub-email .pub-btn{height:54px}
@media (max-width:1020px){.wdpub .pub-desktop-nav{display:none!important}.wdpub .pub-mobile-btn{display:grid!important}}
@media (max-width:560px){.wdpub .pub-logo-text{display:none}.wdpub header .pub-btn{padding:10px 16px!important}.wdpub .pub-email input{flex-basis:100%;max-width:none}.wdpub .pub-email .pub-btn{flex:1}}
`;

export function useLang(): Lang {
  const { locale } = useLocale();
  return locale === "ar" ? "ar" : "en";
}

export function Logo({ light = false }: { light?: boolean }) {
  return (
    <Link href="/" aria-label="IMKAN WorkDrive" style={{ display: "inline-flex", alignItems: "center", gap: 11 }}>
      <span aria-hidden style={{ width: 38, height: 38, borderRadius: 10, background: light ? "#fff" : "#101010", color: light ? "#101010" : "#fff", display: "grid", placeItems: "center", fontWeight: 800, fontSize: 19 }}>I</span>
      <span className="pub-logo-text" style={{ fontWeight: 700, fontSize: 16, whiteSpace: "nowrap", color: light ? "#fff" : "var(--ink)" }}>
        IMKAN WorkDrive
      </span>
    </Link>
  );
}

function NavMenu({ label, items }: { label: string; items: [string, string][] }) {
  return (
    <span className="pub-menu">
      <Link href={items[0][1]} className="pub-nav-link">
        {label} <span aria-hidden style={{ fontSize: 10, color: "var(--muted)" }}>▾</span>
      </Link>
      <span className="pub-menu-panel">
        {items.map(([text, href]) => (
          <Link key={href} href={href}>
            <span>{text}</span>
            <span aria-hidden style={{ color: "var(--muted)" }}>→</span>
          </Link>
        ))}
      </span>
    </span>
  );
}

export function PublicShell({ children }: { children: ReactNode }) {
  const lang = useLang();
  const { setLocale } = useLocale();
  const t = UI[lang];
  const ar = lang === "ar";
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const els = root.querySelectorAll(".pub-reveal");
    if (!("IntersectionObserver" in window)) {
      els.forEach((el) => el.classList.add("is-in"));
      return;
    }
    const io = new IntersectionObserver(
      (entries) => entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("is-in"); io.unobserve(e.target); } }),
      { threshold: 0.08 },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [lang]);

  const productItems: [string, string][] = [
    [t.files, "/products/files"], [t.office, "/products/office"], [t.workflows, "/products/workflows"], [t.admin, "/products/admin"],
  ];
  const solutionItems: [string, string][] = [
    [t.teams, "/solutions/teams"], [t.operations, "/solutions/operations"], [t.external, "/solutions/external-sharing"], [t.developers, "/solutions/developers"],
  ];
  const footerCols: [string, [string, string, string?][]][] = [
    [t.products, [[t.files, "/products/files"], [t.office, "/products/office", ar ? "جديد" : "NEW"], [t.workflows, "/products/workflows"], [t.admin, "/products/admin"]]],
    [t.solutions, solutionItems],
    [t.services, [[t.services, "/services"], [t.security, "/security"], [t.help, "/help"]]],
    [ar ? "الشركة" : "Company", [[t.privacy, "/privacy"], [t.terms, "/terms"], [t.signIn, "/auth/login"], [t.create, "/auth/signup"]]],
  ];

  return (
    <div className="wdpub" ref={rootRef}>
      <style>{CSS}</style>
      <a href="#pub-main" className="sr-only">{ar ? "تخطَّ إلى المحتوى" : "Skip to content"}</a>
      <header style={{ position: "sticky", top: 0, zIndex: 50, background: "var(--off)", borderBottom: "1px solid var(--line)" }}>
        <div className="pub-wrap" style={{ display: "flex", alignItems: "center", gap: 18, minHeight: 72, paddingBlock: 10 }}>
          <Logo />
          <nav aria-label={t.products} className="pub-desktop-nav" style={{ display: "flex", alignItems: "center", marginInlineStart: 16 }}>
            <NavMenu label={t.products} items={productItems} />
            <NavMenu label={t.solutions} items={solutionItems} />
            <Link href="/services" className="pub-nav-link">{t.services}</Link>
            <Link href="/security" className="pub-nav-link">{t.security}</Link>
          </nav>
          <span style={{ marginInlineStart: "auto", display: "flex", alignItems: "center", gap: 8 }}>
            <button
              type="button"
              onClick={() => setLocale(ar ? "en" : "ar")}
              aria-label={ar ? "English" : "العربية"}
              style={{ background: "none", border: 0, fontWeight: 700, fontSize: 14, cursor: "pointer", color: "var(--ink)", padding: 8, fontFamily: "inherit" }}
            >
              {ar ? "EN" : "ع"}
            </button>
            <Link href="/auth/login" className="pub-desktop-nav pub-nav-link">{t.signIn}</Link>
            <Link href="/auth/signup" className="pub-btn pub-btn-black" style={{ padding: "12px 24px" }}>{t.create}</Link>
            <button
              type="button"
              className="pub-mobile-btn"
              aria-expanded={open}
              aria-label={open ? t.close : t.menu}
              onClick={() => setOpen(!open)}
              style={{ background: "none", border: 0, fontSize: 23, cursor: "pointer", color: "var(--ink)", display: "none", padding: 8, placeItems: "center" }}
            >
              {open ? "✕" : "☰"}
            </button>
          </span>
        </div>
        {open && (
          <nav aria-label={t.menu} style={{ borderTop: "1px solid var(--line)", padding: "8px 24px 20px", display: "grid" }}>
            {[...productItems, ...solutionItems, [t.services, "/services"] as [string, string], [t.security, "/security"] as [string, string], [t.help, "/help"] as [string, string], [t.signIn, "/auth/login"] as [string, string]].map(([text, href], i) => (
              <Link key={href + i} href={href} onClick={() => setOpen(false)} style={{ padding: "14px 2px", fontWeight: 600, fontSize: 17, borderBottom: "1px solid var(--line)" }}>
                {text}
              </Link>
            ))}
          </nav>
        )}
      </header>

      <main id="pub-main">{children}</main>

      <footer style={{ background: "var(--black)", color: "#EDEAE2" }}>
        <div className="pub-wrap" style={{ paddingBlock: "clamp(56px,7vw,84px)", display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))", gap: 40 }}>
          <div>
            <Logo light />
            <p style={{ color: "var(--muted-d)", lineHeight: 1.8, margin: "18px 0 0", fontSize: 14.5, maxWidth: 260 }}>{t.tagline}</p>
          </div>
          {footerCols.map(([heading, items]) => (
            <nav key={heading} aria-label={heading}>
              <h3 className="pub-label" style={{ color: "#fff", marginBottom: 20 }}>{heading}</h3>
              <div style={{ display: "grid", gap: 13 }}>
                {items.map(([text, href, badge]) => (
                  <Link key={href + text} href={href} style={{ color: "var(--muted-d)", fontWeight: 500, fontSize: 15 }}>
                    {text}
                    {badge ? <span className="pub-badge">{badge}</span> : null}
                  </Link>
                ))}
              </div>
            </nav>
          ))}
        </div>
        <div style={{ borderTop: "1px solid var(--line-d)" }}>
          <div className="pub-wrap" style={{ paddingBlock: 20, display: "flex", flexWrap: "wrap", gap: 16, justifyContent: "space-between", color: "var(--muted-d)", fontSize: 13.5 }}>
            <span>© {new Date().getFullYear()} {t.rights}</span>
            <span style={{ display: "flex", gap: 22 }}>
              <Link href="/privacy">{t.privacy}</Link>
              <Link href="/terms">{t.terms}</Link>
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}

/** Black closing CTA with email entry into signup (reference pattern). */
export function ClosingCta() {
  const lang = useLang();
  const t = UI[lang];
  const ar = lang === "ar";
  return (
    <section style={{ background: "var(--black)", color: "#fff", paddingBlock: "clamp(72px,9vw,120px)" }}>
      <div className="pub-wrap pub-reveal" style={{ textAlign: "center" }}>
        <p className="pub-eyebrow is-gold is-centre">{ar ? "ابدأ اليوم" : "Get started"}</p>
        <h2 className="pub-display" style={{ fontSize: "clamp(34px,4.6vw,58px)", maxWidth: 820, marginInline: "auto" }}>{t.closingTitle}</h2>
        <p style={{ color: "var(--muted-d)", fontSize: 16, lineHeight: 1.8, margin: "22px auto 36px", maxWidth: 520 }}>{t.closingSub}</p>
        <form className="pub-email" action="/auth/signup" method="get">
          <label className="sr-only" htmlFor="pub-cta-email">{ar ? "البريد الإلكتروني" : "Email address"}</label>
          <input id="pub-cta-email" name="email" type="email" required placeholder={ar ? "أدخل بريدك الإلكتروني" : "Enter your email address"} autoComplete="email" />
          <button type="submit" className="pub-btn pub-btn-white">{ar ? "لنبدأ" : "Let's talk"}</button>
        </form>
        <p style={{ marginTop: 26, fontSize: 14.5, color: "var(--muted-d)" }}>
          {ar ? "عندك حساب؟" : "Already have an account?"}{" "}
          <Link href="/auth/login" style={{ color: "#fff", fontWeight: 700, borderBottom: "1.5px solid var(--gold)", paddingBottom: 2 }}>{t.signIn}</Link>
        </p>
      </div>
    </section>
  );
}

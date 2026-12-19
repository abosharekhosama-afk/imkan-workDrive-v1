"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useLocale } from "../locale-provider";
import { UI, type Lang } from "./content";

/**
 * Public design system — reference style (fraxBIT / Tom Builds, frame-studied):
 * charcoal + off-white + one vivid accent (IMKAN blue) in large flat
 * diagonal-cut blocks, monochrome artwork, oversized uppercase grotesque
 * headlines against tiny muted body text, pill buttons, segmented nav,
 * alternating dark / off-white / accent sections. No gradients, no glass,
 * no eyebrow pills, no three-equal-cards.
 */
const CSS = `
.wdpub{--ink:#111214;--charcoal:#1D1E20;--charcoal2:#282828;--off:#F4F1EA;--paper:#FAF8F2;--muted:#6B6E73;--muted-d:#A7A9AD;--line:#DDD8CC;--line-d:#343638;--blue:#2C66DD;--blue-deep:#1B4DB4;background:var(--off);color:var(--ink);font-family:"Zoho Puvi",Arial,"IBM Plex Sans Arabic",system-ui,sans-serif;overflow-x:clip}
[data-theme="dark"] .wdpub{--off:#E9E4D8;--paper:#F1EDE2;--charcoal:#141516;--charcoal2:#1D1E20}
.wdpub *{box-sizing:border-box}
.wdpub a{color:inherit;text-decoration:none}
.wdpub .pub-wrap{max-width:1320px;margin:0 auto;padding-inline:clamp(20px,4vw,56px)}
.wdpub h1,.wdpub h2,.wdpub h3{margin:0;text-wrap:balance}
.wdpub p{text-wrap:pretty}
.wdpub .pub-display{font-weight:800;line-height:.98;letter-spacing:-.015em;text-transform:uppercase}
[dir="rtl"] .wdpub .pub-display{line-height:1.12;letter-spacing:0}
.wdpub .pub-label{font-size:11.5px;font-weight:700;letter-spacing:.22em;text-transform:uppercase}
[dir="rtl"] .wdpub .pub-label{letter-spacing:.04em;font-size:13px}
.wdpub .pub-body{font-size:15.5px;line-height:1.75;color:var(--muted)}
.wdpub .pub-body-d{font-size:15.5px;line-height:1.75;color:var(--muted-d)}
.wdpub .pub-btn{white-space:nowrap;display:inline-flex;align-items:center;justify-content:center;gap:9px;border-radius:999px;padding:15px 32px;font-weight:700;font-size:13.5px;letter-spacing:.09em;text-transform:uppercase;cursor:pointer;border:1.5px solid transparent;transition:background .3s,color .3s,border-color .3s,transform .3s cubic-bezier(.22,1,.36,1)}
[dir="rtl"] .wdpub .pub-btn{letter-spacing:0;font-size:15px;text-transform:none}
.wdpub .pub-btn:active{transform:scale(.97)}
.wdpub .pub-btn:focus-visible,.wdpub a:focus-visible,.wdpub button:focus-visible{outline:3px solid rgba(44,102,221,.55);outline-offset:3px}
.wdpub .pub-btn-blue{background:var(--blue);color:#fff}
.wdpub .pub-btn-blue:hover{background:var(--blue-deep)}
.wdpub .pub-btn-white{background:#fff;color:var(--ink)}
.wdpub .pub-btn-white:hover{background:var(--off)}
.wdpub .pub-btn-ghost-d{background:transparent;color:#fff;border-color:#4A4C4E}
.wdpub .pub-btn-ghost-d:hover{border-color:#fff}
.wdpub .pub-btn-ghost{background:transparent;color:var(--ink);border-color:var(--ink)}
.wdpub .pub-btn-ghost:hover{background:var(--ink);color:var(--off)}
.wdpub .pub-arrow-link{display:inline-flex;align-items:center;gap:10px;font-weight:700;font-size:13px;letter-spacing:.1em;text-transform:uppercase;border-bottom:2px solid var(--blue);padding-bottom:5px;transition:gap .3s,color .3s}
[dir="rtl"] .wdpub .pub-arrow-link{letter-spacing:0;font-size:15px;text-transform:none}
.wdpub .pub-arrow-link:hover{gap:16px;color:var(--blue)}
.wdpub .pub-diag{clip-path:polygon(9% 0,100% 0,100% 100%,0 100%)}
[dir="rtl"] .wdpub .pub-diag{clip-path:polygon(0 0,91% 0,100% 100%,0 100%)}
.wdpub .pub-diag-b{clip-path:polygon(0 0,100% 0,91% 100%,0 100%)}
[dir="rtl"] .wdpub .pub-diag-b{clip-path:polygon(0 0,100% 0,100% 100%,9% 100%)}
.wdpub .pub-reveal{opacity:0;transform:translateY(34px);transition:opacity .8s cubic-bezier(.22,1,.36,1),transform .8s cubic-bezier(.22,1,.36,1)}
.wdpub .pub-reveal.is-in{opacity:1;transform:none}
.wdpub .pub-silk path{stroke-dasharray:1400;stroke-dashoffset:1400;animation:wdpubDraw 3.2s cubic-bezier(.22,1,.36,1) forwards}
@keyframes wdpubDraw{to{stroke-dashoffset:0}}
.wdpub .pub-drift{animation:wdpubDrift 9s ease-in-out infinite}
@keyframes wdpubDrift{0%,100%{transform:translateY(0)}50%{transform:translateY(-14px)}}
@media (prefers-reduced-motion:reduce){.wdpub .pub-reveal{opacity:1;transform:none;transition:none}.wdpub .pub-silk path{stroke-dashoffset:0;animation:none}.wdpub .pub-drift{animation:none}.wdpub .pub-btn,.wdpub .pub-arrow-link{transition:none}}
.wdpub .pub-menu{position:relative}
.wdpub .pub-menu-panel{position:absolute;top:calc(100% + 14px);inset-inline-start:0;min-width:250px;background:var(--charcoal2);border:1px solid var(--line-d);padding:8px;opacity:0;visibility:hidden;transform:translateY(8px);transition:opacity .25s,transform .25s,visibility .25s;z-index:60}
.wdpub .pub-menu:hover .pub-menu-panel,.wdpub .pub-menu:focus-within .pub-menu-panel{opacity:1;visibility:visible;transform:none}
.wdpub .pub-menu-panel a{display:flex;justify-content:space-between;align-items:center;padding:12px 14px;font-weight:600;font-size:14.5px;color:#EDEEF2;border-bottom:1px solid var(--line-d)}
.wdpub .pub-menu-panel a:last-child{border-bottom:0}
.wdpub .pub-menu-panel a:hover{color:#fff;background:var(--blue)}
.wdpub .pub-bento{display:grid;grid-template-columns:repeat(12,1fr);gap:14px}
.wdpub .pub-bento>*{min-width:0}
@media (max-width:900px){.wdpub .pub-bento{grid-template-columns:repeat(6,1fr)}}
@media (max-width:560px){.wdpub .pub-bento{grid-template-columns:1fr}.wdpub .pub-bento>*{grid-column:span 1!important}}
.wdpub .pub-card{border-radius:18px;padding:clamp(24px,3vw,38px);display:flex;flex-direction:column;transition:transform .45s cubic-bezier(.22,1,.36,1)}
@media (hover:hover) and (prefers-reduced-motion:no-preference){.wdpub a.pub-card:hover{transform:translateY(-6px)}}
.wdpub .pub-row-link{display:flex;align-items:baseline;gap:clamp(16px,3vw,40px);padding:clamp(22px,3vw,34px) 4px;border-bottom:1px solid var(--line-d);transition:padding-inline-start .35s cubic-bezier(.22,1,.36,1),color .3s}
.wdpub .pub-row-link:hover{padding-inline-start:16px;color:#fff}
.wdpub .pub-row-link:hover .pub-row-arrow{color:var(--blue);transform:translateX(4px)}
[dir="rtl"] .wdpub .pub-row-link:hover .pub-row-arrow{transform:translateX(-4px)}
.wdpub .pub-row-arrow{transition:transform .35s,color .3s;flex:none}
`;

export function useLang(): Lang {
  const { locale } = useLocale();
  return locale === "ar" ? "ar" : "en";
}

export function Logo({ light = true }: { light?: boolean }) {
  return (
    <Link href="/" aria-label="IMKAN WorkDrive" style={{ display: "inline-flex", alignItems: "center", gap: 12 }}>
      <span aria-hidden style={{ width: 40, height: 40, background: "#2C66DD", color: "#fff", display: "grid", placeItems: "center", fontWeight: 800, fontSize: 21, clipPath: "polygon(0 0,100% 0,100% 78%,78% 100%,0 100%)" }}>I</span>
      <span className="pub-logo-text" style={{ fontWeight: 800, fontSize: 16, letterSpacing: ".14em", textTransform: "uppercase", whiteSpace: "nowrap", color: light ? "#fff" : "var(--ink)" }}>
        IMKAN<span style={{ color: "#2C66DD" }}> / </span>WorkDrive
      </span>
    </Link>
  );
}

function NavMenu({ label, items }: { label: string; items: [string, string][] }) {
  return (
    <span className="pub-menu">
      <Link href={items[0][1]} style={{ fontWeight: 600, fontSize: 13, letterSpacing: ".1em", textTransform: "uppercase", padding: "10px 16px", display: "inline-block", color: "#EDEEF2" }}>
        {label} <span aria-hidden style={{ fontSize: 10, color: "#2C66DD" }}>▾</span>
      </Link>
      <span className="pub-menu-panel">
        {items.map(([text, href], i) => (
          <Link key={href} href={href}>
            <span>{text}</span>
            <span aria-hidden style={{ fontSize: 11, opacity: 0.55 }}>0{i + 1}</span>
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
      { threshold: 0.1 },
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

  return (
    <div className="wdpub" ref={rootRef}>
      <style>{CSS}</style>
      <a href="#pub-main" className="sr-only">{lang === "ar" ? "تخطَّ إلى المحتوى" : "Skip to content"}</a>
      <header style={{ position: "sticky", top: 0, zIndex: 50, background: "var(--charcoal)", borderBottom: "1px solid var(--line-d)" }}>
        <div className="pub-wrap" style={{ display: "flex", alignItems: "center", gap: 26, minHeight: 72, paddingBlock: 10 }}>
          <Logo />
          {/* segmented nav pill — blue segment + charcoal segment, as reference */}
          <nav aria-label={t.products} className="pub-desktop-nav" style={{ display: "flex", alignItems: "center", marginInlineStart: 14, border: "1px solid var(--line-d)", borderRadius: 999, padding: 4, background: "#161718" }}>
            <span style={{ background: "var(--blue)", borderRadius: 999, display: "inline-flex" }}>
              <NavMenu label={t.products} items={productItems} />
            </span>
            <NavMenu label={t.solutions} items={solutionItems} />
            <Link href="/services" style={{ fontWeight: 600, fontSize: 13, letterSpacing: ".1em", textTransform: "uppercase", padding: "10px 16px", color: "#EDEEF2" }}>{t.services}</Link>
            <Link href="/security" style={{ fontWeight: 600, fontSize: 13, letterSpacing: ".1em", textTransform: "uppercase", padding: "10px 16px", color: "#EDEEF2" }}>{t.security}</Link>
          </nav>
          <span style={{ marginInlineStart: "auto", display: "flex", alignItems: "center", gap: 16 }}>
            <button
              type="button"
              onClick={() => setLocale(lang === "ar" ? "en" : "ar")}
              aria-label={lang === "ar" ? "English" : "العربية"}
              style={{ background: "none", border: 0, fontWeight: 700, fontSize: 14, cursor: "pointer", color: "#EDEEF2", padding: 6 }}
            >
              {lang === "ar" ? "EN" : "ع"}
            </button>
            <Link href="/auth/login" className="pub-desktop-nav" style={{ fontWeight: 600, fontSize: 13, letterSpacing: ".1em", textTransform: "uppercase", color: "#EDEEF2" }}>{t.signIn}</Link>
            <Link href="/auth/signup" className="pub-btn pub-btn-white" style={{ padding: "11px 24px" }}>{t.create}</Link>
            <button
              type="button"
              className="pub-mobile-btn"
              aria-expanded={open}
              aria-label={open ? t.close : t.menu}
              onClick={() => setOpen(!open)}
              style={{ background: "none", border: 0, fontSize: 24, cursor: "pointer", color: "#fff", display: "none", padding: 6 }}
            >
              {open ? "✕" : "☰"}
            </button>
          </span>
        </div>
        {open && (
          <nav aria-label={t.menu} style={{ borderTop: "1px solid var(--line-d)", padding: "10px 24px 22px", display: "grid" }}>
            {[...productItems, ...solutionItems, [t.services, "/services"] as [string, string], [t.security, "/security"] as [string, string], [t.help, "/help"] as [string, string], [t.signIn, "/auth/login"] as [string, string]].map(([text, href], i) => (
              <Link key={href + i} href={href} onClick={() => setOpen(false)} style={{ padding: "14px 4px", fontWeight: 700, fontSize: 18, color: "#fff", borderBottom: "1px solid var(--line-d)", display: "flex", justifyContent: "space-between" }}>
                {text}<span aria-hidden style={{ color: "var(--blue)", fontSize: 12 }}>0{i + 1}</span>
              </Link>
            ))}
          </nav>
        )}
        <style>{`@media (max-width:560px){.wdpub .pub-logo-text{font-size:12.5px!important;letter-spacing:.08em!important}}@media (max-width:1020px){.wdpub .pub-desktop-nav{display:none!important}.wdpub .pub-mobile-btn{display:block!important}.wdpub header .pub-btn{padding:9px 16px!important}}`}</style>
      </header>

      <main id="pub-main">{children}</main>

      <footer style={{ background: "var(--ink)", color: "#EDEEF2", overflow: "hidden" }}>
        <div className="pub-wrap" style={{ paddingTop: 72 }}>
          <p className="pub-label" style={{ color: "var(--blue)", margin: "0 0 18px" }}>{t.tagline}</p>
          <div aria-hidden className="pub-display" style={{ fontSize: "clamp(52px,10.5vw,152px)", color: "#fff", whiteSpace: "nowrap", lineHeight: 0.92 }}>
            Work<span style={{ color: "var(--blue)" }}>Drive</span>
          </div>
        </div>
        <div className="pub-wrap" style={{ paddingBlock: 56, display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))", gap: 36, borderTop: "1px solid var(--line-d)", marginTop: 48 }}>
          <div>
            <Logo />
            <p style={{ color: "var(--muted-d)", lineHeight: 1.75, margin: "18px 0 0", fontSize: 14.5 }}>{t.tagline}</p>
          </div>
          {[
            [t.products, productItems],
            [t.solutions, solutionItems],
            [t.services, [[t.services, "/services"], [t.security, "/security"], [t.help, "/help"]] as [string, string][]],
            [lang === "ar" ? "الشركة" : "Company", [[t.privacy, "/privacy"], [t.terms, "/terms"], [t.signIn, "/auth/login"], [t.create, "/auth/signup"]] as [string, string][]],
          ].map(([heading, items]) => (
            <nav key={heading as string} aria-label={heading as string}>
              <h3 className="pub-label" style={{ color: "var(--muted-d)", marginBottom: 18 }}>{heading as string}</h3>
              <div style={{ display: "grid", gap: 12 }}>
                {(items as [string, string][]).map(([text, href]) => (
                  <Link key={href} href={href} style={{ color: "#EDEEF2", fontWeight: 500, fontSize: 15 }}>{text}</Link>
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

/** Closing CTA on a full accent block with a diagonal top cut. */
export function ClosingCta() {
  const lang = useLang();
  const t = UI[lang];
  return (
    <section className="pub-reveal" style={{ background: "var(--blue)", color: "#fff", clipPath: "polygon(0 3.2vw,100% 0,100% 100%,0 100%)", paddingTop: "calc(3.2vw + 72px)", paddingBottom: 88 }}>
      <div className="pub-wrap" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(300px,1fr))", gap: 40, alignItems: "end" }}>
        <h2 className="pub-display" style={{ fontSize: "clamp(38px,5.6vw,76px)", maxWidth: 760 }}>{t.closingTitle}</h2>
        <div>
          <p style={{ color: "#D8E5FC", fontSize: 16.5, lineHeight: 1.8, margin: "0 0 28px", maxWidth: 420 }}>{t.closingSub}</p>
          <span style={{ display: "inline-flex", gap: 14, flexWrap: "wrap" }}>
            <Link href="/auth/signup" className="pub-btn pub-btn-white">{t.create}</Link>
            <Link href="/auth/login" className="pub-btn pub-btn-ghost-d">{t.signIn}</Link>
          </span>
        </div>
      </div>
    </section>
  );
}

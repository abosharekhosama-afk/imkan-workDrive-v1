"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useLocale } from "../locale-provider";
import { UI, type Lang } from "./content";

const CSS = `
.wdpub{--pub-bg:#ffffff;--pub-band:#F4F7FE;--pub-band2:#EFF6F3;--pub-ink:#17191D;--pub-muted:#4F5560;--pub-line:#E4E8F0;--pub-card:#ffffff;--pub-blue:#2C66DD;--pub-blue-dark:#184091;--pub-charcoal:#282828;background:var(--pub-bg);color:var(--pub-ink);font-family:"Zoho Puvi",Arial,"IBM Plex Sans Arabic",system-ui,sans-serif}
[data-theme="dark"] .wdpub{--pub-bg:#14161A;--pub-band:#1B1F27;--pub-band2:#182420;--pub-ink:#F2F4F8;--pub-muted:#B9C0CC;--pub-line:#2C323D;--pub-card:#1E222B}
.wdpub *{box-sizing:border-box}
.wdpub a{color:inherit;text-decoration:none}
.wdpub .pub-wrap{max-width:1200px;margin:0 auto;padding-inline:24px}
.wdpub .pub-btn{white-space:nowrap;display:inline-flex;align-items:center;justify-content:center;gap:8px;border-radius:10px;padding:14px 28px;font-weight:700;font-size:16px;transition:transform .3s cubic-bezier(.22,1,.36,1),background .3s,box-shadow .3s;cursor:pointer;border:0}
.wdpub .pub-btn:active{transform:scale(.98)}
.wdpub .pub-btn:focus-visible,.wdpub a:focus-visible,.wdpub button:focus-visible{outline:3px solid rgba(44,102,221,.45);outline-offset:2px}
.wdpub .pub-btn-blue{background:var(--pub-blue);color:#fff}
.wdpub .pub-btn-blue:hover{background:var(--pub-blue-dark);box-shadow:0 10px 24px rgba(44,102,221,.28)}
.wdpub .pub-btn-black{background:#17191D;color:#fff}
.wdpub .pub-btn-black:hover{background:#000;box-shadow:0 10px 24px rgba(0,0,0,.25)}
[data-theme="dark"] .wdpub .pub-btn-black{background:#F2F4F8;color:#17191D}
.wdpub .pub-link{color:var(--pub-blue);font-weight:600}
.wdpub .pub-link:hover{text-decoration:underline;text-underline-offset:4px}
.wdpub h1,.wdpub h2,.wdpub h3{letter-spacing:-.01em;text-wrap:balance;margin:0}
.wdpub p{text-wrap:pretty}
.wdpub .pub-reveal{opacity:0;transform:translateY(28px);transition:opacity .7s cubic-bezier(.22,1,.36,1),transform .7s cubic-bezier(.22,1,.36,1)}
.wdpub .pub-reveal.is-in{opacity:1;transform:none}
.wdpub .wdpub-float{animation:wdpubFloat 5s ease-in-out infinite}
.wdpub .wdpub-float-late{animation:wdpubFloat 6s ease-in-out -2.5s infinite}
@keyframes wdpubFloat{0%,100%{transform:translateY(0)}50%{transform:translateY(-10px)}}
.wdpub .wdpub-spin-slow{animation:wdpubSpin 26s linear infinite}
@keyframes wdpubSpin{to{transform:rotate(360deg)}}
.wdpub .pub-tilt{transition:transform .5s cubic-bezier(.22,1,.36,1)}
@media (hover:hover) and (prefers-reduced-motion:no-preference){.wdpub .pub-tilt:hover{transform:perspective(1100px) rotateX(2deg) rotateY(-2.5deg) translateY(-4px)}}
@media (prefers-reduced-motion:reduce){.wdpub .pub-reveal{opacity:1;transform:none;transition:none}.wdpub .wdpub-float,.wdpub .wdpub-float-late,.wdpub .wdpub-spin-slow{animation:none}.wdpub .pub-btn,.wdpub .pub-tilt{transition:none}}
.wdpub .pub-menu{position:relative}
.wdpub .pub-menu-panel{position:absolute;top:calc(100% + 10px);inset-inline-start:0;min-width:230px;background:var(--pub-card);border:1px solid var(--pub-line);border-radius:16px;box-shadow:0 18px 44px rgba(15,23,42,.14);padding:8px;opacity:0;visibility:hidden;transform:translateY(6px);transition:opacity .25s,transform .25s,visibility .25s;z-index:60}
.wdpub .pub-menu:hover .pub-menu-panel,.wdpub .pub-menu:focus-within .pub-menu-panel{opacity:1;visibility:visible;transform:none}
.wdpub .pub-menu-panel a{display:block;padding:10px 14px;border-radius:10px;font-weight:600;font-size:15px}
.wdpub .pub-menu-panel a:hover{background:var(--pub-band);color:var(--pub-blue)}
.wdpub .pub-pill{display:inline-flex;padding:9px 18px;border:1.5px solid var(--pub-line);border-radius:999px;font-weight:600;font-size:15px;background:var(--pub-card);transition:border-color .25s,color .25s,transform .25s}
.wdpub .pub-pill:hover{border-color:var(--pub-blue);color:var(--pub-blue);transform:translateY(-2px)}
`;

export function useLang(): Lang {
  const { locale } = useLocale();
  return locale === "ar" ? "ar" : "en";
}

export function Logo() {
  return (
    <Link href="/" aria-label="IMKAN WorkDrive" style={{ display: "inline-flex", alignItems: "center", gap: 10 }}>
      <span aria-hidden style={{ width: 38, height: 38, borderRadius: 10, background: "#2C66DD", color: "#fff", display: "grid", placeItems: "center", fontWeight: 800, fontSize: 20 }}>I</span>
      <span style={{ fontWeight: 800, fontSize: 19, letterSpacing: ".02em" }}>
        IMKAN <span style={{ color: "#2C66DD" }}>WorkDrive</span>
      </span>
    </Link>
  );
}

function NavMenu({ label, items }: { label: string; items: [string, string][] }) {
  return (
    <span className="pub-menu">
      <Link href={items[0][1]} style={{ fontWeight: 600, fontSize: 15.5, padding: "8px 4px", display: "inline-block" }}>
        {label} <span aria-hidden style={{ fontSize: 11 }}>▾</span>
      </Link>
      <span className="pub-menu-panel">
        {items.map(([text, href]) => (
          <Link key={href} href={href}>{text}</Link>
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
      { threshold: 0.12 },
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
      <header style={{ position: "sticky", top: 0, zIndex: 50, background: "var(--pub-bg)", borderBottom: "1px solid var(--pub-line)" }}>
        <div className="pub-wrap" style={{ display: "flex", alignItems: "center", gap: 28, height: 68 }}>
          <Logo />
          <nav aria-label={t.products} className="pub-desktop-nav" style={{ display: "flex", gap: 22, alignItems: "center", marginInlineStart: 12 }}>
            <NavMenu label={t.products} items={productItems} />
            <NavMenu label={t.solutions} items={solutionItems} />
            <Link href="/services" style={{ fontWeight: 600, fontSize: 15.5 }}>{t.services}</Link>
            <Link href="/security" style={{ fontWeight: 600, fontSize: 15.5 }}>{t.security}</Link>
          </nav>
          <span style={{ marginInlineStart: "auto", display: "flex", alignItems: "center", gap: 18 }}>
            <button
              type="button"
              onClick={() => setLocale(lang === "ar" ? "en" : "ar")}
              aria-label={lang === "ar" ? "English" : "العربية"}
              style={{ background: "none", border: 0, fontWeight: 700, fontSize: 15, cursor: "pointer", color: "inherit", padding: 6 }}
            >
              {lang === "ar" ? "EN" : "ع"}
            </button>
            <Link href="/auth/login" className="pub-desktop-nav" style={{ fontWeight: 600, fontSize: 15.5 }}>{t.signIn}</Link>
            <Link href="/auth/signup" className="pub-btn pub-btn-blue" style={{ padding: "10px 20px", fontSize: 15 }}>{t.create}</Link>
            <button
              type="button"
              className="pub-mobile-btn"
              aria-expanded={open}
              aria-label={open ? t.close : t.menu}
              onClick={() => setOpen(!open)}
              style={{ background: "none", border: 0, fontSize: 24, cursor: "pointer", color: "inherit", display: "none", padding: 6 }}
            >
              {open ? "✕" : "☰"}
            </button>
          </span>
        </div>
        {open && (
          <nav aria-label={t.menu} style={{ borderTop: "1px solid var(--pub-line)", padding: "12px 24px 20px", display: "grid", gap: 4 }}>
            {[...productItems, ...solutionItems, [t.services, "/services"] as [string, string], [t.security, "/security"] as [string, string], [t.help, "/help"] as [string, string], [t.signIn, "/auth/login"] as [string, string]].map(([text, href], i) => (
              <Link key={href + i} href={href} onClick={() => setOpen(false)} style={{ padding: "11px 6px", fontWeight: 600, borderBottom: "1px solid var(--pub-line)" }}>{text}</Link>
            ))}
          </nav>
        )}
        <style>{`@media (max-width:860px){.wdpub .pub-desktop-nav{display:none!important}.wdpub .pub-mobile-btn{display:block!important}.wdpub header .pub-btn{padding:9px 14px!important;font-size:14px!important}}`}</style>
      </header>

      <main id="pub-main">{children}</main>

      <footer style={{ background: "#282828", color: "#EDEEF2" }}>
        <div className="pub-wrap" style={{ paddingBlock: 56, display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))", gap: 36 }}>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 14 }}>
              <span aria-hidden style={{ width: 36, height: 36, borderRadius: 10, background: "#2C66DD", color: "#fff", display: "grid", placeItems: "center", fontWeight: 800, fontSize: 19 }}>I</span>
              <strong>IMKAN WorkDrive</strong>
            </div>
            <p style={{ color: "#B9BDC7", lineHeight: 1.7, margin: 0 }}>{t.tagline}</p>
          </div>
          {[
            [t.products, productItems],
            [t.solutions, solutionItems],
            [t.services, [[t.services, "/services"], [t.security, "/security"], [t.help, "/help"]] as [string, string][]],
            [lang === "ar" ? "الشركة" : "Company", [[t.privacy, "/privacy"], [t.terms, "/terms"], [t.signIn, "/auth/login"], [t.create, "/auth/signup"]] as [string, string][]],
          ].map(([heading, items]) => (
            <nav key={heading as string} aria-label={heading as string}>
              <h3 style={{ fontSize: 14, textTransform: "uppercase", letterSpacing: ".08em", color: "#9AA1AF", marginBottom: 16 }}>{heading as string}</h3>
              <div style={{ display: "grid", gap: 11 }}>
                {(items as [string, string][]).map(([text, href]) => (
                  <Link key={href} href={href} style={{ color: "#EDEEF2", fontWeight: 500 }}>{text}</Link>
                ))}
              </div>
            </nav>
          ))}
        </div>
        <div style={{ borderTop: "1px solid #3A3A3A" }}>
          <div className="pub-wrap" style={{ paddingBlock: 20, display: "flex", flexWrap: "wrap", gap: 16, justifyContent: "space-between", color: "#9AA1AF", fontSize: 14 }}>
            <span>© {new Date().getFullYear()} {t.rights}</span>
            <span style={{ display: "flex", gap: 20 }}>
              <Link href="/privacy">{t.privacy}</Link>
              <Link href="/terms">{t.terms}</Link>
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}

export function ClosingCta() {
  const lang = useLang();
  const t = UI[lang];
  return (
    <section className="pub-reveal" style={{ textAlign: "center", paddingBlock: 96 }}>
      <div className="pub-wrap">
        <h2 style={{ fontSize: "clamp(30px,4.5vw,44px)", fontWeight: 800, maxWidth: 680, marginInline: "auto" }}>{t.closingTitle}</h2>
        <p style={{ color: "var(--pub-muted)", fontSize: 18, lineHeight: 1.7, maxWidth: 560, margin: "18px auto 30px" }}>{t.closingSub}</p>
        <span style={{ display: "inline-flex", gap: 14, flexWrap: "wrap", justifyContent: "center" }}>
          <Link href="/auth/signup" className="pub-btn pub-btn-blue">{t.create}</Link>
          <Link href="/auth/login" className="pub-btn pub-btn-black">{t.signIn}</Link>
        </span>
      </div>
    </section>
  );
}

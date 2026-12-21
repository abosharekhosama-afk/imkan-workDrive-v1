"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useLocale } from "../locale-provider";
import { UI, type Lang } from "./content";

/**
 * Public design system — Grok product page reference
 * (https://grok.com/product/grok, live-studied 2026-12-21, Osama's order:
 * same design exactly, clean; remove the first-letter tile beside the
 * header logo). Entirely light warm off-white #F8F8F6, ink #0A0A0A,
 * muted #6A6A69, filled cards #F2F1EE, mock white #FDFDFC, hairline
 * dividers #E9E9E7 with a short black tick at the start, black pill
 * buttons (36px) + outline pills, container 1136px, 3-column grid
 * 362px/24px gutters, colour only in tiny mock details and one blue
 * accent (closing send button). No dark sections, no gradients in
 * chrome, very little shadow. Dark theme = coherent inversion of the
 * same tokens (reference is light-only).
 */
export const CSS = `
.wdpub{--ink:#0A0A0A;--off:#F8F8F6;--paper:#FDFDFC;--card:#F2F1EE;--tray:#ECEAE4;--muted:#6A6A69;--line:#E9E9E7;--btn-line:#DCDCDB;--btn-hover:#ECECEA;--tab:#E8E6E0;--blue:#1287E8;background:var(--off);color:var(--ink);font-family:"IBM Plex Sans Arabic",Inter,"Helvetica Neue",Arial,system-ui,sans-serif;overflow-x:clip;-webkit-font-smoothing:antialiased}
[data-theme="dark"] .wdpub{--ink:#F4F4F1;--off:#111110;--paper:#1B1B19;--card:#1E1E1B;--tray:#232320;--muted:#A3A39E;--line:#2A2A27;--btn-line:#3A3A36;--btn-hover:#262623;--tab:#2C2C28}
.wdpub *{box-sizing:border-box}
.wdpub a{color:inherit;text-decoration:none}
.wdpub .pub-wrap{max-width:1136px;margin:0 auto;padding-inline:24px}
.wdpub h1,.wdpub h2,.wdpub h3{margin:0;text-wrap:balance;font-weight:600;letter-spacing:-.02em}
[dir="rtl"] .wdpub h1,[dir="rtl"] .wdpub h2,[dir="rtl"] .wdpub h3{letter-spacing:0}
.wdpub p{text-wrap:pretty}
.wdpub .pub-h1{font-size:clamp(42px,5.6vw,72px);line-height:1.08;font-weight:600;letter-spacing:-.03em}
[dir="rtl"] .wdpub .pub-h1{line-height:1.28;letter-spacing:0}
.wdpub .pub-h2{font-size:clamp(30px,3.6vw,40px);line-height:1.2}
[dir="rtl"] .wdpub .pub-h2{line-height:1.45}
.wdpub .pub-h3{font-size:24px;line-height:1.3}
.wdpub .pub-eyebrow{font-size:12.5px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--muted);margin:0}
[dir="rtl"] .wdpub .pub-eyebrow{letter-spacing:0;text-transform:none;font-size:14px}
.wdpub .pub-sub{font-size:16.5px;line-height:1.6;color:var(--muted);margin:0}
.wdpub .pub-body{font-size:15px;line-height:1.6;color:var(--muted);margin:0}
.wdpub .pub-btn{white-space:nowrap;display:inline-flex;align-items:center;justify-content:center;gap:8px;height:36px;border-radius:999px;padding:0 18px;font-weight:500;font-size:14px;cursor:pointer;border:1px solid transparent;font-family:inherit;transition:background .25s,color .25s,border-color .25s}
.wdpub .pub-btn:active{transform:scale(.98)}
.wdpub .pub-btn:focus-visible,.wdpub a:focus-visible,.wdpub button:focus-visible,.wdpub input:focus-visible{outline:2px solid var(--ink);outline-offset:2px;border-radius:6px}
.wdpub .pub-btn-black{background:#0A0A0A;color:#fff}
[data-theme="dark"] .wdpub .pub-btn-black{background:#F4F4F1;color:#0A0A0A}
.wdpub .pub-btn-black:hover{background:#222221}
[data-theme="dark"] .wdpub .pub-btn-black:hover{background:#D8D8D3}
.wdpub .pub-btn-outline{background:transparent;color:var(--ink);border-color:var(--btn-line)}
.wdpub .pub-btn-outline:hover{background:var(--btn-hover);border-color:#D0D0CE}
.wdpub .pub-arrow-link{display:inline-flex;align-items:center;gap:6px;font-weight:500;font-size:15px;transition:gap .25s}
.wdpub .pub-arrow-link:hover{gap:10px}
.wdpub .pub-divider{height:1px;background:var(--line);position:relative;border:0;margin:0}
.wdpub .pub-divider::before{content:"";position:absolute;inset-inline-start:0;top:0;width:8px;height:1px;background:var(--ink)}
.wdpub .pub-section{padding-block:28px 104px}
.wdpub .pub-section-head{display:flex;align-items:flex-end;justify-content:space-between;gap:24px;margin-bottom:44px}
.wdpub .pub-section-head .pub-eyebrow{margin-bottom:14px}
.wdpub .pub-section-head .pub-sub{margin-top:16px;max-width:560px}
.wdpub .pub-grid3{display:grid;grid-template-columns:repeat(3,1fr);gap:24px}
.wdpub .pub-card{background:var(--card);border-radius:24px;padding:30px;display:flex;flex-direction:column;overflow:hidden;position:relative}
.wdpub .pub-card.is-dashed{background:transparent;border:1.5px dashed var(--btn-line)}
.wdpub .pub-tabs{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:24px}
.wdpub .pub-tab{border:0;background:transparent;color:var(--muted);font-family:inherit;font-size:14.5px;font-weight:500;padding:8px 16px;border-radius:999px;cursor:pointer;transition:background .25s,color .25s}
.wdpub .pub-tab:hover{color:var(--ink)}
.wdpub .pub-tab[aria-selected="true"]{background:var(--tab);color:var(--ink);font-weight:600}
.wdpub .pub-caption{display:flex;justify-content:space-between;gap:20px;margin-top:20px;font-size:14.5px}
.wdpub .pub-caption b{font-weight:600}
.wdpub .pub-caption span{color:var(--muted)}
.wdpub .pub-check{list-style:none;padding:0;margin:0;display:grid;gap:12px}
.wdpub .pub-check li{display:flex;gap:10px;align-items:flex-start;font-size:15px;line-height:1.55;color:var(--muted)}
.wdpub .pub-check li b{color:var(--ink);font-weight:600}
.wdpub .pub-tick{flex:none;width:20px;height:20px;border-radius:50%;background:#0A0A0A;color:#fff;display:grid;place-items:center;margin-top:1px}
[data-theme="dark"] .wdpub .pub-tick{background:#F4F4F1;color:#0A0A0A}
.wdpub .pub-tick svg{width:11px;height:11px}
.wdpub .pub-reveal{opacity:0;transform:translateY(18px);transition:opacity .7s ease,transform .7s ease}
.wdpub .pub-reveal.is-in{opacity:1;transform:none}
@media (prefers-reduced-motion:reduce){.wdpub .pub-reveal{opacity:1;transform:none;transition:none}.wdpub .pub-btn,.wdpub .pub-arrow-link,.wdpub .pub-tab{transition:none}}
.wdpub .pub-menu{position:relative}
.wdpub .pub-menu-panel{position:absolute;top:calc(100% + 14px);inset-inline-start:50%;transform:translate(50%,8px);width:600px;max-width:92vw;background:var(--paper);border:1px solid var(--line);border-radius:20px;padding:10px;opacity:0;visibility:hidden;transition:opacity .25s,transform .25s,visibility .25s;z-index:60;box-shadow:0 24px 60px rgba(10,10,10,.12);display:grid;grid-template-columns:1fr 1fr;gap:10px}
[dir="ltr"] .wdpub .pub-menu-panel{transform:translate(-50%,8px)}
.wdpub .pub-menu:hover .pub-menu-panel,.wdpub .pub-menu:focus-within .pub-menu-panel{opacity:1;visibility:visible;transform:translate(50%,0)}
[dir="ltr"] .wdpub .pub-menu:hover .pub-menu-panel,[dir="ltr"] .wdpub .pub-menu:focus-within .pub-menu-panel{transform:translate(-50%,0)}
.wdpub .pub-menu-panel a{display:block;padding:12px 14px;border-radius:12px}
.wdpub .pub-menu-panel a:hover{background:var(--tray)}
.wdpub .pub-menu-panel .pub-menu-eyebrow{display:block;font-size:11px;font-weight:700;letter-spacing:.1em;text-transform:uppercase;color:var(--muted);margin-bottom:3px}
[dir="rtl"] .wdpub .pub-menu-panel .pub-menu-eyebrow{letter-spacing:0;text-transform:none;font-size:12.5px}
.wdpub .pub-menu-panel .pub-menu-name{font-size:15px;font-weight:500}
.wdpub .pub-menu-preview{background:var(--card);border-radius:14px;padding:18px;display:flex;flex-direction:column;justify-content:flex-end;min-height:150px}
.wdpub .pub-nav-link{font-weight:500;font-size:15px;color:var(--muted);padding:8px 2px;display:inline-block;transition:color .2s}
.wdpub .pub-nav-link:hover,.wdpub .pub-nav-link.is-current{color:var(--ink)}
.wdpub .pub-nav-link.is-current{font-weight:600}
.wdpub .pub-header{position:sticky;top:0;z-index:50;background:var(--off);transition:border-color .25s;border-bottom:1px solid transparent}
.wdpub .pub-header.is-scrolled{border-bottom-color:var(--line)}
.wdpub .pub-header .pub-cta{background:transparent;color:var(--ink);border-color:var(--btn-line)}
.wdpub .pub-header.is-scrolled .pub-cta{background:#0A0A0A;color:#fff;border-color:#0A0A0A}
[data-theme="dark"] .wdpub .pub-header.is-scrolled .pub-cta{background:#F4F4F1;color:#0A0A0A;border-color:#F4F4F1}
.wdpub .pub-wordmark{font-weight:600;font-size:17px;letter-spacing:-.01em;white-space:nowrap}
.wdpub .pub-prompt{max-width:682px;margin:40px auto 0;background:var(--paper);border:1px solid var(--line);border-radius:20px;box-shadow:0 12px 40px rgba(10,10,10,.07);padding:18px;display:flex;align-items:flex-end;gap:14px;text-align:start}
.wdpub .pub-prompt input{flex:1;min-width:0;border:0;background:transparent;font-family:inherit;font-size:16px;color:var(--ink);outline:none;padding:8px 4px}
.wdpub .pub-prompt input::placeholder{color:var(--muted)}
.wdpub .pub-send{flex:none;width:40px;height:40px;border-radius:50%;border:0;background:var(--blue);color:#fff;display:grid;place-items:center;cursor:pointer;transition:transform .2s,background .2s}
.wdpub .pub-send:hover{transform:translateY(-1px)}
.wdpub .pub-footer-link{color:var(--muted);font-size:14px;line-height:2.15;display:block;transition:color .2s}
.wdpub .pub-footer-link:hover{color:var(--ink)}
@media (max-width:1020px){.wdpub .pub-desktop-nav{display:none!important}.wdpub .pub-mobile-btn{display:grid!important}.wdpub .pub-grid3{grid-template-columns:1fr 1fr}}
@media (max-width:680px){.wdpub .pub-grid3{grid-template-columns:minmax(0,1fr)}.wdpub .pub-section{padding-block:24px 72px}.wdpub .pub-section-head{flex-direction:column;align-items:flex-start}.wdpub .pub-caption{flex-direction:column;gap:4px}.wdpub .pub-header .pub-signin{display:none}}
`;

export function useLang(): Lang {
  const { locale } = useLocale();
  return locale === "ar" ? "ar" : "en";
}

/** Wordmark only — no first-letter tile (Osama's explicit order). */
export function Logo() {
  return (
    <Link href="/" aria-label="IMKAN WorkDrive" className="pub-wordmark">
      IMKAN WorkDrive
    </Link>
  );
}

function NavMenu({ label, eyebrow, items, preview }: { label: string; eyebrow: string; items: [string, string][]; preview: string }) {
  return (
    <span className="pub-menu">
      <Link href={items[0][1]} className="pub-nav-link">{label}</Link>
      <span className="pub-menu-panel">
        <span>
          {items.map(([text, href]) => (
            <Link key={href} href={href}>
              <span className="pub-menu-eyebrow">{eyebrow}</span>
              <span className="pub-menu-name">{text}</span>
            </Link>
          ))}
        </span>
        <span className="pub-menu-preview" aria-hidden>
          <span style={{ display: "grid", gap: 8 }}>
            <span style={{ height: 10, borderRadius: 5, background: "var(--paper)", width: "72%" }} />
            <span style={{ height: 10, borderRadius: 5, background: "var(--paper)", width: "48%" }} />
            <span style={{ fontSize: 13, color: "var(--muted)", marginTop: 6 }}>{preview}</span>
          </span>
        </span>
      </span>
    </span>
  );
}

export function Divider() {
  return (
    <div className="pub-wrap" aria-hidden>
      <hr className="pub-divider" />
    </div>
  );
}

export function SectionHead({ eyebrow, title, sub, link }: { eyebrow: string; title: string; sub?: string; link?: [string, string] }) {
  const lang = useLang();
  return (
    <div className="pub-section-head pub-reveal">
      <div>
        <p className="pub-eyebrow">{eyebrow}</p>
        <h2 className="pub-h2">{title}</h2>
        {sub ? <p className="pub-sub">{sub}</p> : null}
      </div>
      {link ? (
        <Link href={link[1]} className="pub-arrow-link" style={{ flex: "none", paddingBottom: 6 }}>
          {link[0]} <span aria-hidden>{lang === "ar" ? "←" : "→"}</span>
        </Link>
      ) : null}
    </div>
  );
}

export function PublicShell({ children }: { children: ReactNode }) {
  const lang = useLang();
  const { setLocale } = useLocale();
  const t = UI[lang];
  const ar = lang === "ar";
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const els = root.querySelectorAll(".pub-reveal:not(.is-in)");
    if (!("IntersectionObserver" in window)) {
      els.forEach((el) => el.classList.add("is-in"));
      return;
    }
    const io = new IntersectionObserver(
      (entries) => entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("is-in"); io.unobserve(e.target); } }),
      { threshold: 0.06 },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  });

  const productItems: [string, string][] = [
    [t.files, "/products/files"], [t.office, "/products/office"], [t.workflows, "/products/workflows"], [t.admin, "/products/admin"],
  ];
  const solutionItems: [string, string][] = [
    [t.teams, "/solutions/teams"], [t.operations, "/solutions/operations"], [t.external, "/solutions/external-sharing"], [t.developers, "/solutions/developers"],
  ];
  const footerCols: [string, [string, string][]][] = [
    [t.products, productItems],
    [t.solutions, solutionItems],
    [t.services, [[t.services, "/services"], [t.security, "/security"], [t.help, "/help"]]],
    [ar ? "الشركة" : "Company", [[t.privacy, "/privacy"], [t.terms, "/terms"], [t.signIn, "/auth/login"], [t.create, "/auth/signup"]]],
  ];

  return (
    <div className="wdpub" ref={rootRef}>
      <style>{CSS}</style>
      <a href="#pub-main" className="sr-only">{ar ? "تخطَّ إلى المحتوى" : "Skip to content"}</a>
      <header className={`pub-header${scrolled ? " is-scrolled" : ""}`}>
        <div style={{ display: "flex", alignItems: "center", minHeight: 60, paddingInline: 24, position: "relative", gap: 16 }}>
          <Logo />
          <nav aria-label={t.products} className="pub-desktop-nav" style={{ position: "absolute", insetInlineStart: "50%", transform: ar ? "translateX(50%)" : "translateX(-50%)", display: "flex", alignItems: "center", gap: 32 }}>
            <NavMenu label={t.products} eyebrow={t.products} items={productItems} preview={t.tagline} />
            <NavMenu label={t.solutions} eyebrow={t.solutions} items={solutionItems} preview={t.tagline} />
            <Link href="/services" className="pub-nav-link">{t.services}</Link>
            <Link href="/security" className="pub-nav-link">{t.security}</Link>
            <Link href="/help" className="pub-nav-link">{t.help}</Link>
          </nav>
          <span style={{ marginInlineStart: "auto", display: "flex", alignItems: "center", gap: 18 }}>
            <button
              type="button"
              onClick={() => setLocale(ar ? "en" : "ar")}
              aria-label={ar ? "English" : "العربية"}
              style={{ background: "none", border: 0, fontWeight: 500, fontSize: 14, cursor: "pointer", color: "var(--muted)", padding: 6, fontFamily: "inherit" }}
            >
              {ar ? "EN" : "عربي"}
            </button>
            <Link href="/auth/login" className="pub-signin" style={{ fontWeight: 500, fontSize: 15 }}>{t.signIn}</Link>
            <Link href="/auth/signup" className="pub-btn pub-cta">{t.create}</Link>
            <button
              type="button"
              className="pub-mobile-btn"
              aria-expanded={open}
              aria-label={open ? t.close : t.menu}
              onClick={() => setOpen(!open)}
              style={{ background: "none", border: 0, fontSize: 22, cursor: "pointer", color: "var(--ink)", display: "none", padding: 6, placeItems: "center" }}
            >
              {open ? "✕" : "☰"}
            </button>
          </span>
        </div>
        {open && (
          <nav aria-label={t.menu} style={{ borderTop: "1px solid var(--line)", padding: "8px 24px 20px", display: "grid" }}>
            {[...productItems, ...solutionItems, [t.services, "/services"] as [string, string], [t.security, "/security"] as [string, string], [t.help, "/help"] as [string, string], [t.signIn, "/auth/login"] as [string, string]].map(([text, href], i) => (
              <Link key={href + i} href={href} onClick={() => setOpen(false)} style={{ padding: "14px 2px", fontWeight: 500, fontSize: 16, borderBottom: "1px solid var(--line)" }}>
                {text}
              </Link>
            ))}
          </nav>
        )}
      </header>

      <main id="pub-main">{children}</main>

      <Divider />
      <footer>
        <div className="pub-wrap" style={{ paddingBlock: "56px 40px", display: "grid", gridTemplateColumns: "minmax(220px,290px) repeat(4,1fr)", gap: 40 }} >
          <div style={{ borderInlineEnd: "1px solid var(--line)", paddingInlineEnd: 32 }}>
            <Logo />
            <p className="pub-body" style={{ margin: "14px 0 22px", maxWidth: 240 }}>{t.tagline}</p>
            <span style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              <Link href="/auth/signup" className="pub-btn pub-btn-black">{t.create}</Link>
              <Link href="/auth/login" className="pub-btn pub-btn-outline">{t.signIn}</Link>
            </span>
          </div>
          {footerCols.map(([heading, items]) => (
            <nav key={heading} aria-label={heading}>
              <h3 style={{ fontSize: 14, fontWeight: 600, marginBottom: 12 }}>{heading}</h3>
              {items.map(([text, href]) => (
                <Link key={href + text} href={href} className="pub-footer-link">{text}</Link>
              ))}
            </nav>
          ))}
        </div>
        <div className="pub-wrap" style={{ paddingBlock: "0 32px", display: "flex", flexWrap: "wrap", gap: 14, justifyContent: "space-between", color: "var(--muted)", fontSize: 13.5 }}>
          <span>© {new Date().getFullYear()} {t.rights}</span>
          <span style={{ display: "flex", gap: 22 }}>
            <Link href="/privacy">{t.privacy}</Link>
            <Link href="/terms">{t.terms}</Link>
          </span>
        </div>
        <style>{`@media (max-width:900px){.wdpub footer .pub-wrap:first-of-type{grid-template-columns:1fr 1fr!important}.wdpub footer .pub-wrap:first-of-type>div{border-inline-end:0!important;grid-column:1/-1}}`}</style>
      </footer>
    </div>
  );
}

/** White closing panel with prompt-box email entry (Grok pattern; blue send is the single accent). */
export function ClosingCta() {
  const lang = useLang();
  const t = UI[lang];
  const ar = lang === "ar";
  const [typed, setTyped] = useState("");
  const prompts = ar
    ? ["شارك مجلد المشروع مع العميل…", "وافق على المستند قبل الجمعة…", "اجمع ملفات المتقدمين في مجموعة…"]
    : ["Share the project folder with the client…", "Approve the document before Friday…", "Collect applicant files into one place…"];

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let pi = 0, ci = 0, deleting = false, timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      const full = prompts[pi];
      ci += deleting ? -1 : 1;
      setTyped(full.slice(0, ci));
      let delay = deleting ? 24 : 52;
      if (!deleting && ci === full.length) { delay = 1900; deleting = true; }
      else if (deleting && ci === 0) { deleting = false; pi = (pi + 1) % prompts.length; delay = 350; }
      timer = setTimeout(tick, delay);
    };
    timer = setTimeout(tick, 600);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lang]);

  return (
    <section className="pub-wrap" style={{ paddingBottom: 104 }}>
      <div className="pub-reveal" style={{ background: "var(--paper)", border: "1px solid var(--line)", borderRadius: 28, padding: "clamp(56px,8vw,96px) 24px", textAlign: "center" }}>
        <h2 className="pub-h2">{t.closingTitle}</h2>
        <p className="pub-sub" style={{ margin: "16px auto 0", maxWidth: 520 }}>{t.closingSub}</p>
        <form className="pub-prompt" action="/auth/signup" method="get">
          <label className="sr-only" htmlFor="pub-cta-email">{ar ? "البريد الإلكتروني" : "Email address"}</label>
          <input
            id="pub-cta-email" name="email" type="email" required autoComplete="email"
            placeholder={typed || (ar ? "أدخل بريدك الإلكتروني" : "Enter your email address")}
          />
          <button type="submit" className="pub-send" aria-label={t.create}>
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden style={{ transform: ar ? "scaleX(-1)" : undefined }}>
              <path d="M12 19V5M5 12l7-7 7 7" />
            </svg>
          </button>
        </form>
        <p style={{ marginTop: 24, fontSize: 14.5, color: "var(--muted)" }}>
          {ar ? "عندك حساب؟" : "Already have an account?"}{" "}
          <Link href="/auth/login" style={{ color: "var(--ink)", fontWeight: 600 }}>{t.signIn}</Link>
        </p>
      </div>
    </section>
  );
}

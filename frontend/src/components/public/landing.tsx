"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { UI } from "./content";
import { Illustration, type IllustrationKind } from "./illustrations";
import { ClosingCta, PublicShell, useLang } from "./public-shell";

const COPY = {
  en: {
    heroTitle: "Your team's files, finally in one place",
    heroSub: "Team folders with real permissions, an office suite beside your files, approvals that move in order, and sharing you stay in control of.",
    watch: "See how it works",
    caps: ["Team folders", "Role permissions", "Writer · Sheet · Show", "Version history", "File collection", "Workflows", "DLP & audit", "API keys & webhooks"],
    finderTitle: "Find the right fit for your work",
    finderSub: "Pick how you work. The workspace stays the same; the starting point changes.",
    tabs: [
      { id: "teams", label: "By team", color: "#2C66DD", tiles: [["Small teams", "/solutions/teams"], ["Growing departments", "/solutions/teams"], ["Remote teams", "/solutions/teams"], ["Client-facing teams", "/solutions/external-sharing"]] },
      { id: "function", label: "By function", color: "#0E7A63", tiles: [["Operations", "/solutions/operations"], ["Administration", "/products/admin"], ["Document review", "/products/office"], ["Approvals", "/products/workflows"]] },
      { id: "need", label: "By need", color: "#7A4FA3", tiles: [["Share outside safely", "/solutions/external-sharing"], ["Collect files", "/solutions/operations"], ["Connect systems", "/solutions/developers"], ["Protect data", "/security"]] },
    ],
    officeTitle: "An office suite that lives with your files",
    officeSub: "No exporting, no re-uploading. Documents, sheets and slides open where they are stored.",
    office: [
      ["Writer", "Documents with comments, review and PDF export.", "office", "#2C66DD"],
      ["Sheet", "Shared spreadsheets with data templates.", "operations", "#16A085"],
      ["Show", "Presentations shared with the same roles.", "teams", "#E8830C"],
    ] as [string, string, IllustrationKind, string][],
    moreTitle: "And the rest of the workspace",
    pills: [["Search", "/products/files"], ["Labels", "/products/files"], ["Preview", "/products/files"], ["Trash recovery", "/products/files"], ["Comments", "/products/office"], ["Templates", "/products/office"], ["Approvals", "/products/workflows"], ["Custom functions", "/products/workflows"], ["Backup", "/services"], ["Cloud import", "/services"], ["External users", "/products/admin"], ["Devices", "/products/admin"]],
    collectTitle: "Collect files from anyone, account or not",
    collectBody: "Send a collection link to a client, supplier or new hire. Their uploads land organised in your workspace, and they never need to sign up.",
    collectCta: "How collection works",
    adminTitle: "Control that administrators can prove",
    adminBody: "Members, groups, external users, data policies and DLP from one console, with an audit trail behind every decision.",
    adminCta: "See administration",
    intTitle: "Connected to the tools around it",
    intSub: "Bring storage you already have, and let your systems react through scoped keys and signed webhooks.",
    intTiles: ["Google Drive", "Microsoft", "Dropbox", "API keys", "Webhooks", "OAuth connections"],
  },
  ar: {
    heroTitle: "ملفات فريقك أخيراً في مكان واحد",
    heroSub: "مجلدات فريق بصلاحيات حقيقية، ومكتب بجانب ملفاتك، وموافقات تسير بالترتيب، ومشاركة تبقى أنت المسيطر عليها.",
    watch: "شاهد كيف يعمل",
    caps: ["مجلدات فريق", "صلاحيات بالأدوار", "Writer · Sheet · Show", "سجل إصدارات", "تجميع ملفات", "سير عمل", "حماية وتدقيق", "مفاتيح API وWebhooks"],
    finderTitle: "اعثر على ما يناسب عملك",
    finderSub: "اختر طريقة عملك. مساحة العمل واحدة، ونقطة البداية تتغير.",
    tabs: [
      { id: "teams", label: "حسب الفريق", color: "#2C66DD", tiles: [["فرق صغيرة", "/solutions/teams"], ["أقسام تنمو", "/solutions/teams"], ["فرق عن بُعد", "/solutions/teams"], ["فرق تتعامل مع عملاء", "/solutions/external-sharing"]] },
      { id: "function", label: "حسب الوظيفة", color: "#0E7A63", tiles: [["العمليات", "/solutions/operations"], ["الإدارة", "/products/admin"], ["مراجعة المستندات", "/products/office"], ["الموافقات", "/products/workflows"]] },
      { id: "need", label: "حسب الحاجة", color: "#7A4FA3", tiles: [["مشاركة خارجية آمنة", "/solutions/external-sharing"], ["تجميع ملفات", "/solutions/operations"], ["ربط الأنظمة", "/solutions/developers"], ["حماية البيانات", "/security"]] },
    ],
    officeTitle: "مكتب يعيش مع ملفاتك",
    officeSub: "لا تصدير ولا إعادة رفع. المستندات والجداول والشرائح تفتح حيث تُحفظ.",
    office: [
      ["Writer", "مستندات بتعليقات ومراجعة وتصدير PDF.", "office", "#2C66DD"],
      ["Sheet", "جداول مشتركة بقوالب بيانات.", "operations", "#16A085"],
      ["Show", "عروض تُشارك بنفس الأدوار.", "teams", "#E8830C"],
    ] as [string, string, IllustrationKind, string][],
    moreTitle: "وبقية مساحة العمل",
    pills: [["بحث", "/products/files"], ["وسوم", "/products/files"], ["معاينة", "/products/files"], ["استرداد المهملات", "/products/files"], ["تعليقات", "/products/office"], ["قوالب", "/products/office"], ["موافقات", "/products/workflows"], ["دوال مخصصة", "/products/workflows"], ["نسخ احتياطي", "/services"], ["استيراد سحابي", "/services"], ["مستخدمون خارجيون", "/products/admin"], ["أجهزة", "/products/admin"]],
    collectTitle: "اجمع ملفات من أي شخص، بحساب أو دونه",
    collectBody: "أرسل رابط مجموعة إلى عميل أو مورد أو موظف جديد. يصل رفعه منظماً إلى مساحة عملك، دون أن يسجل حساباً أبداً.",
    collectCta: "كيف يعمل التجميع",
    adminTitle: "سيطرة يستطيع المشرف إثباتها",
    adminBody: "أعضاء ومجموعات ومستخدمون خارجيون وسياسات بيانات وحماية من التسرب من وحدة تحكم واحدة، وسجل تدقيق خلف كل قرار.",
    adminCta: "شاهد الإدارة",
    intTitle: "متصل بالأدوات من حوله",
    intSub: "أحضر التخزين الذي لديك، ودع أنظمتك تتفاعل عبر مفاتيح مقيدة وWebhooks موقعة.",
    intTiles: ["Google Drive", "Microsoft", "Dropbox", "مفاتيح API", "Webhooks", "اتصالات OAuth"],
  },
} as const;

export function Landing() {
  const lang = useLang();
  const t = UI[lang];
  const c = COPY[lang];
  const [tab, setTab] = useState(0);

  useEffect(() => {
    try {
      if (localStorage.getItem("workdrive_access_token")) {
        window.location.replace("/files");
      }
    } catch { /* signed-out landing */ }
  }, []);

  return (
    <PublicShell>
      {/* Hero */}
      <section style={{ textAlign: "center", paddingTop: 76, paddingBottom: 30 }}>
        <div className="pub-wrap">
          <h1 style={{ fontSize: "clamp(38px,6vw,64px)", fontWeight: 800, lineHeight: 1.14, maxWidth: 760, marginInline: "auto" }}>{c.heroTitle}</h1>
          <p style={{ color: "var(--pub-muted)", fontSize: 20, lineHeight: 1.75, maxWidth: 660, margin: "24px auto 32px" }}>{c.heroSub}</p>
          <span style={{ display: "inline-flex", gap: 14, flexWrap: "wrap", justifyContent: "center", alignItems: "center" }}>
            <Link href="/auth/signup" className="pub-btn pub-btn-blue">{t.create}</Link>
            <Link href="/auth/login" className="pub-btn pub-btn-black">{t.signIn}</Link>
          </span>
          <div style={{ marginTop: 18 }}>
            <Link href="/products" className="pub-link">▶ {c.watch}</Link>
          </div>
          <div className="pub-tilt" style={{ maxWidth: 860, margin: "36px auto 0" }}>
            <Illustration kind="hero" label={c.heroTitle} />
          </div>
        </div>
      </section>

      {/* Capability strip (real capabilities, no invented logos) */}
      <section aria-label={c.moreTitle} style={{ paddingBlock: 34, borderBlock: "1px solid var(--pub-line)" }}>
        <div className="pub-wrap" style={{ display: "flex", flexWrap: "wrap", gap: "14px 34px", justifyContent: "center" }}>
          {c.caps.map((cap) => (
            <span key={cap} style={{ fontWeight: 700, color: "var(--pub-muted)", fontSize: 16 }}>{cap}</span>
          ))}
        </div>
      </section>

      {/* Solutions finder */}
      <section className="pub-reveal" style={{ textAlign: "center", paddingBlock: 84 }}>
        <div className="pub-wrap">
          <h2 style={{ fontSize: "clamp(30px,4.5vw,44px)", fontWeight: 800 }}>{c.finderTitle}</h2>
          <p style={{ color: "var(--pub-muted)", fontSize: 18, lineHeight: 1.7, margin: "16px auto 34px", maxWidth: 560 }}>{c.finderSub}</p>
          <div role="tablist" aria-label={c.finderTitle} style={{ display: "inline-flex", gap: 6, background: "var(--pub-band)", borderRadius: 999, padding: 6, flexWrap: "wrap", justifyContent: "center" }}>
            {c.tabs.map((tb, i) => (
              <button
                key={tb.id}
                role="tab"
                aria-selected={tab === i}
                onClick={() => setTab(i)}
                style={{
                  border: 0, cursor: "pointer", borderRadius: 999, padding: "11px 24px", fontWeight: 700, fontSize: 15.5,
                  background: tab === i ? "#fff" : "transparent", color: tab === i ? "#17191D" : "var(--pub-muted)",
                  boxShadow: tab === i ? "0 4px 14px rgba(15,23,42,.12)" : "none", transition: "background .25s,color .25s",
                }}
              >
                {tb.label}
              </button>
            ))}
          </div>
          <div
            key={c.tabs[tab].id}
            style={{ background: c.tabs[tab].color, borderRadius: 24, padding: "clamp(24px,4vw,44px)", marginTop: 30, transition: "background .35s" }}
          >
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))", gap: 18 }}>
              {c.tabs[tab].tiles.map(([label, href]) => (
                <Link key={label} href={href} style={{ background: "#fff", color: "#17191D", borderRadius: 16, padding: "26px 20px", fontWeight: 700, fontSize: 17, display: "block" }}>
                  {label}
                  <span aria-hidden style={{ display: "block", marginTop: 10, color: c.tabs[tab].color }}>{lang === "ar" ? "←" : "→"}</span>
                </Link>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Office suite */}
      <section style={{ background: "var(--pub-band)", paddingBlock: 84, textAlign: "center" }}>
        <div className="pub-wrap">
          <h2 className="pub-reveal" style={{ fontSize: "clamp(30px,4.5vw,44px)", fontWeight: 800 }}>{c.officeTitle}</h2>
          <p style={{ color: "var(--pub-muted)", fontSize: 18, lineHeight: 1.7, margin: "16px auto 44px", maxWidth: 600 }}>{c.officeSub}</p>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(260px,1fr))", gap: 22, textAlign: "start" }}>
            {c.office.map(([name, desc, art, color]) => (
              <Link key={name} href="/products/office" className="pub-reveal" style={{ background: "var(--pub-card)", border: "1px solid var(--pub-line)", borderRadius: 20, padding: 28, display: "block" }}>
                <span aria-hidden style={{ width: 52, height: 52, borderRadius: 14, background: color, color: "#fff", display: "grid", placeItems: "center", fontWeight: 800, fontSize: 22 }}>{name[0]}</span>
                <h3 style={{ fontSize: 23, fontWeight: 800, margin: "18px 0 8px" }}>{name}</h3>
                <p style={{ color: "var(--pub-muted)", lineHeight: 1.7, margin: "0 0 16px" }}>{desc}</p>
                <Illustration kind={art} label={name} />
              </Link>
            ))}
          </div>
          <h3 style={{ fontSize: 20, fontWeight: 800, margin: "52px 0 20px" }}>{c.moreTitle}</h3>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 12, justifyContent: "center" }}>
            {c.pills.map(([label, href]) => (
              <Link key={label} href={href} className="pub-pill">{label}</Link>
            ))}
          </div>
        </div>
      </section>

      {/* Collect */}
      <section style={{ paddingBlock: 84 }}>
        <div className="pub-wrap pub-reveal" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(300px,1fr))", gap: 48, alignItems: "center" }}>
          <div>
            <h2 style={{ fontSize: "clamp(28px,4vw,40px)", fontWeight: 800, lineHeight: 1.3 }}>{c.collectTitle}</h2>
            <p style={{ color: "var(--pub-muted)", fontSize: 18, lineHeight: 1.8, margin: "18px 0 26px" }}>{c.collectBody}</p>
            <Link href="/solutions/external-sharing" className="pub-link">{c.collectCta} {lang === "ar" ? "←" : "→"}</Link>
          </div>
          <Illustration kind="collect" label={c.collectTitle} />
        </div>
      </section>

      {/* Admin / security band */}
      <section style={{ background: "#282828", color: "#F2F4F8", paddingBlock: 84 }}>
        <div className="pub-wrap pub-reveal" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(300px,1fr))", gap: 48, alignItems: "center" }}>
          <Illustration kind="security" label={c.adminTitle} />
          <div>
            <h2 style={{ fontSize: "clamp(28px,4vw,40px)", fontWeight: 800, lineHeight: 1.3 }}>{c.adminTitle}</h2>
            <p style={{ color: "#B9BDC7", fontSize: 18, lineHeight: 1.8, margin: "18px 0 26px" }}>{c.adminBody}</p>
            <span style={{ display: "inline-flex", gap: 22, flexWrap: "wrap" }}>
              <Link href="/products/admin" style={{ color: "#8FB4F5", fontWeight: 700 }}>{c.adminCta} {lang === "ar" ? "←" : "→"}</Link>
              <Link href="/security" style={{ color: "#8FB4F5", fontWeight: 700 }}>{t.security} {lang === "ar" ? "←" : "→"}</Link>
            </span>
          </div>
        </div>
      </section>

      {/* Integrations */}
      <section style={{ background: "#101216", color: "#F2F4F8", paddingBlock: 84, textAlign: "center" }}>
        <div className="pub-wrap">
          <h2 className="pub-reveal" style={{ fontSize: "clamp(30px,4.5vw,44px)", fontWeight: 800 }}>{c.intTitle}</h2>
          <p style={{ color: "#AEB6C4", fontSize: 18, lineHeight: 1.7, margin: "16px auto 44px", maxWidth: 620 }}>{c.intSub}</p>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 18, maxWidth: 900, marginInline: "auto" }}>
            {c.intTiles.map((name) => (
              <Link key={name} href="/services" style={{ background: "#fff", color: "#17191D", borderRadius: 18, padding: "30px 14px", fontWeight: 700, display: "block" }}>
                {name}
              </Link>
            ))}
          </div>
          <div style={{ maxWidth: 640, margin: "44px auto 0" }}>
            <Illustration kind="integrations" label={c.intTitle} />
          </div>
        </div>
      </section>

      <ClosingCta />
    </PublicShell>
  );
}

"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { UI } from "./content";
import { HairlineGrid, Illustration, SilkLines } from "./illustrations";
import { ClosingCta, PublicShell, useLang } from "./public-shell";
import { isAccessTokenExpired, landingSessionAction } from "../../lib/session-refresh-logic";

const COPY = {
  en: {
    heroA: "Your team's files.",
    heroB: "One place.",
    heroSub: "Team folders with real permissions, an office suite beside your files, approvals that move in order, and sharing you stay in control of.",
    heroPanel: "Files, office, workflows and administration share the same folders, the same permissions and the same audit trail.",
    caps: ["Team folders", "Role permissions", "Writer · Sheet · Show", "Version history", "File collection", "Workflows", "DLP & audit", "API keys & webhooks"],
    builtTitle: "Built to support every stage of the work.",
    bento: [
      { name: "Files & team folders", desc: "Personal and team folders, search, preview, labels and version history.", href: "/products/files", span: 7, tone: "blue" },
      { name: "Office", desc: "Writer, Sheet and Show beside the files they belong to.", href: "/products/office", span: 5, tone: "char" },
      { name: "Workflows", desc: "Approvals, tasks and audited runs in sequence.", href: "/products/workflows", span: 4, tone: "char" },
      { name: "Administration", desc: "Members, groups, external users, data policies and DLP.", href: "/products/admin", span: 4, tone: "char" },
      { name: "Developers", desc: "Scoped keys, confined folders, signed webhooks.", href: "/solutions/developers", span: 4, tone: "char" },
    ],
    stepsTitle: "From upload to approved, in order.",
    steps: [
      ["Collect", "Files arrive from the team or from outside, account or not."],
      ["Organise", "Folders, labels and permissions decide who sees what."],
      ["Review", "Comments and office editing happen on the file itself."],
      ["Approve", "Workflows route each step to the right approver."],
      ["Share", "Links and external users, bounded and revocable."],
    ],
    finderTitle: "Start from how you work.",
    tabs: [
      { id: "teams", label: "By team", tiles: [["Small teams", "/solutions/teams"], ["Growing departments", "/solutions/teams"], ["Remote teams", "/solutions/teams"], ["Client-facing teams", "/solutions/external-sharing"]] },
      { id: "function", label: "By function", tiles: [["Operations", "/solutions/operations"], ["Administration", "/products/admin"], ["Document review", "/products/office"], ["Approvals", "/products/workflows"]] },
      { id: "need", label: "By need", tiles: [["Share outside safely", "/solutions/external-sharing"], ["Collect files", "/solutions/operations"], ["Connect systems", "/solutions/developers"], ["Protect data", "/security"]] },
    ],
    officeTitle: "An office that lives with your files.",
    officeSub: "No exporting, no re-uploading. Documents, sheets and slides open where they are stored.",
    office: [
      ["Writer", "Documents with comments, review, templates and PDF export."],
      ["Sheet", "Shared spreadsheets with data templates, under the same folder permissions."],
      ["Show", "Presentations built where the source files live, shared with the same roles."],
    ],
    collectTitle: "Collect files from anyone. Account or not.",
    collectBody: "Send a collection link to a client, supplier or new hire. Their uploads land organised in your workspace, and they never need to sign up.",
    collectCta: "How collection works",
    adminTitle: "Control administrators can prove.",
    adminBody: "Members, groups, external users, data policies and DLP from one console, with an audit trail behind every decision.",
    adminCta: "See administration",
    intTitle: "Connected to the tools around it.",
    intSub: "Bring storage you already have, and let your systems react through scoped keys and signed webhooks.",
    intTiles: ["Google Drive", "Microsoft", "Dropbox", "API keys", "Webhooks", "OAuth connections"],
    more: "Explore",
  },
  ar: {
    heroA: "ملفات فريقك.",
    heroB: "مكان واحد.",
    heroSub: "مجلدات فريق بصلاحيات حقيقية، ومكتب بجانب ملفاتك، وموافقات تسير بالترتيب، ومشاركة تبقى أنت المسيطر عليها.",
    heroPanel: "الملفات والمكتب وسير العمل والإدارة تشارك نفس المجلدات ونفس الصلاحيات ونفس سجل التدقيق.",
    caps: ["مجلدات فريق", "صلاحيات بالأدوار", "Writer · Sheet · Show", "سجل إصدارات", "تجميع ملفات", "سير عمل", "حماية وتدقيق", "مفاتيح API وWebhooks"],
    builtTitle: "مبني ليدعم كل مرحلة من العمل.",
    bento: [
      { name: "الملفات ومجلدات الفريق", desc: "مجلدات شخصية ومجلدات فريق وبحث ومعاينة ووسوم وسجل إصدارات.", href: "/products/files", span: 7, tone: "blue" },
      { name: "المكتب", desc: "Writer وSheet وShow بجانب الملفات التي تنتمي إليها.", href: "/products/office", span: 5, tone: "char" },
      { name: "سير العمل", desc: "موافقات ومهام وتشغيلات مدققة بالتسلسل.", href: "/products/workflows", span: 4, tone: "char" },
      { name: "الإدارة", desc: "أعضاء ومجموعات ومستخدمون خارجيون وسياسات بيانات وحماية من التسرب.", href: "/products/admin", span: 4, tone: "char" },
      { name: "للمطورين", desc: "مفاتيح مقيدة ومجلدات محصورة وWebhooks موقعة.", href: "/solutions/developers", span: 4, tone: "char" },
    ],
    stepsTitle: "من الرفع إلى الاعتماد، بالترتيب.",
    steps: [
      ["اجمع", "تصل الملفات من الفريق أو من الخارج، بحساب أو دونه."],
      ["نظّم", "المجلدات والوسوم والصلاحيات تقرر من يرى ماذا."],
      ["راجع", "التعليقات والتحرير المكتبي على الملف نفسه."],
      ["وافق", "يوجّه سير العمل كل خطوة إلى الموافق الصحيح."],
      ["شارك", "روابط ومستخدمون خارجيون بحدود وقابلية إلغاء."],
    ],
    finderTitle: "ابدأ من طريقة عملك.",
    tabs: [
      { id: "teams", label: "حسب الفريق", tiles: [["فرق صغيرة", "/solutions/teams"], ["أقسام تنمو", "/solutions/teams"], ["فرق عن بُعد", "/solutions/teams"], ["فرق تتعامل مع عملاء", "/solutions/external-sharing"]] },
      { id: "function", label: "حسب الوظيفة", tiles: [["العمليات", "/solutions/operations"], ["الإدارة", "/products/admin"], ["مراجعة المستندات", "/products/office"], ["الموافقات", "/products/workflows"]] },
      { id: "need", label: "حسب الحاجة", tiles: [["مشاركة خارجية آمنة", "/solutions/external-sharing"], ["تجميع ملفات", "/solutions/operations"], ["ربط الأنظمة", "/solutions/developers"], ["حماية البيانات", "/security"]] },
    ],
    officeTitle: "مكتب يعيش مع ملفاتك.",
    officeSub: "لا تصدير ولا إعادة رفع. المستندات والجداول والشرائح تفتح حيث تُحفظ.",
    office: [
      ["Writer", "مستندات بتعليقات ومراجعة وقوالب وتصدير PDF."],
      ["Sheet", "جداول مشتركة بقوالب بيانات، تحت نفس صلاحيات المجلد."],
      ["Show", "عروض تُبنى حيث تعيش الملفات المصدر وتُشارك بنفس الأدوار."],
    ],
    collectTitle: "اجمع ملفات من أي شخص. بحساب أو دونه.",
    collectBody: "أرسل رابط مجموعة إلى عميل أو مورد أو موظف جديد. يصل رفعه منظماً إلى مساحة عملك، دون أن يسجل حساباً أبداً.",
    collectCta: "كيف يعمل التجميع",
    adminTitle: "سيطرة يستطيع المشرف إثباتها.",
    adminBody: "أعضاء ومجموعات ومستخدمون خارجيون وسياسات بيانات وحماية من التسرب من وحدة تحكم واحدة، وسجل تدقيق خلف كل قرار.",
    adminCta: "شاهد الإدارة",
    intTitle: "متصل بالأدوات من حوله.",
    intSub: "أحضر التخزين الذي لديك، ودع أنظمتك تتفاعل عبر مفاتيح مقيدة وWebhooks موقعة.",
    intTiles: ["Google Drive", "Microsoft", "Dropbox", "مفاتيح API", "Webhooks", "اتصالات OAuth"],
    more: "استكشف",
  },
} as const;

export function Landing() {
  const lang = useLang();
  const t = UI[lang];
  const c = COPY[lang];
  const [tab, setTab] = useState(0);
  const arrow = lang === "ar" ? "←" : "→";

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const accessToken = localStorage.getItem("workdrive_access_token");
        const hasRefresh = Boolean(
          localStorage.getItem("workdrive_refresh_token") ||
            /(?:^| )workdrive_refresh_token=/.test(document.cookie),
        );
        const action = landingSessionAction(accessToken, hasRefresh);
        if (action === "files") {
          window.location.replace("/files");
          return;
        }
        if (action === "refresh") {
          // Expired access token with a refresh token: only a successful
          // refresh earns /files. Failure (incl. backend down) keeps the
          // visitor on the landing instead of bouncing through /files to
          // /auth/login; refreshSession itself clears a definitively dead
          // session on 401 without killing a session another tab rotated.
          const { refreshSession } = await import("../../lib/api/auth");
          const result = await refreshSession();
          if (!cancelled && result?.access_token) window.location.replace("/files");
          return;
        }
        // Dead expired token with nothing to refresh from: clear the stale
        // state so the landing (and a fresh sign-in) starts clean.
        if (accessToken && isAccessTokenExpired(accessToken)) {
          try {
            const { clearSession } = await import("../../lib/api/auth");
            clearSession();
          } catch {
            localStorage.removeItem("workdrive_access_token");
            localStorage.removeItem("workdrive_refresh_token");
            localStorage.removeItem("workdrive_user");
          }
        }
      } catch { /* signed-out landing */ }
    })();
    return () => { cancelled = true; };
  }, []);

  return (
    <PublicShell>
      {/* Hero — dark charcoal, silk lines, diagonal blue panel */}
      <section style={{ position: "relative", background: "var(--charcoal)", color: "#fff", overflow: "hidden" }}>
        <HairlineGrid />
        <SilkLines opacity={0.42} />
        <div className="pub-wrap" style={{ position: "relative", paddingTop: "clamp(64px,9vw,124px)" }}>
          <p className="pub-label" style={{ color: "var(--blue)", margin: "0 0 26px" }}>IMKAN WorkDrive</p>
          <h1 className="pub-display" style={{ fontSize: "clamp(46px,8.4vw,118px)", maxWidth: 980 }}>
            {c.heroA}<br />
            <span style={{ color: "var(--blue)" }}>{c.heroB}</span>
          </h1>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(300px,1fr))", gap: 44, alignItems: "end", marginTop: 44 }}>
            <div style={{ paddingBottom: "clamp(48px,6vw,84px)" }}>
              <p className="pub-body-d" style={{ fontSize: 17.5, maxWidth: 520, margin: "0 0 34px" }}>{c.heroSub}</p>
              <span style={{ display: "inline-flex", gap: 14, flexWrap: "wrap" }}>
                <Link href="/auth/signup" className="pub-btn pub-btn-blue">{t.create}</Link>
                <Link href="/auth/login" className="pub-btn pub-btn-ghost-d">{t.signIn}</Link>
              </span>
            </div>
            <div className="pub-diag" style={{ background: "var(--blue)", color: "#fff", padding: "clamp(30px,4vw,52px)", paddingInlineStart: "clamp(52px,7vw,96px)", minHeight: 240, display: "flex", flexDirection: "column", justifyContent: "flex-end" }}>
              <span aria-hidden className="pub-display" style={{ fontSize: "clamp(64px,8vw,110px)", lineHeight: 0.85, opacity: 0.32 }}>01</span>
              <p style={{ fontSize: 16.5, lineHeight: 1.8, margin: "18px 0 0", maxWidth: 400 }}>{c.heroPanel}</p>
            </div>
          </div>
        </div>
      </section>

      {/* Capability strip on accent */}
      <section aria-label={c.builtTitle} style={{ background: "var(--blue)", color: "#fff" }}>
        <div className="pub-wrap" style={{ display: "flex", flexWrap: "wrap", gap: "10px 26px", paddingBlock: 18, alignItems: "center" }}>
          {c.caps.map((cap, i) => (
            <span key={cap} style={{ display: "inline-flex", gap: 26, alignItems: "center", fontWeight: 700, fontSize: 13, letterSpacing: ".08em", textTransform: "uppercase" }}>
              {cap}
              {i < c.caps.length - 1 && <span aria-hidden style={{ opacity: 0.5 }}>/</span>}
            </span>
          ))}
        </div>
      </section>

      {/* Bento services — one accent, rest charcoal, unequal spans */}
      <section style={{ background: "var(--off)", paddingBlock: "clamp(72px,9vw,120px)" }}>
        <div className="pub-wrap">
          <div className="pub-reveal" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(300px,1fr))", gap: 32, alignItems: "end", marginBottom: 48 }}>
            <h2 className="pub-display" style={{ fontSize: "clamp(34px,4.8vw,64px)", maxWidth: 720 }}>{c.builtTitle}</h2>
            <p className="pub-label" style={{ color: "var(--muted)", margin: 0, justifySelf: "end" }}>02 — {t.products}</p>
          </div>
          <div className="pub-bento">
            {c.bento.map((b, i) => (
              <Link
                key={b.href + b.name}
                href={b.href}
                className="pub-card pub-reveal"
                style={{
                  gridColumn: `span ${b.span}`,
                  background: b.tone === "blue" ? "var(--blue)" : "var(--charcoal2)",
                  color: "#fff",
                  minHeight: i === 0 ? 300 : 230,
                }}
              >
                <span style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                  <span aria-hidden style={{ fontSize: 13, fontWeight: 700, letterSpacing: ".18em", opacity: 0.65 }}>0{i + 1}</span>
                  <span aria-hidden style={{ fontSize: 22 }}>{arrow}</span>
                </span>
                <span style={{ marginTop: "auto" }}>
                  <span className="pub-display" style={{ display: "block", fontSize: i === 0 ? "clamp(28px,3.4vw,44px)" : "clamp(22px,2.4vw,30px)", marginBottom: 12 }}>{b.name}</span>
                  <span style={{ display: "block", color: b.tone === "blue" ? "#D8E5FC" : "var(--muted-d)", fontSize: 15, lineHeight: 1.75, maxWidth: 460 }}>{b.desc}</span>
                </span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Numbered process strip on dark */}
      <section style={{ background: "var(--ink)", color: "#fff", paddingBlock: "clamp(64px,8vw,104px)", position: "relative", overflow: "hidden" }}>
        <HairlineGrid />
        <div className="pub-wrap" style={{ position: "relative" }}>
          <h2 className="pub-display pub-reveal" style={{ fontSize: "clamp(32px,4.6vw,60px)", maxWidth: 820, marginBottom: 56 }}>{c.stepsTitle}</h2>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(190px,1fr))", borderTop: "1px solid var(--line-d)" }}>
            {c.steps.map(([name, desc], i) => (
              <div key={name} className="pub-reveal" style={{ padding: "30px 22px 8px", borderInlineStart: i ? "1px solid var(--line-d)" : "none" }}>
                <span aria-hidden className="pub-display" style={{ fontSize: 44, color: i === 3 ? "var(--blue)" : "#fff" }}>0{i + 1}</span>
                <h3 className="pub-label" style={{ margin: "20px 0 10px", color: "#fff" }}>{name}</h3>
                <p className="pub-body-d" style={{ fontSize: 14, margin: 0 }}>{desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Solutions finder — segmented tabs, diagonal accent panel, row links */}
      <section style={{ background: "var(--off)", paddingBlock: "clamp(72px,9vw,120px)" }}>
        <div className="pub-wrap">
          <div className="pub-reveal" style={{ display: "flex", flexWrap: "wrap", gap: 28, alignItems: "end", justifyContent: "space-between", marginBottom: 44 }}>
            <h2 className="pub-display" style={{ fontSize: "clamp(34px,4.8vw,64px)" }}>{c.finderTitle}</h2>
            <div role="tablist" aria-label={c.finderTitle} style={{ display: "inline-flex", gap: 4, background: "var(--charcoal)", borderRadius: 999, padding: 5, flexWrap: "wrap" }}>
              {c.tabs.map((tb, i) => (
                <button
                  key={tb.id}
                  role="tab"
                  aria-selected={tab === i}
                  onClick={() => setTab(i)}
                  style={{
                    border: 0, cursor: "pointer", borderRadius: 999, padding: "11px 24px", fontWeight: 700, fontSize: 13,
                    letterSpacing: ".08em", textTransform: "uppercase",
                    background: tab === i ? "var(--blue)" : "transparent", color: "#fff", transition: "background .3s",
                  }}
                >
                  {tb.label}
                </button>
              ))}
            </div>
          </div>
          <div key={c.tabs[tab].id} className="pub-diag-b" style={{ background: "var(--charcoal)", padding: "clamp(14px,3vw,40px) clamp(24px,5vw,72px) clamp(24px,4vw,52px)", paddingInlineEnd: "clamp(64px,9vw,150px)" }}>
            {c.tabs[tab].tiles.map(([label, href], i) => (
              <Link key={label} href={href} className="pub-row-link" style={{ color: "#C9CBCF" }}>
                <span aria-hidden style={{ fontSize: 13, fontWeight: 700, letterSpacing: ".18em", color: "var(--blue)" }}>0{i + 1}</span>
                <span className="pub-display" style={{ fontSize: "clamp(24px,3.6vw,44px)", flex: 1 }}>{label}</span>
                <span aria-hidden className="pub-row-arrow" style={{ fontSize: 26 }}>{arrow}</span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Office — dark, inverted highlighted centre card, unequal widths */}
      <section style={{ background: "var(--charcoal)", color: "#fff", paddingBlock: "clamp(72px,9vw,120px)", position: "relative", overflow: "hidden" }}>
        <SilkLines opacity={0.3} />
        <div className="pub-wrap" style={{ position: "relative" }}>
          <h2 className="pub-display pub-reveal" style={{ fontSize: "clamp(34px,4.8vw,64px)", maxWidth: 860 }}>{c.officeTitle}</h2>
          <p className="pub-body-d pub-reveal" style={{ maxWidth: 560, margin: "22px 0 54px" }}>{c.officeSub}</p>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(260px,1fr))", gap: 16, alignItems: "stretch" }}>
            {c.office.map(([name, desc], i) => {
              const inverted = i === 1;
              return (
                <Link
                  key={name}
                  href="/products/office"
                  className="pub-card pub-reveal"
                  style={{
                    background: inverted ? "var(--off)" : "#242526",
                    color: inverted ? "var(--ink)" : "#fff",
                    border: inverted ? "none" : "1px solid var(--line-d)",
                    minHeight: 340,
                    transform: inverted ? "translateY(-14px)" : undefined,
                  }}
                >
                  <span aria-hidden className="pub-display" style={{ fontSize: 72, color: "var(--blue)", lineHeight: 0.9 }}>{name[0]}</span>
                  <span className="pub-display" style={{ display: "block", fontSize: 30, margin: "26px 0 12px" }}>{name}</span>
                  <span style={{ display: "block", fontSize: 15, lineHeight: 1.8, color: inverted ? "var(--muted)" : "var(--muted-d)" }}>{desc}</span>
                  <span className="pub-label" style={{ marginTop: "auto", paddingTop: 30, color: "var(--blue)" }}>{c.more} {arrow}</span>
                </Link>
              );
            })}
          </div>
        </div>
      </section>

      {/* Collect — off-white editorial split with diagonal art */}
      <section style={{ background: "var(--off)", paddingBlock: "clamp(72px,9vw,120px)" }}>
        <div className="pub-wrap pub-reveal" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(310px,1fr))", gap: "clamp(36px,5vw,72px)", alignItems: "center" }}>
          <div>
            <p className="pub-label" style={{ color: "var(--blue)", margin: "0 0 20px" }}>03 — {t.external}</p>
            <h2 className="pub-display" style={{ fontSize: "clamp(32px,4.4vw,58px)" }}>{c.collectTitle}</h2>
            <p className="pub-body" style={{ fontSize: 16.5, maxWidth: 500, margin: "24px 0 32px" }}>{c.collectBody}</p>
            <Link href="/solutions/external-sharing" className="pub-arrow-link">{c.collectCta} <span aria-hidden>{arrow}</span></Link>
          </div>
          <div className="pub-diag pub-drift">
            <Illustration kind="collect" label={c.collectTitle} />
          </div>
        </div>
      </section>

      {/* Admin / security — charcoal band */}
      <section style={{ background: "var(--ink)", color: "#fff", paddingBlock: "clamp(72px,9vw,120px)", position: "relative", overflow: "hidden" }}>
        <HairlineGrid />
        <div className="pub-wrap pub-reveal" style={{ position: "relative", display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(310px,1fr))", gap: "clamp(36px,5vw,72px)", alignItems: "center" }}>
          <div className="pub-diag-b">
            <Illustration kind="security" label={c.adminTitle} />
          </div>
          <div>
            <p className="pub-label" style={{ color: "var(--blue)", margin: "0 0 20px" }}>04 — {t.admin}</p>
            <h2 className="pub-display" style={{ fontSize: "clamp(32px,4.4vw,58px)" }}>{c.adminTitle}</h2>
            <p className="pub-body-d" style={{ fontSize: 16.5, maxWidth: 500, margin: "24px 0 32px" }}>{c.adminBody}</p>
            <span style={{ display: "inline-flex", gap: 34, flexWrap: "wrap" }}>
              <Link href="/products/admin" className="pub-arrow-link" style={{ color: "#fff" }}>{c.adminCta} <span aria-hidden>{arrow}</span></Link>
              <Link href="/security" className="pub-arrow-link" style={{ color: "#fff" }}>{t.security} <span aria-hidden>{arrow}</span></Link>
            </span>
          </div>
        </div>
      </section>

      {/* Integrations — off-white, monochrome tiles, one accent */}
      <section style={{ background: "var(--off)", paddingBlock: "clamp(72px,9vw,120px)" }}>
        <div className="pub-wrap">
          <div className="pub-reveal" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(300px,1fr))", gap: 32, alignItems: "end", marginBottom: 48 }}>
            <h2 className="pub-display" style={{ fontSize: "clamp(34px,4.8vw,64px)" }}>{c.intTitle}</h2>
            <p className="pub-body" style={{ margin: 0, maxWidth: 460, justifySelf: "end" }}>{c.intSub}</p>
          </div>
          <div className="pub-bento">
            {c.intTiles.map((name, i) => (
              <Link
                key={name}
                href="/services"
                className="pub-card pub-reveal"
                style={{
                  gridColumn: `span ${i === 0 ? 5 : i === 1 ? 4 : i === 2 ? 3 : 4}`,
                  background: i === 3 ? "var(--blue)" : "var(--paper)",
                  color: i === 3 ? "#fff" : "var(--ink)",
                  border: i === 3 ? "none" : "1px solid var(--line)",
                  minHeight: 168,
                }}
              >
                <span aria-hidden style={{ fontSize: 12, fontWeight: 700, letterSpacing: ".18em", opacity: 0.55 }}>0{i + 1}</span>
                <span className="pub-display" style={{ marginTop: "auto", fontSize: "clamp(20px,2.2vw,28px)" }}>{name}</span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <ClosingCta />
    </PublicShell>
  );
}

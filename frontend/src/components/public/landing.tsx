"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { PlanCards } from "../billing/billing-ui";
import { PlatformShimmer } from "../platform/platform-shimmer";
import { getPublicPricing, type PlanView } from "../../lib/api/billing";
import "../../app/platform/platform.css";
import { UI } from "./content";
import { FeatureVideo, MiniMock, type MockKind } from "./grok-mocks";
import { ClosingCta, Divider, PublicShell, SectionHead, useLang } from "./public-shell";
import { isAccessTokenExpired, landingSessionAction } from "../../lib/session-refresh-logic";

/**
 * Landing in the Grok product-page design language (live-studied
 * 2026-12-21; Osama: same design exactly, clean, feature video as in
 * the reference). Light warm off-white, black pills, hairline dividers
 * with black tick, asymmetric hero, product cards with white UI mocks,
 * animated feature-video panel, tinted tray, asymmetric gallery,
 * where-you-work panel, honest capability columns (no invented
 * pricing/logos/testimonials), white closing CTA prompt box.
 * Signed-in root → /files preserved.
 */

const COPY = {
  en: {
    eyebrowSub: "Your team's files, in one workspace",
    heroA: "Go further with", heroB: "your files.",
    introStrong: "Team folders with real permissions,",
    introRest: " Writer, Sheet and Show beside the files they belong to, and approvals that move in order — one workspace instead of copies passed around.",
    compare: "Explore products",
    productsTitle: "Everything the work needs, in one place.",
    productsSub: "Each part shares the same folders, permissions and audit trail.",
    products: [
      { name: "Files", eyebrow: "Drive", desc: "Team folders, search, preview, labels and version history on every file.", href: "/products/files", mock: "files" as MockKind },
      { name: "Office", eyebrow: "Writer · Sheet · Show", desc: "Documents, spreadsheets and decks open where the files are stored, with comments in context.", href: "/products/office", mock: "office" as MockKind },
      { name: "Workflows", eyebrow: "Approvals", desc: "Approvals, tasks and audited runs that move documents in sequence.", href: "/products/workflows", mock: "workflows" as MockKind },
      { name: "Admin", eyebrow: "Control", desc: "Members, groups, data policies and loss prevention from one console.", href: "/products/admin", mock: "admin" as MockKind },
    ],
    yourTitle: "Your workspace", yourEyebrow: "Start here",
    yourDesc: "Set up team folders, invite your people, and bring existing storage in — Google Drive, Microsoft or Dropbox import included.",
    demoEyebrow: "Feature showcase", demoTitle: "See WorkDrive at work.",
    demoSub: "A short animated tour: files, sharing, Office, approvals and the assistant.",
    trayEyebrow: "Office suite", trayTitle: "Write, calculate and present without leaving.",
    traySub: "The editors live beside the folders, so the latest version is always the one in the folder.",
    trayCaption: "Writer, Sheet and Show", trayNote: "Comments, review, templates and export",
    galleryEyebrow: "Sharing", galleryTitle: "Share with people outside, keep control inside.",
    gallerySub: "Public links you can revoke, external users bounded to their folders, and collection links for people with no account.",
    galleryCaption: "External sharing", galleryNote: "Links, bounded users and file collection",
    workEyebrow: "Where you work", workTitle: "Connected to how you already work.",
    workSub: "Import from cloud storage, connect external systems with scoped keys, and hear about file events through signed webhooks.",
    workCaption: "Integrations and developers", workNote: "Scoped wdk_ keys, root-folder confinement, audit",
    storiesEyebrow: "In practice", storiesTitle: "Control you can show, not just claim.",
    stories: [
      { tag: "Teams", title: "One folder for the team, one truth for the work.", body: "Roles instead of forwarded links: new joiners get access once, leavers lose it once, and discussion stays on the file.", href: "/solutions/teams", link: "For teams" },
      { tag: "Operations", title: "Operations that run on documents, not reminders.", body: "Collect, approve and file the paperwork of daily operations in one audited flow, with a queue everyone can follow.", href: "/solutions/operations", link: "Operations" },
      { tag: "Security", title: "Security with honest limits.", body: "Folder roles, data policies and an audit trail that answers who shared, changed or downloaded what.", href: "/security", link: "Security" },
    ],
    plansEyebrow: "Workspace", plansTitle: "Start with what your team needs.",
    plansSub: "No invented tiers — the capabilities below are in the product today.",
    plans: [
      { name: "Files", points: ["Team folders with roles", "Preview and search", "Version history and trash recovery"], href: "/products/files", featured: false },
      { name: "Office", points: ["Writer, Sheet and Show", "Comments and review", "Templates and export"], href: "/products/office", featured: true },
      { name: "Workflows", points: ["Approval steps and tasks", "Visible queue", "Run history and diagnostics"], href: "/products/workflows", featured: false },
      { name: "Admin", points: ["Members and external users", "Data policies and DLP", "Audit trail"], href: "/products/admin", featured: false },
    ],
    mostUsed: "Most used",
    devTitle: "Building with WorkDrive?", devSub: "Scoped integration keys and signed webhooks for your systems.",
  },
  ar: {
    eyebrowSub: "ملفات فريقك في مساحة عمل واحدة",
    heroA: "اذهب أبعد", heroB: "مع ملفاتك.",
    introStrong: "مجلدات فريق بصلاحيات حقيقية،",
    introRest: " ومحررات Writer وSheet وShow بجانب الملفات التي تنتمي إليها، وموافقات تسير بالترتيب — مساحة عمل واحدة بدل نسخ تتنقل بين الأيدي.",
    compare: "استكشف المنتجات",
    productsTitle: "كل ما يحتاجه العمل في مكان واحد.",
    productsSub: "كل جزء يشارك نفس المجلدات والصلاحيات وسجل التدقيق.",
    products: [
      { name: "الملفات", eyebrow: "الدرايف", desc: "مجلدات فريق وبحث ومعاينة ووسوم وسجل إصدارات على كل ملف.", href: "/products/files", mock: "files" as MockKind },
      { name: "المكتب", eyebrow: "Writer · Sheet · Show", desc: "مستندات وجداول وعروض تفتح حيث تُحفظ الملفات، مع تعليقات في سياقها.", href: "/products/office", mock: "office" as MockKind },
      { name: "سير العمل", eyebrow: "الموافقات", desc: "موافقات ومهام وتشغيلات مدققة تحرّك المستندات بالتسلسل.", href: "/products/workflows", mock: "workflows" as MockKind },
      { name: "الإدارة", eyebrow: "السيطرة", desc: "أعضاء ومجموعات وسياسات بيانات وحماية من التسرب من وحدة تحكم واحدة.", href: "/products/admin", mock: "admin" as MockKind },
    ],
    yourTitle: "مساحة عملك", yourEyebrow: "ابدأ هنا",
    yourDesc: "جهّز مجلدات الفريق وادعُ أشخاصك وأحضر تخزينك الحالي — استيراد Google Drive وMicrosoft وDropbox مشمول.",
    demoEyebrow: "عرض الميزات", demoTitle: "شاهد WorkDrive أثناء العمل.",
    demoSub: "جولة متحركة قصيرة: الملفات والمشاركة والمكتب والموافقات والمساعد.",
    trayEyebrow: "حزمة المكتب", trayTitle: "اكتب واحسب واعرض دون مغادرة.",
    traySub: "المحررات تعيش بجانب المجلدات، فالإصدار الأحدث دائماً هو ما في المجلد.",
    trayCaption: "محررات Writer وSheet وShow", trayNote: "تعليقات ومراجعة وقوالب وتصدير",
    galleryEyebrow: "المشاركة", galleryTitle: "شارك مع الخارج وأبقِ السيطرة بالداخل.",
    gallerySub: "روابط عامة قابلة للإلغاء، ومستخدمون خارجيون محدودون بمجلداتهم، وروابط مجموعة لأشخاص بلا حساب.",
    galleryCaption: "المشاركة الخارجية", galleryNote: "روابط ومستخدمون محدودون وتجميع ملفات",
    workEyebrow: "حيث تعمل", workTitle: "متصل بطريقة عملك الحالية.",
    workSub: "استورد من التخزين السحابي، وصِل أنظمة خارجية بمفاتيح مقيدة، واسمع عن أحداث الملفات عبر Webhooks موقعة.",
    workCaption: "التكاملات والمطورون", workNote: "مفاتيح wdk_ مقيدة وحصر بمجلد جذري وتدقيق",
    storiesEyebrow: "في الممارسة", storiesTitle: "سيطرة تستطيع إثباتها، لا مجرد ادعائها.",
    stories: [
      { tag: "الفرق", title: "مجلد واحد للفريق وحقيقة واحدة للعمل.", body: "أدوار بدل روابط مُمررة: المنضم يحصل على الوصول مرة والمغادر يفقده مرة، والنقاش يبقى على الملف.", href: "/solutions/teams", link: "للفرق" },
      { tag: "العمليات", title: "عمليات تسير على المستندات لا التذكيرات.", body: "اجمع ووافق وأرشف أوراق العمليات اليومية في تدفق واحد مدقق، بقائمة يتابعها الجميع.", href: "/solutions/operations", link: "العمليات" },
      { tag: "الأمان", title: "أمان بحدود صادقة.", body: "أدوار مجلدات وسياسات بيانات وسجل تدقيق يجيب عمّن شارك أو غيّر أو نزّل ماذا.", href: "/security", link: "الأمان" },
    ],
    plansEyebrow: "مساحة العمل", plansTitle: "ابدأ بما يحتاجه فريقك.",
    plansSub: "لا باقات مخترعة — القدرات التالية موجودة في المنتج اليوم.",
    plans: [
      { name: "الملفات", points: ["مجلدات فريق بالأدوار", "معاينة وبحث", "سجل إصدارات واسترداد مهملات"], href: "/products/files", featured: false },
      { name: "المكتب", points: ["Writer وSheet وShow", "تعليقات ومراجعة", "قوالب وتصدير"], href: "/products/office", featured: true },
      { name: "سير العمل", points: ["خطوات موافقة ومهام", "قائمة انتظار ظاهرة", "سجل تشغيل وتشخيص"], href: "/products/workflows", featured: false },
      { name: "الإدارة", points: ["أعضاء ومستخدمون خارجيون", "سياسات بيانات وحماية تسرب", "سجل تدقيق"], href: "/products/admin", featured: false },
    ],
    mostUsed: "الأكثر استخداماً",
    devTitle: "تبني مع WorkDrive؟", devSub: "مفاتيح تكامل مقيدة وWebhooks موقعة لأنظمتك.",
  },
} as const;

const CSS = `
.gk-hero{padding-block:66px 72px}
.gk-hero-grid{display:grid;grid-template-columns:2fr 1fr;gap:24px;align-items:start;margin-top:26px}
.gk-hero-btns{display:flex;gap:12px;flex-wrap:wrap;margin-top:36px}
.gk-product-card{min-height:466px}
.gk-product-mock{margin-top:auto;padding-top:28px;margin-bottom:-58px;display:block}
.gk-gallery{display:grid;grid-template-columns:2fr 1fr;gap:24px}
.gk-gallery-side{display:grid;gap:24px}
.gk-plans{display:grid;grid-template-columns:repeat(4,1fr);gap:16px}
.gk-plan{background:var(--paper);border:1px solid var(--line);border-radius:20px;padding:22px;display:flex;flex-direction:column;position:relative}
.gk-plan.is-featured{border-color:var(--blue);box-shadow:0 0 0 1px var(--blue)}
.gk-plan-badge{position:absolute;top:-13px;inset-inline-start:20px;background:var(--blue);color:#fff;font-size:12px;font-weight:600;padding:4px 12px;border-radius:999px}
@media (max-width:1020px){.gk-plans{grid-template-columns:1fr 1fr}.gk-hero-grid{grid-template-columns:minmax(0,1fr)}}
@media (max-width:680px){.gk-gallery{grid-template-columns:minmax(0,1fr)}.gk-plans{grid-template-columns:minmax(0,1fr)}.gk-product-card{min-height:0}.gk-hero{padding-block:44px 56px}.gk-wide{grid-column:auto!important}}
`;

export function Landing() {
  const lang = useLang();
  const t = UI[lang];
  const c = COPY[lang];
  const ar = lang === "ar";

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
        if (action === "files") { window.location.replace("/files"); return; }
        if (action === "refresh") {
          const { refreshSession } = await import("../../lib/api/auth");
          const result = await refreshSession();
          if (!cancelled && result?.access_token) window.location.replace("/files");
          return;
        }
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

  const router = useRouter();
  const [landingPlans, setLandingPlans] = useState<PlanView[] | null>(null);
  useEffect(() => { getPublicPricing().then((v) => setLandingPlans(v.plans)).catch(() => setLandingPlans([])); }, []);
  const productCard = (p: (typeof c.products)[number], minHeight?: number) => (
    <Link key={p.href} href={p.href} className="pub-card gk-product-card pub-reveal" style={minHeight ? { minHeight } : undefined}>
      <span style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12 }}>
        <h3 className="pub-h3">{p.name}</h3>
        <span className="pub-eyebrow" style={{ fontSize: 11 }}>{p.eyebrow}</span>
      </span>
      <p className="pub-body" style={{ marginTop: 12 }}>{p.desc}</p>
      <span className="gk-product-mock"><MiniMock kind={p.mock} lang={lang} /></span>
    </Link>
  );

  return (
    <PublicShell>
      <style>{CSS}</style>

      <section className="pub-wrap gk-hero">
        <p className="pub-reveal" style={{ display: "flex", alignItems: "center", gap: 14, margin: 0, fontSize: 13.5 }}>
          <b style={{ fontWeight: 700, letterSpacing: ".06em", textTransform: "uppercase" }}>WorkDrive</b>
          <span aria-hidden style={{ width: 1, height: 16, background: "var(--btn-line)" }} />
          <span style={{ color: "var(--muted)" }}>{c.eyebrowSub}</span>
        </p>
        <div className="gk-hero-grid">
          <div className="pub-reveal">
            <h1 className="pub-h1">{c.heroA}<br />{c.heroB}</h1>
            <div className="gk-hero-btns">
              <Link href="/auth/signup" className="pub-btn pub-btn-black">{t.create}</Link>
              <Link href="/products" className="pub-btn pub-btn-outline">{c.compare}</Link>
            </div>
          </div>
          <p className="pub-reveal" style={{ fontSize: 18, lineHeight: 1.55, margin: 0, paddingTop: 10 }}>
            <b style={{ fontWeight: 600 }}>{c.introStrong}</b>
            <span style={{ color: "var(--muted)" }}>{c.introRest}</span>
          </p>
        </div>
      </section>

      <Divider />

      <section className="pub-wrap pub-section">
        <SectionHead eyebrow={t.products} title={c.productsTitle} sub={c.productsSub} link={[c.compare, "/products"]} />
        <div className="pub-grid3">
          {c.products.slice(0, 3).map((p) => productCard(p))}
          {productCard(c.products[3], 380)}
          <div className="pub-card is-dashed gk-wide pub-reveal" style={{ gridColumn: "span 2", minHeight: 380 }}>
            <span style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12 }}>
              <h3 className="pub-h3">{c.yourTitle}</h3>
              <span className="pub-eyebrow" style={{ fontSize: 11 }}>{c.yourEyebrow}</span>
            </span>
            <p className="pub-body" style={{ marginTop: 12, maxWidth: 480 }}>{c.yourDesc}</p>
            <span style={{ marginTop: "auto", paddingTop: 28, display: "flex", gap: 12, flexWrap: "wrap" }}>
              <Link href="/auth/signup" className="pub-btn pub-btn-black">{t.create}</Link>
              <Link href="/services" className="pub-btn pub-btn-outline">{t.services}</Link>
            </span>
          </div>
        </div>
      </section>

      <Divider />

      <section className="pub-wrap pub-section">
        <SectionHead eyebrow={c.demoEyebrow} title={c.demoTitle} sub={c.demoSub} />
        <div className="pub-reveal"><FeatureVideo lang={lang} /></div>
      </section>

      <Divider />

      <section className="pub-wrap pub-section">
        <SectionHead eyebrow={c.trayEyebrow} title={c.trayTitle} sub={c.traySub} link={[t.office, "/products/office"]} />
        <div className="pub-reveal" style={{ background: "var(--card)", borderRadius: 28, padding: "clamp(20px,3.5vw,40px)", overflow: "hidden" }}>
          <div style={{ maxWidth: 760, marginInline: "auto", marginBottom: -70 }}>
            <MiniMock kind="office" lang={lang} />
          </div>
        </div>
        <div className="pub-caption"><b>{c.trayCaption}</b><span>{c.trayNote}</span></div>
      </section>

      <Divider />

      <section className="pub-wrap pub-section">
        <SectionHead eyebrow={c.galleryEyebrow} title={c.galleryTitle} sub={c.gallerySub} link={[t.external, "/solutions/external-sharing"]} />
        <div className="gk-gallery pub-reveal">
          <div style={{ background: "var(--card)", borderRadius: 24, padding: "clamp(20px,3vw,36px)", display: "flex", alignItems: "center" }}>
            <div style={{ width: "100%", maxWidth: 540, marginInline: "auto" }}><MiniMock kind="share" lang={lang} /></div>
          </div>
          <div className="gk-gallery-side">
            <div style={{ background: "var(--card)", borderRadius: 24, padding: 24 }}><MiniMock kind="collect" lang={lang} /></div>
            <div style={{ background: "var(--card)", borderRadius: 24, padding: 24 }}><MiniMock kind="teams" lang={lang} /></div>
          </div>
        </div>
        <div className="pub-caption"><b>{c.galleryCaption}</b><span>{c.galleryNote}</span></div>
      </section>

      <Divider />

      <section className="pub-wrap pub-section">
        <SectionHead eyebrow={c.workEyebrow} title={c.workTitle} sub={c.workSub} link={[t.developers, "/solutions/developers"]} />
        <div className="pub-reveal" style={{ background: "var(--paper)", border: "1px solid var(--line)", borderRadius: 24, padding: "clamp(20px,3.5vw,40px)" }}>
          <div style={{ maxWidth: 620, marginInline: "auto" }}><MiniMock kind="developers" lang={lang} /></div>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", justifyContent: "center", marginTop: 28 }}>
            {["Google Drive", "Microsoft", "Dropbox", ar ? "Webhooks موقعة" : "Signed webhooks", "API"].map((name) => (
              <span key={name} style={{ fontSize: 13.5, fontWeight: 500, color: "var(--muted)", border: "1px solid var(--line)", borderRadius: 999, padding: "7px 16px" }}>{name}</span>
            ))}
          </div>
        </div>
        <div className="pub-caption"><b>{c.workCaption}</b><span>{c.workNote}</span></div>
      </section>

      <Divider />

      <section className="pub-wrap pub-section">
        <SectionHead eyebrow={c.storiesEyebrow} title={c.storiesTitle} />
        <div className="pub-grid3">
          {c.stories.map((s) => (
            <article key={s.href} className="pub-reveal">
              <p className="pub-eyebrow" style={{ marginBottom: 14 }}>{s.tag}</p>
              <h3 style={{ fontSize: 20, lineHeight: 1.45, fontWeight: 600 }}>{s.title}</h3>
              <p className="pub-body" style={{ margin: "12px 0 18px" }}>{s.body}</p>
              <Link href={s.href} className="pub-arrow-link">{s.link} <span aria-hidden>{ar ? "←" : "→"}</span></Link>
            </article>
          ))}
        </div>
      </section>

      <Divider />

      <section className="pub-wrap pub-section">
        <SectionHead eyebrow={c.plansEyebrow} title={ar ? "خطط وأسعار واضحة" : "Clear plans and pricing"} sub={ar ? "نفس بيانات الخطط المعتمدة. المدفوعة تبدأ بتجربة 14 يوماً بلا بطاقة." : "The same approved plan data. Paid plans start with a 14-day trial, no card."} link={[ar ? "كل الخطط والأسعار" : "All plans and pricing", "/pricing"]} />
        <div className="wd-platform" style={{ background: "transparent", minHeight: 0 }}>
          {landingPlans === null ? <PlatformShimmer variant="cards" /> : (
            <PlanCards plans={landingPlans} onChoose={(plan) => router.push(`/auth/signup?plan=${plan.code}`)} />
          )}
        </div>
      </section>

      <ClosingCta />

      <section className="pub-wrap" style={{ paddingBottom: 72, display: "flex", flexWrap: "wrap", gap: 16, alignItems: "center", justifyContent: "space-between" }}>
        <p style={{ margin: 0, fontSize: 15.5 }}>
          <b style={{ fontWeight: 600 }}>{c.devTitle}</b>{" "}
          <span style={{ color: "var(--muted)" }}>{c.devSub}</span>
        </p>
        <Link href="/solutions/developers" className="pub-arrow-link">{t.developers} <span aria-hidden>{ar ? "←" : "→"}</span></Link>
      </section>
    </PublicShell>
  );
}

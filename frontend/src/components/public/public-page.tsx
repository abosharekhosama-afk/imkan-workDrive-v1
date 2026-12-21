"use client";

import Link from "next/link";
import { PAGES, UI } from "./content";
import { MiniMock, type MockKind } from "./grok-mocks";
import { ClosingCta, Divider, PublicShell, SectionHead, useLang } from "./public-shell";

/**
 * Public subpages in the Grok product-page system: asymmetric hero,
 * hairline dividers with black tick, tinted cards with white UI mocks,
 * check lists, index product cards. No dark sections.
 */

const MOCK_BY_ART: Record<string, MockKind> = {
  files: "files", office: "office", workflows: "workflows", admin: "admin",
  teams: "teams", operations: "workflows", external: "share", developers: "developers",
  services: "collect", security: "admin", collect: "collect", integrations: "developers", hero: "files",
};

function Tick() {
  return (
    <span className="pub-tick" aria-hidden>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round"><path d="M4.5 12.5l5 5L19.5 7" /></svg>
    </span>
  );
}

function PageHero({ title, sub, art, eyebrow }: { title: string; sub: string; art: string; eyebrow: string }) {
  const lang = useLang();
  const t = UI[lang];
  return (
    <section className="pub-wrap" style={{ paddingBlock: "66px 72px" }}>
      <p className="pub-reveal" style={{ display: "flex", alignItems: "center", gap: 14, margin: 0, fontSize: 13.5 }}>
        <b style={{ fontWeight: 700, letterSpacing: ".06em", textTransform: "uppercase" }}>WorkDrive</b>
        <span aria-hidden style={{ width: 1, height: 16, background: "var(--btn-line)" }} />
        <span style={{ color: "var(--muted)" }}>{eyebrow}</span>
      </p>
      <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: 24, alignItems: "start", marginTop: 26 }} className="gk-page-hero">
        <div className="pub-reveal">
          <h1 className="pub-h1" style={{ fontSize: "clamp(38px,4.8vw,60px)" }}>{title}</h1>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 36 }}>
            <Link href="/auth/signup" className="pub-btn pub-btn-black">{t.create}</Link>
            <Link href="/auth/login" className="pub-btn pub-btn-outline">{t.signIn}</Link>
          </div>
        </div>
        <p className="pub-reveal" style={{ fontSize: 18, lineHeight: 1.55, margin: 0, paddingTop: 10, color: "var(--muted)" }}>{sub}</p>
      </div>
      <div className="pub-reveal" style={{ background: "var(--card)", borderRadius: 28, padding: "clamp(20px,3.5vw,40px)", marginTop: 56, overflow: "hidden" }}>
        <div style={{ maxWidth: 680, marginInline: "auto", marginBottom: -64 }}>
          <MiniMock kind={MOCK_BY_ART[art] ?? "files"} lang={lang} />
        </div>
      </div>
      <style>{`@media (max-width:900px){.gk-page-hero{grid-template-columns:minmax(0,1fr)!important}}`}</style>
    </section>
  );
}

export function PublicPageView({ slug }: { slug: string }) {
  const lang = useLang();
  const t = UI[lang];
  const page = PAGES[lang][slug];
  if (!page) return null;
  const eyebrow = ["files", "office", "workflows", "admin"].includes(slug) ? t.products
    : ["teams", "operations", "external-sharing", "developers"].includes(slug) ? t.solutions
    : slug === "services" ? t.services : t.security;
  return (
    <PublicShell>
      <PageHero title={page.title} sub={page.sub} art={page.art} eyebrow={eyebrow} />
      {page.blocks.map((block, i) => (
        <div key={block.title}>
          <Divider />
          <section className="pub-wrap pub-section">
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "clamp(32px,5vw,72px)", alignItems: "center" }} className="gk-block">
              <div className="pub-reveal" style={{ order: i % 2 ? 2 : 1 }}>
                <p className="pub-eyebrow" style={{ marginBottom: 14 }}>0{i + 1} / 0{page.blocks.length}</p>
                <h2 className="pub-h2">{block.title}</h2>
                <p className="pub-sub" style={{ margin: "16px 0 26px", maxWidth: 500 }}>{block.body}</p>
                <ul className="pub-check">
                  {block.bullets.map((b) => (
                    <li key={b}><Tick />{b}</li>
                  ))}
                </ul>
              </div>
              <div className="pub-reveal" style={{ order: i % 2 ? 1 : 2, background: "var(--card)", borderRadius: 24, padding: "clamp(20px,3vw,36px)" }}>
                <MiniMock kind={MOCK_BY_ART[block.art] ?? "files"} lang={lang} />
              </div>
            </div>
          </section>
        </div>
      ))}
      <style>{`@media (max-width:860px){.gk-block{grid-template-columns:minmax(0,1fr)!important}.gk-block>div{order:initial!important}}`}</style>
      <ClosingCta />
    </PublicShell>
  );
}

export function IndexPageView({ kind }: { kind: "products" | "solutions" }) {
  const lang = useLang();
  const t = UI[lang];
  const ar = lang === "ar";
  const items: [string, string, string][] =
    kind === "products"
      ? [
          ["files", t.files, ar ? "مجلدات وصلاحيات ومعاينة وإصدارات." : "Folders, permissions, preview and versions."],
          ["office", t.office, ar ? "Writer وSheet وShow بجانب ملفاتك." : "Writer, Sheet and Show beside your files."],
          ["workflows", t.workflows, ar ? "موافقات ومهام وتشغيلات مدققة." : "Approvals, tasks and audited runs."],
          ["admin", t.admin, ar ? "أعضاء وبيانات وحماية من التسرب." : "Members, data and loss prevention."],
        ]
      : [
          ["teams", t.teams, ar ? "مجلد فريق واحد وحقيقة واحدة." : "One team folder, one truth."],
          ["operations", t.operations, ar ? "تجميع وموافقة وأرشفة بالترتيب." : "Collect, approve and file in order."],
          ["external-sharing", t.external, ar ? "روابط ومستخدمون خارجيون بحدود." : "Links and external users, bounded."],
          ["developers", t.developers, ar ? "مفاتيح مقيدة وWebhooks موقعة." : "Scoped keys and signed webhooks."],
        ];
  const title = kind === "products"
    ? ar ? "منتجات تعمل معاً في مساحة واحدة" : "Products that work together in one workspace"
    : ar ? "حلول على مقاس طريقة عملك" : "Solutions shaped around how you work";
  const sub = kind === "products"
    ? ar ? "كل جزء من WorkDrive مصمم ليشارك نفس المجلدات والصلاحيات وسجل التدقيق." : "Every part of WorkDrive shares the same folders, permissions and audit trail."
    : ar ? "ابدأ من فريقك أو عملياتك أو مشاركتك الخارجية أو تكاملاتك." : "Start from your team, your operations, your external sharing or your integrations.";
  return (
    <PublicShell>
      <PageHero title={title} sub={sub} art={kind === "products" ? "files" : "teams"} eyebrow={kind === "products" ? t.products : t.solutions} />
      <Divider />
      <section className="pub-wrap pub-section">
        <SectionHead
          eyebrow={kind === "products" ? t.products : t.solutions}
          title={ar ? "استكشف كل جزء" : "Explore each part"}
        />
        <div className="pub-grid3">
          {items.slice(0, 3).map(([slug, name, desc]) => (
            <Link key={slug} href={`/${kind}/${slug}`} className="pub-card pub-reveal" style={{ minHeight: 420 }}>
              <span style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12 }}>
                <h3 className="pub-h3">{name}</h3>
                <span className="pub-eyebrow" style={{ fontSize: 11 }}>{kind === "products" ? t.products : t.solutions}</span>
              </span>
              <p className="pub-body" style={{ marginTop: 12 }}>{desc}</p>
              <span style={{ marginTop: "auto", paddingTop: 26, marginBottom: -52, display: "block" }}>
                <MiniMock kind={MOCK_BY_ART[PAGES[lang][slug].art] ?? "files"} lang={lang} />
              </span>
            </Link>
          ))}
          <Link href={`/${kind}/${items[3][0]}`} className="pub-card pub-reveal" style={{ minHeight: 340 }}>
            <span style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12 }}>
              <h3 className="pub-h3">{items[3][1]}</h3>
              <span className="pub-eyebrow" style={{ fontSize: 11 }}>{kind === "products" ? t.products : t.solutions}</span>
            </span>
            <p className="pub-body" style={{ marginTop: 12 }}>{items[3][2]}</p>
            <span style={{ marginTop: "auto", paddingTop: 26, marginBottom: -52, display: "block" }}>
              <MiniMock kind={MOCK_BY_ART[PAGES[lang][items[3][0]].art] ?? "files"} lang={lang} />
            </span>
          </Link>
          <div className="pub-card is-dashed pub-reveal" style={{ gridColumn: "span 2", minHeight: 340 }}>
            <h3 className="pub-h3">{ar ? "مساحة عملك" : "Your workspace"}</h3>
            <p className="pub-body" style={{ marginTop: 12, maxWidth: 460 }}>
              {ar ? "جهّز مجلدات الفريق وادعُ أشخاصك وأحضر تخزينك الحالي." : "Set up team folders, invite your people, and bring existing storage in."}
            </p>
            <span style={{ marginTop: "auto", paddingTop: 26, display: "flex", gap: 12, flexWrap: "wrap" }}>
              <Link href="/auth/signup" className="pub-btn pub-btn-black">{t.create}</Link>
              <Link href="/auth/login" className="pub-btn pub-btn-outline">{t.signIn}</Link>
            </span>
          </div>
        </div>
        <style>{`@media (max-width:680px){.pub-card.is-dashed{grid-column:auto!important}}`}</style>
      </section>
      <ClosingCta />
    </PublicShell>
  );
}

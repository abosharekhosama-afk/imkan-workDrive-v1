"use client";

import Link from "next/link";
import { PAGES, UI } from "./content";
import { Illustration } from "./illustrations";
import { ClosingCta, PublicShell, useLang } from "./public-shell";

/**
 * Public subpages in the second-reference system: light split hero with
 * blue eyebrow (focus only), alternating white / black / lime-beige
 * blocks, circled-check bullets, tall image cards on index pages.
 */

function Tick({ light = false }: { light?: boolean }) {
  return (
    <span className="pub-tick" aria-hidden style={light ? { background: "#fff", color: "#121212" } : undefined}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round"><path d="M4.5 12.5l5 5L19.5 7" /></svg>
    </span>
  );
}

function PageHero({ title, sub, art, eyebrow }: { title: string; sub: string; art: Parameters<typeof Illustration>[0]["kind"]; eyebrow: string }) {
  const lang = useLang();
  const t = UI[lang];
  const ar = lang === "ar";
  return (
    <section>
      <div
        className="pub-wrap"
        style={{
          display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(320px,1fr))",
          gap: "clamp(40px,6vw,80px)", alignItems: "center",
          paddingBlock: "clamp(56px,7vw,96px)",
        }}
      >
        <div className="pub-reveal">
          <p className="pub-eyebrow">{eyebrow}</p>
          <h1 className="pub-display" style={{ fontSize: "clamp(36px,4.6vw,60px)" }}>{title}</h1>
          <p className="pub-body" style={{ fontSize: 16.5, maxWidth: 520, margin: "26px 0 34px" }}>{sub}</p>
          <span style={{ display: "inline-flex", gap: 12, flexWrap: "wrap" }}>
            <Link href="/auth/signup" className="pub-btn pub-btn-black">{t.create} {ar ? "←" : "→"}</Link>
            <Link href="/auth/login" className="pub-btn pub-btn-outline">{t.signIn}</Link>
          </span>
        </div>
        <div className="pub-reveal" style={{ borderRadius: 24, overflow: "hidden" }}>
          <Illustration kind={art} label={title} />
        </div>
      </div>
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
      {page.blocks.map((block, i) => {
        const black = i === 1;
        const soft = i === 2;
        return (
          <section
            key={block.title}
            style={{
              background: black ? "var(--black)" : soft ? (slug.length % 2 ? "var(--lime)" : "var(--beige)") : "transparent",
              color: black ? "#fff" : soft ? "#1E2416" : "var(--ink)",
              paddingBlock: "clamp(64px,8vw,112px)",
            }}
          >
            <div
              className="pub-wrap pub-reveal"
              style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(310px,1fr))", gap: "clamp(36px,5vw,72px)", alignItems: "center" }}
            >
              <div style={{ order: i % 2 ? 2 : 1 }}>
                <p className={`pub-eyebrow${black ? " is-gold" : ""}`}>0{i + 1} / 0{page.blocks.length}</p>
                <h2 className="pub-display" style={{ fontSize: "clamp(30px,4vw,50px)" }}>{block.title}</h2>
                <p style={{ fontSize: 16, lineHeight: 1.85, maxWidth: 520, margin: "24px 0 30px", color: black ? "var(--muted-d)" : soft ? "#4B4B45" : "var(--muted)" }}>{block.body}</p>
                <ul className={`pub-check${black ? " is-light" : ""}`}>
                  {block.bullets.map((b) => (
                    <li key={b}><Tick light={black} />{b}</li>
                  ))}
                </ul>
              </div>
              <div style={{ order: i % 2 ? 1 : 2, borderRadius: 24, overflow: "hidden" }}>
                <Illustration kind={block.art} label={block.title} dark={black} />
              </div>
            </div>
          </section>
        );
      })}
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
      <style>{`
        .pv-index-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:20px}
        .pv-index-card{position:relative;border-radius:20px;overflow:hidden;min-height:420px;display:block}
        .pv-index-card:nth-child(2),.pv-index-card:nth-child(4){margin-top:36px}
        .pv-index-card .pv-index-art{position:absolute;inset:0}
        .pv-index-card .pv-index-art svg{width:100%;height:100%!important;display:block}
        .pv-index-plus{position:absolute;top:16px;inset-inline-end:16px;width:42px;height:42px;border-radius:50%;background:rgba(255,255,255,.82);color:#121212;display:grid;place-items:center;font-size:22px;z-index:2;transition:transform .4s cubic-bezier(.22,1,.36,1)}
        .pv-index-card:hover .pv-index-plus{transform:rotate(90deg)}
        .pv-index-label{position:absolute;inset-inline:0;bottom:0;padding:64px 24px 24px;background:linear-gradient(transparent,rgba(10,10,10,.86));color:#fff;z-index:1}
        @media (prefers-reduced-motion:reduce){.pv-index-card:hover .pv-index-plus{transform:none}}
        @media (max-width:1020px){.pv-index-grid{grid-template-columns:1fr 1fr}.pv-index-card{min-height:340px;margin-top:0!important}}
        @media (max-width:600px){.pv-index-grid{grid-template-columns:minmax(0,1fr)}.pv-index-card{min-height:300px}}
      `}</style>
      <PageHero title={title} sub={sub} art={kind === "products" ? "files" : "teams"} eyebrow={kind === "products" ? t.products : t.solutions} />
      <section style={{ paddingBlock: "clamp(24px,4vw,48px) clamp(72px,9vw,120px)" }}>
        <div className="pub-wrap">
          <div className="pv-index-grid">
            {items.map(([slug, name, desc]) => (
              <Link key={slug} href={`/${kind}/${slug}`} className="pv-index-card pub-reveal">
                <span className="pv-index-art" aria-hidden>
                  <Illustration kind={PAGES[lang][slug].art} label="" />
                </span>
                <span className="pv-index-plus" aria-hidden>+</span>
                <span className="pv-index-label">
                  <span className="pub-display" style={{ display: "block", fontSize: 21, marginBottom: 7 }}>{name}</span>
                  <span style={{ display: "block", fontSize: 14, lineHeight: 1.65, color: "#D8D4C8" }}>{desc}</span>
                </span>
              </Link>
            ))}
          </div>
        </div>
      </section>
      <ClosingCta />
    </PublicShell>
  );
}

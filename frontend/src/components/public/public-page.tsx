"use client";

import Link from "next/link";
import { PAGES, UI } from "./content";
import { HairlineGrid, Illustration, SilkLines } from "./illustrations";
import { ClosingCta, PublicShell, useLang } from "./public-shell";

function PageHero({ title, sub, art, index }: { title: string; sub: string; art: Parameters<typeof Illustration>[0]["kind"]; index: string }) {
  const lang = useLang();
  const t = UI[lang];
  return (
    <section style={{ position: "relative", background: "var(--charcoal)", color: "#fff", overflow: "hidden" }}>
      <HairlineGrid />
      <SilkLines opacity={0.36} />
      <div className="pub-wrap" style={{ position: "relative", paddingTop: "clamp(56px,8vw,104px)" }}>
        <p className="pub-label" style={{ color: "var(--blue)", margin: "0 0 24px" }}>{index} — IMKAN WorkDrive</p>
        <h1 className="pub-display" style={{ fontSize: "clamp(38px,6.4vw,88px)", maxWidth: 1020 }}>{title}</h1>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(300px,1fr))", gap: 44, alignItems: "end", marginTop: 40 }}>
          <div style={{ paddingBottom: "clamp(44px,6vw,80px)" }}>
            <p className="pub-body-d" style={{ fontSize: 17.5, maxWidth: 520, margin: "0 0 32px" }}>{sub}</p>
            <span style={{ display: "inline-flex", gap: 14, flexWrap: "wrap" }}>
              <Link href="/auth/signup" className="pub-btn pub-btn-blue">{t.create}</Link>
              <Link href="/auth/login" className="pub-btn pub-btn-ghost-d">{t.signIn}</Link>
            </span>
          </div>
          <div className="pub-diag" style={{ alignSelf: "end" }}>
            <Illustration kind={art} label={title} />
          </div>
        </div>
      </div>
    </section>
  );
}

export function PublicPageView({ slug }: { slug: string }) {
  const lang = useLang();
  const page = PAGES[lang][slug];
  if (!page) return null;
  const order = Object.keys(PAGES.en);
  const index = `0${order.indexOf(slug) + 1}`;
  return (
    <PublicShell>
      <PageHero title={page.title} sub={page.sub} art={page.art} index={index} />
      {page.blocks.map((block, i) => {
        const dark = i % 2 === 1;
        const accent = i === 1;
        return (
          <section
            key={block.title}
            style={{
              background: accent ? "var(--blue)" : dark ? "var(--ink)" : "var(--off)",
              color: dark || accent ? "#fff" : "var(--ink)",
              paddingBlock: "clamp(64px,8vw,112px)",
              position: "relative",
              overflow: "hidden",
            }}
          >
            {dark && <HairlineGrid />}
            <div
              className="pub-wrap pub-reveal"
              style={{ position: "relative", display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(310px,1fr))", gap: "clamp(36px,5vw,72px)", alignItems: "center" }}
            >
              <div style={{ order: i % 2 ? 2 : 1 }}>
                <p className="pub-label" style={{ color: accent ? "#D8E5FC" : "var(--blue)", margin: "0 0 20px" }}>0{i + 1} / 0{page.blocks.length}</p>
                <h2 className="pub-display" style={{ fontSize: "clamp(30px,4.2vw,56px)" }}>{block.title}</h2>
                <p style={{ fontSize: 16.5, lineHeight: 1.85, maxWidth: 520, margin: "24px 0 30px", color: accent ? "#D8E5FC" : dark ? "var(--muted-d)" : "var(--muted)" }}>{block.body}</p>
                <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: 0, maxWidth: 520 }}>
                  {block.bullets.map((b) => (
                    <li
                      key={b}
                      style={{
                        display: "flex", gap: 14, alignItems: "baseline", fontWeight: 600, fontSize: 15.5,
                        paddingBlock: 14,
                        borderTop: `1px solid ${accent ? "rgba(255,255,255,.35)" : dark ? "var(--line-d)" : "var(--line)"}`,
                      }}
                    >
                      <span aria-hidden style={{ flex: "none", width: 9, height: 9, background: accent ? "#fff" : "var(--blue)", transform: "rotate(45deg) translateY(-1px)" }} />
                      {b}
                    </li>
                  ))}
                </ul>
              </div>
              <div className={i % 2 ? "pub-diag-b" : "pub-diag"} style={{ order: i % 2 ? 1 : 2 }}>
                <Illustration kind={block.art} label={block.title} dark={!accent} />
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
  const arrow = ar ? "←" : "→";
  const items: [string, string, string, number][] =
    kind === "products"
      ? [
          ["files", t.files, ar ? "مجلدات وصلاحيات ومعاينة وإصدارات." : "Folders, permissions, preview and versions.", 7],
          ["office", t.office, ar ? "Writer وSheet وShow بجانب ملفاتك." : "Writer, Sheet and Show beside your files.", 5],
          ["workflows", t.workflows, ar ? "موافقات ومهام وتشغيلات مدققة." : "Approvals, tasks and audited runs.", 5],
          ["admin", t.admin, ar ? "أعضاء وبيانات وحماية من التسرب." : "Members, data and loss prevention.", 7],
        ]
      : [
          ["teams", t.teams, ar ? "مجلد فريق واحد وحقيقة واحدة." : "One team folder, one truth.", 7],
          ["operations", t.operations, ar ? "تجميع وموافقة وأرشفة بالترتيب." : "Collect, approve and file in order.", 5],
          ["external-sharing", t.external, ar ? "روابط ومستخدمون خارجيون بحدود." : "Links and external users, bounded.", 5],
          ["developers", t.developers, ar ? "مفاتيح مقيدة وWebhooks موقعة." : "Scoped keys and signed webhooks.", 7],
        ];
  const title = kind === "products"
    ? ar ? "منتجات تعمل معاً في مساحة واحدة" : "Products that work together in one workspace"
    : ar ? "حلول على مقاس طريقة عملك" : "Solutions shaped around how you work";
  const sub = kind === "products"
    ? ar ? "كل جزء من WorkDrive مصمم ليشارك نفس المجلدات والصلاحيات وسجل التدقيق." : "Every part of WorkDrive shares the same folders, permissions and audit trail."
    : ar ? "ابدأ من فريقك أو عملياتك أو مشاركتك الخارجية أو تكاملاتك." : "Start from your team, your operations, your external sharing or your integrations.";
  return (
    <PublicShell>
      <PageHero title={title} sub={sub} art={kind === "products" ? "files" : "teams"} index={kind === "products" ? "01" : "02"} />
      <section style={{ background: "var(--off)", paddingBlock: "clamp(64px,8vw,112px)" }}>
        <div className="pub-wrap">
          <div className="pub-bento">
            {items.map(([slug, name, desc, span], i) => (
              <Link
                key={slug}
                href={`/${kind}/${slug}`}
                className="pub-card pub-reveal"
                style={{
                  gridColumn: `span ${span}`,
                  background: i === 0 ? "var(--blue)" : "var(--charcoal2)",
                  color: "#fff",
                  minHeight: 320,
                  padding: 0,
                  overflow: "hidden",
                }}
              >
                <Illustration kind={PAGES[lang][slug].art} label={name} />
                <span style={{ padding: "clamp(22px,3vw,34px)", display: "block" }}>
                  <span style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 16 }}>
                    <span className="pub-display" style={{ fontSize: "clamp(24px,3vw,38px)" }}>{name}</span>
                    <span aria-hidden style={{ fontSize: 24 }}>{arrow}</span>
                  </span>
                  <span style={{ display: "block", marginTop: 10, fontSize: 15, lineHeight: 1.75, color: i === 0 ? "#D8E5FC" : "var(--muted-d)" }}>{desc}</span>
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

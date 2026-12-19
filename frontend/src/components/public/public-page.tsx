"use client";

import Link from "next/link";
import { PAGES, UI } from "./content";
import { Illustration } from "./illustrations";
import { ClosingCta, PublicShell, useLang } from "./public-shell";

export function PublicPageView({ slug }: { slug: string }) {
  const lang = useLang();
  const t = UI[lang];
  const page = PAGES[lang][slug];
  if (!page) return null;
  return (
    <PublicShell>
      <section style={{ textAlign: "center", paddingTop: 72, paddingBottom: 24 }}>
        <div className="pub-wrap">
          <h1 style={{ fontSize: "clamp(34px,5vw,54px)", fontWeight: 800, lineHeight: 1.18, maxWidth: 760, marginInline: "auto" }}>{page.title}</h1>
          <p style={{ color: "var(--pub-muted)", fontSize: 19, lineHeight: 1.75, maxWidth: 640, margin: "22px auto 30px" }}>{page.sub}</p>
          <span style={{ display: "inline-flex", gap: 14, flexWrap: "wrap", justifyContent: "center" }}>
            <Link href="/auth/signup" className="pub-btn pub-btn-blue">{t.create}</Link>
            <Link href="/auth/login" className="pub-btn pub-btn-black">{t.signIn}</Link>
          </span>
          <div className="pub-tilt" style={{ maxWidth: 780, margin: "44px auto 0" }}>
            <Illustration kind={page.art} label={page.title} />
          </div>
        </div>
      </section>

      {page.blocks.map((block, i) => (
        <section key={block.title} style={{ background: i % 2 ? "var(--pub-band)" : "var(--pub-bg)", paddingBlock: 76 }}>
          <div
            className="pub-wrap pub-reveal"
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit,minmax(300px,1fr))",
              gap: 48,
              alignItems: "center",
              direction: "inherit",
            }}
          >
            <div style={{ order: i % 2 ? 2 : 1 }}>
              <h2 style={{ fontSize: "clamp(26px,3.4vw,36px)", fontWeight: 800, lineHeight: 1.3 }}>{block.title}</h2>
              <p style={{ color: "var(--pub-muted)", fontSize: 17.5, lineHeight: 1.8, margin: "16px 0 20px" }}>{block.body}</p>
              <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: 12 }}>
                {block.bullets.map((b) => (
                  <li key={b} style={{ display: "flex", gap: 11, alignItems: "flex-start", fontWeight: 600, fontSize: 16 }}>
                    <span aria-hidden style={{ flex: "none", width: 22, height: 22, borderRadius: "50%", background: "#E4F2EC", color: "#0E7A63", display: "grid", placeItems: "center", fontSize: 13, marginTop: 1 }}>✓</span>
                    {b}
                  </li>
                ))}
              </ul>
            </div>
            <div style={{ order: i % 2 ? 1 : 2 }}>
              <Illustration kind={block.art} label={block.title} />
            </div>
          </div>
        </section>
      ))}
      <ClosingCta />
    </PublicShell>
  );
}

export function IndexPageView({ kind }: { kind: "products" | "solutions" }) {
  const lang = useLang();
  const t = UI[lang];
  const ar = lang === "ar";
  const items =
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
  const title = kind === "products" ? (ar ? "منتجات تعمل معاً في مساحة واحدة" : "Products that work together in one workspace") : ar ? "حلول على مقاس طريقة عملك" : "Solutions shaped around how you work";
  const sub = kind === "products"
    ? ar ? "كل جزء من WorkDrive مصمم ليشارك نفس المجلدات والصلاحيات وسجل التدقيق." : "Every part of WorkDrive shares the same folders, permissions and audit trail."
    : ar ? "ابدأ من فريقك أو عملياتك أو مشاركتك الخارجية أو تكاملاتك." : "Start from your team, your operations, your external sharing or your integrations.";
  return (
    <PublicShell>
      <section style={{ textAlign: "center", paddingTop: 72, paddingBottom: 64 }}>
        <div className="pub-wrap">
          <h1 style={{ fontSize: "clamp(34px,5vw,54px)", fontWeight: 800, lineHeight: 1.18, maxWidth: 760, marginInline: "auto" }}>{title}</h1>
          <p style={{ color: "var(--pub-muted)", fontSize: 19, lineHeight: 1.75, maxWidth: 640, margin: "22px auto 30px" }}>{sub}</p>
          <Link href="/auth/signup" className="pub-btn pub-btn-blue">{t.create}</Link>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(240px,1fr))", gap: 22, marginTop: 56, textAlign: "start" }}>
            {items.map(([slug, name, desc]) => (
              <Link
                key={slug}
                href={`/${kind}/${slug}`}
                className="pub-reveal"
                style={{ background: "var(--pub-card)", border: "1px solid var(--pub-line)", borderRadius: 16, padding: 26, display: "block" }}
              >
                <Illustration kind={PAGES[lang][slug].art} label={name} />
                <h2 style={{ fontSize: 21, fontWeight: 800, marginTop: 14 }}>{name}</h2>
                <p style={{ color: "var(--pub-muted)", lineHeight: 1.7, margin: "8px 0 14px" }}>{desc}</p>
                <span className="pub-link">{ar ? "اعرف المزيد ←" : "Learn more →"}</span>
              </Link>
            ))}
          </div>
        </div>
      </section>
      <ClosingCta />
    </PublicShell>
  );
}

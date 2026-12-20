"use client";

import Link from "next/link";
import { useEffect } from "react";
import { UI } from "./content";
import { BannerArt, CollectArt, SecurityArt } from "./landing-art";
import { Illustration, type IllustrationKind } from "./illustrations";
import { ClosingCta, PublicShell, useLang } from "./public-shell";
import { isAccessTokenExpired, landingSessionAction } from "../../lib/session-refresh-logic";

/**
 * Landing in the second reference design (proVantage consulting reel,
 * frame-studied 2026-12-20; Osama: apply it fully). Warm off-white
 * dominant, near-black sections/cards/buttons, blue <1% (eyebrows + dot +
 * focus only), gold third colour in small touches, lime/beige soft cards.
 * Proof/trusted/stats/testimonials adapted to real capabilities only —
 * no invented logos, ratings, counts or clients.
 */

const COPY = {
  en: {
    eyebrow: "Read our manifesto",
    heroA: "We keep your team's files",
    heroB: "powerful, organised, secure.",
    heroSub: "Team folders with real permissions, Writer, Sheet and Show beside the files they belong to, and approvals that move in order — one workspace instead of copies passed around.",
    checks: ["Tailored team folders", "Comprehensive permissions", "Growth-ready workflows"],
    explore: "Explore more",
    heroAlt: "A calm workspace with team folders, documents and people at a shared desk",
    overlay: "Share securely with WorkDrive",
    proofLabel: "One workspace for",
    proof: ["Files", "Office", "Workflows", "Sharing", "Admin", "Security"],
    servicesEyebrow: "Products and services",
    servicesA: "Everything the work needs,",
    servicesB: "in one assistance.",
    services: [
      { name: "Files and folders", desc: "Team folders, search, preview, labels and version history.", href: "/products/files", art: "files" as IllustrationKind },
      { name: "Office suite", desc: "Writer, Sheet and Show open where the files are stored.", href: "/products/office", art: "office" as IllustrationKind },
      { name: "Workflows", desc: "Approvals, tasks and audited runs that move in sequence.", href: "/products/workflows", art: "workflows" as IllustrationKind },
      { name: "Admin and security", desc: "Members, groups, data policies and DLP from one console.", href: "/products/admin", art: "admin" as IllustrationKind },
    ],
    planEyebrow: "Potential teams",
    planA: "Step by step to calmer",
    planB: "file operations.",
    planSub: "Start with the folders, then the permissions, then the approvals. Each step keeps its own audit trail.",
    steps: [
      ["Set up team folders", "Give each team its own folder with owner, manager, editor and viewer roles. Access follows the folder, not a pile of shared links."],
      ["Bring the documents in", "Upload, import from cloud storage, or collect files from people outside — with or without an account."],
      ["Approve in sequence", "Workflows route documents to the right approver and keep the queue visible to everyone involved."],
      ["Audit and adjust", "Who shared, changed or downloaded what is recorded, so policies improve from evidence."],
    ],
    planCard: "Workspace plan",
    planAreas: ["Files", "Office", "Workflows", "Security"],
    statsEyebrow: "Helping teams",
    statsA: "Build a better workspace",
    statsB: "with WorkDrive",
    ghostA: "FILES",
    ghostB: "OFFICE",
    whiteCardTitle: "Version history on every file",
    whiteChecks: ["Restore an earlier version in place", "Trash with recovery", "Comments on the file itself"],
    blackCardTitle: "Sharing you stay in control of",
    blackCardBody: "Public links you can revoke, external users bounded to their folders, and collection links for people with no account.",
    wideEyebrow: "In practice",
    wideA: "Control you can show,",
    wideB: "not just claim.",
    wideCards: [
      { title: "External users, bounded", body: "Clients and suppliers see only the folders they are given, managed from the admin console. Folder roles decide the rest.", href: "/solutions/external-sharing", link: "External sharing", tone: "lime" },
      { title: "Data policies and audit", body: "Watch external sharing, limit sensitive files leaving, and answer who did what from the audit trail instead of assumptions.", href: "/security", link: "Security", tone: "beige" },
    ],
    insightsEyebrow: "Insights",
    insightsA: "Level up how your team",
    insightsB: "handles its files",
    insights: [
      { title: "Picking the right folder roles for a growing team", tag: "Guide", href: "/solutions/teams", art: "teams" as IllustrationKind },
      { title: "The challenge is knowing which copy is current", tag: "Versions", href: "/products/files", art: "collect" as IllustrationKind },
      { title: "Scoped API keys that cannot wander the workspace", tag: "Developers", href: "/solutions/developers", art: "developers" as IllustrationKind },
    ],
    skip: "Skip to content",
  },
  ar: {
    eyebrow: "اقرأ بياننا",
    heroA: "نبقي ملفات فريقك",
    heroB: "قوية ومنظمة وآمنة.",
    heroSub: "مجلدات فريق بصلاحيات حقيقية، وWriter وSheet وShow بجانب الملفات التي تنتمي إليها، وموافقات تسير بالترتيب — مساحة عمل واحدة بدل نسخ تتنقل بين الأيدي.",
    checks: ["مجلدات فريق على المقاس", "صلاحيات شاملة", "سير عمل جاهز للنمو"],
    explore: "استكشف المزيد",
    heroAlt: "مساحة عمل هادئة فيها مجلدات فريق ومستندات وأشخاص حول مكتب مشترك",
    overlay: "شارك بأمان مع WorkDrive",
    proofLabel: "مساحة عمل واحدة لـ",
    proof: ["الملفات", "المكتب", "سير العمل", "المشاركة", "الإدارة", "الأمان"],
    servicesEyebrow: "المنتجات والخدمات",
    servicesA: "كل ما يحتاجه العمل،",
    servicesB: "في مساعدة واحدة.",
    services: [
      { name: "الملفات والمجلدات", desc: "مجلدات فريق وبحث ومعاينة ووسوم وسجل إصدارات.", href: "/products/files", art: "files" as IllustrationKind },
      { name: "حزمة المكتب", desc: "Writer وSheet وShow تفتح حيث تُحفظ الملفات.", href: "/products/office", art: "office" as IllustrationKind },
      { name: "سير العمل", desc: "موافقات ومهام وتشغيلات مدققة تسير بالتسلسل.", href: "/products/workflows", art: "workflows" as IllustrationKind },
      { name: "الإدارة والأمان", desc: "أعضاء ومجموعات وسياسات بيانات وحماية من التسرب من وحدة تحكم واحدة.", href: "/products/admin", art: "admin" as IllustrationKind },
    ],
    planEyebrow: "فرق محتملة",
    planA: "خطوة بخطوة نحو عمليات",
    planB: "ملفات أهدأ.",
    planSub: "ابدأ بالمجلدات، ثم الصلاحيات، ثم الموافقات. وكل خطوة تحتفظ بسجل تدقيقها.",
    steps: [
      ["جهّز مجلدات الفريق", "لكل فريق مجلده بأدوار مالك ومشرف ومحرر وعارض. الصلاحية تتبع المجلد، لا كومة روابط متناثرة."],
      ["أدخل المستندات", "ارفع، أو استورد من التخزين السحابي، أو اجمع ملفات من الخارج — بحساب أو دونه."],
      ["وافق بالتسلسل", "يوجّه سير العمل المستندات إلى الموافق الصحيح ويبقي القائمة ظاهرة لكل المعنيين."],
      ["دقّق وعدّل", "من شارك أو غيّر أو نزّل ماذا مسجل، فتتحسن السياسات من الدليل لا التخمين."],
    ],
    planCard: "خطة مساحة العمل",
    planAreas: ["الملفات", "المكتب", "سير العمل", "الأمان"],
    statsEyebrow: "نساعد الفرق",
    statsA: "ابنِ مساحة عمل أفضل",
    statsB: "مع WorkDrive",
    ghostA: "ملفات",
    ghostB: "مكتب",
    whiteCardTitle: "سجل إصدارات على كل ملف",
    whiteChecks: ["استعادة إصدار سابق في مكانه", "مهملات مع استرداد", "تعليقات على الملف نفسه"],
    blackCardTitle: "مشاركة تبقى أنت المسيطر عليها",
    blackCardBody: "روابط عامة قابلة للإلغاء، ومستخدمون خارجيون محدودون بمجلداتهم، وروابط مجموعة لأشخاص بلا حساب.",
    wideEyebrow: "في الممارسة",
    wideA: "سيطرة تستطيع إثباتها،",
    wideB: "لا مجرد ادعائها.",
    wideCards: [
      { title: "مستخدمون خارجيون بحدود", body: "العملاء والموردون يرون المجلدات الممنوحة لهم فقط، بإدارة من وحدة التحكم. وأدوار المجلدات تقرر الباقي.", href: "/solutions/external-sharing", link: "المشاركة الخارجية", tone: "lime" },
      { title: "سياسات بيانات وتدقيق", body: "راقب المشاركة الخارجية وحدّ من خروج الملفات الحساسة، وأجب عمّن فعل ماذا من سجل التدقيق لا الافتراضات.", href: "/security", link: "الأمان", tone: "beige" },
    ],
    insightsEyebrow: "رؤى",
    insightsA: "ارتقِ بطريقة تعامل فريقك",
    insightsB: "مع ملفاته",
    insights: [
      { title: "اختيار أدوار المجلدات الصحيحة لفريق ينمو", tag: "دليل", href: "/solutions/teams", art: "teams" as IllustrationKind },
      { title: "التحدي أن تعرف أي نسخة هي الحالية", tag: "الإصدارات", href: "/products/files", art: "collect" as IllustrationKind },
      { title: "مفاتيح API مقيدة لا تتجول في مساحة العمل", tag: "للمطورين", href: "/solutions/developers", art: "developers" as IllustrationKind },
    ],
    skip: "تخطَّ إلى المحتوى",
  },
} as const;

const CSS = `
.pv-hero{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:clamp(40px,6vw,80px);align-items:center;padding-block:clamp(56px,7vw,96px)}
.pv-h1{font-size:clamp(38px,4.4vw,58px)}
.pv-h2{font-size:clamp(32px,4vw,50px)}
.pv-hero-art{position:relative;border-radius:24px;overflow:hidden}
.pv-hero-art .pv-art{width:100%;height:100%;display:block;aspect-ratio:4/3.4}
.pv-overlay{position:absolute;inset-inline:18px;bottom:18px;display:flex;align-items:center;gap:10px;background:rgba(16,16,16,.82);color:#fff;border-radius:999px;padding:12px 20px;font-size:14px;font-weight:600}
.pv-overlay svg{width:16px;height:16px;flex:none;color:var(--gold)}
.pv-proof{padding-block:8px 56px;text-align:center}
.pv-proof-row{display:flex;flex-wrap:wrap;justify-content:center;gap:16px clamp(28px,5vw,64px);margin-top:26px}
.pv-proof-row span{font-size:19px;font-weight:700;color:#9A968C;letter-spacing:.02em}
[data-theme="dark"] .pv-proof-row span{color:#6E6A60}
.pv-section{padding-block:clamp(72px,9vw,120px)}
.pv-services{display:grid;grid-template-columns:repeat(4,1fr);gap:20px;margin-top:clamp(44px,6vw,72px)}
.pv-service{position:relative;border-radius:20px;overflow:hidden;min-height:420px;display:block}
.pv-service:nth-child(2){margin-top:36px}.pv-service:nth-child(4){margin-top:36px}
.pv-service .pv-service-art{position:absolute;inset:0}
.pv-service .pv-service-art svg{width:100%;height:100%!important;display:block}
.pv-plus{position:absolute;top:16px;inset-inline-end:16px;width:42px;height:42px;border-radius:50%;background:rgba(255,255,255,.82);color:#121212;display:grid;place-items:center;font-size:22px;font-weight:500;z-index:2;transition:transform .4s cubic-bezier(.22,1,.36,1)}
.pv-service:hover .pv-plus{transform:rotate(90deg)}
.pv-service-label{position:absolute;inset-inline:0;bottom:0;padding:64px 24px 24px;background:linear-gradient(transparent,rgba(10,10,10,.86));color:#fff;z-index:1}
.pv-service-label h3{font-size:20px;margin-bottom:7px}
.pv-service-label p{margin:0;font-size:14px;line-height:1.65;color:#D8D4C8}
.pv-black{background:var(--black);color:#fff}
.pv-plan{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);gap:clamp(36px,5vw,72px);margin-top:clamp(48px,6vw,72px);align-items:start}
.pv-steps{border-top:1px solid var(--line-d)}
.pv-steps details{border-bottom:1px solid var(--line-d)}
.pv-steps summary{cursor:pointer;list-style:none;display:flex;align-items:center;gap:18px;padding:24px 4px;font-size:19px;font-weight:600;color:#B9B4A8;transition:color .3s}
.pv-steps summary::-webkit-details-marker{display:none}
.pv-steps details[open] summary,.pv-steps summary:hover{color:#fff}
.pv-steps summary .pv-step-no{font-size:13px;color:var(--gold);font-weight:700}
.pv-steps summary .pv-step-plus{margin-inline-start:auto;font-size:22px;font-weight:400;transition:transform .35s}
.pv-steps details[open] .pv-step-plus{transform:rotate(45deg)}
.pv-steps details p{margin:0;padding:0 4px 26px 44px;color:var(--muted-d);font-size:15px;line-height:1.8;max-width:560px}
[dir="rtl"] .pv-steps details p{padding:0 44px 26px 4px}
.pv-plan-card{background:#1D1D1A;border-radius:20px;padding:clamp(28px,3.4vw,42px)}
.pv-plan-card h3{font-size:20px;margin-bottom:26px}
.pv-donut{display:flex;align-items:center;gap:28px;flex-wrap:wrap}
.pv-legend{display:grid;gap:12px;font-size:14.5px;font-weight:600}
.pv-legend span{display:flex;align-items:center;gap:10px}
.pv-legend i{width:12px;height:12px;border-radius:3px;display:block;flex:none}
.pv-stats{display:grid;grid-template-columns:repeat(12,1fr);gap:20px;margin-top:clamp(44px,6vw,72px)}
.pv-stat{border-radius:20px;padding:clamp(28px,3.4vw,42px);position:relative;overflow:hidden;min-height:300px;display:flex;flex-direction:column}
.pv-ghost{position:absolute;inset-inline-end:-8px;bottom:-26px;font-size:118px;font-weight:800;line-height:1;color:rgba(255,255,255,.09);pointer-events:none;white-space:nowrap}
.pv-stat h3{font-size:23px;line-height:1.35;margin-bottom:20px;position:relative}
.pv-wide{display:grid;gap:20px;margin-top:clamp(44px,6vw,72px)}
.pv-wide-card{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);border-radius:24px;overflow:hidden}
.pv-wide-copy{padding:clamp(36px,5vw,64px)}
.pv-wide-copy h3{font-size:clamp(26px,3vw,36px);line-height:1.25;margin-bottom:16px}
.pv-wide-copy p{margin:0 0 28px;font-size:15.5px;line-height:1.85;color:#4B4B45;max-width:480px}
[data-theme="dark"] .pv-wide-copy p{color:#C9C4B6}
.pv-wide-art{min-height:300px}
.pv-wide-art .pv-art{width:100%;height:100%;display:block}
.pv-insights{display:grid;grid-template-columns:repeat(3,1fr);gap:24px;margin-top:clamp(44px,6vw,72px)}
.pv-insight{display:block}
.pv-insight-thumb{border-radius:20px;overflow:hidden}
.pv-insight-thumb svg{width:100%;height:auto;display:block;transition:transform .6s cubic-bezier(.22,1,.36,1)}
.pv-insight:hover .pv-insight-thumb svg{transform:scale(1.04)}
.pv-insight h3{font-size:18.5px;line-height:1.45;margin:20px 0 8px}
.pv-insight .pv-tag{font-size:13px;color:var(--muted);font-weight:600}
.pv-a-bg{fill:#EFE9DA}.pv-a-1{fill:#E7DFCC}.pv-a-2{fill:#DCCDB4}.pv-a-3{fill:#C9B995}.pv-a-4{fill:#8A7B5C}.pv-a-5{fill:#3A362C}.pv-a-paper{fill:#FFFFFF}.pv-a-ink{fill:#161616}.pv-a-line{fill:#B9AE94;stroke:#B9AE94}.pv-a-ink-line{stroke:#161616}
[data-theme="dark"] .pv-a-bg{fill:#26241E}[data-theme="dark"] .pv-a-1{fill:#2E2B23}[data-theme="dark"] .pv-a-2{fill:#453B2C}[data-theme="dark"] .pv-a-3{fill:#6B5D43}[data-theme="dark"] .pv-a-4{fill:#9A8A68}[data-theme="dark"] .pv-a-5{fill:#C9C4B6}[data-theme="dark"] .pv-a-paper{fill:#EDE8DA}[data-theme="dark"] .pv-a-ink{fill:#121210}[data-theme="dark"] .pv-a-line{fill:#6E6450;stroke:#6E6450}[data-theme="dark"] .pv-a-ink-line{stroke:#EDE8DA}
@media (prefers-reduced-motion:reduce){.pv-service:hover .pv-plus,.pv-insight:hover .pv-insight-thumb svg{transform:none}.pv-plus,.pv-insight-thumb svg,.pv-steps summary .pv-step-plus{transition:none}}
@media (max-width:1020px){
.pv-hero{grid-template-columns:minmax(0,1fr)}
.pv-services{grid-template-columns:1fr 1fr}
.pv-service{min-height:340px;margin-top:0!important}
.pv-plan{grid-template-columns:minmax(0,1fr)}
.pv-wide-card{grid-template-columns:minmax(0,1fr)}
.pv-wide-art{min-height:240px;order:-1}
.pv-insights{grid-template-columns:minmax(0,1fr)}
}
@media (max-width:600px){
.pv-services{grid-template-columns:minmax(0,1fr)}
.pv-service{min-height:300px}
.pv-stats>*{grid-column:span 12!important}
.pv-ghost{font-size:84px}
.pv-section{padding-block:72px}
}
`;

function Tick() {
  return (
    <span className="pub-tick" aria-hidden>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round"><path d="M4.5 12.5l5 5L19.5 7" /></svg>
    </span>
  );
}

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
        if (action === "files") {
          window.location.replace("/files");
          return;
        }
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

  return (
    <PublicShell>
      <style>{CSS}</style>

      {/* split manifesto hero */}
      <section>
        <div className="pub-wrap pv-hero">
          <div className="pub-reveal">
            <p className="pub-eyebrow">{c.eyebrow}</p>
            <h1 className="pub-display pv-h1">{c.heroA}<br />{c.heroB}</h1>
            <p className="pub-body" style={{ fontSize: 16.5, maxWidth: 520, margin: "26px 0 30px" }}>{c.heroSub}</p>
            <ul className="pub-check" style={{ marginBottom: 38 }}>
              {c.checks.map((item) => (
                <li key={item}><Tick />{item}</li>
              ))}
            </ul>
            <span style={{ display: "inline-flex", gap: 12, flexWrap: "wrap" }}>
              <Link href="/auth/signup" className="pub-btn pub-btn-black">{t.create} {ar ? "←" : "→"}</Link>
              <Link href="/products/files" className="pub-btn pub-btn-outline">{c.explore}</Link>
            </span>
          </div>
          <div className="pv-hero-art pub-reveal">
            <BannerArt label={c.heroAlt} />
            <span className="pv-overlay">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><rect x="5" y="10.5" width="14" height="9.5" rx="2" /><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" /></svg>
              {c.overlay}
            </span>
          </div>
        </div>
        <div className="pub-wrap pv-proof pub-reveal">
          <p className="pub-label" style={{ color: "var(--muted)", margin: 0 }}>{c.proofLabel}</p>
          <div className="pv-proof-row" aria-hidden>
            {c.proof.map((item) => <span key={item}>{item}</span>)}
          </div>
        </div>
      </section>

      {/* services: tall image cards, frosted +, label over scrim */}
      <section className="pv-section" style={{ paddingTop: 24 }}>
        <div className="pub-wrap">
          <div className="pub-reveal">
            <p className="pub-eyebrow">{c.servicesEyebrow}</p>
            <h2 className="pub-display pv-h2">{c.servicesA}<br />{c.servicesB}</h2>
          </div>
          <div className="pv-services">
            {c.services.map((s) => (
              <Link key={s.href} href={s.href} className="pv-service pub-reveal">
                <span className="pv-service-art" aria-hidden>
                  <Illustration kind={s.art} label="" />
                </span>
                <span className="pv-plus" aria-hidden>+</span>
                <span className="pv-service-label">
                  <h3>{s.name}</h3>
                  <p>{s.desc}</p>
                </span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* black process section: gold eyebrow, accordion, plan chart */}
      <section className="pv-black pv-section">
        <div className="pub-wrap">
          <div className="pub-reveal" style={{ textAlign: "center" }}>
            <p className="pub-eyebrow is-gold is-centre">{c.planEyebrow}</p>
            <h2 className="pub-display pv-h2">{c.planA}<br />{c.planB}</h2>
            <p className="pub-body-d" style={{ maxWidth: 560, margin: "22px auto 34px" }}>{c.planSub}</p>
            <Link href="/solutions/operations" className="pub-btn pub-btn-white">{c.explore}</Link>
          </div>
          <div className="pv-plan">
            <div className="pv-steps pub-reveal">
              {c.steps.map(([title, body], i) => (
                <details key={title} open={i === 0}>
                  <summary>
                    <span className="pv-step-no">0{i + 1}</span>
                    {title}
                    <span className="pv-step-plus" aria-hidden>+</span>
                  </summary>
                  <p>{body}</p>
                </details>
              ))}
            </div>
            <div className="pv-plan-card pub-reveal">
              <h3>{c.planCard}</h3>
              <div className="pv-donut">
                <svg viewBox="0 0 180 180" width="168" height="168" role="img" aria-label={c.planCard}>
                  <circle cx="90" cy="90" r="70" fill="none" stroke="#33332F" strokeWidth="26" />
                  <circle cx="90" cy="90" r="70" fill="none" stroke="#EDE8DA" strokeWidth="26" strokeDasharray="176 440" transform="rotate(-90 90 90)" />
                  <circle cx="90" cy="90" r="70" fill="none" stroke="#D9A441" strokeWidth="26" strokeDasharray="88 440" strokeDashoffset="-176" transform="rotate(-90 90 90)" />
                  <circle cx="90" cy="90" r="70" fill="none" stroke="#D8EBC0" strokeWidth="26" strokeDasharray="88 440" strokeDashoffset="-264" transform="rotate(-90 90 90)" />
                  <circle cx="90" cy="90" r="70" fill="none" stroke="#DCCDB4" strokeWidth="26" strokeDasharray="88 440" strokeDashoffset="-352" transform="rotate(-90 90 90)" />
                </svg>
                <div className="pv-legend">
                  {c.planAreas.map((area, i) => (
                    <span key={area}>
                      <i style={{ background: ["#EDE8DA", "#D9A441", "#D8EBC0", "#DCCDB4"][i] }} aria-hidden />
                      {area}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* mixed black/white capability cards with ghost lettering */}
      <section className="pv-section">
        <div className="pub-wrap">
          <div className="pub-reveal">
            <p className="pub-eyebrow">{c.statsEyebrow}</p>
            <h2 className="pub-display pv-h2">{c.statsA}<br />{c.statsB}</h2>
          </div>
          <div className="pv-stats">
            <article className="pv-stat pub-reveal" style={{ gridColumn: "span 5", background: "var(--black)", color: "#fff" }}>
              <span className="pv-ghost" aria-hidden>{c.ghostA}</span>
              <h3>{c.whiteCardTitle}</h3>
              <ul className="pub-check is-light">
                {c.whiteChecks.map((item) => (
                  <li key={item}><Tick />{item}</li>
                ))}
              </ul>
            </article>
            <article className="pv-stat pub-reveal" style={{ gridColumn: "span 7", background: "var(--paper)", border: "1px solid var(--line)" }}>
              <h3>{c.blackCardTitle}</h3>
              <p className="pub-body" style={{ margin: 0, maxWidth: 480 }}>{c.blackCardBody}</p>
              <p style={{ marginTop: "auto", paddingTop: 30 }}>
                <Link href="/solutions/external-sharing" className="pub-arrow-link">{c.explore} {ar ? "←" : "→"}</Link>
              </p>
            </article>
            <article className="pv-stat pub-reveal" style={{ gridColumn: "span 7", background: "var(--beige)", color: "#241E12" }}>
              <h3>{c.services[1].name}</h3>
              <p style={{ margin: 0, fontSize: 15.5, lineHeight: 1.85, color: "#4B4230", maxWidth: 480 }}>{c.services[1].desc}</p>
              <p style={{ marginTop: "auto", paddingTop: 30 }}>
                <Link href="/products/office" className="pub-arrow-link">{c.explore} {ar ? "←" : "→"}</Link>
              </p>
            </article>
            <article className="pv-stat pub-reveal" style={{ gridColumn: "span 5", background: "var(--black)", color: "#fff" }}>
              <span className="pv-ghost" aria-hidden>{c.ghostB}</span>
              <h3>{c.services[2].name}</h3>
              <p className="pub-body-d" style={{ margin: 0, maxWidth: 380 }}>{c.services[2].desc}</p>
            </article>
          </div>
        </div>
      </section>

      {/* wide lime/beige split cards */}
      <section className="pv-section" style={{ paddingTop: 0 }}>
        <div className="pub-wrap">
          <div className="pub-reveal">
            <p className="pub-eyebrow">{c.wideEyebrow}</p>
            <h2 className="pub-display pv-h2">{c.wideA}<br />{c.wideB}</h2>
          </div>
          <div className="pv-wide">
            {c.wideCards.map((card, i) => (
              <article
                key={card.href}
                className="pv-wide-card pub-reveal"
                style={{ background: card.tone === "lime" ? "var(--lime)" : "var(--beige)", color: "#1E2416" }}
              >
                <div className="pv-wide-copy">
                  <h3>{card.title}</h3>
                  <p>{card.body}</p>
                  <Link href={card.href} className="pub-btn pub-btn-black">{card.link}</Link>
                </div>
                <div className="pv-wide-art" aria-hidden>
                  {i === 0 ? <CollectArt label="" /> : <SecurityArt label="" />}
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* insights */}
      <section className="pv-section" style={{ paddingTop: 0 }}>
        <div className="pub-wrap">
          <div className="pub-reveal">
            <p className="pub-eyebrow">{c.insightsEyebrow}</p>
            <h2 className="pub-display pv-h2">{c.insightsA}<br />{c.insightsB}</h2>
          </div>
          <div className="pv-insights">
            {c.insights.map((item) => (
              <Link key={item.href + item.title} href={item.href} className="pv-insight pub-reveal">
                <span className="pv-insight-thumb" aria-hidden>
                  <Illustration kind={item.art} label="" />
                </span>
                <h3>{item.title}</h3>
                <span className="pv-tag">{item.tag}</span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <ClosingCta />
    </PublicShell>
  );
}

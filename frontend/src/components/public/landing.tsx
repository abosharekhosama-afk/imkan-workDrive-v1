"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { UI } from "./content";
import { BannerArt, CollectArt, OfficeArt, SecurityArt } from "./landing-art";
import { useLocale } from "../locale-provider";
import { isAccessTokenExpired, landingSessionAction } from "../../lib/session-refresh-logic";

/**
 * Ivory reference landing (2026-12-20, Osama's order). Landing only:
 * ivory ground, ink text, warm grey, pale borderless cards, black pill
 * CTA with a separate black circular arrow. No accent colour, no
 * gradients, no glass, no shadows. Other public/auth pages keep their
 * existing shell untouched.
 */

const COPY = {
  en: {
    bannerAlt: "A calm workspace with team folders, documents and people at a shared desk",
    overlapTitle: "Every file keeps its version history",
    overlapBody: "Restore an earlier version in place instead of hunting for who still has the old copy.",
    overlapLink: "See files",
    eyebrow: "IMKAN WorkDrive",
    heroA: "Your team's files,",
    heroB: "in one calm workspace.",
    heroSub: "Team folders with real permissions, Writer, Sheet and Show beside your files, approvals that move in order, and sharing you stay in control of.",
    facts: ["Team folders", "Role permissions", "Version history", "File collection", "Audit trail"],
    railOffice: "Office beside the files it belongs to",
    railCollect: "Collect files from anyone, account or not",
    builtA: "Everything the work needs,",
    builtB: "nothing it doesn't.",
    exploreProducts: "Explore products",
    cards: [
      { name: "Files", desc: "Personal and team folders, search, preview, labels and version history.", href: "/products/files", icon: "folder" },
      { name: "Office", desc: "Writer, Sheet and Show open where the files are stored, with comments and review in context.", href: "/products/office", icon: "doc" },
      { name: "Sharing and collection", desc: "Public links you can revoke, external users bounded to their folders, and collection links that receive uploads from people with no account at all.", href: "/solutions/external-sharing", icon: "share" },
      { name: "Workflows", desc: "Approvals, tasks and audited runs that move in sequence.", href: "/products/workflows", icon: "flow" },
      { name: "Admin and security", desc: "Members, groups, data policies and DLP from one console.", href: "/products/admin", icon: "shield" },
    ],
    controlA: "Control you can show,",
    controlB: "not just claim.",
    controlAlt: "A shield with folder roles and access rows around it",
    rows: [
      ["Folder roles", "Owner, manager, editor and viewer, set per folder.", "/products/files"],
      ["External users, bounded", "Clients and suppliers see only the folders they are given.", "/solutions/external-sharing"],
      ["Data policies and DLP", "Watch external sharing and limit sensitive files leaving.", "/security"],
      ["Audit trail", "Who shared, changed or downloaded what is recorded.", "/products/admin"],
      ["Scoped API keys", "Keys confined to one root folder, revocable at once.", "/solutions/developers"],
      ["Sign-in and sessions", "Email and password or Google sign-in, with session settings.", "/security"],
    ],
    findTitle: "Find your way in.",
    themeToDark: "Switch to dark",
    themeToLight: "Switch to light",
    skip: "Skip to content",
  },
  ar: {
    bannerAlt: "مساحة عمل هادئة فيها مجلدات فريق ومستندات وأشخاص حول مكتب مشترك",
    overlapTitle: "كل ملف يحتفظ بسجل إصداراته",
    overlapBody: "استعد إصداراً سابقاً في مكانه بدل البحث عمّن ما زال يحتفظ بالنسخة القديمة.",
    overlapLink: "شاهد الملفات",
    eyebrow: "IMKAN WorkDrive",
    heroA: "ملفات فريقك،",
    heroB: "في مساحة عمل واحدة هادئة.",
    heroSub: "مجلدات فريق بصلاحيات حقيقية، وWriter وSheet وShow بجانب ملفاتك، وموافقات تسير بالترتيب، ومشاركة تبقى أنت المسيطر عليها.",
    facts: ["مجلدات فريق", "صلاحيات بالأدوار", "سجل إصدارات", "تجميع ملفات", "سجل تدقيق"],
    railOffice: "المكتب بجانب الملفات التي ينتمي إليها",
    railCollect: "اجمع ملفات من أي شخص، بحساب أو دونه",
    builtA: "كل ما يحتاجه العمل،",
    builtB: "ولا شيء زائد عنه.",
    exploreProducts: "استكشف المنتجات",
    cards: [
      { name: "الملفات", desc: "مجلدات شخصية ومجلدات فريق وبحث ومعاينة ووسوم وسجل إصدارات.", href: "/products/files", icon: "folder" },
      { name: "المكتب", desc: "Writer وSheet وShow تفتح حيث تُحفظ الملفات، مع تعليقات ومراجعة في سياقها.", href: "/products/office", icon: "doc" },
      { name: "المشاركة والتجميع", desc: "روابط عامة قابلة للإلغاء، ومستخدمون خارجيون محدودون بمجلداتهم، وروابط مجموعة تستقبل الرفع من أشخاص بلا حساب أصلاً.", href: "/solutions/external-sharing", icon: "share" },
      { name: "سير العمل", desc: "موافقات ومهام وتشغيلات مدققة تسير بالتسلسل.", href: "/products/workflows", icon: "flow" },
      { name: "الإدارة والأمان", desc: "أعضاء ومجموعات وسياسات بيانات وحماية من التسرب من وحدة تحكم واحدة.", href: "/products/admin", icon: "shield" },
    ],
    controlA: "سيطرة تستطيع إثباتها،",
    controlB: "لا مجرد ادعائها.",
    controlAlt: "درع حوله أدوار مجلدات وصفوف وصول",
    rows: [
      ["أدوار المجلدات", "مالك ومشرف ومحرر وعارض، تُضبط لكل مجلد.", "/products/files"],
      ["مستخدمون خارجيون بحدود", "العملاء والموردون يرون المجلدات الممنوحة لهم فقط.", "/solutions/external-sharing"],
      ["سياسات بيانات وحماية من التسرب", "راقب المشاركة الخارجية وحدّ من خروج الملفات الحساسة.", "/security"],
      ["سجل تدقيق", "من شارك أو غيّر أو نزّل ماذا مسجل.", "/products/admin"],
      ["مفاتيح API مقيدة", "مفاتيح محصورة بمجلد جذري واحد وقابلة للإلغاء فوراً.", "/solutions/developers"],
      ["الدخول والجلسات", "دخول بالبريد وكلمة المرور أو Google مع إعدادات جلسات.", "/security"],
    ],
    findTitle: "اختر طريقك للدخول.",
    themeToDark: "التبديل إلى الداكن",
    themeToLight: "التبديل إلى الفاتح",
    skip: "تخطَّ إلى المحتوى",
  },
} as const;

const CSS = `
/* globals lock html/body overflow for the app shell; public pages escape
   via :has(.wdpub) — landing does the same for its own root */
:is(html:has(.iv),body:has(.iv)){overflow:clip visible;height:auto}
.iv{--bg:#F8F6F1;--ink:#1A1A18;--grey:#8A8780;--body:#6E6B63;--card:#F0EEE8;--card-hover:#E9E6DC;--paper:#FFFFFF;--line:#E2DED2;--pill:#1A1A18;--pill-ink:#F8F6F1;background:var(--bg);color:var(--ink);font-family:"IBM Plex Sans Arabic","Zoho Puvi",Arial,system-ui,sans-serif;overflow-x:clip}
[data-theme="dark"] .iv{--bg:#1B1A17;--ink:#F2EFE6;--grey:#9B978C;--body:#B4B0A4;--card:#24231F;--card-hover:#2B2A25;--paper:#26251F;--line:#35332C;--pill:#F2EFE6;--pill-ink:#1A1A18}
.iv *{box-sizing:border-box}
.iv a{color:inherit;text-decoration:none}
.iv h1,.iv h2,.iv h3{margin:0;font-weight:500;text-wrap:balance}
.iv p{text-wrap:pretty}
.iv-wrap{max-width:1240px;margin:0 auto;padding-inline:24px}
.iv-section{padding-block:clamp(84px,10vw,144px)}
.iv-eyebrow{display:flex;align-items:center;gap:10px;font-size:12.5px;font-weight:500;letter-spacing:.14em;text-transform:uppercase;color:var(--grey);margin:0 0 28px}
[dir="rtl"] .iv-eyebrow{letter-spacing:0;text-transform:none;font-size:14px}
.iv-h1{font-size:clamp(40px,5vw,62px);line-height:1.08;letter-spacing:-.02em}
[dir="rtl"] .iv-h1{line-height:1.3;letter-spacing:0}
.iv-h2{font-size:clamp(32px,4vw,48px);line-height:1.14;letter-spacing:-.018em}
[dir="rtl"] .iv-h2{line-height:1.35;letter-spacing:0}
.iv-body{font-size:15.5px;line-height:1.75;color:var(--body)}
.iv-cta{display:inline-flex;align-items:center;gap:10px}
.iv-pill{display:inline-flex;align-items:center;justify-content:center;background:var(--pill);color:var(--pill-ink);border-radius:999px;padding:16px 34px;font-size:15px;font-weight:500;white-space:nowrap;transition:background .3s,color .3s,transform .3s cubic-bezier(.22,1,.36,1)}
.iv a.iv-pill,.iv a.iv-circle{color:var(--pill-ink)}
.iv a.iv-logo{color:#1A1A18}
.iv-pill:hover{opacity:.86}
.iv-pill:active{transform:scale(.98)}
.iv-circle{display:inline-grid;place-items:center;width:52px;height:52px;flex:none;border-radius:50%;background:var(--pill);color:var(--pill-ink);transition:opacity .3s,transform .35s cubic-bezier(.22,1,.36,1)}
.iv-circle:hover{opacity:.86;transform:translateX(3px)}
[dir="rtl"] .iv-circle:hover{transform:translateX(-3px)}
.iv-circle svg{width:20px;height:20px}
[dir="rtl"] .iv-arrow-flip{transform:scaleX(-1)}
.iv a:focus-visible,.iv button:focus-visible{outline:2px solid var(--ink);outline-offset:3px;border-radius:6px}
.iv .iv-pill:focus-visible,.iv .iv-circle:focus-visible,.iv .iv-icon-btn:focus-visible{border-radius:999px}
/* banner */
.iv-banner-wrap{padding-top:24px}
.iv-banner{position:relative;border-radius:24px;overflow:hidden;min-height:clamp(420px,44vw,560px)}
.iv-banner-art{position:absolute;inset:0;width:100%;height:100%}
.iv-banner-top{position:relative;display:flex;align-items:flex-start;gap:20px;padding:22px}
.iv-logo{display:inline-flex;align-items:center;gap:10px;background:#FFFFFF;color:#1A1A18;border-radius:999px;padding:9px 20px 9px 12px;font-size:14.5px;font-weight:600;letter-spacing:.01em;white-space:nowrap}
[dir="rtl"] .iv-logo{padding:9px 12px 9px 20px}
.iv-logo-mark{display:grid;place-items:center;width:28px;height:28px;border-radius:50%;background:#1A1A18;color:#F8F6F1;font-size:14px;font-weight:600}
.iv-nav{margin-inline-start:auto;display:flex;align-items:center;gap:6px}
.iv-nav a{font-size:13.5px;font-weight:500;color:#1A1A18;padding:10px 13px;border-radius:999px;transition:background .3s}
.iv-nav a:hover{background:rgba(255,255,255,.75)}
[data-theme="dark"] .iv-nav a{color:#F2EFE6}
[data-theme="dark"] .iv-nav a:hover{background:rgba(38,37,31,.85)}
.iv-icon-btn{display:grid;place-items:center;width:44px;height:44px;flex:none;border:0;border-radius:50%;background:#FFFFFF;color:#1A1A18;cursor:pointer;font-size:14px;font-weight:600;font-family:inherit;transition:transform .3s cubic-bezier(.22,1,.36,1),background .3s}
.iv-icon-btn:hover{background:#F0EEE8}
.iv-icon-btn:active{transform:scale(.95)}
.iv-icon-btn svg{width:19px;height:19px}
.iv-menu-btn{display:none}
.iv-mobile-menu{display:none}
.iv-overlap{position:relative;z-index:2;max-width:560px;margin:-64px auto 0;background:var(--paper);border-radius:20px;padding:28px 32px;text-align:center}
.iv-overlap h2{font-size:19px;line-height:1.4;margin-bottom:8px}
.iv-overlap p{margin:0 0 14px;font-size:14.5px;line-height:1.7;color:var(--body)}
.iv-tiny-link{display:inline-flex;align-items:center;gap:7px;font-size:13.5px;font-weight:500;color:var(--ink);border-bottom:1px solid var(--grey);padding-bottom:2px;transition:gap .3s}
.iv-tiny-link:hover{gap:11px}
/* hero */
.iv-hero{display:grid;grid-template-columns:minmax(0,1fr) 300px;gap:clamp(40px,6vw,88px);align-items:start}
.iv-hero-cta-row{display:grid;grid-template-columns:auto minmax(0,1fr);gap:clamp(28px,4vw,56px);align-items:center;margin-top:44px}
.iv-hero-cta-row .iv-body{margin:0;max-width:430px}
.iv-rail{display:grid;gap:20px}
.iv-rail-card{border-radius:20px;overflow:hidden;background:var(--card)}
.iv-rail-card .iv-art{width:100%;height:auto;display:block}
.iv-rail-card figcaption{padding:16px 20px 18px;font-size:14px;font-weight:500;line-height:1.55}
.iv-rail figure{margin:0}
.iv-facts{margin-top:clamp(56px,7vw,88px);padding-top:26px;border-top:1px solid var(--line);display:flex;flex-wrap:wrap;gap:14px 44px}
.iv-facts span{font-size:13.5px;color:var(--grey);font-weight:500}
/* five cards */
.iv-centre-head{text-align:center;max-width:760px;margin:0 auto}
.iv-centre-head .iv-tiny-link{margin-top:22px}
.iv-five{display:grid;grid-template-columns:1fr 1fr 1.38fr 1fr 1fr;gap:18px;align-items:start;margin-top:clamp(52px,6vw,80px)}
.iv-card{display:flex;flex-direction:column;background:var(--card);border-radius:20px;padding:28px 26px;min-height:300px;transition:background .35s,transform .45s cubic-bezier(.22,1,.36,1)}
.iv-card:hover,.iv-card:focus-visible{background:var(--card-hover);transform:translateY(-5px)}
.iv-card:nth-child(1),.iv-card:nth-child(5){margin-top:56px}
.iv-card:nth-child(2),.iv-card:nth-child(4){margin-top:24px}
.iv-card.is-centre{min-height:392px;padding:34px 32px}
.iv-card-icon{width:44px;height:44px;border-radius:50%;background:var(--paper);display:grid;place-items:center;margin-bottom:auto}
.iv-card-icon svg{width:21px;height:21px}
.iv-card h3{font-size:19px;line-height:1.4;margin-top:64px}
.iv-card.is-centre h3{font-size:24px;margin-top:84px}
.iv-card-desc{font-size:14.5px;line-height:1.7;color:var(--body);margin:10px 0 0;opacity:0;transform:translateY(8px);transition:opacity .4s,transform .45s cubic-bezier(.22,1,.36,1)}
.iv-card:hover .iv-card-desc,.iv-card:focus-visible .iv-card-desc,.iv-card.is-centre .iv-card-desc{opacity:1;transform:none}
/* control */
.iv-control{display:grid;grid-template-columns:minmax(0,1.05fr) minmax(0,1fr);gap:clamp(40px,6vw,84px);align-items:center;margin-top:clamp(48px,6vw,72px)}
.iv-control-art{border-radius:24px;overflow:hidden}
.iv-control-art .iv-art{width:100%;height:auto;display:block}
.iv-rows{border-top:1px solid var(--line)}
.iv-row{display:flex;align-items:baseline;gap:22px;padding:22px 4px;border-bottom:1px solid var(--line);transition:padding-inline-start .35s cubic-bezier(.22,1,.36,1)}
.iv-row:hover{padding-inline-start:14px}
.iv-row h3{font-size:16.5px;flex:none;min-width:0}
.iv-row p{margin:0;font-size:14.5px;line-height:1.65;color:var(--body);flex:1}
.iv-row-arrow{flex:none;color:var(--grey);transition:transform .35s,color .3s}
.iv-row:hover .iv-row-arrow{color:var(--ink);transform:translateX(4px)}
[dir="rtl"] .iv-row:hover .iv-row-arrow{transform:translateX(-4px)}
.iv-row-arrow svg{width:17px;height:17px;display:block}
/* products / solutions */
.iv-find{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:clamp(40px,6vw,84px);margin-top:clamp(48px,6vw,72px)}
.iv-find h3{font-size:13px;font-weight:500;letter-spacing:.14em;text-transform:uppercase;color:var(--grey);margin-bottom:18px}
[dir="rtl"] .iv-find h3{letter-spacing:0;text-transform:none;font-size:14.5px}
.iv-find .iv-row h3{font-size:17px;letter-spacing:0;text-transform:none;color:var(--ink);margin:0}
/* closing + footer */
.iv-closing{background:var(--card);border-radius:24px;padding:clamp(48px,7vw,88px);display:grid;grid-template-columns:minmax(0,1.2fr) minmax(0,1fr);gap:40px;align-items:center}
.iv-closing .iv-body{margin:0 0 30px;max-width:420px}
.iv-signin{margin-inline-start:20px;font-size:14.5px;font-weight:500;border-bottom:1px solid var(--grey);padding-bottom:2px}
.iv-footer{border-top:1px solid var(--line);padding-block:40px 48px}
.iv-footer-row{display:flex;flex-wrap:wrap;gap:20px 44px;align-items:center;justify-content:space-between}
.iv-footer nav{display:flex;flex-wrap:wrap;gap:12px 30px}
.iv-footer a{font-size:14px;color:var(--body);transition:color .3s}
.iv-footer a:hover{color:var(--ink)}
.iv-footer .iv-rights{font-size:13.5px;color:var(--grey)}
.iv-footer-brand{font-size:15px;font-weight:600;color:var(--ink)}
/* artwork tones */
.iv-a-bg{fill:#EAE6DA}.iv-a-1{fill:#E3DED0}.iv-a-2{fill:#D8D2C2}.iv-a-3{fill:#C4BCA6}.iv-a-4{fill:#A39B86}.iv-a-5{fill:#7E7868}.iv-a-paper{fill:#FFFFFF}.iv-a-ink{fill:#1A1A18}.iv-a-line{fill:#B9B2A0;stroke:#B9B2A0}.iv-a-ink-line{stroke:#1A1A18}
[data-theme="dark"] .iv-a-bg{fill:#2A2924}[data-theme="dark"] .iv-a-1{fill:#33312A}[data-theme="dark"] .iv-a-2{fill:#3D3B33}[data-theme="dark"] .iv-a-3{fill:#55534A}[data-theme="dark"] .iv-a-4{fill:#777264}[data-theme="dark"] .iv-a-5{fill:#9B978C}[data-theme="dark"] .iv-a-paper{fill:#E9E5D8}[data-theme="dark"] .iv-a-ink{fill:#171613}[data-theme="dark"] .iv-a-line{fill:#6B675B;stroke:#6B675B}[data-theme="dark"] .iv-a-ink-line{stroke:#E9E5D8}
/* reveal */
.iv-rise{opacity:0;transform:translateY(28px);transition:opacity .8s cubic-bezier(.22,1,.36,1),transform .8s cubic-bezier(.22,1,.36,1)}
.iv-rise.is-in{opacity:1;transform:none}
@media (prefers-reduced-motion:reduce){.iv-rise{opacity:1;transform:none;transition:none}.iv-card,.iv-card-desc,.iv-pill,.iv-circle,.iv-row,.iv-row-arrow,.iv-tiny-link,.iv-icon-btn{transition:none}.iv-card:hover{transform:none}}
@media (max-width:1020px){
.iv-nav a{display:none}
.iv-menu-btn{display:grid}
.iv-mobile-menu{display:grid;background:var(--paper);border-radius:20px;padding:10px 22px;margin-top:16px}
.iv-mobile-menu a{padding:15px 2px;font-size:16px;font-weight:500;border-bottom:1px solid var(--line)}
.iv-mobile-menu a:last-child{border-bottom:0}
.iv-hero{grid-template-columns:minmax(0,1fr)}
.iv-rail{grid-template-columns:1fr 1fr}
.iv-five{grid-template-columns:1fr 1fr}
.iv-card,.iv-card.is-centre{min-height:0;margin-top:0!important}
.iv-card.is-centre{grid-column:span 2}
.iv-card-desc{opacity:1;transform:none}
.iv-card h3,.iv-card.is-centre h3{margin-top:36px}
.iv-control,.iv-find,.iv-closing{grid-template-columns:minmax(0,1fr)}
}
@media (max-width:600px){
.iv-wrap{padding-inline:18px}
.iv-banner-top{padding:16px}
.iv-logo{font-size:13.5px;padding:8px 16px 8px 10px}
[dir="rtl"] .iv-logo{padding:8px 10px 8px 16px}
.iv-banner{min-height:400px;border-radius:20px}
.iv-overlap{margin:-52px 6px 0;padding:24px 22px}
.iv-hero-cta-row{grid-template-columns:minmax(0,1fr);gap:26px}
.iv-rail{grid-template-columns:minmax(0,1fr)}
.iv-five{grid-template-columns:minmax(0,1fr)}
.iv-card.is-centre{grid-column:auto}
.iv-row{flex-wrap:wrap;gap:6px 18px}
.iv-row p{flex-basis:100%}
.iv-closing{padding:40px 26px;border-radius:20px}
.iv-section{padding-block:76px}
}
`;

function Icon({ kind }: { kind: string }) {
  const common = {
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.5,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    viewBox: "0 0 24 24",
    "aria-hidden": true,
  };
  switch (kind) {
    case "folder":
      return <svg {...common}><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" /></svg>;
    case "doc":
      return <svg {...common}><path d="M7 3h7l4 4v14H7Z" /><path d="M14 3v4h4M10 12h5M10 16h5" /></svg>;
    case "share":
      return <svg {...common}><circle cx="6" cy="12" r="2.5" /><circle cx="17" cy="5.5" r="2.5" /><circle cx="17" cy="18.5" r="2.5" /><path d="M8.2 10.8 14.8 6.7M8.2 13.2l6.6 4.1" /></svg>;
    case "flow":
      return <svg {...common}><rect x="3" y="4" width="7" height="7" rx="2" /><rect x="14" y="13" width="7" height="7" rx="2" /><path d="M10 7.5h6a2 2 0 0 1 2 2V13M6.5 11v6a2 2 0 0 0 2 2H14" /></svg>;
    case "shield":
      return <svg {...common}><path d="M12 3l7 2.5V11c0 4.6-3 8.1-7 10-4-1.9-7-5.4-7-10V5.5Z" /><path d="M9 11.5l2 2 4-4.5" /></svg>;
    case "moon":
      return <svg {...common}><path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5Z" /></svg>;
    case "sun":
      return <svg {...common}><circle cx="12" cy="12" r="4" /><path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5 5l1.8 1.8M17.2 17.2 19 19M19 5l-1.8 1.8M6.8 17.2 5 19" /></svg>;
    case "menu":
      return <svg {...common}><path d="M4 8h16M4 16h16" /></svg>;
    case "close":
      return <svg {...common}><path d="M6 6l12 12M18 6L6 18" /></svg>;
    case "asterisk":
      return (
        <svg {...common} style={{ width: 26, height: 26 }}>
          <circle cx="12" cy="12" r="10" />
          <path d="M12 7v10M7.7 9.5l8.6 5M16.3 9.5l-8.6 5" />
        </svg>
      );
    default:
      return (
        <svg {...common} className="iv-arrow-flip">
          <path d="M4 12h15M13.5 6l6 6-6 6" />
        </svg>
      );
  }
}

export function Landing() {
  const { locale, setLocale } = useLocale();
  const lang = locale === "ar" ? "ar" : "en";
  const t = UI[lang];
  const c = COPY[lang];
  const [menuOpen, setMenuOpen] = useState(false);
  const [dark, setDark] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem("workdrive_appearance");
      const mode = raw ? JSON.parse(raw).themeMode : null;
      setDark(mode === "dark" || document.documentElement.dataset.theme === "dark");
    } catch {
      setDark(document.documentElement.dataset.theme === "dark");
    }
  }, []);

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

  useEffect(() => {
    const els = document.querySelectorAll(".iv-rise");
    if (!("IntersectionObserver" in window)) {
      els.forEach((el) => el.classList.add("is-in"));
      return;
    }
    const io = new IntersectionObserver(
      (entries) => entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("is-in"); io.unobserve(e.target); } }),
      { threshold: 0.08 },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [lang]);

  function toggleTheme() {
    const next = document.documentElement.dataset.theme !== "dark";
    setDark(next);
    document.documentElement.dataset.theme = next ? "dark" : "light";
    document.documentElement.dataset.themeMode = next ? "dark" : "light";
    try {
      const raw = localStorage.getItem("workdrive_appearance");
      const prev = raw ? JSON.parse(raw) : {};
      localStorage.setItem("workdrive_appearance", JSON.stringify({
        themeColor: "blue", fontFamily: "Zoho Puvi", lighterSidebar: false,
        ...prev, themeMode: next ? "dark" : "light",
      }));
    } catch { /* storage unavailable; theme still applies for this visit */ }
  }

  const navItems: [string, string][] = [
    [t.products, "/products/files"],
    [t.solutions, "/solutions/teams"],
    [t.services, "/services"],
    [t.security, "/security"],
    [t.signIn, "/auth/login"],
  ];
  const productRows: [string, string, string][] = [
    [t.files, c.cards[0].desc, "/products/files"],
    [t.office, c.cards[1].desc, "/products/office"],
    [t.workflows, c.cards[3].desc, "/products/workflows"],
    [t.admin, c.cards[4].desc, "/products/admin"],
  ];
  const solutionRows: [string, string][] = [
    [t.teams, "/solutions/teams"],
    [t.operations, "/solutions/operations"],
    [t.external, "/solutions/external-sharing"],
    [t.developers, "/solutions/developers"],
    [t.services, "/services"],
    [t.security, "/security"],
  ];

  return (
    <div className="iv">
      <style>{CSS}</style>
      <a href="#iv-main" className="sr-only">{c.skip}</a>

      {/* 1 — wide rounded banner with logo, nav and icon buttons inside */}
      <div className="iv-wrap iv-banner-wrap">
        <section className="iv-banner">
          <BannerArt label={c.bannerAlt} />
          <div className="iv-banner-top">
            <Link href="/" className="iv-logo" aria-label="IMKAN WorkDrive">
              <span className="iv-logo-mark" aria-hidden>I</span>
              IMKAN WorkDrive
            </Link>
            <nav className="iv-nav" aria-label={t.products}>
              {navItems.map(([label, href]) => (
                <Link key={href + label} href={href}>{label}</Link>
              ))}
              <button
                type="button"
                className="iv-icon-btn"
                onClick={() => setLocale(lang === "ar" ? "en" : "ar")}
                aria-label={lang === "ar" ? "English" : "العربية"}
              >
                {lang === "ar" ? "EN" : "ع"}
              </button>
              <button
                type="button"
                className="iv-icon-btn"
                onClick={toggleTheme}
                aria-label={dark ? c.themeToLight : c.themeToDark}
                aria-pressed={dark}
              >
                <Icon kind={dark ? "sun" : "moon"} />
              </button>
              <button
                type="button"
                className="iv-icon-btn iv-menu-btn"
                onClick={() => setMenuOpen(!menuOpen)}
                aria-expanded={menuOpen}
                aria-label={menuOpen ? t.close : t.menu}
              >
                <Icon kind={menuOpen ? "close" : "menu"} />
              </button>
            </nav>
          </div>
        </section>
        {menuOpen && (
          <nav className="iv-mobile-menu" aria-label={t.menu}>
            {[...navItems, [t.help, "/help"] as [string, string], [t.create, "/auth/signup"] as [string, string]].map(([label, href]) => (
              <Link key={href + label} href={href} onClick={() => setMenuOpen(false)}>{label}</Link>
            ))}
          </nav>
        )}
        <div className="iv-overlap iv-rise">
          <h2>{c.overlapTitle}</h2>
          <p>{c.overlapBody}</p>
          <Link href="/products/files" className="iv-tiny-link">
            {c.overlapLink} <span aria-hidden style={{ display: "inline-flex", width: 15, height: 15 }}><Icon kind="arrow" /></span>
          </Link>
        </div>
      </div>

      <main id="iv-main">
        {/* 2 — hero with end rail and faint facts row */}
        <section className="iv-section" style={{ paddingTop: "clamp(72px,8vw,112px)" }}>
          <div className="iv-wrap">
            <div className="iv-hero">
              <div className="iv-rise">
                <p className="iv-eyebrow">
                  <Icon kind="asterisk" />
                  {c.eyebrow}
                </p>
                <h1 className="iv-h1">{c.heroA}<br />{c.heroB}</h1>
                <div className="iv-hero-cta-row">
                  <span className="iv-cta">
                    <Link href="/auth/signup" className="iv-pill">{t.create}</Link>
                    <Link href="/auth/signup" className="iv-circle" aria-label={t.create}>
                      <Icon kind="arrow" />
                    </Link>
                  </span>
                  <p className="iv-body">{c.heroSub}</p>
                </div>
              </div>
              <div className="iv-rail iv-rise">
                <figure className="iv-rail-card">
                  <OfficeArt label={c.railOffice} />
                  <figcaption>{c.railOffice}</figcaption>
                </figure>
                <figure className="iv-rail-card">
                  <CollectArt label={c.railCollect} />
                  <figcaption>{c.railCollect}</figcaption>
                </figure>
              </div>
            </div>
            <div className="iv-facts iv-rise" aria-label={c.eyebrow}>
              {c.facts.map((fact) => <span key={fact}>{fact}</span>)}
            </div>
          </div>
        </section>

        {/* 3 — staggered five pale cards, centre emphasised */}
        <section className="iv-section" style={{ paddingTop: 0 }}>
          <div className="iv-wrap">
            <div className="iv-centre-head iv-rise">
              <h2 className="iv-h2">{c.builtA}<br />{c.builtB}</h2>
              <Link href="/products/files" className="iv-tiny-link">
                {c.exploreProducts} <span aria-hidden style={{ display: "inline-flex", width: 15, height: 15 }}><Icon kind="arrow" /></span>
              </Link>
            </div>
            <div className="iv-five">
              {c.cards.map((card, i) => (
                <Link key={card.href} href={card.href} className={`iv-card iv-rise${i === 2 ? " is-centre" : ""}`}>
                  <span className="iv-card-icon" aria-hidden><Icon kind={card.icon} /></span>
                  <h3>{card.name}</h3>
                  <p className="iv-card-desc">{card.desc}</p>
                </Link>
              ))}
            </div>
          </div>
        </section>

        {/* 4 — large image start, hairline rows end */}
        <section className="iv-section" style={{ paddingTop: 0 }}>
          <div className="iv-wrap">
            <h2 className="iv-h2 iv-rise">{c.controlA}<br />{c.controlB}</h2>
            <div className="iv-control">
              <div className="iv-control-art iv-rise">
                <SecurityArt label={c.controlAlt} />
              </div>
              <div className="iv-rows iv-rise">
                {c.rows.map(([name, desc, href]) => (
                  <Link key={name} href={href} className="iv-row">
                    <h3>{name}</h3>
                    <p>{desc}</p>
                    <span className="iv-row-arrow" aria-hidden><Icon kind="arrow" /></span>
                  </Link>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* products / solutions rows */}
        <section className="iv-section" style={{ paddingTop: 0 }}>
          <div className="iv-wrap">
            <h2 className="iv-h2 iv-rise">{c.findTitle}</h2>
            <div className="iv-find">
              <div className="iv-rise">
                <h3>{t.products}</h3>
                <div className="iv-rows">
                  {productRows.map(([name, desc, href]) => (
                    <Link key={href} href={href} className="iv-row">
                      <h3>{name}</h3>
                      <p>{desc}</p>
                      <span className="iv-row-arrow" aria-hidden><Icon kind="arrow" /></span>
                    </Link>
                  ))}
                </div>
              </div>
              <div className="iv-rise">
                <h3>{t.solutions}</h3>
                <div className="iv-rows">
                  {solutionRows.map(([name, href]) => (
                    <Link key={href + name} href={href} className="iv-row">
                      <h3>{name}</h3>
                      <span className="iv-row-arrow" style={{ marginInlineStart: "auto" }} aria-hidden><Icon kind="arrow" /></span>
                    </Link>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* closing CTA */}
        <section style={{ paddingBottom: "clamp(84px,10vw,144px)" }}>
          <div className="iv-wrap">
            <div className="iv-closing iv-rise">
              <h2 className="iv-h2">{t.closingTitle}</h2>
              <div>
                <p className="iv-body">{t.closingSub}</p>
                <span className="iv-cta">
                  <Link href="/auth/signup" className="iv-pill">{t.create}</Link>
                  <Link href="/auth/signup" className="iv-circle" aria-label={t.create}>
                    <Icon kind="arrow" />
                  </Link>
                </span>
                <Link href="/auth/login" className="iv-signin">{t.signIn}</Link>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="iv-footer">
        <div className="iv-wrap iv-footer-row">
          <span className="iv-footer-brand">IMKAN WorkDrive</span>
          <nav aria-label={t.help}>
            <Link href="/products/files">{t.products}</Link>
            <Link href="/solutions/teams">{t.solutions}</Link>
            <Link href="/services">{t.services}</Link>
            <Link href="/security">{t.security}</Link>
            <Link href="/help">{t.help}</Link>
            <Link href="/privacy">{t.privacy}</Link>
            <Link href="/terms">{t.terms}</Link>
          </nav>
          <span className="iv-rights">© {new Date().getFullYear()} {t.rights}</span>
        </div>
      </footer>
    </div>
  );
}

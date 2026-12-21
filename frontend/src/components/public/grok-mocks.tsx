"use client";

import { useEffect, useRef, useState } from "react";
import type { Lang } from "./content";
import { Icons, type IconName } from "../layout/icons";
import { FileTypeIcon, type FileIconKind } from "../file-icon";
import "../office-zoho.css";

/**
 * Explanatory feature VIDEO of the SAME WorkDrive interfaces (Osama
 * correction 2026-12-21): no screenshots, no different/invented design.
 * Scenes are built from the actual frontend components' markup, classes,
 * tokens and icons — primary sidebar (264px, #282828, h-10 rounded-16
 * items), top header (h-12), action toolbar (wd-toolbar / wd-pill /
 * wd-icon-btn), file table (wd-list-head / wd-list-row compact 40px),
 * share modal (share-zoho-*), Office shell (wz-* from office-zoho.css),
 * workflow shell tabs and the AI panel (ai-* classes) — with demo data,
 * animated step by step per operation. All text follows the display
 * language: Arabic RTL / English LTR, using the app's real i18n labels.
 */

const CSS = `
.gv2-frame{position:relative;background:var(--wd-bg,#fff);color:var(--wd-text,#212121);font-family:var(--user-font-family),Arial,system-ui,sans-serif;text-align:start;overflow:hidden}
.gv2-stepchip{position:absolute;bottom:14px;inset-inline-start:14px;z-index:30;display:flex;align-items:center;gap:8px;background:#212121;color:#fff;font-size:12.5px;font-weight:500;padding:8px 14px;border-radius:999px;box-shadow:0 6px 20px rgba(0,0,0,.25);max-width:calc(100% - 28px)}
.gv2-stepchip b{background:var(--wd-primary,#2C66DD);border-radius:999px;padding:1px 8px;font-size:11px;flex:none}
.gv2-stepchip span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
@keyframes gv2-blink{0%,49%{opacity:1}50%,100%{opacity:0}}
.gv2-caret{display:inline-block;width:2px;height:1em;background:var(--wd-text,#212121);vertical-align:-2px;margin-inline-start:2px;animation:gv2-blink 1.1s steps(1) infinite}
@keyframes gv2-fade{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
.gv2-in{animation:gv2-fade .45s ease both}
@keyframes gv2-pop{0%{transform:scale(.92);opacity:0}100%{transform:scale(1);opacity:1}}
.gv2-pop{animation:gv2-pop .35s ease both}
@keyframes gv2-toast{0%{opacity:0;transform:translate(-50%,10px)}15%,88%{opacity:1;transform:translate(-50%,0)}100%{opacity:0;transform:translate(-50%,0)}}
[dir="rtl"] .gv2-toast{animation-name:gv2-toast-rtl}
@keyframes gv2-toast-rtl{0%{opacity:0;transform:translate(50%,10px)}15%,88%{opacity:1;transform:translate(50%,0)}100%{opacity:0;transform:translate(50%,0)}}
.gv2-toast{position:absolute;bottom:52px;inset-inline-start:50%;transform:translateX(-50%);z-index:31;background:#212121;color:#fff;font-size:12.5px;font-weight:500;padding:9px 18px;border-radius:999px;white-space:nowrap;animation:gv2-toast 3.4s ease both}
[dir="rtl"] .gv2-toast{transform:translateX(50%)}
.gv2-cursor{position:absolute;z-index:32;width:18px;height:18px;pointer-events:none;filter:drop-shadow(0 2px 4px rgba(0,0,0,.3));transition:left 1.1s cubic-bezier(.4,0,.2,1),top 1.1s cubic-bezier(.4,0,.2,1)}
.gv2-uploadbar{height:4px;border-radius:2px;background:var(--wd-line,#EDEDED);overflow:hidden;width:130px}
.gv2-uploadbar i{display:block;height:100%;background:var(--wd-primary,#2C66DD);border-radius:2px;transition:width .8s ease}
@media (prefers-reduced-motion:reduce){.gv2-caret,.gv2-in,.gv2-pop,.gv2-toast{animation:none}.gv2-toast{opacity:1}.gv2-cursor{transition:none}}
@media (max-width:700px){
 .gv2-side{display:none!important}
 .gv2-col-hide{display:none!important}
 .gv2-org,.gv2-manage,.gv2-record{display:none!important}
 .gv2-ai{width:210px!important}
 .gv2-share-wrap{padding:10px!important}
}
`;

const L = {
  en: {
    app: "IMKAN WorkDrive",
    nav: ["All Unread", "Recent", "Favorites", "Labels", "Shared with me", "Shared by me", "Shared Links", "Collect Files", "Templates", "Workflows"] as const,
    myFolders: "My Folders", teamFolders: "Team Folders", manage: "Manage", org: "IMKAN",
    record: "Record", newBtn: "New",
    newMenu: ["New Folder", "Upload Files", "New document", "New spreadsheet", "New presentation"] as const,
    colName: "Name", colModified: "Last modified", colSize: "File size", colType: "Type",
    searchPh: "Search files, folders…", searchQ: "Q4 plan",
    rows: [
      ["folder", "Marketing", "Today, 09:14", "—", "Folder"],
      ["doc", "Q4 plan.docx", "Today, 09:02", "48 KB", "Document"],
      ["sheet", "Budget 2026.xlsx", "Yesterday, 16:40", "112 KB", "Spreadsheet"],
      ["slides", "Launch deck.pptx", "Yesterday, 11:20", "2.4 MB", "Presentation"],
      ["pdf", "Contract — signed.pdf", "Mon, 10:05", "860 KB", "PDF"],
    ] as [FileIconKind, string, string, string, string][],
    uploading: "Uploading…", uploadedToast: "Q4 plan.docx uploaded",
    steps: {
      files: ["Open My Folders", "Click New and choose Upload Files", "The file uploads into the folder", "Search finds it instantly", "Open it in IMKAN Office"],
      share: ["Open Share on the file", "Add people and set access level", "Create the external share link", "Copy the link and send it"],
      office: ["Edit in Writer — changes save automatically", "Sheet calculates totals live", "Show presents the same file"],
      workflow: ["A document enters the approval queue", "Reviewer opens the task", "Approve — it moves to the next step"],
      ai: ["Open the AI assistant in the document", "Run a local tool — labelled honestly", "Preview the suggestion, then Accept"],
    },
    share: "Share", shareResource: "Q4 plan.docx", addPeople: "Add people or groups…",
    accessLevel: "Access Level", canEdit: "Can edit", canView: "Can view", shareBtn: "Share",
    whoAccess: "Who can access", newLink: "New external share link",
    permalink: "Permalink - Private, not shared with anyone", changeVis: "Change Visibility",
    people: [["Sara Haddad", "Owner"], ["Omar Nasser", "Can edit"]] as [string, string][],
    copy: "Copy", copiedToast: "Link copied",
    menus: ["File", "Edit", "Insert", "Format", "Review", "View"] as const,
    saved: "Saved", saving: "Saving…", editMode: "Edit", viewMode: "View",
    docTitle: "Q4 plan.docx", docH: "Goals for the quarter",
    docLines: ["Grow team folders adoption across departments.", "Review progress every Friday with each owner.", "Publish the launch deck before the quarter ends."],
    sheetTitle: "Budget 2026.xlsx", sheetTab: "Summary", total: "Total",
    showTitle: "Launch deck.pptx", slideH: "Launch plan", slideSub: "What ships, and when",
    statusWriter: "Page 1 of 1", words: "128 words", statusSheet: "Sheet 1 of 1", statusShow: "Slide 1 of 6",
    wfEyebrow: "Workflow workspace", wfTitle: "Workflows", wfNew: "New workflow",
    wfTabs: ["All workflows", "My tasks", "Waiting", "Runs", "Queue"] as const,
    wfCols: ["Workflow", "Document", "Step", "Status"] as const,
    wfRows: [
      ["Document approval", "Q4 plan.docx", "Manager review", "Waiting"],
      ["Contract sign-off", "Contract — signed.pdf", "Finance approval", "Waiting"],
      ["Publish deck", "Launch deck.pptx", "Filed to team folder", "Done"],
    ] as [string, string, string, string][],
    approve: "Approve", reject: "Reject", approvedToast: "Approved — moved to Finance approval",
    aiTitle: "AI assistant", aiBadge: "Local mode — no AI provider",
    aiNote: "Local tools run on this device and are labelled “local”. Every suggestion needs your Accept.",
    aiBtns: ["Summarise (local)", "Keywords (local)", "Readability (local)"] as const,
    aiCardH: "Summary (local)", aiAnswer: "Three goals, one owner each, review every Friday.",
    accept: "Accept fix", dismiss: "Dismiss",
    storage: "Storage",
  },
  ar: {
    app: "إمكان وورك درايف",
    nav: ["كل غير المقروء", "الأخيرة", "المفضلة", "التسميات", "تمت مشاركتها معي", "تمت مشاركته بواسطتي", "روابط المشاركة", "جمع الملفات", "القوالب", "سير العمل"] as const,
    myFolders: "مجلداتي", teamFolders: "مجلدات الفريق", manage: "إدارة", org: "IMKAN",
    record: "تسجيل", newBtn: "جديد",
    newMenu: ["مجلد جديد", "رفع ملفات", "مستند جديد", "جدول بيانات جديد", "عرض تقديمي جديد"] as const,
    colName: "الاسم", colModified: "آخر تعديل", colSize: "حجم الملف", colType: "النوع",
    searchPh: "ابحث في الملفات والمجلدات…", searchQ: "خطة الربع",
    rows: [
      ["folder", "التسويق", "اليوم، 09:14", "—", "مجلد"],
      ["doc", "خطة الربع الرابع.docx", "اليوم، 09:02", "48 KB", "مستند"],
      ["sheet", "ميزانية 2026.xlsx", "أمس، 16:40", "112 KB", "جدول بيانات"],
      ["slides", "عرض الإطلاق.pptx", "أمس، 11:20", "2.4 MB", "عرض تقديمي"],
      ["pdf", "العقد — موقّع.pdf", "الاثنين، 10:05", "860 KB", "PDF"],
    ] as [FileIconKind, string, string, string, string][],
    uploading: "جارٍ الرفع…", uploadedToast: "رُفع خطة الربع الرابع.docx",
    steps: {
      files: ["افتح مجلداتي", "اضغط جديد واختر رفع ملفات", "يُرفع الملف داخل المجلد", "البحث يجده فوراً", "افتحه في IMKAN Office"],
      share: ["افتح مشاركة على الملف", "أضف أشخاصاً وحدد مستوى الوصول", "أنشئ رابط المشاركة الخارجي", "انسخ الرابط وأرسله"],
      office: ["حرّر في Writer — الحفظ تلقائي", "Sheet يحسب المجاميع مباشرة", "Show يعرض الملف نفسه"],
      workflow: ["مستند يدخل قائمة الموافقة", "المراجع يفتح المهمة", "وافق — ينتقل للخطوة التالية"],
      ai: ["افتح مساعد الذكاء داخل المستند", "شغّل أداة محلية — موسومة بصدق", "عاين الاقتراح ثم اقبله"],
    },
    share: "مشاركة", shareResource: "خطة الربع الرابع.docx", addPeople: "أضف أشخاصاً أو مجموعات…",
    accessLevel: "مستوى الوصول", canEdit: "يمكنه التحرير", canView: "يمكنه العرض", shareBtn: "مشاركة",
    whoAccess: "من يمكنه الوصول", newLink: "رابط مشاركة خارجي جديد",
    permalink: "الرابط الدائم - خاص، غير مُشارك مع أحد", changeVis: "تغيير مستوى الرؤية",
    people: [["سارة حداد", "المالك"], ["عمر ناصر", "يمكنه التحرير"]] as [string, string][],
    copy: "نسخ", copiedToast: "نُسخ الرابط",
    menus: ["ملف", "تحرير", "إدراج", "تنسيق", "مراجعة", "عرض"] as const,
    saved: "تم الحفظ", saving: "جارٍ الحفظ…", editMode: "تحرير", viewMode: "عرض",
    docTitle: "خطة الربع الرابع.docx", docH: "أهداف الربع",
    docLines: ["تنمية استخدام مجلدات الفريق في الأقسام.", "مراجعة التقدم كل جمعة مع كل مسؤول.", "نشر عرض الإطلاق قبل نهاية الربع."],
    sheetTitle: "ميزانية 2026.xlsx", sheetTab: "الملخص", total: "المجموع",
    showTitle: "عرض الإطلاق.pptx", slideH: "خطة الإطلاق", slideSub: "ما الذي يُطلق ومتى",
    statusWriter: "صفحة 1 من 1", words: "128 كلمة", statusSheet: "ورقة 1 من 1", statusShow: "شريحة 1 من 6",
    wfEyebrow: "مساحة سير العمل", wfTitle: "سير العمل", wfNew: "سير عمل جديد",
    wfTabs: ["كل سير العمل", "مهامي", "بانتظار", "التشغيلات", "القائمة"] as const,
    wfCols: ["سير العمل", "المستند", "الخطوة", "الحالة"] as const,
    wfRows: [
      ["موافقة مستند", "خطة الربع الرابع.docx", "مراجعة المدير", "بانتظار"],
      ["اعتماد عقد", "العقد — موقّع.pdf", "موافقة المالية", "بانتظار"],
      ["نشر العرض", "عرض الإطلاق.pptx", "حُفظ في مجلد الفريق", "تم"],
    ] as [string, string, string, string][],
    approve: "موافقة", reject: "رفض", approvedToast: "تمت الموافقة — انتقل لموافقة المالية",
    aiTitle: "مساعد الذكاء الاصطناعي", aiBadge: "الوضع المحلي — لا مزوّد ذكاء اصطناعي",
    aiNote: "الأدوات المحلية تعمل على هذا الجهاز وموسومة «محلي». كل اقتراح يحتاج قبولك.",
    aiBtns: ["تلخيص (محلي)", "كلمات مفتاحية (محلي)", "قابلية القراءة (محلي)"] as const,
    aiCardH: "الملخص (محلي)", aiAnswer: "ثلاثة أهداف، لكل هدف مسؤول، ومراجعة كل جمعة.",
    accept: "قبول الإصلاح", dismiss: "إخفاء",
    storage: "التخزين",
  },
} as const;

type Copy = (typeof L)["en"] | (typeof L)["ar"];
const NAV_ICONS: IconName[] = ["bell", "clock", "star", "tag", "users", "share", "link", "inbox", "layout", "flow"];

/* ── Actual primary sidebar (primary-sidebar.tsx / sidebar-nav.tsx) ── */
function Sidebar({ c, active }: { c: Copy; active: number }) {
  return (
    <aside className="gv2-side flex w-[264px] shrink-0 flex-col overflow-hidden bg-[#282828] text-[#EEEEEE]" aria-hidden>
      <div className="flex h-12 shrink-0 items-center gap-2 px-4 shadow-[0_1px_2px_rgba(0,0,0,0.3)]">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center text-[#EEEEEE]"><Icons.folder size={22} /></span>
        <span className="mt-0.5 truncate text-[17px] font-medium leading-5 text-[#EEEEEE]">{c.app}</span>
      </div>
      <nav className="min-h-0 flex-1 overflow-hidden px-2 pt-4">
        <div className="flex flex-col">
          {c.nav.map((item, i) => {
            const Icon = Icons[NAV_ICONS[i]];
            const on = i === active;
            return (
              <span key={item} className={`wd-sidebar-item flex h-10 w-full items-center gap-4 rounded-[16px] px-[15px] text-[14px] leading-[22px] ${on ? "is-active bg-[var(--wd-sidebar-active-bg)] font-bold text-[var(--wd-sidebar-active-text)]" : "font-medium text-[var(--wd-sidebar-text)]"}`}>
                <span className={on ? "text-[var(--wd-sidebar-active-text)]" : "text-[var(--wd-sidebar-text)]"}><Icon size={20} /></span>
                <span className="min-w-0 flex-1 truncate">{item}</span>
              </span>
            );
          })}
          <span className={`wd-sidebar-item my-4 flex h-10 w-full items-center gap-4 rounded-[16px] px-[15px] text-[14px] leading-[22px] ${active === 10 ? "is-active bg-[var(--wd-sidebar-active-bg)] font-bold text-[var(--wd-sidebar-active-text)]" : "font-medium text-[var(--wd-sidebar-text)]"}`}>
            <span><Icons.folder size={20} /></span>
            <span className="min-w-0 flex-1 truncate">{c.myFolders}</span>
          </span>
        </div>
      </nav>
      <div className="px-2 pb-1">
        <span className="wd-sidebar-item flex h-10 min-w-0 items-center gap-4 rounded-[16px] px-[15px] text-[14px] font-medium text-[var(--wd-sidebar-text)]">
          <span className="text-[#9CA3AF]"><Icons.users size={17} /></span>
          <span className="min-w-0 flex-1 truncate text-start">{c.teamFolders}</span>
          <Icons.chevR size={14} /><Icons.plus size={14} />
        </span>
      </div>
    </aside>
  );
}

/* ── Actual top header (top-header.tsx) ── */
function TopHeader({ c, title, lang }: { c: Copy; title: string; lang: Lang }) {
  return (
    <header className="wd-default-topbar flex h-12 shrink-0 items-center gap-2 border-b border-[color:var(--wd-line,#EDEDED)] bg-[var(--wd-bg,#fff)] px-4" aria-hidden>
      <span className="max-w-[42vw] truncate text-[15px] font-semibold text-[color:var(--wd-text,#212121)]">{title}</span>
      <span className="gv2-manage ms-1 inline-flex h-9 items-center gap-1.5 rounded-full border border-[color:var(--wd-line,#e2e8f0)] bg-[var(--wd-bg,#fff)] px-3 text-[12.5px] font-medium text-[color:var(--wd-text,#334155)]">
        <Icons.gear size={15} /><span>{c.manage}</span><Icons.chevD size={12} />
      </span>
      <div className="ms-auto flex min-w-0 shrink-0 items-center gap-1.5">
        <span className="gv2-org inline-flex items-center gap-1.5 px-2 text-[13px] font-medium">{c.org}<Icons.chevD size={12} /></span>
        <span className="wd-icon-btn"><Icons.search size={17} /></span>
        <span className="wd-icon-btn relative"><Icons.bell size={17} />
          <span className="absolute end-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#DC2626] px-1 text-[10px] font-bold text-white">3</span>
        </span>
        <span className="rounded-md px-2 py-1.5 text-[12px] font-semibold text-slate-500">{lang === "ar" ? "En" : "ع"}</span>
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--wd-primary,#2C66DD)] text-[12px] font-bold text-white">S</span>
      </div>
    </header>
  );
}

/* ── Actual action toolbar (action-toolbar.tsx) ── */
function Toolbar({ c, step }: { c: Copy; step: number }) {
  const menuIcons: IconName[] = ["folder", "upload", "doc", "sheet", "slide"];
  return (
    <div className="wd-toolbar relative z-20 flex shrink-0 flex-wrap items-center gap-1.5 overflow-visible" aria-hidden>
      <span className="wd-icon-btn !h-[27px] !w-[45px] shadow-[inset_0_0_0_1px_var(--wd-menu-border)]"><Icons.tree size={16} /></span>
      <span className="wd-icon-btn text-[color:var(--wd-primary-dark)]"><Icons.folder size={16} /></span>
      <div className="ms-auto flex items-center gap-1.5">
        <span className="wd-pill wd-pill-record gv2-record inline-flex items-center gap-1.5">{c.record} <Icons.chevD size={13} /></span>
        <span className="relative">
          <span className="wd-pill wd-pill-new inline-flex items-center gap-1.5"><Icons.plus size={16} /> {c.newBtn}</span>
          {step === 1 ? (
            <span className="wd-menu gv2-pop absolute end-0 top-[calc(100%+6px)] z-30 block w-[240px]">
              {c.newMenu.map((item, i) => {
                const Icon = Icons[menuIcons[i]];
                return (
                  <span key={item} className="wd-menu-item" data-active={i === 1 || undefined}>
                    <span className="me-2.5 inline-flex"><Icon size={16} /></span>{item}
                  </span>
                );
              })}
            </span>
          ) : null}
        </span>
        <span className="wd-icon-btn gv2-col-hide"><Icons.grid size={16} /></span>
        <span className="wd-icon-btn"><Icons.sort size={16} /></span>
        <span className="wd-icon-btn"><Icons.funnel size={16} /></span>
      </div>
    </div>
  );
}

function useTyped(text: string, active: boolean, speed = 60) {
  const [n, setN] = useState(active ? 0 : text.length);
  useEffect(() => {
    if (!active) { setN(text.length); return; }
    setN(0);
    const id = setInterval(() => setN((v) => {
      if (v >= text.length) { clearInterval(id); return v; }
      return v + 1;
    }), speed);
    return () => clearInterval(id);
  }, [text, active, speed]);
  return text.slice(0, n);
}

/* ── Files operation: create/upload → search → open ── */
function FilesScene({ c, lang, step, animate }: { c: Copy; lang: Lang; step: number; animate: boolean }) {
  const typed = useTyped(c.searchQ, animate && step === 3, 80);
  const rows = step >= 3 ? c.rows.filter((r) => r[1].includes(lang === "ar" ? "خطة" : "Q4")) : c.rows;
  return (
    <div className="gv2-frame flex" style={{ height: 590 }}>
      <Sidebar c={c} active={10} />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopHeader c={c} title={c.myFolders} lang={lang} />
        <Toolbar c={c} step={step} />
        {step === 3 ? (
          <div className="gv2-in flex items-center gap-2 border-b border-[color:var(--wd-line,#EDEDED)] px-4 py-2.5" aria-hidden>
            <span className="wd-search flex flex-1 items-center gap-2">
              <Icons.search size={15} />
              <span>{animate ? <>{typed}<span className="gv2-caret" /></> : c.searchQ}</span>
            </span>
          </div>
        ) : null}
        <div className="min-h-0 flex-1 overflow-hidden" aria-hidden>
          <table className="imkan-table w-full table-auto">
            <thead>
              <tr className="wd-list-head">
                <th scope="col" className="w-10 ps-[13px] text-start font-medium"><input type="checkbox" className="wd-check" readOnly /></th>
                <th scope="col" className="px-3 text-start font-medium"><span className="rounded px-2 py-1.5">{c.colName}</span></th>
                <th scope="col" className="gv2-col-hide px-3 text-start font-medium"><span className="rounded px-2 py-1.5">{c.colModified}</span></th>
                <th scope="col" className="gv2-col-hide px-3 text-start font-medium"><span className="rounded px-2 py-1.5">{c.colSize}</span></th>
                <th scope="col" className="gv2-col-hide px-3 text-start font-medium">{c.colType}</th>
                <th scope="col" className="w-12 px-4" />
              </tr>
            </thead>
            <tbody>
              {step === 2 ? (
                <tr className="wd-list-row gv2-in" data-compact="true" data-selected="true">
                  <td className="ps-[13px]"><input type="checkbox" className="wd-check" readOnly /></td>
                  <td className="max-w-[18rem] px-2">
                    <span className="inline-flex max-w-full items-center gap-4">
                      <FileTypeIcon kind="doc" size={20} />
                      <span className="wd-list-name truncate">{c.rows[1][1]}</span>
                    </span>
                  </td>
                  <td className="gv2-col-hide px-3">
                    <span className="flex items-center gap-2">
                      <span className="gv2-uploadbar"><i style={{ width: animate ? "72%" : "100%" }} /></span>
                      <span className="wd-list-meta">{c.uploading}</span>
                    </span>
                  </td>
                  <td className="gv2-col-hide px-3 wd-list-meta">48 KB</td>
                  <td className="gv2-col-hide px-3 wd-list-meta">{c.rows[1][4]}</td>
                  <td className="px-4 text-end"><Icons.dots size={16} /></td>
                </tr>
              ) : null}
              {rows.map(([kind, name, when, size, type], i) => (
                <tr key={name} className="wd-list-row" data-compact="true" data-selected={step >= 3 && i === 0 ? "true" : undefined}>
                  <td className="ps-[13px]"><input type="checkbox" className="wd-check" readOnly checked={step >= 3 && i === 0} /></td>
                  <td className="max-w-[18rem] px-2">
                    <span className="inline-flex max-w-full items-center gap-4">
                      <FileTypeIcon kind={kind} size={20} />
                      <span className="wd-list-name flex min-w-0 items-center gap-1"><span className="truncate">{name}</span></span>
                    </span>
                  </td>
                  <td className="gv2-col-hide px-3 wd-list-meta">{when}</td>
                  <td className="gv2-col-hide px-3 wd-list-meta">{size}</td>
                  <td className="gv2-col-hide px-3 wd-list-meta">{type}</td>
                  <td className="px-4 text-end text-[color:var(--wd-text-muted)]"><Icons.dots size={16} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      {step === 4 ? <div className="gv2-toast">✓ {c.uploadedToast}</div> : null}
    </div>
  );
}

/* ── Share operation: actual share-zoho modal over the files interface ── */
function ShareScene({ c, lang, step }: { c: Copy; lang: Lang; step: number }) {
  return (
    <div className="gv2-frame" style={{ height: 590 }}>
      <div className="flex h-full" style={{ filter: "saturate(.85)" }} aria-hidden>
        <Sidebar c={c} active={10} />
        <div className="flex min-w-0 flex-1 flex-col">
          <TopHeader c={c} title={c.myFolders} lang={lang} />
          <Toolbar c={c} step={0} />
        </div>
      </div>
      <div className="gv2-share-wrap absolute inset-0 z-20 flex items-center justify-center p-4" style={{ background: "rgba(255,255,255,.55)", backdropFilter: "blur(6px)" }}>
        <div className="share-zoho-modal is-invite gv2-pop" role="img" aria-label={c.share}>
          <div className="flex items-start" style={{ padding: "23px 28px 9px" }}>
            <h2 className="flex items-center gap-2.5" style={{ fontSize: 21, lineHeight: "28px", letterSpacing: "-.35px", color: "#1d2025", margin: 0 }}>
              <span>{c.share}</span>
              <span className="share-zoho-title-resource">
                <span className="share-zoho-file-icon"><Icons.share size={15} /></span>{c.shareResource}
              </span>
            </h2>
            <span className="ms-auto text-[18px] leading-none text-slate-500">×</span>
          </div>
          <div className="share-zoho-content" style={{ paddingInline: 28 }}>
            <div className="share-zoho-invite-row">
              <div className="share-zoho-invite-input-wrap">
                <input readOnly value={step >= 1 ? "omar@imkan.example" : ""} placeholder={c.addPeople} aria-label={c.addPeople} />
                <div className="share-zoho-invite-access">
                  <span>{c.accessLevel}</span>
                  <span className="share-zoho-option-trigger"><span>{c.canEdit}</span><span className="share-zoho-chevron">⌄</span></span>
                </div>
              </div>
              <button type="button" className="share-zoho-primary-btn" disabled={step < 1}>{c.shareBtn}</button>
            </div>
            <div className="share-zoho-divider" />
            <div className="share-zoho-access-heading">
              <b>{c.whoAccess}</b>
              <span className="share-zoho-link-button">{c.newLink} <span>?</span></span>
            </div>
            <div className="share-zoho-permalink-row">
              <span className="share-zoho-round-icon">↗</span>
              <div className="min-w-0 flex-1"><b>{c.permalink}</b></div>
              <span className="share-zoho-change-visibility">{c.changeVis}</span>
            </div>
            {step >= 2 ? (
              <div className="share-zoho-created-link gv2-in">
                <span>https://imkan-work-drive-v1.vercel.app/share/…</span>
                <button type="button">{c.copy}</button>
              </div>
            ) : null}
            <div className="share-zoho-recipient-list">
              {c.people.map(([name, role]) => (
                <div key={name} className="share-zoho-recipient-row">
                  <span className="share-zoho-avatar" style={{ flex: "none" }}>{name.slice(0, 2).toUpperCase()}</span>
                  <span>{name}</span>
                  <span className="share-zoho-option-trigger" style={{ width: "auto" }}><span>{role}</span><span className="share-zoho-chevron">⌄</span></span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
      {step === 3 ? <div className="gv2-toast">✓ {c.copiedToast}</div> : null}
    </div>
  );
}

/* ── Office operation: actual wz-* editor shell (office-zoho.css) ── */
function OfficeChrome({ c, app, title, saveLabel, status, children, railActive = 0 }: {
  c: Copy; app: "writer" | "sheet" | "show"; title: string; saveLabel: string;
  status: [string, string]; children: React.ReactNode; railActive?: number;
}) {
  const glyph = app === "writer" ? "W" : app === "sheet" ? "S" : "P";
  const appName = app === "writer" ? "Writer" : app === "sheet" ? "Sheet" : "Show";
  return (
    <div className="wz-shell" data-app={app} style={{ height: 590 }} aria-hidden>
      <div className="wz-titlebar">
        <span className="wz-back"><Icons.chevR size={16} /></span>
        <span className="wz-appmark"><span className="wz-glyph">{glyph}</span><span className="wz-appname">{appName}</span></span>
        <span className="wz-title">{title}</span>
        <span className="wz-save">{saveLabel}</span>
        <span className="wz-presence">
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-white/25 text-[10px] font-bold">S</span>
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-black/25 text-[10px] font-bold">O</span>
        </span>
        <span className="wz-mode">
          <button type="button" aria-pressed="true">{c.editMode}</button>
          <button type="button" aria-pressed="false">{c.viewMode}</button>
        </span>
        <button type="button" className="wz-share">{c.share}</button>
      </div>
      <div className="wz-menubar">
        {c.menus.map((m) => (
          <span key={m} className="wz-menu"><button type="button" className="wz-menu-btn">{m}</button></span>
        ))}
      </div>
      <div className="wz-toolbar">
        <button type="button" className="wz-tool-btn is-active"><b>B</b></button>
        <button type="button" className="wz-tool-btn"><i>I</i></button>
        <button type="button" className="wz-tool-btn"><u>U</u></button>
        <span className="wz-toolbar-sep" />
        <button type="button" className="wz-tool-btn"><Icons.list size={16} /></button>
        <button type="button" className="wz-tool-btn"><Icons.link size={16} /></button>
        <span className="wz-toolbar-sep" />
        <button type="button" className="wz-tool-btn"><Icons.plus size={16} /></button>
        <button type="button" className="wz-tool-btn"><Icons.sheet size={16} /></button>
        <button type="button" className="wz-tool-btn"><Icons.camera size={16} /></button>
        <span className="wz-toolbar-sep" />
        <button type="button" className="wz-tool-btn"><Icons.history size={16} /></button>
        <button type="button" className="wz-tool-btn"><Icons.eye size={16} /></button>
      </div>
      <div className="wz-body">
        {children}
        <div className="wz-rail">
          {(["share", "spark", "props"] as IconName[]).map((name, i) => {
            const Icon = Icons[name];
            return <button key={name} type="button" className={`wz-rail-btn${i === railActive ? " is-active" : ""}`}><Icon size={17} /></button>;
          })}
        </div>
      </div>
      <div className="wz-statusbar">
        <span className="wz-status-left"><span>{status[0]}</span><span>{status[1]}</span></span>
        <span className="wz-status-right"><span>100%</span></span>
      </div>
    </div>
  );
}

function WriterCanvas({ c, animate, typedLines }: { c: Copy; animate: boolean; typedLines?: boolean }) {
  const typed = useTyped(c.docLines[0], Boolean(animate && typedLines), 34);
  return (
    <div className="wz-canvas" style={{ display: "flex", justifyContent: "center", padding: 22 }}>
      <div style={{ background: "#fff", color: "#1A1A18", width: "min(520px,100%)", boxShadow: "0 6px 24px rgba(10,10,10,.10)", padding: "34px 40px", alignSelf: "flex-start" }}>
        <div style={{ fontSize: 19, fontWeight: 700, marginBottom: 14 }}>{c.docH}</div>
        <p style={{ fontSize: 13.5, lineHeight: 1.75, margin: "0 0 10px" }}>
          {typedLines && animate ? <>{typed}<span className="gv2-caret" /></> : c.docLines[0]}
        </p>
        <p style={{ fontSize: 13.5, lineHeight: 1.75, margin: "0 0 10px", background: "#FBE9B7" }}>{c.docLines[1]}</p>
        <p style={{ fontSize: 13.5, lineHeight: 1.75, margin: 0 }}>{c.docLines[2]}</p>
      </div>
    </div>
  );
}

function OfficeScene({ c, step, animate }: { c: Copy; step: number; animate: boolean }) {
  if (step === 1) {
    const cells: string[][] = [
      ["", "A", "B", "C", "D"],
      ["1", c.sheetTab, "Q3", "Q4", ""],
      ["2", "12,400", "13,100", "14,250", ""],
      ["3", "8,900", "9,300", "9,750", ""],
      ["4", c.total, "22,400", "24,000", "=SUM(C2:C3)"],
    ];
    return (
      <OfficeChrome c={c} app="sheet" title={c.sheetTitle} saveLabel={`✓ ${c.saved}`} status={[c.statusSheet, c.total]}>
        <div className="wz-canvas" style={{ padding: 0 }}>
          <div style={{ display: "grid", gridTemplateColumns: "38px repeat(4,minmax(0,1fr))", fontSize: 12.5, background: "#fff", color: "#1A1A18" }}>
            {cells.flatMap((row, r) => row.map((cell, col) => (
              <div key={`${r}-${col}`} style={{
                padding: "8px 10px", borderBottom: "1px solid #ECEAE4", borderInlineEnd: "1px solid #ECEAE4",
                background: r === 0 || col === 0 ? "#F2F1EE" : "#fff",
                fontWeight: r === 0 || col === 0 || r === 4 ? 600 : 400,
                color: r === 0 || col === 0 ? "#6A6A69" : "#1A1A18",
                textAlign: r === 0 || col === 0 ? "center" : "start",
                outline: r === 4 && col === 3 ? "2px solid #15803d" : undefined, outlineOffset: -2,
                whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis",
              }}>{cell}</div>
            )))}
          </div>
          <div style={{ display: "flex", gap: 8, padding: "9px 14px", fontSize: 12 }}>
            <span className="wd-chip-btn is-active">{c.sheetTab}</span><span className="wd-chip-btn">+</span>
          </div>
        </div>
      </OfficeChrome>
    );
  }
  if (step === 2) {
    return (
      <OfficeChrome c={c} app="show" title={c.showTitle} saveLabel={`✓ ${c.saved}`} status={[c.statusShow, c.slideH]}>
        <div className="wz-canvas" style={{ display: "flex", gap: 16, padding: 18 }}>
          <div className="gv2-col-hide" style={{ display: "grid", gap: 10, alignContent: "start" }}>
            {[0, 1, 2].map((i) => (
              <div key={i} style={{ width: 96, aspectRatio: "16/9", borderRadius: 4, background: "#fff", border: `2px solid ${i === 0 ? "#c2410c" : "#E3E6EA"}`, padding: 8 }}>
                <div style={{ height: 6, width: "70%", background: "#E7E5DF", borderRadius: 3, marginBottom: 5 }} />
                <div style={{ height: 6, width: "45%", background: "#E7E5DF", borderRadius: 3 }} />
              </div>
            ))}
          </div>
          <div style={{ flex: 1, display: "flex", alignItems: "flex-start", justifyContent: "center", minWidth: 0 }}>
            <div style={{ background: "#fff", color: "#1A1A18", width: "min(520px,100%)", aspectRatio: "16/9", boxShadow: "0 6px 24px rgba(10,10,10,.10)", padding: "30px 36px", display: "flex", flexDirection: "column", justifyContent: "center" }}>
              <div style={{ fontSize: 27, fontWeight: 700, lineHeight: 1.2 }}>{c.slideH}</div>
              <div style={{ color: "#5F6B7A", marginTop: 8, fontSize: 14 }}>{c.slideSub}</div>
            </div>
          </div>
        </div>
      </OfficeChrome>
    );
  }
  return (
    <OfficeChrome c={c} app="writer" title={c.docTitle} saveLabel={animate ? c.saving : `✓ ${c.saved}`} status={[c.statusWriter, c.words]}>
      <WriterCanvas c={c} animate={animate} typedLines />
    </OfficeChrome>
  );
}

/* ── Workflow operation: actual workflow shell + queue table ── */
function WorkflowScene({ c, lang, step }: { c: Copy; lang: Lang; step: number }) {
  return (
    <div className="gv2-frame flex" style={{ height: 590 }}>
      <Sidebar c={c} active={9} />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopHeader c={c} title={c.wfTitle} lang={lang} />
        <div className="workflow-ui flex min-h-0 flex-1 flex-col bg-[var(--wd-bg,#fff)] text-[var(--wd-text,#212121)]" aria-hidden>
          <div className="workflow-shell-header bg-[var(--wd-bg,#fff)] px-4 py-3">
            <div className="flex items-center justify-between gap-4">
              <div className="min-w-0">
                <div className="text-[10px] font-semibold uppercase tracking-[.16em] text-[color:var(--wd-primary,#1B66EA)]">{c.wfEyebrow}</div>
                <div className="truncate text-[16px] font-semibold text-[var(--wd-text,#0f172a)]">{c.wfTitle}</div>
              </div>
              <span className="wd-pill wd-pill-new"><span aria-hidden>＋</span><span>{c.wfNew}</span></span>
            </div>
            <nav className="workflow-shell-nav mt-2 flex items-end gap-5 overflow-x-auto border-b border-[color:var(--wd-line,#e5e7eb)]">
              {c.wfTabs.map((tab, i) => (
                <span key={tab} className={`workflow-shell-tab whitespace-nowrap border-b-2 px-0.5 pb-2.5 pt-1 text-[11px] font-medium ${i === 4 ? "is-active" : ""}`}>{tab}</span>
              ))}
            </nav>
          </div>
          <div className="min-h-0 flex-1 overflow-hidden px-4 py-3">
            <table className="wd-table">
              <thead>
                <tr>{c.wfCols.map((col, i) => <th key={col} className={i > 1 ? "gv2-col-hide" : undefined}>{col}</th>)}<th /></tr>
              </thead>
              <tbody>
                {c.wfRows.map(([wf, doc, stage, status], i) => {
                  const done = i === 2 || (i === 0 && step === 2);
                  return (
                    <tr key={wf} style={i === 0 && step >= 1 ? { background: "var(--wd-sel-item,#F0F4FF)" } : undefined}>
                      <td><span className="inline-flex items-center gap-2.5 font-medium"><Icons.flow size={16} />{wf}</span></td>
                      <td>{doc}</td>
                      <td className="gv2-col-hide">{i === 0 && step === 2 ? c.wfRows[1][2] : stage}</td>
                      <td className="gv2-col-hide">
                        <span className="wd-chip-btn" style={done ? { background: "#E4F5EC", color: "#12805C" } : { background: "#FBF0DA", color: "#9A6B12" }}>
                          {done ? c.wfRows[2][3] : status}
                        </span>
                      </td>
                      <td style={{ textAlign: "end" }}>
                        {i === 0 && step === 1 ? (
                          <span className="inline-flex gap-1.5">
                            <span className="wd-pill wd-pill-record">{c.reject}</span>
                            <span className="wd-pill gv2-pop" style={{ background: "#12805C", color: "#fff", fontWeight: 700 }}>✓ {c.approve}</span>
                          </span>
                        ) : <Icons.dots size={16} />}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
      {step === 2 ? <div className="gv2-toast">✓ {c.approvedToast}</div> : null}
    </div>
  );
}

/* ── AI operation: Writer + actual ai-panel inspector ── */
const AI_CSS = `
.ai-panel{--ai-surface:var(--wz-surface,#fff);--ai-text:var(--wz-text,#212121);--ai-muted:var(--wz-muted,#5f6b7a);--ai-line:var(--wz-line,#e3e6ea);--ai-hover:var(--wz-hover,#f3f5f7);--ai-accent:var(--wz-accent,#2c66dd);display:flex;flex-direction:column;gap:10px;padding:12px;min-height:0;overflow-y:auto;background:var(--ai-surface);color:var(--ai-text);font-size:13px;line-height:1.5}
.ai-head{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.ai-title{font-weight:700;font-size:14px}
.ai-badge{font-size:11px;padding:2px 8px;border-radius:999px;border:1px solid var(--ai-line);color:var(--ai-muted)}
.ai-close{margin-inline-start:auto;border:0;background:transparent;font-size:18px;line-height:1;cursor:pointer;color:var(--ai-muted);min-width:32px;min-height:32px}
.ai-note{color:var(--ai-muted);font-size:12px;margin:0}
.ai-actions{display:flex;flex-wrap:wrap;gap:6px}
.ai-btn{border:1px solid var(--ai-line);background:var(--ai-surface);color:var(--ai-text);border-radius:6px;padding:6px 10px;cursor:pointer;font:inherit;font-size:12px;min-height:36px}
.ai-btn:hover:not(:disabled){background:var(--ai-hover)}
.ai-btn-accept{background:var(--ai-accent);border-color:var(--ai-accent);color:#fff}
.ai-card{border:1px solid var(--ai-line);border-radius:8px;padding:10px;display:flex;flex-direction:column;gap:8px}
.ai-card h3{margin:0;font-size:13px}
.ai-preview{white-space:pre-wrap;word-break:break-word;margin:0;font:inherit;font-size:13px;background:var(--ai-hover);border-radius:6px;padding:8px}
.ai-row{display:flex;gap:6px;align-items:center;flex-wrap:wrap}
`;

function AiScene({ c, step, animate }: { c: Copy; step: number; animate: boolean }) {
  return (
    <>
      <style>{AI_CSS}</style>
      <OfficeChrome c={c} app="writer" title={c.docTitle} saveLabel={`✓ ${c.saved}`} status={[c.statusWriter, c.words]} railActive={1}>
        <WriterCanvas c={c} animate={false} />
        <aside className="wz-inspector gv2-ai" aria-hidden>
          <div className="ai-panel">
            <div className="ai-head">
              <span className="ai-title">{c.aiTitle}</span>
              <span className="ai-badge">{c.aiBadge}</span>
              <button type="button" className="ai-close">×</button>
            </div>
            <p className="ai-note">{c.aiNote}</p>
            <div className="ai-actions">
              {c.aiBtns.map((b, i) => (
                <button key={b} type="button" className="ai-btn" style={step >= 1 && i === 0 ? { background: "var(--ai-hover)", borderColor: "var(--ai-accent)", color: "var(--ai-accent)", fontWeight: 600 } : undefined}>{b}</button>
              ))}
            </div>
            {step >= 1 ? (
              <section className="ai-card gv2-in">
                <h3>{c.aiCardH}</h3>
                <p className="ai-preview">{c.aiAnswer}</p>
                <span className="ai-row">
                  <button type="button" className={`ai-btn ai-btn-accept${step === 2 ? " gv2-pop" : ""}`}>{c.accept}</button>
                  <button type="button" className="ai-btn">{c.dismiss}</button>
                </span>
              </section>
            ) : null}
            {animate && step === 0 ? <p className="ai-note">…</p> : null}
          </div>
        </aside>
      </OfficeChrome>
    </>
  );
}

export type MockKind = "files" | "office" | "workflows" | "admin" | "teams" | "share" | "collect" | "developers";

/** Same real interface, scaled into product cards (clipped like Grok). */
export function MiniMock({ kind, lang }: { kind: MockKind; lang: Lang }) {
  const c = L[lang];
  const scene = kind === "office" || kind === "developers"
    ? <OfficeScene c={c} step={0} animate={false} />
    : kind === "workflows" ? <WorkflowScene c={c} lang={lang} step={1} />
    : kind === "share" || kind === "teams" || kind === "collect" ? <ShareScene c={c} lang={lang} step={2} />
    : <FilesScene c={c} lang={lang} step={0} animate={false} />;
  return (
    <>
      <style>{CSS}</style>
      <span style={{ display: "flex", justifyContent: "center", height: 224, overflow: "hidden", borderRadius: 12, border: "1px solid var(--line)", background: "#fff" }} aria-hidden>
        <span style={{ width: 880, flex: "none", transform: "scale(.46)", transformOrigin: "top center" }}>{scene}</span>
      </span>
    </>
  );
}

/* ---------------- Explanatory video per operation ---------------- */

export type SceneId = "files" | "share" | "office" | "workflow" | "ai";

export const SCENES: { id: SceneId; en: string; ar: string; captionEn: string; captionAr: string; noteEn: string; noteAr: string; steps: number; duration: number }[] = [
  { id: "files", en: "Files", ar: "الملفات", captionEn: "Upload, search and open — in My Folders", captionAr: "ارفع وابحث وافتح — في مجلداتي", noteEn: "The same interface you use every day", noteAr: "نفس الواجهة التي تستخدمها كل يوم", steps: 5, duration: 9000 },
  { id: "share", en: "Sharing", ar: "المشاركة", captionEn: "Share with people or a link", captionAr: "شارك مع أشخاص أو برابط", noteEn: "Access level set before you send", noteAr: "مستوى الوصول يُحدد قبل الإرسال", steps: 4, duration: 7600 },
  { id: "office", en: "Office", ar: "المكتب", captionEn: "Writer, Sheet and Show beside your files", captionAr: "Writer وSheet وShow بجانب ملفاتك", noteEn: "Saved automatically as you edit", noteAr: "حفظ تلقائي أثناء التحرير", steps: 3, duration: 8100 },
  { id: "workflow", en: "Workflows", ar: "سير العمل", captionEn: "Approvals that move in order", captionAr: "موافقات تسير بالترتيب", noteEn: "Queue, tasks and an audit trail", noteAr: "قائمة ومهام وسجل تدقيق", steps: 3, duration: 6600 },
  { id: "ai", en: "Assistant", ar: "المساعد", captionEn: "An assistant inside the document", captionAr: "مساعد داخل المستند", noteEn: "Preview every suggestion before Accept", noteAr: "عاين كل اقتراح قبل القبول", steps: 3, duration: 6600 },
];

/* Cursor targets per scene/step (percent of stage, LTR; mirrored in RTL). */
const CURSOR: Record<SceneId, [number, number][]> = {
  files: [[88, 16], [86, 24], [55, 34], [50, 22], [48, 36]],
  share: [[62, 30], [72, 34], [66, 58], [70, 66]],
  office: [[52, 52], [58, 62], [55, 55]],
  workflow: [[52, 44], [84, 44], [60, 44]],
  ai: [[88, 30], [80, 42], [82, 62]],
};

function SceneBody({ scene, lang, step, animate }: { scene: SceneId; lang: Lang; step: number; animate: boolean }) {
  const c = L[lang];
  switch (scene) {
    case "files": return <FilesScene c={c} lang={lang} step={step} animate={animate} />;
    case "share": return <ShareScene c={c} lang={lang} step={step} />;
    case "office": return <OfficeScene c={c} step={step} animate={animate} />;
    case "workflow": return <WorkflowScene c={c} lang={lang} step={step} />;
    case "ai": return <AiScene c={c} step={step} animate={animate} />;
  }
}

export function FeatureVideo({ lang }: { lang: Lang }) {
  const ar = lang === "ar";
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [progress, setProgress] = useState(0);
  const reduced = useRef(false);
  const scene = SCENES[index];
  const step = Math.max(0, Math.min(scene.steps - 1, Math.floor((Number.isFinite(progress) ? progress : 0) * scene.steps)));
  const stepText = L[lang].steps[scene.id][step];
  const [cx, cy] = CURSOR[scene.id][step] ?? [50, 50];

  useEffect(() => {
    reduced.current = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced.current) setPaused(true);
  }, []);

  useEffect(() => {
    setProgress(0);
    if (paused) return;
    const start = performance.now();
    let raf: number;
    const frame = (now: number) => {
      const p = Math.min(1, (now - start) / scene.duration);
      setProgress(p);
      if (p < 1) raf = requestAnimationFrame(frame);
      else setIndex((i) => (i + 1) % SCENES.length);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [index, paused, scene.duration]);

  return (
    <div>
      <style>{CSS}</style>
      <div className="pub-tabs gv2-tabs" role="tablist" aria-label={ar ? "عرض الميزات" : "Feature showcase"}>
        {SCENES.map((s, i) => (
          <button key={s.id} type="button" role="tab" aria-selected={i === index} className="pub-tab" onClick={() => { setProgress(0); setIndex(i); }}>
            {ar ? s.ar : s.en}
          </button>
        ))}
        <button
          type="button" className="pub-tab" style={{ marginInlineStart: "auto" }}
          aria-pressed={paused} onClick={() => setPaused(!paused)}
          aria-label={paused ? (ar ? "تشغيل العرض" : "Play showcase") : (ar ? "إيقاف العرض" : "Pause showcase")}
        >
          {paused ? "▶" : "❚❚"}
        </button>
      </div>
      <style>{`.gv2-tabs{flex-wrap:nowrap!important;overflow-x:auto;scrollbar-width:none;padding-bottom:2px}.gv2-tabs::-webkit-scrollbar{display:none}.gv2-tabs .pub-tab{flex:none;white-space:nowrap}`}</style>

      <div
        role="img"
        aria-label={`${ar ? scene.captionAr : scene.captionEn} — ${stepText}`}
        style={{ position: "relative", background: "var(--paper)", border: "1px solid var(--line)", borderRadius: 24, overflow: "hidden" }}
      >
        <div key={`${scene.id}-${lang}`} className="gv2-in">
          <SceneBody scene={scene.id} lang={lang} step={paused ? scene.steps - 1 : step} animate={!paused} />
        </div>
        {!paused ? (
          <svg
            className="gv2-cursor" viewBox="0 0 24 24" fill="#0A0A0A" stroke="#fff" strokeWidth="1.6" aria-hidden
            style={{ left: `${ar ? 100 - cx : cx}%`, top: `${cy}%` }}
          >
            <path d="M5 3l14 7-6.5 1.5L9 18z" />
          </svg>
        ) : null}
        <div className="gv2-stepchip" aria-hidden>
          <b>{step + 1}/{scene.steps}</b><span>{stepText}</span>
        </div>
        <div style={{ position: "absolute", bottom: 0, insetInline: 0, height: 3, background: "transparent" }} aria-hidden>
          <i style={{ display: "block", height: "100%", width: `${Math.round(progress * 100)}%`, background: "var(--ink)" }} />
        </div>
      </div>

      <div className="pub-caption">
        <b>{ar ? scene.captionAr : scene.captionEn}</b>
        <span>{ar ? scene.noteAr : scene.noteEn}</span>
      </div>
    </div>
  );
}

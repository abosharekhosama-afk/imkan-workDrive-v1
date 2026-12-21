"use client";

import { useEffect, useRef, useState } from "react";
import type { Lang } from "./content";

/**
 * DOM-built miniature product UI mocks + animated feature-video showcase,
 * Grok product-page pattern: white mock windows with tiny colourful
 * details inside otherwise monochrome cards. All designed, no
 * screenshots, no copied assets.
 */

const MOCK_CSS = `
.gm-window{background:var(--paper);border:1px solid var(--line);border-radius:16px;box-shadow:0 10px 32px rgba(10,10,10,.06);overflow:hidden;text-align:start}
.gm-bar{display:flex;align-items:center;gap:6px;padding:10px 14px;border-bottom:1px solid var(--line)}
.gm-dot{width:8px;height:8px;border-radius:50%;background:var(--btn-line)}
.gm-row{display:flex;align-items:center;gap:10px;padding:9px 14px;font-size:13px}
.gm-row+.gm-row{border-top:1px solid var(--line)}
.gm-file{flex:none;width:26px;height:32px;border-radius:5px;display:grid;place-items:center;font-size:8.5px;font-weight:700;color:#fff}
.gm-line{height:8px;border-radius:4px;background:var(--tray)}
.gm-chip{flex:none;font-size:11px;font-weight:600;padding:3px 9px;border-radius:999px;background:var(--tray);color:var(--muted)}
.gm-avatar{flex:none;width:24px;height:24px;border-radius:50%;display:grid;place-items:center;font-size:10px;font-weight:700;color:#fff}
.gm-progress{height:6px;border-radius:3px;background:var(--tray);overflow:hidden}
.gm-progress i{display:block;height:100%;border-radius:3px;background:#0B84FF;transition:width .9s ease}
@keyframes gm-blink{0%,49%{opacity:1}50%,100%{opacity:0}}
.gm-caret{display:inline-block;width:2px;height:1em;background:var(--ink);vertical-align:-2px;margin-inline-start:2px;animation:gm-blink 1.1s steps(1) infinite}
@keyframes gm-cursor{0%{transform:translate(0,0)}35%{transform:translate(-120px,54px)}55%{transform:translate(-120px,54px) scale(.86)}70%{transform:translate(-120px,54px)}100%{transform:translate(0,0)}}
[dir="rtl"] .gm-cursor{animation-name:gm-cursor-rtl}
@keyframes gm-cursor-rtl{0%{transform:translate(0,0)}35%{transform:translate(120px,54px)}55%{transform:translate(120px,54px) scale(.86)}70%{transform:translate(120px,54px)}100%{transform:translate(0,0)}}
.gm-cursor{position:absolute;inset-inline-end:36px;top:64px;width:16px;height:16px;pointer-events:none;animation:gm-cursor 3.6s ease-in-out infinite;z-index:3}
@keyframes gm-fade-up{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}
.gm-scene{animation:gm-fade-up .55s ease both}
@keyframes gm-pop{0%{transform:scale(.6);opacity:0}60%{transform:scale(1.12)}100%{transform:scale(1);opacity:1}}
.gm-pop{animation:gm-pop .5s ease both}
@media (prefers-reduced-motion:reduce){.gm-caret,.gm-cursor,.gm-scene,.gm-pop{animation:none}.gm-progress i{transition:none}}
`;

export type MockKind = "files" | "office" | "workflows" | "admin" | "teams" | "share" | "collect" | "developers";

const FILES: [string, string, string][] = [
  ["PDF", "#E5484D", "Q3-report.pdf"],
  ["DOC", "#0B84FF", "Proposal.docx"],
  ["XLS", "#00C972", "Budget.xlsx"],
  ["PPT", "#FF6A00", "Deck.pptx"],
];

export function MiniMock({ kind, lang }: { kind: MockKind; lang: Lang }) {
  const ar = lang === "ar";
  return (
    <div className="gm-window" aria-hidden>
      <style>{MOCK_CSS}</style>
      <div className="gm-bar">
        <span className="gm-dot" /><span className="gm-dot" /><span className="gm-dot" />
        <span style={{ marginInlineStart: 8, fontSize: 12, color: "var(--muted)", fontWeight: 500 }}>
          {kind === "office" ? (ar ? "Writer — مقترح.docx" : "Writer — Proposal.docx")
            : kind === "workflows" ? (ar ? "سير العمل — موافقة" : "Workflow — Approval")
            : kind === "admin" ? (ar ? "وحدة التحكم" : "Admin console")
            : kind === "developers" ? "API · wdk_••••"
            : ar ? "مجلد الفريق" : "Team folder"}
        </span>
      </div>
      {kind === "office" ? (
        <div style={{ padding: "16px 18px 20px", display: "grid", gap: 9 }}>
          <div className="gm-line" style={{ width: "46%", height: 12, background: "var(--ink)", opacity: .85 }} />
          <div className="gm-line" style={{ width: "92%" }} />
          <div className="gm-line" style={{ width: "84%" }} />
          <div className="gm-line" style={{ width: "64%" }} />
          <div style={{ display: "flex", gap: 8, marginTop: 6, alignItems: "center" }}>
            <span className="gm-avatar" style={{ background: "#9B6DFF" }}>S</span>
            <span className="gm-chip">{ar ? "تعليق: راجع الفقرة الثانية" : "Comment: check paragraph two"}</span>
          </div>
        </div>
      ) : kind === "workflows" ? (
        <div style={{ padding: "16px 18px 20px", display: "grid", gap: 10 }}>
          {[[ar ? "رفع المستند" : "Document uploaded", true], [ar ? "مراجعة المشرف" : "Manager review", true], [ar ? "موافقة المدير" : "Director approval", false]].map(([label, done]) => (
            <div key={String(label)} style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 13 }}>
              <span style={{ width: 20, height: 20, borderRadius: "50%", display: "grid", placeItems: "center", background: done ? "#00C972" : "var(--tray)", color: done ? "#fff" : "var(--muted)", fontSize: 11, fontWeight: 700 }}>{done ? "✓" : "…"}</span>
              <span style={{ color: done ? "var(--ink)" : "var(--muted)", fontWeight: 500 }}>{label}</span>
            </div>
          ))}
        </div>
      ) : kind === "admin" || kind === "teams" ? (
        <div>
          {[[ar ? "سارة — مالك" : "Sara — Owner", "#0B84FF", "S"], [ar ? "عمر — محرر" : "Omar — Editor", "#FF6A00", "O"], [ar ? "ليلى — عارض" : "Layla — Viewer", "#00C972", "L"]].map(([name, color, initial]) => (
            <div key={name} className="gm-row">
              <span className="gm-avatar" style={{ background: color }}>{initial}</span>
              <span style={{ fontWeight: 500 }}>{name}</span>
              <span className="gm-chip" style={{ marginInlineStart: "auto" }}>{ar ? "نشط" : "Active"}</span>
            </div>
          ))}
        </div>
      ) : kind === "developers" ? (
        <div style={{ padding: "16px 18px 20px", fontFamily: "ui-monospace,Menlo,monospace", fontSize: 12.5, lineHeight: 1.9, color: "var(--muted)" }}>
          <div><span style={{ color: "#00C972" }}>POST</span> /files/upload</div>
          <div><span style={{ color: "#0B84FF" }}>scope</span>: files:write</div>
          <div><span style={{ color: "#9B6DFF" }}>root</span>: /team-folder</div>
          <div>webhook ✓ {ar ? "موقّع" : "signed"}</div>
        </div>
      ) : kind === "share" || kind === "collect" ? (
        <div style={{ padding: "16px 18px 20px", display: "grid", gap: 12 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span className="gm-file" style={{ background: "#0B84FF" }}>DOC</span>
            <span style={{ fontSize: 13.5, fontWeight: 500 }}>Proposal.docx</span>
            <span className="gm-chip" style={{ marginInlineStart: "auto" }}>{ar ? "رابط قابل للإلغاء" : "Revocable link"}</span>
          </div>
          <div className="gm-progress"><i style={{ width: "78%" }} /></div>
          <div style={{ fontSize: 12.5, color: "var(--muted)" }}>{kind === "collect" ? (ar ? "وصلت 3 ملفات إلى المجموعة" : "3 files received into the collection") : (ar ? "شاركتها مع عميل خارجي بحدود مجلده" : "Shared with an external client, bounded to their folder")}</div>
        </div>
      ) : (
        <div>
          {FILES.map(([ext, color, name]) => (
            <div key={name} className="gm-row">
              <span className="gm-file" style={{ background: color }}>{ext}</span>
              <span style={{ fontWeight: 500 }}>{name}</span>
              <span className="gm-chip" style={{ marginInlineStart: "auto" }}>{ar ? "إصدار محفوظ" : "Version saved"}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ---------------- Animated feature-video showcase ---------------- */

export type SceneId = "files" | "share" | "office" | "workflow" | "ai";

export const SCENES: { id: SceneId; en: string; ar: string; captionEn: string; captionAr: string; noteEn: string; noteAr: string }[] = [
  { id: "files", en: "Files", ar: "الملفات", captionEn: "Team folders with real permissions", captionAr: "مجلدات فريق بصلاحيات حقيقية", noteEn: "Search, preview, labels and version history", noteAr: "بحث ومعاينة ووسوم وسجل إصدارات" },
  { id: "share", en: "Sharing", ar: "المشاركة", captionEn: "Share outside, keep control inside", captionAr: "شارك مع الخارج وأبقِ السيطرة بالداخل", noteEn: "Revocable links, bounded external users, collection", noteAr: "روابط قابلة للإلغاء ومستخدمون محدودون وتجميع" },
  { id: "office", en: "Office", ar: "المكتب", captionEn: "Writer, Sheet and Show beside your files", captionAr: "Writer وSheet وShow بجانب ملفاتك", noteEn: "Comments and review in context", noteAr: "تعليقات ومراجعة في سياقها" },
  { id: "workflow", en: "Workflows", ar: "سير العمل", captionEn: "Approvals that move in order", captionAr: "موافقات تسير بالترتيب", noteEn: "Tasks, queues and an audit trail", noteAr: "مهام وقوائم انتظار وسجل تدقيق" },
  { id: "ai", en: "Assistant", ar: "المساعد", captionEn: "An assistant inside the document", captionAr: "مساعد داخل المستند", noteEn: "Suggestions you preview before applying", noteAr: "اقتراحات تعاينها قبل التطبيق" },
];

function SceneBody({ scene, lang, typed }: { scene: SceneId; lang: Lang; typed: string }) {
  const ar = lang === "ar";
  if (scene === "files") return <MiniMock kind="files" lang={lang} />;
  if (scene === "share") return <MiniMock kind="share" lang={lang} />;
  if (scene === "workflow") return <MiniMock kind="workflows" lang={lang} />;
  if (scene === "office") {
    return (
      <div className="gm-window" aria-hidden>
        <div className="gm-bar"><span className="gm-dot" /><span className="gm-dot" /><span className="gm-dot" />
          <span style={{ marginInlineStart: 8, fontSize: 12, color: "var(--muted)", fontWeight: 500 }}>Writer — Proposal.docx</span>
          <span className="gm-chip" style={{ marginInlineStart: "auto" }}>{ar ? "محفوظ" : "Saved"}</span>
        </div>
        <div style={{ padding: "20px 22px 24px" }}>
          <div style={{ fontSize: 17, fontWeight: 600, marginBottom: 12 }}>{ar ? "مقترح المشروع" : "Project proposal"}</div>
          <p style={{ margin: 0, fontSize: 14.5, lineHeight: 1.75, color: "var(--muted)", minHeight: 52 }}>
            {typed}<span className="gm-caret" />
          </p>
          <div style={{ display: "flex", gap: 8, marginTop: 14, alignItems: "center" }}>
            <span className="gm-avatar" style={{ background: "#9B6DFF" }}>S</span>
            <span className="gm-chip">{ar ? "سارة علّقت الآن" : "Sara commented just now"}</span>
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className="gm-window" aria-hidden>
      <div className="gm-bar"><span className="gm-dot" /><span className="gm-dot" /><span className="gm-dot" />
        <span style={{ marginInlineStart: 8, fontSize: 12, color: "var(--muted)", fontWeight: 500 }}>{ar ? "المساعد" : "Assistant"}</span>
      </div>
      <div style={{ padding: "20px 22px 24px", display: "grid", gap: 12 }}>
        <div style={{ justifySelf: "end", background: "var(--tray)", borderRadius: 16, padding: "10px 14px", fontSize: 14, maxWidth: "82%" }}>
          {ar ? "لخّص هذا المستند في ثلاث نقاط" : "Summarise this document in three points"}
        </div>
        <p style={{ margin: 0, fontSize: 14.5, lineHeight: 1.75, color: "var(--muted)", minHeight: 52 }}>
          {typed}<span className="gm-caret" />
        </p>
        <div style={{ display: "flex", gap: 8 }}>
          <span className="gm-chip" style={{ background: "#0A0A0A", color: "#fff" }}>{ar ? "تطبيق" : "Apply"}</span>
          <span className="gm-chip">{ar ? "تجاهل" : "Dismiss"}</span>
        </div>
      </div>
    </div>
  );
}

/**
 * Feature "video": auto-advancing animated scenes inside the demo panel
 * (files → share → office → workflow → assistant), typing, cursor and
 * progress — designed DOM animation, muted loop, pause control,
 * reduced-motion safe. Tabs stay in sync and are clickable.
 */
export function FeatureVideo({ lang }: { lang: Lang }) {
  const ar = lang === "ar";
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [typed, setTyped] = useState("");
  const [progress, setProgress] = useState(0);
  const reduced = useRef(false);
  const scene = SCENES[index];
  const DURATION = 4200;

  useEffect(() => {
    reduced.current = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced.current) setPaused(true);
  }, []);

  useEffect(() => {
    setProgress(0);
    if (paused) return;
    const start = performance.now();
    let raf: number;
    const step = (now: number) => {
      const p = Math.min(1, (now - start) / DURATION);
      setProgress(p);
      if (p < 1) raf = requestAnimationFrame(step);
      else setIndex((i) => (i + 1) % SCENES.length);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [index, paused]);

  useEffect(() => {
    const full = scene.id === "office"
      ? (ar ? "يهدف هذا المقترح إلى تنظيم ملفات الفريق في مساحة واحدة بصلاحيات واضحة وسجل إصدارات كامل." : "This proposal organises the team's files in one workspace with clear permissions and full version history.")
      : scene.id === "ai"
        ? (ar ? "النقاط الثلاث: مجلدات بصلاحيات، موافقات بالترتيب، وسجل تدقيق لكل مشاركة." : "Three points: folders with permissions, approvals in order, and an audit trail for every share.")
        : "";
    setTyped(reduced.current ? full : "");
    if (!full || reduced.current) return;
    let ci = 0;
    const id = setInterval(() => {
      ci += 2;
      setTyped(full.slice(0, ci));
      if (ci >= full.length) clearInterval(id);
    }, 42);
    return () => clearInterval(id);
  }, [index, lang, scene.id, ar]);

  return (
    <div>
      <div className="pub-tabs" role="tablist" aria-label={ar ? "عرض الميزات" : "Feature showcase"}>
        {SCENES.map((s, i) => (
          <button
            key={s.id} type="button" role="tab" aria-selected={i === index}
            className="pub-tab" onClick={() => setIndex(i)}
          >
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

      <div
        role="img"
        aria-label={ar ? scene.captionAr : scene.captionEn}
        style={{ background: "var(--paper)", border: "1px solid var(--line)", borderRadius: 24, overflow: "hidden", display: "grid", gridTemplateColumns: "260px 1fr", minHeight: 380 }}
        className="gm-panel"
      >
        <style>{`@media (max-width:760px){.gm-panel{grid-template-columns:minmax(0,1fr)!important}.gm-side{display:none!important}}`}</style>
        <aside className="gm-side" style={{ borderInlineEnd: "1px solid var(--line)", padding: 20, display: "flex", flexDirection: "column", gap: 4 }} aria-hidden>
          <div style={{ fontWeight: 600, fontSize: 14, marginBottom: 10 }}>IMKAN WorkDrive</div>
          {SCENES.map((s, i) => (
            <div key={s.id} style={{ padding: "8px 12px", borderRadius: 10, fontSize: 14, fontWeight: i === index ? 600 : 500, color: i === index ? "var(--ink)" : "var(--muted)", background: i === index ? "var(--tray)" : "transparent", transition: "background .3s,color .3s" }}>
              {ar ? s.ar : s.en}
            </div>
          ))}
          <div style={{ marginTop: "auto" }}>
            <div className="gm-progress"><i style={{ width: `${Math.round(progress * 100)}%`, background: "var(--ink)", transition: "none" }} /></div>
            <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 8 }}>{index + 1} / {SCENES.length}</div>
          </div>
        </aside>
        <div style={{ padding: "clamp(20px,3.5vw,40px)", position: "relative", display: "flex", alignItems: "center" }}>
          <svg className="gm-cursor" viewBox="0 0 24 24" fill="#0A0A0A" stroke="#fff" strokeWidth="1.6" aria-hidden>
            <path d="M5 3l14 7-6.5 1.5L9 18z" />
          </svg>
          <div key={scene.id} className="gm-scene" style={{ width: "100%", maxWidth: 560, marginInline: "auto" }}>
            <SceneBody scene={scene.id} lang={lang} typed={typed} />
          </div>
        </div>
      </div>

      <div className="pub-caption">
        <b>{ar ? scene.captionAr : scene.captionEn}</b>
        <span>{ar ? scene.noteAr : scene.noteEn}</span>
      </div>
    </div>
  );
}

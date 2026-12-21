"use client";

import { useEffect, useRef, useState } from "react";
import type { Lang } from "./content";

/**
 * Real interface imagery + animated feature-video showcase (Osama
 * 2026-12-21): scenes are actual WorkDrive UI screenshots captured
 * locally from the running app with demo data only (no production
 * account data), framed/cropped in the Grok presentation system.
 * No invented mock UI. Images: public/showcase/*.svg, lazy loaded.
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

const SHOT: Record<MockKind, string> = {
  files: "/showcase/files.svg",
  office: "/showcase/writer.svg",
  workflows: "/showcase/workflows.svg",
  admin: "/showcase/files.svg",
  teams: "/showcase/share.svg",
  share: "/showcase/share.svg",
  collect: "/showcase/share.svg",
  developers: "/showcase/sheet.svg",
};

const SHOT_ALT: Record<MockKind, [string, string]> = {
  files: ["واجهة ملفات WorkDrive الحقيقية", "The real WorkDrive files interface"],
  office: ["محرر Writer الحقيقي في IMKAN Office", "The real Writer editor in IMKAN Office"],
  workflows: ["واجهة سير العمل الحقيقية", "The real workflows interface"],
  admin: ["واجهة ملفات WorkDrive الحقيقية", "The real WorkDrive files interface"],
  teams: ["حوار المشاركة الحقيقي", "The real sharing dialog"],
  share: ["حوار المشاركة الحقيقي", "The real sharing dialog"],
  collect: ["حوار المشاركة الحقيقي", "The real sharing dialog"],
  developers: ["محرر Sheet الحقيقي في IMKAN Office", "The real Sheet editor in IMKAN Office"],
};

/** Real screenshot, framed as a product window (cropped from top). */
export function RealShot({ kind, lang, tall }: { kind: MockKind; lang: Lang; tall?: boolean }) {
  const ar = lang === "ar";
  return (
    <div className="gm-window" style={{ lineHeight: 0 }}>
      <style>{MOCK_CSS}</style>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={SHOT[kind]}
        alt={SHOT_ALT[kind][ar ? 0 : 1]}
        loading="lazy"
        decoding="async"
        width={1440}
        height={900}
        style={{ width: "100%", height: tall ? "100%" : "auto", aspectRatio: tall ? undefined : "16/10", objectFit: "cover", objectPosition: "top", display: "block" }}
      />
    </div>
  );
}

export function MiniMock({ kind, lang }: { kind: MockKind; lang: Lang }) {
  return <RealShot kind={kind} lang={lang} />;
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

const SCENE_SHOT: Record<SceneId, string> = {
  files: "/showcase/files.svg",
  share: "/showcase/share.svg",
  office: "/showcase/writer.svg",
  workflow: "/showcase/workflows.svg",
  ai: "/showcase/ai.svg",
};

function SceneBody({ scene, lang }: { scene: SceneId; lang: Lang }) {
  const ar = lang === "ar";
  const meta = SCENES.find((x) => x.id === scene)!;
  return (
    <div className="gm-window" style={{ lineHeight: 0 }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={SCENE_SHOT[scene]}
        alt={ar ? meta.captionAr : meta.captionEn}
        loading={scene === "files" ? "eager" : "lazy"}
        decoding="async"
        width={1440}
        height={900}
        style={{ width: "100%", height: "auto", aspectRatio: "16/10", objectFit: "cover", objectPosition: "top", display: "block" }}
      />
    </div>
  );
}

/**
 * Feature "video": auto-advancing real-interface scenes inside the demo
 * panel (files → share → office → workflow → assistant) with cursor and
 * progress overlays — muted loop, pause control, reduced-motion safe.
 * Tabs stay in sync and are clickable.
 */
export function FeatureVideo({ lang }: { lang: Lang }) {
  const ar = lang === "ar";
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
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
          <div key={scene.id} className="gm-scene" style={{ width: "100%", maxWidth: 760, marginInline: "auto" }}>
            <SceneBody scene={scene.id} lang={lang} />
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

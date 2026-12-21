"use client";

/**
 * IMKAN Office templates gallery (2026-12-20): starter templates by job
 * category for Writer/Sheet/Show (ar RTL / en, light/dark), dynamic
 * form/data templates, and team templates through the existing files
 * templates API (list/use/delete + save current document as template).
 * Creating from a starter template goes through the real files layer:
 * createOfficeDocument + saveOfficeDocument, then opens the editor.
 */
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useLocale } from "@/components/locale-provider";
import { createOfficeDocument, saveOfficeDocument, type OfficeType } from "@/lib/api/office";
import { deleteTemplate, listTemplates, saveFileAsTemplate, useTemplate, type TemplateLibrary, type TemplateRecord } from "@/lib/api/templates";
import { STARTER_TEMPLATES, TEMPLATE_CATEGORIES, filterTemplates, templatePreviewLines, type StarterTemplate, type TemplateApp, type TemplateCategoryId } from "@/office/templates/starter-templates";
import { emitGlobalToast } from "@/lib/global-toast";

const APP_LABEL: Record<TemplateApp, { ar: string; en: string; mark: string; color: string }> = {
  WRITER: { ar: "Writer", en: "Writer", mark: "W", color: "#2c66dd" },
  SHEET: { ar: "Sheet", en: "Sheet", mark: "S", color: "#16a085" },
  SHOW: { ar: "Show", en: "Show", mark: "P", color: "#d97706" },
};
const editorRoute = (app: TemplateApp, fileId: string) => `/office/${app === "WRITER" ? "writer" : app === "SHEET" ? "sheet" : "show"}/${fileId}`;

/** Data-only shimmer matching the gallery layout (no loading text). */
function TemplatesSkeleton({ cards = 6 }: { cards?: number }) {
  return (
    <div className="tpl-grid" aria-hidden="true" data-templates-skeleton>
      {Array.from({ length: cards }).map((_, i) => (
        <div key={i} className="tpl-card">
          <div className="tpl-row" style={{ marginBottom: 10 }}>
            <span className="tpl-skel" style={{ width: 34, height: 34, borderRadius: 9, flex: "none" }} />
            <div className="tpl-grow">
              <div className="tpl-skel" style={{ height: 14, width: "70%", marginBottom: 6 }} />
              <div className="tpl-skel" style={{ height: 11, width: "45%" }} />
            </div>
          </div>
          <div className="tpl-skel" style={{ height: 96, marginBottom: 10 }} />
          <div className="tpl-skel" style={{ height: 12, width: "90%", marginBottom: 6 }} />
          <div className="tpl-skel" style={{ height: 12, width: "60%", marginBottom: 14 }} />
          <div className="tpl-skel" style={{ height: 36 }} />
        </div>
      ))}
    </div>
  );
}

function TemplatesGallery() {
  const { locale } = useLocale();
  const ar = locale === "ar";
  const t = (en: string, arText: string) => (ar ? arText : en);
  const router = useRouter();
  const params = useSearchParams();
  const sourceFileId = params.get("sourceFileId");
  const sourceName = params.get("sourceName") || "";
  const folderId = params.get("folderId");

  const [app, setApp] = useState<TemplateApp | "ALL">("ALL");
  const [category, setCategory] = useState<TemplateCategoryId | "ALL">("ALL");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<StarterTemplate | null>(null);
  const [docName, setDocName] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const [teamLibrary, setTeamLibrary] = useState<TemplateLibrary>("ORGANIZATION");
  const [teamTemplates, setTeamTemplates] = useState<TemplateRecord[]>([]);
  const [teamError, setTeamError] = useState("");
  const [teamLoading, setTeamLoading] = useState(true);
  const [saveName, setSaveName] = useState(sourceName.replace(/\.[^.]+$/, ""));
  const [saveLibrary, setSaveLibrary] = useState<TemplateLibrary>("ORGANIZATION");

  const visible = useMemo(
    () => filterTemplates(STARTER_TEMPLATES, { app, category, query, locale: ar ? "ar" : "en" }),
    [app, category, query, ar],
  );

  // Creation/action failures must be visible wherever the user is scrolled:
  // the top banner alone is off-screen from the team-template grid, so also
  // raise the global toast.
  const reportError = useCallback((e: unknown, fallbackEn: string, fallbackAr: string) => {
    const text = e instanceof Error && e.message ? e.message : t(fallbackEn, fallbackAr);
    setError(text);
    emitGlobalToast({ message: text, tone: "error" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ar]);

  const loadTeam = useCallback(async () => {
    setTeamLoading(true); setTeamError("");
    try {
      setTeamTemplates(await listTemplates({ library: teamLibrary, sort: "updated" }));
    } catch (e) {
      setTeamTemplates([]);
      setTeamError(e instanceof Error ? e.message : t("Unable to load team templates.", "تعذر تحميل قوالب الفريق."));
    } finally { setTeamLoading(false); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [teamLibrary, ar]);
  useEffect(() => { void loadTeam(); }, [loadTeam]);

  const createFromStarter = async (template: StarterTemplate) => {
    setBusy(template.id); setError("");
    try {
      const name = docName.trim() || template.title[ar ? "ar" : "en"];
      const created = await createOfficeDocument({ name, type: template.app as OfficeType, folderId: folderId || null });
      const content = template.build(ar ? "ar" : "en");
      content.title = name;
      await saveOfficeDocument(created.fileId, content, created.revision);
      router.push(editorRoute(template.app, created.fileId));
    } catch (e) {
      reportError(e, "Unable to create from this template.", "تعذر الإنشاء من هذا القالب.");
      setBusy("");
    }
  };

  const useTeamTemplate = async (template: TemplateRecord) => {
    setBusy(template.id); setError("");
    try {
      const created = await useTemplate(template.id, { name: template.name, folderId: folderId || null });
      const type = created.office?.type;
      if (type) router.push(editorRoute(type, created.file_id));
      else router.push(`/files?query=${encodeURIComponent(created.name)}`);
    } catch (e) {
      reportError(e, "Unable to use this template.", "تعذر استخدام هذا القالب.");
      setBusy("");
    }
  };

  const removeTeamTemplate = async (template: TemplateRecord) => {
    if (!window.confirm(t(`Delete template “${template.name}”?`, `حذف القالب «${template.name}»؟`))) return;
    setBusy(template.id); setError("");
    try {
      await deleteTemplate(template.id);
      setMessage(t(`Deleted “${template.name}”.`, `تم حذف «${template.name}».`));
      await loadTeam();
    } catch (e) {
      reportError(e, "Unable to delete this template.", "تعذر حذف هذا القالب.");
    } finally { setBusy(""); }
  };

  const saveAsTemplate = async () => {
    if (!sourceFileId || !saveName.trim()) return;
    setBusy("save-as"); setError("");
    try {
      await saveFileAsTemplate({ fileId: sourceFileId, name: saveName.trim(), library: saveLibrary });
      setMessage(t(`Saved “${saveName.trim()}” as a template.`, `تم حفظ «${saveName.trim()}» كقالب.`));
      setTeamLibrary(saveLibrary);
      await loadTeam();
    } catch (e) {
      reportError(e, "Unable to save as template.", "تعذر الحفظ كقالب.");
    } finally { setBusy(""); }
  };

  return (
    <main dir={ar ? "rtl" : "ltr"} className="tpl-root">
      <style>{`
        .tpl-root{min-height:100vh;background:var(--imkan-color-surface,#f4f6f8);color:var(--imkan-color-fg,#1d2733);padding:20px;box-sizing:border-box}
        .tpl-wrap{max-width:1180px;margin:0 auto;min-width:0}
        .tpl-head{display:flex;flex-wrap:wrap;gap:12px;align-items:center;justify-content:space-between;margin-bottom:16px}
        .tpl-title{font-size:22px;font-weight:700}.tpl-sub{font-size:12.5px;color:var(--imkan-color-muted,#64748b);margin-top:4px}
        .tpl-card{background:var(--imkan-color-bg,#fff);border:1px solid var(--imkan-color-border,#e2e8f0);border-radius:14px;padding:16px;box-sizing:border-box;min-width:0}
        .tpl-chips{display:flex;flex-wrap:wrap;gap:8px;margin:10px 0}
        .tpl-chip{border:1px solid var(--imkan-color-border,#e2e8f0);background:var(--imkan-color-bg,#fff);color:inherit;border-radius:999px;padding:6px 14px;font-size:12.5px;cursor:pointer}
        .tpl-chip[aria-pressed="true"]{background:var(--wd-primary,#2c66dd);border-color:var(--wd-primary,#2c66dd);color:#fff;font-weight:600}
        .tpl-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,262px),1fr));gap:14px}
        .tpl-preview{background:var(--imkan-color-surface,#f8fafc);border:1px solid var(--imkan-color-border,#e2e8f0);border-radius:10px;padding:12px;font-size:12px;line-height:1.9;min-height:96px;overflow:hidden}
        .tpl-preview div{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
        .tpl-btn{background:var(--wd-primary,#2c66dd);color:#fff;border:0;border-radius:10px;padding:8px 16px;font-size:13px;font-weight:600;cursor:pointer}
        .tpl-btn:disabled{opacity:.55;cursor:default}
        .tpl-ghost{background:transparent;color:inherit;border:1px solid var(--imkan-color-border,#e2e8f0);border-radius:10px;padding:8px 14px;font-size:13px;cursor:pointer}
        .tpl-input{background:var(--imkan-color-bg,#fff);color:inherit;border:1px solid var(--imkan-color-border,#e2e8f0);border-radius:10px;padding:9px 12px;font-size:13px;box-sizing:border-box;max-width:100%}
        .tpl-badge{font-size:11px;border-radius:999px;padding:2px 9px;background:var(--wd-primary-light,#eff6ff);color:var(--wd-primary-ink,#254993)}
        html[data-theme="dark"] .tpl-badge{background:#1e3a5f;color:#bfdbfe}
        .tpl-mark{display:inline-flex;align-items:center;justify-content:center;width:34px;height:34px;border-radius:9px;color:#fff;font-weight:700;flex:none}
        .tpl-row{display:flex;gap:10px;align-items:center;min-width:0}
        .tpl-grow{flex:1;min-width:0}
        .tpl-ellipsis{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
        .tpl-skel{border-radius:8px;background:linear-gradient(100deg,var(--imkan-color-border,#e2e8f0) 40%,var(--imkan-color-surface,#f1f5f9) 50%,var(--imkan-color-border,#e2e8f0) 60%);background-size:200% 100%;animation:tpl-shimmer 1.4s ease-in-out infinite}
        @keyframes tpl-shimmer{from{background-position:180% 0}to{background-position:-20% 0}}
        @media (prefers-reduced-motion: reduce){.tpl-skel{animation:none}}
      `}</style>
      <div className="tpl-wrap">
        <div className="tpl-head">
          <div>
            <div className="tpl-title">{t("IMKAN Office templates", "قوالب IMKAN Office")}</div>
            <div className="tpl-sub">{t("Start from a ready template by job — Writer, Sheet and Show, in Arabic or English.", "ابدأ من قالب جاهز حسب العمل — Writer وSheet وShow، بالعربية أو الإنجليزية.")}</div>
          </div>
          <div className="tpl-row">
            <button type="button" className="tpl-ghost" onClick={() => router.push("/office/new")}>{t("Blank document", "مستند فارغ")}</button>
            <button type="button" className="tpl-ghost" onClick={() => router.push("/files/templates")}>{t("Manage templates", "إدارة القوالب")}</button>
          </div>
        </div>

        {error && <div role="alert" className="tpl-card" style={{ borderColor: "#fca5a5", marginBottom: 12, fontSize: 13 }}>{error}</div>}
        {message && <div className="tpl-card" style={{ marginBottom: 12, fontSize: 13 }}>{message}</div>}

        {sourceFileId && (
          <section className="tpl-card" style={{ marginBottom: 16 }} aria-label={t("Save current document as template", "حفظ المستند الحالي كقالب")}>
            <div style={{ fontWeight: 700, marginBottom: 8 }}>{t("Save current document as a team template", "حفظ المستند الحالي كقالب للفريق")}</div>
            <div className="tpl-row" style={{ flexWrap: "wrap" }}>
              <input className="tpl-input tpl-grow" value={saveName} onChange={(e) => setSaveName(e.target.value)} placeholder={t("Template name", "اسم القالب")} aria-label={t("Template name", "اسم القالب")} />
              <select className="tpl-input" value={saveLibrary} onChange={(e) => setSaveLibrary(e.target.value as TemplateLibrary)} aria-label={t("Library", "المكتبة")}>
                <option value="ORGANIZATION">{t("Organization (team)", "المؤسسة (الفريق)")}</option>
                <option value="PERSONAL">{t("Personal", "شخصي")}</option>
              </select>
              <button type="button" className="tpl-btn" disabled={busy === "save-as" || !saveName.trim()} onClick={() => void saveAsTemplate()}>
                {busy === "save-as" ? t("Saving…", "جارٍ الحفظ…") : t("Save as template", "حفظ كقالب")}
              </button>
            </div>
          </section>
        )}

        <div className="tpl-row" style={{ flexWrap: "wrap" }} role="group" aria-label={t("Application", "التطبيق")}>
          {(["ALL", "WRITER", "SHEET", "SHOW"] as const).map((a) => (
            <button key={a} type="button" className="tpl-chip" aria-pressed={app === a} onClick={() => setApp(a)}>
              {a === "ALL" ? t("All apps", "كل التطبيقات") : APP_LABEL[a][ar ? "ar" : "en"]}
            </button>
          ))}
          <input className="tpl-input" style={{ marginInlineStart: "auto", width: 220 }} value={query} onChange={(e) => setQuery(e.target.value)}
            placeholder={t("Search templates…", "ابحث في القوالب…")} aria-label={t("Search templates", "ابحث في القوالب")} />
        </div>
        <div className="tpl-chips" role="group" aria-label={t("Category", "الفئة")}>
          <button type="button" className="tpl-chip" aria-pressed={category === "ALL"} onClick={() => setCategory("ALL")}>{t("All categories", "كل الفئات")}</button>
          {TEMPLATE_CATEGORIES.map((c) => (
            <button key={c.id} type="button" className="tpl-chip" aria-pressed={category === c.id} onClick={() => setCategory(c.id)}>{ar ? c.ar : c.en}</button>
          ))}
        </div>

        {selected && (
          <section className="tpl-card" style={{ marginBottom: 16 }} aria-label={t("Create from template", "إنشاء من قالب")}>
            <div className="tpl-row" style={{ flexWrap: "wrap" }}>
              <span className="tpl-mark" style={{ background: APP_LABEL[selected.app].color }}>{APP_LABEL[selected.app].mark}</span>
              <div className="tpl-grow">
                <div style={{ fontWeight: 700 }}>{selected.title[ar ? "ar" : "en"]}</div>
                <div style={{ fontSize: 12.5, color: "var(--imkan-color-muted,#64748b)" }}>{selected.description[ar ? "ar" : "en"]}</div>
              </div>
              <input className="tpl-input" value={docName} onChange={(e) => setDocName(e.target.value)}
                placeholder={selected.title[ar ? "ar" : "en"]} aria-label={t("Document name", "اسم المستند")} />
              <button type="button" className="tpl-btn" disabled={busy === selected.id} onClick={() => void createFromStarter(selected)}>
                {busy === selected.id ? t("Creating…", "جارٍ الإنشاء…") : t("Create document", "إنشاء المستند")}
              </button>
              <button type="button" className="tpl-ghost" onClick={() => setSelected(null)}>{t("Cancel", "إلغاء")}</button>
            </div>
          </section>
        )}

        <section aria-label={t("Starter templates", "قوالب جاهزة")}>
          {visible.length === 0
            ? <div className="tpl-card" style={{ fontSize: 13 }}>{t("No templates match your search.", "لا قوالب مطابقة لبحثك.")}</div>
            : <div className="tpl-grid">
              {visible.map((template) => (
                <article key={template.id} className="tpl-card">
                  <div className="tpl-row" style={{ marginBottom: 10 }}>
                    <span className="tpl-mark" style={{ background: APP_LABEL[template.app].color }}>{APP_LABEL[template.app].mark}</span>
                    <div className="tpl-grow">
                      <div className="tpl-ellipsis" style={{ fontWeight: 700, fontSize: 14 }}>{template.title[ar ? "ar" : "en"]}</div>
                      <div style={{ fontSize: 11.5, color: "var(--imkan-color-muted,#64748b)" }}>
                        {APP_LABEL[template.app][ar ? "ar" : "en"]} · {TEMPLATE_CATEGORIES.find((c) => c.id === template.category)?.[ar ? "ar" : "en"]}
                      </div>
                    </div>
                    {template.dynamic && <span className="tpl-badge">{template.dynamic === "form" ? t("Form", "نموذج") : t("Data", "بيانات")}</span>}
                  </div>
                  <div className="tpl-preview" aria-hidden="true">
                    {templatePreviewLines(template, ar ? "ar" : "en").map((line, i) => <div key={i}>{line}</div>)}
                  </div>
                  <p style={{ fontSize: 12.5, lineHeight: 1.7, color: "var(--imkan-color-muted,#64748b)", minHeight: 42 }}>{template.description[ar ? "ar" : "en"]}</p>
                  <button type="button" className="tpl-btn" style={{ width: "100%" }} disabled={busy === template.id}
                    onClick={() => { setSelected(template); setDocName(template.title[ar ? "ar" : "en"]); window.scrollTo({ top: 0, behavior: "smooth" }); }}>
                    {t("Use template", "استخدام القالب")}
                  </button>
                </article>
              ))}
            </div>}
        </section>

        <section style={{ marginTop: 28 }} aria-label={t("Team templates", "قوالب الفريق")}>
          <div className="tpl-head" style={{ marginBottom: 8 }}>
            <div>
              <div style={{ fontSize: 17, fontWeight: 700 }}>{t("Team templates", "قوالب الفريق")}</div>
              <div className="tpl-sub">{t("Saved by you and your organization in WorkDrive files.", "محفوظة منك ومن مؤسستك في ملفات WorkDrive.")}</div>
            </div>
            <div className="tpl-row" role="group" aria-label={t("Library", "المكتبة")}>
              {(["ORGANIZATION", "PERSONAL"] as const).map((lib) => (
                <button key={lib} type="button" className="tpl-chip" aria-pressed={teamLibrary === lib} onClick={() => setTeamLibrary(lib)}>
                  {lib === "ORGANIZATION" ? t("Organization", "المؤسسة") : t("Personal", "شخصي")}
                </button>
              ))}
            </div>
          </div>
          {teamLoading
            ? <TemplatesSkeleton cards={3} />
            : teamError
              ? <div className="tpl-card" role="alert" style={{ fontSize: 13, borderColor: "#fca5a5" }}>{teamError} <button type="button" className="tpl-ghost" onClick={() => void loadTeam()}>{t("Retry", "إعادة المحاولة")}</button></div>
              : teamTemplates.length === 0
                ? <div className="tpl-card" style={{ fontSize: 13 }}>{t("No team templates yet. Open a document and save it as a template, or manage templates in Files.", "لا قوالب فريق بعد. افتح مستندًا واحفظه كقالب، أو أدر القوالب من الملفات.")}</div>
                : <div className="tpl-grid">
                  {teamTemplates.map((template) => (
                    <article key={template.id} className="tpl-card">
                      <div className="tpl-ellipsis" style={{ fontWeight: 700, fontSize: 14 }}>{template.name}</div>
                      <div style={{ fontSize: 12, color: "var(--imkan-color-muted,#64748b)", margin: "4px 0 10px" }}>
                        {template.type} · {t("Version", "الإصدار")} {template.version}
                        {template.category ? ` · ${template.category.name}` : ""}
                      </div>
                      {template.description && <p style={{ fontSize: 12.5 }}>{template.description}</p>}
                      <div className="tpl-row">
                        <button type="button" className="tpl-btn tpl-grow" disabled={busy === template.id || !template.permissions.canUse} onClick={() => void useTeamTemplate(template)}>
                          {busy === template.id ? t("Creating…", "جارٍ الإنشاء…") : t("Use", "استخدام")}
                        </button>
                        {template.permissions.canDelete && (
                          <button type="button" className="tpl-ghost" disabled={busy === template.id} onClick={() => void removeTeamTemplate(template)}>{t("Delete", "حذف")}</button>
                        )}
                      </div>
                    </article>
                  ))}
                </div>}
        </section>
      </div>
    </main>
  );
}

export default function OfficeTemplatesPage() {
  return (
    <Suspense fallback={(
      <main className="tpl-root" aria-hidden="true">
        <style>{`
          .tpl-root{min-height:100vh;background:var(--imkan-color-surface,#f4f6f8);padding:20px;box-sizing:border-box}
          .tpl-wrap{max-width:1180px;margin:0 auto;min-width:0}
          .tpl-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,262px),1fr));gap:14px}
          .tpl-card{background:var(--imkan-color-bg,#fff);border:1px solid var(--imkan-color-border,#e2e8f0);border-radius:14px;padding:16px;box-sizing:border-box;min-width:0}
          .tpl-row{display:flex;gap:10px;align-items:center;min-width:0}
          .tpl-grow{flex:1;min-width:0}
          .tpl-skel{border-radius:8px;background:linear-gradient(100deg,var(--imkan-color-border,#e2e8f0) 40%,var(--imkan-color-surface,#f1f5f9) 50%,var(--imkan-color-border,#e2e8f0) 60%);background-size:200% 100%;animation:tpl-shimmer 1.4s ease-in-out infinite}
          @keyframes tpl-shimmer{from{background-position:180% 0}to{background-position:-20% 0}}
          @media (prefers-reduced-motion: reduce){.tpl-skel{animation:none}}
        `}</style>
        <div className="tpl-wrap">
          <div className="tpl-skel" style={{ height: 26, width: 260, maxWidth: "80%", marginBottom: 10 }} />
          <div className="tpl-skel" style={{ height: 14, width: 420, maxWidth: "100%", marginBottom: 22 }} />
          <TemplatesSkeleton />
        </div>
      </main>
    )}>
      <TemplatesGallery />
    </Suspense>
  );
}

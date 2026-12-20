"use client";
import { useLocale } from "../locale-provider";
import { useShell, type InspectorTab } from "./shell-context";
import { Icons } from "./icons";
import { openWip } from "../wip-modal";
import { ThemeToggle } from "../theme-toggle";

// Split from inspector.tsx so the (heavy) InspectorPanel can be dynamically
// imported while the always-visible dock stays in the shell bundle.

export function InspectorDock() {
  const { label, locale } = useLocale();
  const { inspectorOpen, setInspectorOpen, inspectorTab, setInspectorTab, setMobileInspectorOpen } = useShell();
  const items: Array<{ tab: InspectorTab; icon: keyof typeof Icons; tipKey: "nav.openDetails" | "nav.dataTemplates" | "nav.zia"; textKey: "inspector.details" | "inspector.dataTemplates" | "inspector.zia" }> = [
    { tab: "details", icon: "info", tipKey: "nav.openDetails", textKey: "inspector.details" },
    { tab: "dataTemplates", icon: "layout", tipKey: "nav.dataTemplates", textKey: "inspector.dataTemplates" },
    { tab: "activity", icon: "spark", tipKey: "nav.zia", textKey: "inspector.zia" },
  ];

  function activateTab(tab: InspectorTab) {
    // Clicking the active open section closes the panel again (toggle).
    if (inspectorOpen && inspectorTab === tab) {
      setInspectorOpen(false);
      setMobileInspectorOpen(false);
      return;
    }
    setInspectorTab(tab);
    setInspectorOpen(true);
    setMobileInspectorOpen(true);
  }

  return (
    <div className="wd-rail flex h-full shrink-0 flex-col items-center gap-1 border-s border-[color:var(--wd-line)] bg-white" role="toolbar" aria-label={label("inspector.details")}>
      {items.map((i, idx) => {
        const pressed = inspectorOpen && i.tipKey !== "nav.zia" && i.tab === inspectorTab;
        return (
          <button
            key={`${i.tipKey}-${idx}`}
            type="button"
            title={label(i.tipKey)}
            aria-label={label(i.tipKey)}
            aria-pressed={pressed}
            onClick={() => {
              if (i.tipKey === "nav.zia") {
                openWip(label("zia.comingSoon"));
                return;
              }
              activateTab(i.tab);
            }}
            className={`wd-rail-btn flex min-h-[64px] w-full flex-col items-center justify-center gap-1.5 rounded-lg px-1.5 py-2 text-[12px] transition-colors duration-150 ease-in-out ${pressed ? "bg-[color:var(--wd-primary-light)] text-[color:var(--wd-primary)]" : "text-[color:var(--wd-text-muted)] hover:bg-[color:var(--wd-hover)] hover:text-[color:var(--wd-text)]"}`}
          >
            {(() => { const I = Icons[i.icon]; return <I size={18} />; })()}
            <span className="text-center text-[11px] leading-4">{label(i.textKey)}</span>
          </button>
        );
      })}
      <div className="mt-auto flex w-full flex-col items-center gap-1 border-t border-[color:var(--wd-line)] px-1 py-3">
        <span className="text-center text-[10px] font-medium leading-3 text-slate-500">{locale === "ar" ? "المظهر" : "Theme"}</span>
        <ThemeToggle />
      </div>
    </div>
  );
}

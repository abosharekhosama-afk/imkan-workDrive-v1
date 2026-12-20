"use client";
import type { ReactNode } from "react";
import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { ShellProvider, useShell } from "./shell-context";
import { PrimarySidebar } from "./primary-sidebar";
import { TopHeader } from "./top-header";
import { InspectorDock } from "./inspector-dock";
import { Icons } from "./icons";
import { WipHost } from "../wip-modal";
import { showInspectorForPath } from "../../lib/workspace-routes";
import { lazyPanel } from "../lazy-panel";

// Event-driven hosts and the inspector panel render nothing on first paint;
// split them out of every workspace route's First Load bundle. They mount
// (and register their window-event listeners) as soon as their chunk loads,
// right after hydration.
const ExternalAppsHost = lazyPanel(() => import("../external-apps-modal").then((m) => ({ default: m.ExternalAppsHost })));
const CloudImportHost = lazyPanel(() => import("../cloud-import-modal").then((m) => ({ default: m.CloudImportHost })));
const NewItemHost = lazyPanel(() => import("../new-item-host").then((m) => ({ default: m.NewItemHost })));
const RecordingHost = lazyPanel(() => import("../recording-host").then((m) => ({ default: m.RecordingHost })));
const InspectorPanel = lazyPanel(() => import("./inspector").then((m) => ({ default: m.InspectorPanel })));
function Frame({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const {
    sidebarCollapsed,
    setSidebarCollapsed,
    mobileNavOpen,
    setMobileNavOpen,
    mobileInspectorOpen,
    inspectorOpen,
    setInspectorOpen,
    setMobileInspectorOpen,
    select,
  } = useShell();
  const showInspector = showInspectorForPath(pathname);

  // Warm the event-host chunks at idle so a fast click on New/Import/Record
  // never lands before their window-event listeners are registered. Idle
  // only — never competing with the critical bundle or first data requests.
  useEffect(() => {
    const warm = () => {
      void import("../new-item-host");
      void import("../cloud-import-modal");
      void import("../recording-host");
      void import("../external-apps-modal");
      void import("../global-preview-host");
    };
    const idleId = typeof window.requestIdleCallback === "function"
      ? window.requestIdleCallback(warm, { timeout: 3000 })
      : window.setTimeout(warm, 1500);
    return () => {
      if (typeof window.cancelIdleCallback === "function") window.cancelIdleCallback(idleId as number);
      else window.clearTimeout(idleId as number);
    };
  }, []);

  useEffect(() => {
    if (showInspector) return;
    setInspectorOpen(false);
    setMobileInspectorOpen(false);
    select(null);
  }, [showInspector, pathname, select, setInspectorOpen, setMobileInspectorOpen]);

  if (pathname.startsWith("/auth/") || pathname.startsWith("/collect/") || pathname.startsWith("/share/")) return <>{children}</>;
  const width = sidebarCollapsed ? "md:w-16" : "md:w-[264px]";
  return (
    <div className="workdrive-frame flex h-[100dvh] min-h-0 w-full overflow-hidden bg-[var(--wd-canvas,#fff)]">
      <WipHost /><ExternalAppsHost /><CloudImportHost /><NewItemHost /><RecordingHost />
      <aside data-overlay-bound="sidebar" className={`hidden shrink-0 md:block ${width}`} aria-label="primary">
        <PrimarySidebar />
      </aside>
      {mobileNavOpen ? (
        <div className="fixed inset-0 z-50 md:hidden" role="dialog" aria-modal="true" aria-label="Navigation">
          <div className="wd-secondary-panel-backdrop absolute inset-0" onClick={() => setMobileNavOpen(false)} aria-hidden="true" />
          <div className="wd-mobile-nav-drawer absolute bottom-0 start-0 top-0 flex w-[min(280px,88vw)] max-w-[88vw] flex-col overflow-hidden bg-[var(--wd-sidebar,#282828)] shadow-[0_6px_24px_rgba(0,0,0,0.12)]">
            <PrimarySidebar />
          </div>
        </div>
      ) : null}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        <div className="workdrive-topbar-slot shrink-0">
          <TopHeader />
        </div>
        <div className="flex min-h-0 min-w-0 flex-1 overflow-hidden">
          <div className="workdrive-main-scroll flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto overscroll-y-contain">{children}</div>
          {showInspector ? (
            <>
              {mobileInspectorOpen ? (
                <div
                  className="inspector-mobile-backdrop fixed inset-0 z-[45] md:hidden"
                  onClick={() => setMobileInspectorOpen(false)}
                  aria-hidden="true"
                />
              ) : null}
              {inspectorOpen || mobileInspectorOpen ? <InspectorPanel /> : null}
              <InspectorDock />
            </>
          ) : null}
        </div>
      </div>
      <button type="button" onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
        className="fixed bottom-4 start-4 z-40 hidden rounded-full border border-[color:var(--wd-line,#e2e8f0)] bg-[var(--wd-bg,#fff)] p-2 shadow-lg md:block" aria-label="toggle">
        <Icons.menu size={15} />
      </button>
    </div>
  );
}
export function ZohoWorkdriveLayout({ children }: { children: ReactNode }) {
  return (<ShellProvider><Frame>{children}</Frame></ShellProvider>);
}

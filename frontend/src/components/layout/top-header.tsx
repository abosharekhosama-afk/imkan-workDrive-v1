"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { overlaySidebarSelector, readContentLane } from "../../lib/overlay-bounds-logic";
import { useLocale } from "../locale-provider";
import { listNotifications, subscribeToNotifications, type NotificationRecord } from "../../lib/api/notifications";
import { getTeamFolder, listTeamFolderMembers, type TeamFolderRecord } from "../../lib/api/team-folders";
import { listDataTemplates, type DataTemplate } from "../../lib/api/metadata";
import { readScope, useShell, type ScopeDetail } from "./shell-context";
import { Icons } from "./icons";
import { AccountMenu } from "./account-menu";
import { lazyPanel } from "../lazy-panel";

const NotificationPanel = lazyPanel(() => import("./notification-panel").then((m) => ({ default: m.NotificationPanel })));
import { OrgSwitcher } from "../org-switcher";
import { resolveTopHeaderTitle } from "../../lib/page-title-logic";
export function TopHeader({ adminMode = false }: { adminMode?: boolean }) {
  const { label, locale, setLocale } = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const { mobileNavOpen, setMobileNavOpen } = useShell();
  const [name, setName] = useState("");
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [org, setOrg] = useState("");
  const [role, setRole] = useState("");
  const [notes, setNotes] = useState<NotificationRecord[]>([]);
  const [scope, setScope] = useState<ScopeDetail>({ folderId: null, folderName: null });
  const [teamFolder, setTeamFolder] = useState<TeamFolderRecord | null>(null);
  const [teamContextKey, setTeamContextKey] = useState<string | null>(null);
  const [teamMemberCount, setTeamMemberCount] = useState(0);
  const [manageOpen, setManageOpen] = useState(false);
  const manageRef = useRef<HTMLDivElement | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    try {
      const raw = localStorage.getItem("workdrive_user");
      if (raw) {
        const u = JSON.parse(raw) as { name?: string; email?: string; avatarUrl?: string | null; organizationName?: string; role?: string };
        setName(u.name || u.email || "");
        setAvatarUrl(u.avatarUrl ?? null);
        setOrg(u.organizationName ?? "");
        setRole(u.role ?? "");
      }
    } catch { /* noop */ }
    const token = typeof window !== "undefined" ? localStorage.getItem("workdrive_access_token") : null;
    if (!token) return;
    let cancelled = false;
    let lastNotesFetchAt = Date.now();
    listNotifications()
      .then((rows) => { if (!cancelled) setNotes(rows); })
      .catch(() => { if (!cancelled) setNotes([]); });

    // Real-time notifications (SSE). Badge updates without refreshing the page.
    const unsubscribe = subscribeToNotifications((notification) => {
      if (cancelled) return;
      setNotes((prev) => [notification, ...prev.filter((n) => n.id !== notification.id)].slice(0, 100));
    });
    // Fallback poll in case SSE is blocked by proxy / multi-instance deploy
    const refreshNotes = () => {
      // SSE is the live path; the poll/focus fallback must not hammer the
      // API from hidden tabs or on every window-focus flicker.
      if (document.visibilityState === "hidden") return;
      if (Date.now() - lastNotesFetchAt < 15_000) return;
      lastNotesFetchAt = Date.now();
      listNotifications()
        .then((rows) => { if (!cancelled) setNotes(rows); })
        .catch(() => undefined);
    };
    const poll = window.setInterval(refreshNotes, 20000);
    const onVisible = () => { if (document.visibilityState === "visible") refreshNotes(); };
    window.addEventListener("focus", refreshNotes);
    document.addEventListener("visibilitychange", onVisible);

    setScope(readScope());
    const onScope = (e: Event) => setScope((e as CustomEvent<ScopeDetail>).detail ?? { folderId: null, folderName: null });
    const onProfile = (event: Event) => {
      const detail = (event as CustomEvent<{ name?: string | null; email?: string; avatarUrl?: string | null; organizationName?: string | null; role?: string }>).detail;
      if (!detail) return;
      if (detail.name || detail.email) setName(detail.name || detail.email || "");
      if ("avatarUrl" in detail) setAvatarUrl(detail.avatarUrl ?? null);
      if (detail.organizationName) setOrg(detail.organizationName);
      if (detail.role) setRole(detail.role);
    };
    window.addEventListener("workdrive:scope", onScope);
    window.addEventListener("workdrive:profile", onProfile);
    return () => {
      cancelled = true;
      unsubscribe();
      window.clearInterval(poll);
      window.removeEventListener("focus", refreshNotes);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("workdrive:scope", onScope);
      window.removeEventListener("workdrive:profile", onProfile);
    };
  }, []);
  useEffect(() => {
    if (!searchOpen) return;
    searchInputRef.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setSearchOpen(false); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [searchOpen]);
  useEffect(() => {
    const onFocusSearch = () => {
      setSearchOpen(true);
      requestAnimationFrame(() => searchInputRef.current?.focus());
    };
    window.addEventListener("workdrive:focus-search", onFocusSearch);
    return () => window.removeEventListener("workdrive:focus-search", onFocusSearch);
  }, []);
    useEffect(() => {
    if (!manageOpen) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target instanceof Element ? e.target : null;
      if (!target) return;
      if (target.closest("#team-context-manage, #my-folders-manage, .team-context-menu, .wd-manage-menu, [data-manage-root]")) return;
      if (manageRef.current?.contains(target)) return;
      setManageOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [manageOpen]);
  const isTeamManageRoute = /^\/(?:files|admin)\/team-folders\/[^/]+\/manage/.test(pathname);
  const isTeamFoldersDirectory = pathname === "/files/team-folders" || pathname === "/admin/team-folders";
  const teamFoldersBase = pathname.startsWith("/admin/") ? "/admin/team-folders" : "/files/team-folders";
  const namedFilesSection = /^\/files\/(templates|workflows|collections|favorites|recent|trash|activity|shared-with-me|shared-by-me|shared-links|external-storage|connections|editor|manage)(\/|$)/.test(pathname);
  const isFolderRoute = /^\/files\/[^/]+$/.test(pathname) && !namedFilesSection;
  const showMyFoldersManage = pathname === "/files" || isFolderRoute;
  const contextKey = isTeamManageRoute
    ? `manage:${decodeURIComponent(pathname.split("/")[3] ?? "")}`
    : isFolderRoute && scope.folderId
      ? `folder:${scope.folderId}`
      : null;

  useEffect(() => {
    let live = true;
    if (!contextKey) {
      setTeamFolder(null);
      setTeamContextKey(null);
      setTeamMemberCount(0);
      return;
    }
    const loadTeamContext = async () => {
      try {
        let candidate: TeamFolderRecord | null = null;
        if (isTeamManageRoute) {
          const id = pathname.split('/')[3];
          if (id) candidate = await getTeamFolder(decodeURIComponent(id));
        } else if (isFolderRoute && scope.folderId) {
          const { getFolder } = await import('../../lib/api/folders');
          const folder = await getFolder(scope.folderId, { aggregates: "defer", limit: 1 });
          if (folder.teamFolderId) candidate = await getTeamFolder(folder.teamFolderId);
        }
        if (!live) return;
        setTeamContextKey(contextKey);
        setTeamFolder(candidate);
        if (candidate) {
          // Prefer live members list so the badge always reflects real data.
          try {
            const memberRes = await listTeamFolderMembers(candidate.id);
            if (live) setTeamMemberCount(memberRes.members?.length ?? candidate.memberCount ?? 0);
          } catch {
            if (live) setTeamMemberCount(typeof candidate.memberCount === "number" ? candidate.memberCount : 0);
          }
        } else {
          setTeamMemberCount(0);
        }
      } catch {
        if (live) { setTeamFolder(null); setTeamContextKey(null); setTeamMemberCount(0); }
      }
    };
    void loadTeamContext();
    return () => { live = false; };
  }, [contextKey, isFolderRoute, isTeamManageRoute, pathname, scope.folderId]);

  const unread = notes.filter((n) => !n.readAt).length;
  const teamTabs = [
    ['details', 'Team Folder Details'], ['members', 'Members'], ['settings', 'Settings'],
    ['trash', 'Trash'], ['activity', 'Activity'], ['shared', 'Shared Items'], ['templates', 'Data Templates'],
  ] as const;

  if (isTeamFoldersDirectory) {
    return (
      <header className="team-context-header">
        <div className="team-context-title">
        <button
          type="button"
          className="wd-icon-btn mobile-sidebar-toggle shrink-0"
          aria-label={locale === "ar" ? (mobileNavOpen ? "إغلاق القائمة الجانبية" : "فتح القائمة الجانبية") : (mobileNavOpen ? "Close sidebar" : "Open sidebar")}
          aria-expanded={mobileNavOpen}
          onClick={() => setMobileNavOpen(!mobileNavOpen)}
        >
          {mobileNavOpen ? <Icons.x size={18} /> : <Icons.menu size={18} />}
        </button>
          <span className="team-context-name">Team Folders</span>
        </div>
        <div className="team-context-actions">
          <OrgSwitcher organizationName={org || "IMKAN"} userRole={role} />
          <button type="button" className="wd-icon-btn" aria-label={label("search.placeholder")} onClick={() => setSearchOpen(true)}><Icons.search size={17} /></button>
          <button type="button" className="wd-icon-btn relative" aria-label={label("nav.notifications")} onClick={() => setNotifOpen((v) => !v)}>
            <Icons.bell size={17} />
            {unread > 0 ? <span className="absolute end-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#DC2626] px-1 text-[10px] font-bold text-white">{unread > 9 ? "9+" : unread}</span> : null}
          </button>
          {notifOpen ? <NotificationPanel open={notifOpen} onClose={() => setNotifOpen(false)} /> : null}
          <button type="button" className="rounded-md px-2 py-1.5 text-[12px] font-semibold text-slate-500 hover:bg-slate-100" aria-label={locale === "en" ? "العربية" : "English"} onClick={() => setLocale(locale === "en" ? "ar" : "en")}>{locale === "en" ? "ع" : "En"}</button>
          <AccountMenu name={name} avatarUrl={avatarUrl} adminMode={adminMode} />
          
        </div>
        {searchOpen ? <HeaderSearchOverlay onClose={() => setSearchOpen(false)} inputRef={searchInputRef} /> : null}
      </header>
    );
  }

  if (contextKey && teamContextKey === contextKey && teamFolder) {
    const roleLabel = teamFolder.role === 'ORG_ADMIN' ? 'Admin' : teamFolder.role || 'Member';
    return (
      <header className={`team-context-header ${isTeamManageRoute ? 'team-context-header--manage' : ''}`}>
        <div className="team-context-title">
        <button
          type="button"
          className="wd-icon-btn mobile-sidebar-toggle shrink-0"
          aria-label={locale === "ar" ? (mobileNavOpen ? "إغلاق القائمة الجانبية" : "فتح القائمة الجانبية") : (mobileNavOpen ? "Close sidebar" : "Open sidebar")}
          aria-expanded={mobileNavOpen}
          onClick={() => setMobileNavOpen(!mobileNavOpen)}
        >
          {mobileNavOpen ? <Icons.x size={18} /> : <Icons.menu size={18} />}
        </button>

          
          <span className="team-context-name" title={teamFolder.name}>{teamFolder.name}</span>
          <span className="team-context-lock" aria-hidden="true"><Icons.shield size={13} /></span>
          <span className="team-context-role">{roleLabel}</span>
          <span className="team-context-members"><Icons.users size={14} /> {teamMemberCount}</span>
          <div className="relative" ref={manageRef}>
            <button id="team-context-manage" type="button" onClick={() => setManageOpen((v) => !v)} aria-expanded={manageOpen} aria-haspopup="menu" className="team-context-manage">
              <Icons.gear size={14} /> Manage <Icons.chevD size={12} />
            </button>
            {manageOpen ? (
              <div className="team-context-menu" role="menu">
                {teamTabs.map(([key, text]) => (
                  <button key={key} type="button" role="menuitem" onClick={() => {
                    setManageOpen(false);
                    if (key === 'details') router.push(`${teamFoldersBase}/${encodeURIComponent(teamFolder.id)}/manage?tab=details`);
                    else router.push(`${teamFoldersBase}/${encodeURIComponent(teamFolder.id)}/manage?tab=${key}`);
                  }}>{text}</button>
                ))}
                <div className="team-context-menu-sep" />
                <button type="button" role="menuitem" onClick={() => { setManageOpen(false); router.push(teamFolder.rootFolderId ? `/files/${teamFolder.rootFolderId}` : teamFoldersBase); }}>Open files</button>
              </div>
            ) : null}
          </div>
          {null}
        </div>
        {!isTeamManageRoute ? (
          <div className="team-context-actions">
            <OrgSwitcher organizationName={org || "IMKAN"} userRole={role} />
            <button type="button" className="wd-icon-btn" aria-label={label('search.placeholder')} onClick={() => setSearchOpen(true)}><Icons.search size={17} /></button>
            <button type="button" className="wd-icon-btn relative" aria-label={label('nav.notifications')} onClick={() => setNotifOpen((v) => !v)}><Icons.bell size={17} />{unread > 0 ? <span className="absolute end-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#DC2626] px-1 text-[10px] font-bold text-white">{unread > 9 ? '9+' : unread}</span> : null}</button>
            {notifOpen ? <NotificationPanel open={notifOpen} onClose={() => setNotifOpen(false)} /> : null}
            <button type="button" className="rounded-md px-2 py-1.5 text-[12px] font-semibold text-slate-500 hover:bg-slate-100" aria-label={locale === "en" ? "العربية" : "English"} onClick={() => setLocale(locale === "en" ? "ar" : "en")}>{locale === "en" ? "ع" : "En"}</button>
            <AccountMenu name={name} avatarUrl={avatarUrl} adminMode={adminMode} />
            
          </div>
        ) : null}
        {isTeamManageRoute ? (
          <div className="team-context-actions">
            <button type="button" className="wd-icon-btn relative" aria-label={label("nav.notifications")} onClick={() => setNotifOpen((v) => !v)}>
              <Icons.bell size={17} />
              {unread > 0 ? <span className="absolute end-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#DC2626] px-1 text-[10px] font-bold text-white">{unread > 9 ? "9+" : unread}</span> : null}
            </button>
            {notifOpen ? <NotificationPanel open={notifOpen} onClose={() => setNotifOpen(false)} /> : null}
            <button type="button" className="rounded-md px-2 py-1.5 text-[12px] font-semibold text-slate-500 hover:bg-slate-100" aria-label={locale === "en" ? "العربية" : "English"} onClick={() => setLocale(locale === "en" ? "ar" : "en")}>{locale === "en" ? "ع" : "En"}</button>
            <AccountMenu name={name} avatarUrl={avatarUrl} adminMode={adminMode} />
          </div>
        ) : null}
        <Link href={isTeamManageRoute ? teamFoldersBase : '/files'} className="team-context-close" aria-label="Close">×</Link>
        {searchOpen ? <HeaderSearchOverlay onClose={() => setSearchOpen(false)} inputRef={searchInputRef} /> : null}
      </header>
    );
  }

  return (
    <header className="wd-default-topbar flex h-12 shrink-0 items-center gap-2 border-b border-[color:var(--wd-line,#EDEDED)] bg-[var(--wd-bg,#fff)] px-4">
      <div className="flex min-w-0 items-center gap-2">
        <button
          type="button"
          className="wd-icon-btn mobile-sidebar-toggle shrink-0"
          aria-label={locale === "ar" ? (mobileNavOpen ? "إغلاق القائمة الجانبية" : "فتح القائمة الجانبية") : (mobileNavOpen ? "Close sidebar" : "Open sidebar")}
          aria-expanded={mobileNavOpen}
          onClick={() => setMobileNavOpen(!mobileNavOpen)}
        >
          {mobileNavOpen ? <Icons.x size={18} /> : <Icons.menu size={18} />}
        </button>
        <span className="max-w-[42vw] truncate text-[15px] font-semibold text-[color:var(--wd-text,#212121)]">{resolveTopHeaderTitle({ pathname, scopeFolderName: scope.folderName, adminMode, locale, label })}</span>
        {showMyFoldersManage ? (
          <div ref={manageRef} className="relative ms-1">
            <button id="my-folders-manage" type="button" className="wd-my-folders-manage inline-flex h-9 items-center gap-1.5 rounded-full border border-[color:var(--wd-line,#e2e8f0)] bg-[var(--wd-bg,#fff)] px-3 text-[12.5px] font-medium text-[color:var(--wd-text,#334155)] hover:bg-[var(--wd-hover,#f8fafc)]" onClick={() => setManageOpen((v) => !v)} aria-expanded={manageOpen} aria-haspopup="menu" aria-label={locale === "ar" ? "إدارة" : "Manage"} title={locale === "ar" ? "إدارة" : "Manage"}>
              <Icons.gear size={15} />
              <span>{locale === "ar" ? "إدارة" : "Manage"}</span>
              <Icons.chevD size={12} />
            </button>
            {manageOpen ? (
              <div className="wd-manage-menu" role="menu" aria-label={locale === "ar" ? "إدارة مجلداتي" : "Manage My Folders"}>
                <button type="button" role="menuitem" onClick={() => { setManageOpen(false); setSearchOpen(true); requestAnimationFrame(() => searchInputRef.current?.focus()); }}>
                  <Icons.search size={16} /><span>{locale === "ar" ? "بحث في مجلداتي" : "Search in My Folders"}</span>
                </button>
                <button type="button" role="menuitem" onClick={() => { setManageOpen(false); router.push("/files/manage?tab=trash"); }}>
                  <Icons.trash size={16} /><span>{locale === "ar" ? "سلة المهملات" : "Trash"}</span>
                </button>
                <button type="button" role="menuitem" onClick={() => { setManageOpen(false); router.push("/files/manage?tab=shared"); }}>
                  <Icons.share size={16} /><span>{locale === "ar" ? "العناصر المشتركة" : "Shared Items"}</span>
                </button>
                <button type="button" role="menuitem" onClick={() => { setManageOpen(false); router.push("/files/manage?tab=large"); }}>
                  <Icons.doc size={16} /><span>{locale === "ar" ? "الملفات الكبيرة" : "Large Files"}</span>
                </button>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
      <div className="ms-auto flex min-w-0 shrink-0 items-center gap-1.5">
        <OrgSwitcher organizationName={org || "IMKAN"} userRole={role} />
        <button type="button" className="wd-icon-btn" aria-label={label("search.placeholder")} onClick={() => setSearchOpen(true)}><Icons.search size={17} /></button>
        <button type="button" className="wd-icon-btn relative" aria-label={label("nav.notifications")} onClick={() => setNotifOpen((v) => !v)}><Icons.bell size={17} />{unread > 0 ? <span className="absolute end-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#DC2626] px-1 text-[10px] font-bold text-white">{unread > 9 ? "9+" : unread}</span> : null}</button>
        {notifOpen ? <NotificationPanel open={notifOpen} onClose={() => setNotifOpen(false)} /> : null}<button type="button" className="rounded-md px-2 py-1.5 text-[12px] font-semibold text-slate-500 hover:bg-slate-100" onClick={() => setLocale(locale === "en" ? "ar" : "en")}>{locale === "en" ? "ع" : "En"}</button><AccountMenu name={name} avatarUrl={avatarUrl} adminMode={adminMode} />
      </div>
      {searchOpen ? <HeaderSearchOverlay onClose={() => setSearchOpen(false)} inputRef={searchInputRef} /> : null}
    </header>
  );

}

function HeaderSearchOverlay({ onClose, inputRef }: { onClose: () => void; inputRef: React.RefObject<HTMLInputElement | null> }) {
  const { label } = useLocale();
  const panelRef = useRef<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    const place = () => {
      const lane = readContentLane(12);
      const width = Math.max(280, lane.right - lane.left);
      panel.style.position = "fixed";
      panel.style.top = "0";
      panel.style.left = `${lane.left}px`;
      panel.style.width = `${width}px`;
      panel.style.maxWidth = `${width}px`;
      panel.style.right = "auto";
      panel.style.transform = "none";
    };
    const observed = new Set<Element>();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(place);
    const watch = () => {
      document.querySelectorAll(overlaySidebarSelector).forEach((el) => {
        if (observed.has(el)) return;
        observed.add(el);
        observer?.observe(el);
      });
      place();
    };
    watch();
    const mutations = typeof MutationObserver === "undefined" ? null : new MutationObserver(watch);
    document.querySelectorAll(".workdrive-frame, .admin-console-shell").forEach((frame) => {
      if (frame instanceof HTMLElement) mutations?.observe(frame, { childList: true, subtree: true });
    });
    window.addEventListener("resize", place);
    return () => { observer?.disconnect(); mutations?.disconnect(); window.removeEventListener("resize", place); };
  }, []);
  const [q, setQ] = useState("");
  const [scope, setScope] = useState<"all" | "folders" | "files">("all");
  const [fileType, setFileType] = useState<"all" | "documents" | "images" | "pdf">("all");
  const [dateRange, setDateRange] = useState<"all" | "today" | "week" | "month">("all");
  const [createdBy, setCreatedBy] = useState<"all" | "me">("all");
  const [dataTemplateId, setDataTemplateId] = useState<string | null>(null);
  const [dataTemplates, setDataTemplates] = useState<DataTemplate[]>([]);
  const [folderScope, setFolderScope] = useState<{ folderId: string; folderName: string } | null>(null);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [openFilter, setOpenFilter] = useState<"scope" | "fileType" | "date" | "createdBy" | "dataTemplate" | null>(null);

  useEffect(() => {
    const onFolderSearch = (event: Event) => {
      const detail = (event as CustomEvent<{ folderId?: string; folderName?: string }>).detail;
      if (detail?.folderId) {
        setFolderScope({ folderId: detail.folderId, folderName: detail.folderName || detail.folderId });
      }
    };
    window.addEventListener("workdrive:search-in-folder", onFolderSearch);
    return () => window.removeEventListener("workdrive:search-in-folder", onFolderSearch);
  }, []);
  const [rows, setRows] = useState<{ folders: Array<{ id: string; name: string; ownerId?: string; teamFolderId?: string | null }>; files: Array<{ id: string; name: string; ownerId?: string; mimeType?: string | null; updatedAt?: string | null }> }>({ folders: [], files: [] });
  useEffect(() => {
    try {
      const raw = localStorage.getItem("workdrive_user");
      const user = raw ? JSON.parse(raw) as { id?: string; userId?: string } : null;
      setCurrentUserId(user?.id ?? user?.userId ?? null);
    } catch { /* noop */ }
  }, []);


  useEffect(() => {
    let live = true;
    listDataTemplates(false).then((list) => {
      if (!live) return;
      setDataTemplates(Array.isArray(list) ? list.filter((t) => t.active !== false) : []);
    }).catch(() => {
      if (live) setDataTemplates([]);
    });
    return () => { live = false; };
  }, []);

  useEffect(() => {
    if (!openFilter) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target instanceof Element ? e.target : null;
      if (!target) return;
      if (target.closest("[data-search-filter]") || target.closest(".search-filter-popover")) return;
      setOpenFilter(null);
    };
    // bubble phase so chip onMouseDown stopPropagation runs first
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [openFilter]);

  useEffect(() => {
    if (!q.trim()) {
      setRows({ folders: [], files: [] });
      return;
    }
    let live = true;
    const t = window.setTimeout(() => {
      import("../../lib/api/search").then(({ searchNames }) => searchNames(q.trim(), scope === "folders" ? "folders" : scope === "files" ? "files" : "all", { folderId: folderScope?.folderId, dataTemplateId: dataTemplateId || undefined }).then((r) => {
        if (!live) return;
        let files = (r.files ?? []);
        const now = Date.now();
        if (dateRange !== "all") {
          const days = dateRange === "today" ? 1 : dateRange === "week" ? 7 : 30;
          files = files.filter((f) => f.updatedAt ? now - new Date(f.updatedAt).getTime() <= days * 86400000 : false);
        }
        if (fileType !== "all") {
          files = files.filter((f) => {
            const m = (f.mimeType ?? "").toLowerCase();
            if (fileType === "images") return m.startsWith("image/");
            if (fileType === "pdf") return m === "application/pdf";
            return m.includes("document") || m.includes("word") || m.includes("text") || m.includes("spreadsheet") || m.includes("presentation");
          });
        }
        const folders = scope === "files" ? [] : (r.folders ?? []).filter((f) => createdBy !== "me" || !currentUserId || f.ownerId === currentUserId).slice(0, 8);
        files = files.filter((f) => createdBy !== "me" || !currentUserId || f.ownerId === currentUserId);
        setRows({
          folders,
          files: scope === "folders" ? [] : files.slice(0, 12),
        });
      }).catch(() => {
        if (live) setRows({ folders: [], files: [] });
      }));
    }, 180);
    return () => { live = false; window.clearTimeout(t); };
  }, [q, scope, fileType, dateRange, createdBy, currentUserId, folderScope?.folderId, dataTemplateId]);

  const clearFilters = () => {
    setScope("all");
    setFileType("all");
    setDateRange("all");
    setCreatedBy("all");
    setOpenFilter(null);
   setDataTemplateId(null); };

  const FilterChip = ({
    kind,
    icon,
    children,
  }: {
    kind: "scope" | "fileType" | "date" | "createdBy" | "dataTemplate";
    icon: React.ReactNode;
    children: React.ReactNode;
  }) => (
    <div className="search-filter-wrap" data-search-filter>
      <button
        type="button"
        className={`search-filter-chip ${openFilter === kind ? "is-open" : ""}`}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpenFilter((v) => (v === kind ? null : kind));
        }}
        onMouseDown={(e) => e.stopPropagation()}
        aria-expanded={openFilter === kind}
      >
        {icon}<span>{children}</span><Icons.chevD size={12} />
      </button>
      {openFilter === kind ? (
        <div
          className="search-filter-popover"
          role="menu"
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
        >
          {kind === "scope" ? ([
            ["all", "Search All"], ["folders", "Folders"], ["files", "Files"],
          ] as const).map(([k, t]) => (
            <button key={k} type="button" className={scope === k ? "is-selected" : ""} onClick={() => { setScope(k); setOpenFilter(null); }}>
              <span>{t}</span>{scope === k ? <span>✓</span> : null}
            </button>
          )) : null}
          {kind === "fileType" ? ([
            ["all", "All File Types"], ["documents", "Documents"], ["images", "Images"], ["pdf", "PDF"],
          ] as const).map(([k, t]) => (
            <button key={k} type="button" className={fileType === k ? "is-selected" : ""} onClick={() => { setFileType(k); setOpenFilter(null); }}>
              <span>{t}</span>{fileType === k ? <span>✓</span> : null}
            </button>
          )) : null}
          {kind === "date" ? ([
            ["all", "All Dates"], ["today", "Today"], ["week", "Last 7 days"], ["month", "Last 30 days"],
          ] as const).map(([k, t]) => (
            <button key={k} type="button" className={dateRange === k ? "is-selected" : ""} onClick={() => { setDateRange(k); setOpenFilter(null); }}>
              <span>{t}</span>{dateRange === k ? <span>✓</span> : null}
            </button>
          )) : null}
          {kind === "dataTemplate" ? (
            <>
              <button type="button" className={!dataTemplateId ? "is-selected" : ""} onClick={() => { setDataTemplateId(null); setOpenFilter(null); }}>
                <span>All templates</span>{!dataTemplateId ? <span>✓</span> : null}
              </button>
              {dataTemplates.length === 0 ? (
                <button type="button" disabled className="opacity-60"><span>No templates</span></button>
              ) : dataTemplates.map((t) => (
                <button key={t.id} type="button" className={dataTemplateId === t.id ? "is-selected" : ""} onClick={() => { setDataTemplateId(t.id); setOpenFilter(null); }}>
                  <span className="truncate">{t.name}</span>{dataTemplateId === t.id ? <span>✓</span> : null}
                </button>
              ))}
            </>
          ) : null}
          {kind === "createdBy" ? (
            <>
              <button type="button" className={createdBy === "all" ? "is-selected" : ""} onClick={() => { setCreatedBy("all"); setOpenFilter(null); }}>
                <span>Anyone</span>{createdBy === "all" ? <span>✓</span> : null}
              </button>
              <button type="button" className={createdBy === "me" ? "is-selected" : ""} onClick={() => { setCreatedBy("me"); setOpenFilter(null); }}>
                <span>Me</span>{createdBy === "me" ? <span>✓</span> : null}
              </button>
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  );

  const hasFilters = scope !== "all" || fileType !== "all" || dateRange !== "all" || createdBy !== "all" || Boolean(dataTemplateId);

  return (
    <div className="search-overlay" role="dialog" aria-modal="true" aria-label={label("search.placeholder")}>
      <div className="search-overlay-backdrop" onClick={onClose} aria-hidden="true" />
      <div className="search-overlay-panel" ref={panelRef}>
        <div className="search-mainbar">
          <FilterChip kind="scope" icon={<Icons.search size={15} />}>{scope === "all" ? "Search All" : scope === "folders" ? "Folders" : "Files"}</FilterChip>
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search by name, keyword, object, and more"
            aria-label={label("search.placeholder")}
          />
          <span className="search-mainbar-label">Search across Zoho</span>
          <button type="button" className="search-overlay-close" onClick={onClose} aria-label="Close">×</button>
        </div>

        <div className="search-filters-row">
          {folderScope ? (
            <button type="button" className="search-filter-chip is-open" onClick={() => setFolderScope(null)} title="Clear folder scope">
              <Icons.folder size={14} />
              <span className="max-w-[140px] truncate">{folderScope.folderName}</span>
              <span aria-hidden="true">×</span>
            </button>
          ) : null}
          <FilterChip kind="fileType" icon={<Icons.doc size={14} />}>{fileType === "all" ? "All File Types" : fileType === "pdf" ? "PDF" : fileType[0].toUpperCase() + fileType.slice(1)}</FilterChip>
          <FilterChip kind="date" icon={<Icons.clock size={14} />}>{dateRange === "all" ? "All Dates" : dateRange === "today" ? "Today" : dateRange === "week" ? "Last 7 days" : "Last 30 days"}</FilterChip>
          <FilterChip kind="dataTemplate" icon={<Icons.tag size={14} />}>{dataTemplateId ? (dataTemplates.find((t) => t.id === dataTemplateId)?.name ?? "Template") : "Data Template"}</FilterChip>
          <FilterChip kind="createdBy" icon={<Icons.users size={14} />}>{createdBy === "all" ? "Created by" : "Me"}</FilterChip>
          {hasFilters || folderScope ? <button type="button" className="search-clear-filters" onClick={() => { clearFilters(); setFolderScope(null); }}>Clear Filters</button> : null}
        </div>

        <div className="search-results">
          {!q.trim() ? (
            <div className="search-empty-prompt">{label("search.placeholder")}</div>
          ) : (
            <>
              {rows.folders.length > 0 ? (
                <section>
                  <div className="search-section-title">TEAM FOLDERS</div>
                  {rows.folders.map((f) => (
                    <Link key={f.id} href={`/files/${f.id}`} onClick={onClose} className="search-result-row">
                      <span className="search-result-icon"><Icons.folder size={19} /></span>
                      <span className="search-result-copy"><strong>{f.name}</strong><small>Team Folder</small></span>
                    </Link>
                  ))}
                </section>
              ) : null}
              {rows.files.length > 0 ? (
                <section>
                  <div className="search-section-title">FILES</div>
                  {rows.files.map((f) => (
                    <button key={f.id} type="button" onClick={() => { onClose(); window.dispatchEvent(new CustomEvent("workdrive:preview-by-id", { detail: { id: f.id } })); }} className="search-result-row">
                      <span className="search-result-icon file"><Icons.doc size={19} /></span>
                      <span className="search-result-copy"><strong>{f.name}</strong><small>{f.updatedAt ? new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(new Date(f.updatedAt)) : "File"}</small></span>
                    </button>
                  ))}
                </section>
              ) : (
                <div className="search-no-results">No results found</div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

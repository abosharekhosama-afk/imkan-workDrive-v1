"use client";

import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { useLocale } from "./locale-provider";
import type { MessageKey } from "../i18n";
import {
  ORG_SYNC_CHANNEL,
  parseOrgSwitchMessage,
} from "./view-mode-logic";
import {
  clearSession,
  listMemberships,
  logout as apiLogout,
  switchOrganization as apiSwitchOrganization,
  type OrganizationMembershipSummary,
} from "../lib/api/auth";

function roleLabel(key: string, fallback: (messageKey: MessageKey) => string): string {
  // Membership roles are rendered through the shared i18n table when present.
  return key ? fallback(`org.role.${key}` as MessageKey) : "";
}

function orgInitials(name: string | null | undefined): string {
  return (name || "?").trim().slice(0, 1).toUpperCase();
}

interface OrgSwitcherProps {
  organizationName: string;
  userRole: string;
}

/**
 * Multi-tenant selector. Switching mints a fresh tenant-scoped JWT, persists
 * it, and broadcasts the new org id over BroadcastChannel so every other open
 * tab reloads into the same context without logging out.
 */
export function OrgSwitcher({ organizationName, userRole }: OrgSwitcherProps) {
  const { label } = useLocale();
  const [open, setOpen] = useState(false);
  const [memberships, setMemberships] = useState<OrganizationMembershipSummary[]>([]);
  const [switchingId, setSwitchingId] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const channelRef = useRef<BroadcastChannel | null>(null);

  // Memberships are only shown inside the switcher menu; fetching them on
  // every shell mount wasted a request on the /files critical path.
  const membershipsLoadedRef = useRef(false);
  useEffect(() => {
    if (!open || membershipsLoadedRef.current) return;
    membershipsLoadedRef.current = true;
    const token = typeof window !== "undefined" ? localStorage.getItem("workdrive_access_token") : null;
    if (!token) return;
    listMemberships(token).then(setMemberships).catch(() => { membershipsLoadedRef.current = false; setMemberships([]); });
  }, [open]);

  useEffect(() => {
    if (typeof window === "undefined" || typeof BroadcastChannel === "undefined") return;
    const channel = new BroadcastChannel(ORG_SYNC_CHANNEL);
    channelRef.current = channel;
    channel.onmessage = (event: MessageEvent) => {
      const message = parseOrgSwitchMessage(event.data);
      // Another tab switched tenants: reload here so the JWT/org never diverge.
      if (message && !window.location.pathname.startsWith("/auth/")) window.location.reload();
    };
    return () => {
      channel.close();
      channelRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (containerRef.current?.contains(target)) return;
      if ((event.target as Element | null)?.closest?.(".zoho-org-menu")) return;
      setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  async function onSwitch(organizationId: string) {
    if (switchingId) return;
    const token = localStorage.getItem("workdrive_access_token");
    if (!token) return;
    setSwitchingId(organizationId);
    try {
      const result = await apiSwitchOrganization(token, organizationId);
      try {
        await apiLogout(token);
      } catch {
        // Best-effort revocation of the previous tenant session; the new one
        // below is already valid, so revocation failure must not block.
      }
      // Save the FULL session (access + refresh + cookies); saving only the
      // access token left the old org's refresh token in place.
      const { saveSession } = await import("../lib/api/auth");
      saveSession(result);
      channelRef.current?.postMessage({ type: "org-switched", organizationId });
      window.location.reload();
    } catch {
      setSwitchingId(null);
      setOpen(false);
    }
  }

  const roleText = roleLabel(userRole, label);

  return (
    <div className="zoho-org-switch" ref={containerRef}>
      <button
        type="button"
        className="zoho-team-switch"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={`${organizationName} — ${label("nav.switchOrg")}`}
      >
        <span className="zoho-team-avatar" aria-hidden="true">{orgInitials(organizationName)}</span>
        <span className="zoho-team-meta max-md:hidden">
          <strong>{organizationName || label("brand.workspace")}</strong>
          <small>{roleText || label("org.myWorkDrive")}</small>
        </span>
        <span className={`chevron max-md:hidden${open ? " open" : ""}`} aria-hidden="true">⌄</span>
      </button>
      {open ? <OrgMenu anchorRef={containerRef} memberships={memberships} switchingId={switchingId} onSwitch={onSwitch} onClose={() => setOpen(false)} /> : null}
    </div>
  );
}

interface OrgMenuProps {
  anchorRef: RefObject<HTMLDivElement | null>;
  memberships: OrganizationMembershipSummary[];
  switchingId: string | null;
  onSwitch: (organizationId: string) => Promise<void>;
  onClose: () => void;
}

function OrgMenu({ anchorRef, memberships, switchingId, onSwitch, onClose }: OrgMenuProps) {
  const { label } = useLocale();
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{ top: number; left: number; width: number } | null>(null);

  useLayoutEffect(() => {
    const place = () => {
      const anchor = anchorRef.current?.getBoundingClientRect();
      if (!anchor) return;
      const width = Math.min(260, Math.max(200, window.innerWidth - 16));
      const pad = 8;
      // Prefer aligning to the end edge of the trigger (keeps menu on-screen near header edge)
      let left = anchor.right - width;
      left = Math.min(Math.max(pad, left), window.innerWidth - width - pad);
      let top = anchor.bottom + 6;
      const estHeight = Math.min(360, 48 + memberships.length * 44 + 56);
      if (top + estHeight > window.innerHeight - pad) {
        top = Math.max(pad, anchor.top - estHeight - 6);
      }
      setPos({ top, left, width });
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [anchorRef, memberships.length]);

  if (!pos) return null;

  const menu = (
    <div
      ref={menuRef}
      className="zoho-profile-menu zoho-org-menu"
      role="menu"
      style={{
        position: "fixed",
        top: pos.top,
        left: pos.left,
        width: pos.width,
        right: "auto",
        insetInlineStart: "auto",
        insetInlineEnd: "auto",
        maxHeight: "min(70vh, 420px)",
        overflowY: "auto",
        zIndex: 200,
      }}
    >
      <div className="zoho-profile-rule" />
      {memberships.length === 0 ? (
        <div className="zoho-org-empty">{label("org.noOtherOrgs")}</div>
      ) : null}
      {memberships.map((membership) => (
        <button
          key={membership.id}
          type="button"
          role="menuitem"
          disabled={switchingId !== null}
          onClick={() => void onSwitch(membership.organizationId)}
        >
          <span className="zoho-team-avatar sm" aria-hidden="true">{orgInitials(membership.organization.name)}</span>
          <span className="zoho-org-item-text">
            <strong>{membership.organization.name}</strong>
            <small>{roleLabel(membership.role, label)}</small>
          </span>
          {switchingId === membership.organizationId ? <span className="zoho-spinner" aria-label="…" /> : null}
        </button>
      ))}
      <div className="zoho-profile-rule" />
      <button
        type="button"
        role="menuitem"
        onClick={() => {
          onClose();
          clearSession();
          void apiLogout(localStorage.getItem("workdrive_access_token") ?? "").catch(() => undefined).finally(() => {
            window.location.assign("/auth/login");
          });
        }}
      >
        {label("nav.signOut")}
      </button>
    </div>
  );
  if (typeof document === "undefined") return menu;
  return createPortal(menu, document.body);
}

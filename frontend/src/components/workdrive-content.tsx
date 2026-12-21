"use client";
import type { ReactNode } from "react";
import { useLocale } from "./locale-provider";
import { usePathname } from "next/navigation";
import { ZohoWorkdriveLayout } from "./layout/zoho-workdrive-layout";
import { lazyPanel } from "./lazy-panel";

// The preview host pulls in the full preview modal + all file viewers;
// it only matters after the user opens a preview.
const GlobalPreviewHost = lazyPanel(() => import("./global-preview-host").then((m) => ({ default: m.GlobalPreviewHost })));
export function WorkdriveContent({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const isAdminConsole = pathname === "/admin" || pathname.startsWith("/admin/");
  // Platform admin is a standalone shell, never inside the organization UI.
  const isPlatformAdmin = pathname === "/platform" || pathname.startsWith("/platform/");
  const isSupport = pathname === "/support" || pathname.startsWith("/support/");
  // Billing is the organization owner's standalone Grok surface.
  const isBilling = pathname === "/billing" || pathname.startsWith("/billing/");
  const isPublicPage =
    pathname === "/" ||
    ["/products", "/solutions", "/services", "/security", "/privacy", "/terms", "/pricing"].some(
      (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
    );
  if (isAdminConsole || isPlatformAdmin || isSupport || isBilling || isPublicPage) return <>{children}</>;
  return (
    <ZohoWorkdriveLayout>
      {children}
      <GlobalPreviewHost />
    </ZohoWorkdriveLayout>
  );
}
export function WorkdriveLocaleAnnouncer() {
  const { locale } = useLocale();
  return <span className="sr-only">{locale}</span>;
}

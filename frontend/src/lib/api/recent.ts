import { apiRequest } from "./client.ts";
import type { ResourceType } from "./types.ts";

export type RecentRecord = {
  id: string;
  resourceType: ResourceType;
  resourceId: string;
  name: string;
  action: string;
  accessedAt: string;
  mimeType?: string | null;
  size?: number | null;
  updatedAt?: string | null;
  location?: string | null;
  folderId?: string | null;
};

export function listRecent(): Promise<RecentRecord[]> {
  return apiRequest<RecentRecord[]>("/workspace/recent");
}

const UUID_LIKE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Human location label for a recent item. The API sometimes returns the
 * parent folder's UUID instead of its name; a raw UUID is never shown —
 * fall back to the root label until the backend resolves real names.
 */
export function recentLocationLabel(
  location: string | null | undefined,
  rootLabel: string,
): string {
  const trimmed = location?.trim();
  if (!trimmed) return rootLabel;
  const segments = trimmed.split("/").map((s) => s.trim()).filter(Boolean);
  const named = segments.filter((s) => !UUID_LIKE.test(s));
  if (named.length === 0) return rootLabel;
  return named.join(" / ");
}

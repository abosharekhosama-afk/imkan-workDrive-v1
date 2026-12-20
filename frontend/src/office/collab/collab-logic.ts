/**
 * Shared collaboration/integration logic for IMKAN Office (Writer/Sheet/Show):
 * presence cursors, @mentions, version compare summaries and automation
 * rules. Pure functions — unit-tested in collab.spec.ts, used by the shared
 * panels and the three editor pages.
 */

export type OfficeAppKind = 'writer' | 'sheet' | 'show';

/* ------------------------------ Presence ------------------------------ */

export const PRESENCE_COLORS = ['#2563eb', '#dc2626', '#059669', '#d97706', '#7c3aed', '#db2777', '#0891b2', '#65a30d'] as const;

export function presenceColor(userId: string): string {
  let hash = 0;
  for (const ch of String(userId || '')) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return PRESENCE_COLORS[hash % PRESENCE_COLORS.length];
}

export type PresenceCursor =
  | { app: 'writer'; blockId: string; offset?: number }
  | { app: 'sheet'; sheetId?: string; cell: string }
  | { app: 'show'; slideId?: string; elementId: string };

export type RemoteCursor = {
  userId: string;
  sessionId: string;
  name: string;
  color: string;
  cursor: PresenceCursor;
};

/** Validate a cursor payload arriving from presence/SSE (never trust shape). */
export function parsePresenceCursor(raw: unknown, app: OfficeAppKind): PresenceCursor | null {
  if (!raw || typeof raw !== 'object') return null;
  const c = raw as Record<string, unknown>;
  if (app === 'writer') {
    if (typeof c.blockId !== 'string' || !c.blockId) return null;
    const offset = Number(c.offset);
    return { app, blockId: c.blockId, offset: Number.isFinite(offset) && offset >= 0 ? Math.floor(offset) : undefined };
  }
  if (app === 'sheet') {
    if (typeof c.cell !== 'string' || !/^[A-Z]{1,4}\d{1,7}$/i.test(c.cell)) return null;
    return { app, sheetId: typeof c.sheetId === 'string' ? c.sheetId : undefined, cell: c.cell.toUpperCase() };
  }
  if (typeof c.elementId !== 'string' || !c.elementId) return null;
  return { app, slideId: typeof c.slideId === 'string' ? c.slideId : undefined, elementId: c.elementId };
}

type PresenceLike = {
  sessionId?: string;
  userId?: string;
  status?: string;
  cursor?: unknown;
  user?: { id?: string; name?: string | null; email?: string | null } | null;
};

/** Other editors' cursors for this app, coloured + named, self excluded. */
export function remoteCursors(presence: PresenceLike[], app: OfficeAppKind, selfSessionId?: string, selfUserId?: string): RemoteCursor[] {
  const out: RemoteCursor[] = [];
  const seen = new Set<string>();
  for (const item of Array.isArray(presence) ? presence : []) {
    if (!item || item.status === 'IDLE') continue;
    const sessionId = String(item.sessionId || '');
    const userId = String(item.userId || item.user?.id || '');
    if (!userId || (selfSessionId && sessionId === selfSessionId) || (selfUserId && userId === selfUserId && !sessionId)) continue;
    if (selfSessionId && sessionId === selfSessionId) continue;
    const cursor = parsePresenceCursor(item.cursor, app);
    if (!cursor) continue;
    const key = `${userId}:${JSON.stringify(cursor)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      userId,
      sessionId,
      name: item.user?.name || item.user?.email || 'Editor',
      color: presenceColor(userId),
      cursor,
    });
  }
  return out;
}

/* ------------------------------ Mentions ------------------------------ */

/** @tokens in comment text (name or email form), de-duplicated. */
export function extractMentions(text: string): string[] {
  const tokens = [...String(text || '').matchAll(/@([\w.+-]+(?:@[\w-]+\.[\w.]+)?)/g)].map((m) => m[1]);
  return [...new Set(tokens)].slice(0, 20);
}

/* --------------------------- Version compare --------------------------- */

export type VersionDiffLine = { label: string; before: number | string; after: number | string };
export type VersionDiffSummary = {
  identical: boolean;
  lines: VersionDiffLine[];
  added: string[];
  removed: string[];
  changed: string[];
};

function writerBlockText(block: any): string {
  if (block?.type === 'table') return (block.table?.rows || []).map((row: any[]) => row.map((c: any) => (c.runs || []).map((r: any) => r.text).join('')).join(' | ')).join('\n');
  return (block?.runs || []).map((r: any) => r.text).join('');
}

function diffById(before: Map<string, string>, after: Map<string, string>) {
  const added: string[] = [];
  const removed: string[] = [];
  const changed: string[] = [];
  for (const [id, text] of after) {
    if (!before.has(id)) added.push(text);
    else if (before.get(id) !== text) changed.push(text);
  }
  for (const [id, text] of before) if (!after.has(id)) removed.push(text);
  const clip = (list: string[]) => list.filter((t) => t.trim()).slice(0, 8).map((t) => t.replace(/\s+/g, ' ').trim().slice(0, 120));
  return { added: clip(added), removed: clip(removed), changed: clip(changed), counts: { added: added.length, removed: removed.length, changed: changed.length } };
}

/**
 * Diff summary of a saved version (before) vs the current document (after).
 * Works for all three native models; counts + sample texts, not a full
 * redline (Writer review compare covers snapshot redlines).
 */
export function summarizeVersionDiff(kind: OfficeAppKind, before: any, after: any): VersionDiffSummary {
  const lines: VersionDiffLine[] = [];
  let detail = { added: [] as string[], removed: [] as string[], changed: [] as string[], counts: { added: 0, removed: 0, changed: 0 } };
  if (kind === 'writer') {
    const b = new Map<string, string>((before?.blocks || []).map((x: any) => [String(x.id), writerBlockText(x)]));
    const a = new Map<string, string>((after?.blocks || []).map((x: any) => [String(x.id), writerBlockText(x)]));
    detail = diffById(b, a);
    const words = (doc: any) => (doc?.blocks || []).reduce((n: number, x: any) => n + writerBlockText(x).split(/\s+/).filter(Boolean).length, 0);
    lines.push(
      { label: 'blocks', before: b.size, after: a.size },
      { label: 'words', before: words(before), after: words(after) },
      { label: 'comments', before: before?.review?.comments?.length || 0, after: after?.review?.comments?.length || 0 },
    );
  } else if (kind === 'sheet') {
    const cellMap = (doc: any) => {
      const map = new Map<string, string>();
      for (const sheet of doc?.sheets || []) {
        for (const [ref, cell] of Object.entries<any>(sheet.cells || {})) {
          map.set(`${sheet.name}!${ref}`, cell?.formula ? `${cell.formula} = ${cell.value ?? ''}` : String(cell?.value ?? ''));
        }
      }
      return map;
    };
    const b = cellMap(before);
    const a = cellMap(after);
    detail = diffById(b, a);
    lines.push(
      { label: 'sheets', before: before?.sheets?.length || 0, after: after?.sheets?.length || 0 },
      { label: 'filledCells', before: b.size, after: a.size },
    );
  } else {
    const elMap = (doc: any) => {
      const map = new Map<string, string>();
      for (const slide of doc?.slides || []) {
        for (const el of slide.elements || []) map.set(String(el.id), el.text || el.name || el.type || '');
      }
      return map;
    };
    const b = elMap(before);
    const a = elMap(after);
    detail = diffById(b, a);
    lines.push(
      { label: 'slides', before: before?.slides?.length || 0, after: after?.slides?.length || 0 },
      { label: 'objects', before: b.size, after: a.size },
      { label: 'comments', before: before?.comments?.length || 0, after: after?.comments?.length || 0 },
    );
  }
  lines.push(
    { label: 'added', before: 0, after: detail.counts.added },
    { label: 'removed', before: detail.counts.removed, after: 0 },
    { label: 'changed', before: 0, after: detail.counts.changed },
  );
  const identical = detail.counts.added === 0 && detail.counts.removed === 0 && detail.counts.changed === 0;
  return { identical, lines, added: detail.added, removed: detail.removed, changed: detail.changed };
}

/* ----------------------------- Automation ----------------------------- */

export type AutomationTrigger = 'on-save' | 'on-comment' | 'on-approval' | 'scheduled';
export type AutomationAction = 'approval' | 'webhook' | 'file-comment';

export type AutomationRule = {
  id: string;
  name: string;
  trigger: AutomationTrigger;
  action: AutomationAction;
  workflowId?: string;
  workflowName?: string;
  url?: string;
  message?: string;
  enabled: boolean;
  /** Scheduled trigger only: minutes between runs (15..10080). */
  intervalMinutes?: number;
  createdAt: string;
  lastRunAt?: string;
  runCount: number;
};

export type AutomationLogEntry = {
  id: string;
  ruleId: string;
  ruleName: string;
  trigger: AutomationTrigger;
  action: AutomationAction;
  status: 'ok' | 'error';
  detail: string;
  at: string;
};

export type OfficeAutomation = {
  rules: AutomationRule[];
  log: AutomationLogEntry[];
  lastApprovalTaskId?: string;
};

export const emptyAutomation = (): OfficeAutomation => ({ rules: [], log: [] });

export function normalizeAutomationClient(value: unknown): OfficeAutomation {
  const v = value && typeof value === 'object' ? (value as any) : null;
  if (!v || !Array.isArray(v.rules)) return emptyAutomation();
  return {
    rules: v.rules.filter((r: any) => r && typeof r === 'object').slice(0, 50).map((r: any) => ({
      id: String(r.id || crypto.randomUUID()),
      name: String(r.name || 'Rule').slice(0, 120),
      trigger: ['on-save', 'on-comment', 'on-approval', 'scheduled'].includes(r.trigger) ? r.trigger : 'on-save',
      action: ['approval', 'webhook', 'file-comment'].includes(r.action) ? r.action : 'file-comment',
      workflowId: r.workflowId ? String(r.workflowId) : undefined,
      workflowName: r.workflowName ? String(r.workflowName) : undefined,
      url: typeof r.url === 'string' && /^https:\/\//i.test(r.url) ? r.url : undefined,
      message: r.message ? String(r.message).slice(0, 1000) : undefined,
      enabled: r.enabled !== false,
      intervalMinutes: clampIntervalMinutes(r.intervalMinutes),
      createdAt: String(r.createdAt || new Date().toISOString()),
      lastRunAt: r.lastRunAt ? String(r.lastRunAt) : undefined,
      runCount: Number(r.runCount) || 0,
    })),
    log: Array.isArray(v.log) ? v.log.slice(-100) : [],
    lastApprovalTaskId: v.lastApprovalTaskId ? String(v.lastApprovalTaskId) : undefined,
  };
}

/** Rules that should fire for a trigger (enabled only). */
export function rulesForTrigger(automation: OfficeAutomation, trigger: AutomationTrigger): AutomationRule[] {
  return automation.rules.filter((r) => r.enabled && r.trigger === trigger);
}

/** Validate a rule draft; returns an error key or null. */
export function validateRule(rule: Partial<AutomationRule>): 'name' | 'workflow' | 'url' | 'message' | null {
  if (!rule.name?.trim()) return 'name';
  if (rule.action === 'approval' && !rule.workflowId) return 'workflow';
  if (rule.action === 'webhook' && !/^https:\/\/[^\s]+$/i.test(rule.url || '')) return 'url';
  if (rule.action === 'file-comment' && !rule.message?.trim()) return 'message';
  return null;
}

/** Append execution results, bump run counters, cap the log. Pure. */
export function applyAutomationResults(
  automation: OfficeAutomation,
  results: Array<{ rule: AutomationRule; status: 'ok' | 'error'; detail: string; at: string }>,
): OfficeAutomation {
  if (!results.length) return automation;
  const byId = new Map(results.map((r) => [r.rule.id, r]));
  return {
    ...automation,
    rules: automation.rules.map((rule) => {
      const hit = byId.get(rule.id);
      return hit ? { ...rule, lastRunAt: hit.at, runCount: rule.runCount + 1 } : rule;
    }),
    log: [
      ...automation.log,
      ...results.map((r) => ({
        id: crypto.randomUUID(),
        ruleId: r.rule.id,
        ruleName: r.rule.name,
        trigger: r.rule.trigger,
        action: r.rule.action,
        status: r.status,
        detail: r.detail.slice(0, 500),
        at: r.at,
      })),
    ].slice(-100),
  };
}

/* --------------------- Scheduled rules (due-check) --------------------- */

/**
 * There is no server-side scheduler for document automation rules (they live
 * inside the document, and no cron/worker enumerates them — see
 * docs/office-realtime-automation.md). Scheduled rules therefore run by
 * due-check: when an editor opens the document and periodically while it
 * stays open, rules whose interval has elapsed fire once. A rule that was
 * due while nobody had the document open fires on next open, not at the
 * exact scheduled minute — the UI states this plainly.
 */
export const SCHEDULE_INTERVALS_MINUTES = [15, 60, 360, 1440, 10080] as const;

export function clampIntervalMinutes(value: unknown): number | undefined {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return undefined;
  return Math.max(15, Math.min(10080, Math.floor(n)));
}

/** When a scheduled rule next becomes due (epoch ms), or null if n/a. */
export function scheduledRuleDueAt(rule: AutomationRule): number | null {
  if (rule.trigger !== 'scheduled') return null;
  const interval = clampIntervalMinutes(rule.intervalMinutes) ?? 1440;
  const base = Date.parse(rule.lastRunAt || rule.createdAt || '');
  if (!Number.isFinite(base)) return 0;
  return base + interval * 60_000;
}

/** Enabled scheduled rules due at `now` (epoch ms). Pure. */
export function dueScheduledRules(automation: OfficeAutomation, now: number): AutomationRule[] {
  return automation.rules.filter((rule) => {
    if (!rule.enabled || rule.trigger !== 'scheduled') return false;
    const dueAt = scheduledRuleDueAt(rule);
    return dueAt !== null && dueAt <= now;
  });
}

/**
 * Realtime event de-duplication for reconnects: the same document-saved
 * event (operationId, or file+revision) must be applied once even if the
 * stream reconnects and replays, or Redis fan-out delivers a copy.
 */
export function createRealtimeDedupe(capacity = 256) {
  const seen = new Set<string>();
  const order: string[] = [];
  return {
    /** Returns true the first time an event identity is seen. */
    accept(event: { id?: string; operationId?: string; fileId?: string; type?: string; revision?: number }): boolean {
      const key = event.id
        ? `id:${event.id}`
        : event.operationId
          ? `op:${event.operationId}`
          : event.type === 'document-saved' && typeof event.revision === 'number'
            ? `rev:${event.fileId ?? ''}:${event.revision}`
            : null;
      if (!key) return true; // presence etc. carry no identity; always pass
      if (seen.has(key)) return false;
      seen.add(key);
      order.push(key);
      if (order.length > capacity) {
        const evicted = order.splice(0, order.length - capacity);
        for (const old of evicted) seen.delete(old);
      }
      return true;
    },
    get size() {
      return seen.size;
    },
  };
}

import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit, Optional, forwardRef } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import type { AccessTokenPayload } from '../auth/jwt.types';
import { assertSafeOutboundUrl } from '../common/ssrf';
import { PrismaService } from '../prisma/prisma.service';
import { WorkflowEngineService } from '../workflows/workflow-engine.service';

/**
 * Server-side scheduler for Office automation rules.
 *
 * Rules live inside the native document JSON (`content.automation.rules`,
 * sanitized by normalizeAutomation in office.service.ts: triggers
 * on-save/on-comment/on-approval/scheduled, actions
 * approval/webhook/file-comment, intervalMinutes 15..10080, lastRunAt,
 * runCount, plus a capped execution log). Until now `scheduled` rules only
 * fired by due-check while an editor was open; this service runs them with
 * no editor open.
 *
 * Design constraints, honestly:
 * - There is no rules index table, so each tick scans a bounded batch of
 *   office documents (rotating cursor over document id) and inspects the
 *   JSON. OFFICE_AUTOMATION_SCHEDULER_BATCH bounds the scan (default 100).
 * - Double-run protection is an optimistic claim: due rules are claimed by
 *   advancing lastRunAt/runCount in one updateMany guarded by the document
 *   revision read at scan time. If another instance (or an editor save)
 *   changed the revision first, the claim matches 0 rows and nothing runs.
 *   This is at-most-once: a crash after claiming but before executing loses
 *   that run rather than duplicating a webhook/comment/approval.
 * - Claiming and logging update the document content and bump its revision,
 *   so an open editor will see a revision conflict on its next save instead
 *   of silently overwriting the run state. No OfficeDocumentVersion or
 *   native file version is materialized for scheduler writes; the document
 *   JSON remains authoritative for open() and the next editor save
 *   materializes bytes as usual.
 * - Execution acts as the file owner (comment author / workflow starter).
 *   If the owner is no longer an active org member, approval actions fail
 *   and are logged as errors; webhook/comment actions still run.
 * - Disable with OFFICE_AUTOMATION_SCHEDULER=off. Interval:
 *   OFFICE_AUTOMATION_SCHEDULER_INTERVAL_MS (default 60000, min 15000).
 */

export type OfficeAutomationRule = {
  id: string;
  name?: string;
  trigger?: string;
  action?: string;
  workflowId?: string;
  workflowName?: string;
  url?: string;
  message?: string;
  enabled?: boolean;
  intervalMinutes?: number;
  createdAt?: string;
  lastRunAt?: string;
  runCount?: number;
  [key: string]: unknown;
};

export type OfficeAutomationLogEntry = {
  id: string;
  ruleId: string;
  ruleName: string;
  trigger: string;
  action: string;
  status: 'ok' | 'error';
  detail: string;
  at: string;
};

export type SchedulerTickSummary = {
  disabled?: boolean;
  skipped?: 'already-running';
  scanned: number;
  due: number;
  claimed: number;
  executed: number;
  failed: number;
  skippedClaim: number;
};

/** A scheduled rule is due when its interval has elapsed since lastRunAt (or creation). */
export function isScheduledRuleDue(rule: OfficeAutomationRule, now: Date): boolean {
  if (!rule || rule.trigger !== 'scheduled' || rule.enabled === false) return false;
  const interval = Number(rule.intervalMinutes);
  if (!Number.isFinite(interval) || interval <= 0) return false;
  const anchorRaw = typeof rule.lastRunAt === 'string' && rule.lastRunAt ? rule.lastRunAt : rule.createdAt;
  const anchor = anchorRaw ? Date.parse(anchorRaw) : NaN;
  if (!Number.isFinite(anchor)) return false;
  return now.getTime() - anchor >= Math.max(15, Math.min(10080, interval)) * 60_000;
}

export function dueScheduledRules(content: unknown, now: Date): OfficeAutomationRule[] {
  const automation = (content as { automation?: { rules?: unknown } } | null)?.automation;
  const rules = Array.isArray(automation?.rules) ? (automation.rules as OfficeAutomationRule[]) : [];
  return rules.filter((rule) => rule && typeof rule === 'object' && isScheduledRuleDue(rule, now));
}

function cloneContent(content: unknown): Record<string, any> {
  return JSON.parse(JSON.stringify(content ?? {})) as Record<string, any>;
}

@Injectable()
export class OfficeAutomationSchedulerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(OfficeAutomationSchedulerService.name);
  private timer: NodeJS.Timeout | null = null;
  private firstTimer: NodeJS.Timeout | null = null;
  private running = false;
  /** Rotating scan cursor so a large corpus is covered across ticks. */
  private cursor: string | null = null;

  constructor(
    private readonly prisma: PrismaService,
    @Optional() @Inject(forwardRef(() => WorkflowEngineService))
    private readonly workflowEngine?: WorkflowEngineService,
  ) {}

  private get disabled(): boolean {
    return ['off', 'false', '0', 'no', 'disabled'].includes(
      String(process.env.OFFICE_AUTOMATION_SCHEDULER ?? '').trim().toLowerCase(),
    );
  }

  onModuleInit() {
    if (this.disabled) {
      this.logger.log('Office automation scheduler disabled (OFFICE_AUTOMATION_SCHEDULER=off); scheduled rules only fire while an editor is open');
      return;
    }
    const parsed = Number(process.env.OFFICE_AUTOMATION_SCHEDULER_INTERVAL_MS);
    const intervalMs = Number.isFinite(parsed) && parsed > 0 ? Math.max(15_000, Math.floor(parsed)) : 60_000;
    this.logger.log(`Office automation scheduler starting (interval=${intervalMs}ms, batch=${this.batchSize()})`);
    this.firstTimer = setTimeout(() => void this.tick(), Math.min(5_000, intervalMs));
    if (typeof this.firstTimer.unref === 'function') this.firstTimer.unref();
    this.timer = setInterval(() => void this.tick(), intervalMs);
    if (typeof this.timer.unref === 'function') this.timer.unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
    if (this.firstTimer) clearTimeout(this.firstTimer);
    this.timer = null;
    this.firstTimer = null;
  }

  private batchSize(): number {
    const parsed = Number(process.env.OFFICE_AUTOMATION_SCHEDULER_BATCH);
    return Number.isFinite(parsed) && parsed > 0 ? Math.min(500, Math.floor(parsed)) : 100;
  }

  /** One due-check pass. Single-flight: overlapping ticks are skipped, never queued. */
  async tick(now: Date = new Date()): Promise<SchedulerTickSummary> {
    const summary: SchedulerTickSummary = { scanned: 0, due: 0, claimed: 0, executed: 0, failed: 0, skippedClaim: 0 };
    if (this.disabled) return { ...summary, disabled: true };
    if (this.running) return { ...summary, skipped: 'already-running' };
    this.running = true;
    try {
      const batch = this.batchSize();
      let documents = await this.scanBatch(batch);
      if (!documents.length && this.cursor) {
        this.cursor = null;
        documents = await this.scanBatch(batch);
      }
      summary.scanned = documents.length;
      this.cursor = documents.length >= batch ? documents[documents.length - 1]!.id : null;

      for (const document of documents) {
        const due = dueScheduledRules(document.content, now);
        if (!due.length) continue;
        summary.due += due.length;
        const result = await this.claimAndRun(document, due, now);
        summary.claimed += result.claimed;
        summary.executed += result.executed;
        summary.failed += result.failed;
        summary.skippedClaim += result.skippedClaim;
      }
      if (summary.due > 0) {
        this.logger.log(
          `automation tick: scanned=${summary.scanned} due=${summary.due} claimed=${summary.claimed} executed=${summary.executed} failed=${summary.failed} skippedClaim=${summary.skippedClaim}`,
        );
      }
      return summary;
    } catch (error) {
      this.logger.error(`automation tick failed: ${error instanceof Error ? error.message : String(error)}`);
      return summary;
    } finally {
      this.running = false;
    }
  }

  private scanBatch(batch: number) {
    return this.prisma.officeDocument.findMany({
      where: {
        ...(this.cursor ? { id: { gt: this.cursor } } : {}),
        file: { deletedAt: null, status: 'ACTIVE' },
      },
      orderBy: { id: 'asc' },
      take: batch,
      select: {
        id: true,
        orgId: true,
        fileId: true,
        type: true,
        content: true,
        revision: true,
        file: { select: { id: true, orgId: true, ownerId: true, name: true } },
      },
    });
  }

  private async claimAndRun(
    document: {
      id: string;
      orgId: string;
      fileId: string;
      type: string;
      content: unknown;
      revision: number;
      file: { id: string; orgId: string; ownerId: string; name: string };
    },
    due: OfficeAutomationRule[],
    now: Date,
  ): Promise<{ claimed: number; executed: number; failed: number; skippedClaim: number }> {
    const claimId = randomUUID();
    const nowIso = now.toISOString();
    const claimedContent = cloneContent(document.content);
    const rules = (claimedContent.automation?.rules ?? []) as OfficeAutomationRule[];
    const dueIds = new Set(due.map((rule) => rule.id));
    for (const rule of rules) {
      if (!dueIds.has(rule.id)) continue;
      rule.lastRunAt = nowIso;
      rule.runCount = Math.min(100000, (Number(rule.runCount) || 0) + 1);
      rule.schedulerClaimId = claimId;
      rule.schedulerClaimedAt = nowIso;
    }

    // Optimistic claim: only the writer that still sees the scanned revision runs the rules.
    const claim = await this.prisma.officeDocument.updateMany({
      where: { id: document.id, orgId: document.orgId, revision: document.revision },
      data: { content: claimedContent as Prisma.InputJsonValue, revision: { increment: 1 } },
    });
    if (!claim.count) {
      this.logger.warn(
        `automation claim skipped for file ${document.fileId}: document revision changed since scan (another instance or editor save won)`,
      );
      return { claimed: 0, executed: 0, failed: 0, skippedClaim: due.length };
    }

    const entries: OfficeAutomationLogEntry[] = [];
    let executed = 0;
    let failed = 0;
    let approvalTaskId: string | null = null;
    for (const rule of due) {
      const outcome = await this.executeRule(document, rule, now);
      if (outcome.status === 'ok') executed += 1;
      else failed += 1;
      if (outcome.approvalTaskId) approvalTaskId = outcome.approvalTaskId;
      entries.push({
        id: randomUUID(),
        ruleId: rule.id,
        ruleName: typeof rule.name === 'string' ? rule.name.slice(0, 120) : 'Rule',
        trigger: 'scheduled',
        action: typeof rule.action === 'string' ? rule.action : 'file-comment',
        status: outcome.status,
        detail: outcome.detail.slice(0, 500),
        at: nowIso,
      });
      await this.prisma.auditLog
        .create({
          data: {
            orgId: document.orgId,
            actorId: document.file.ownerId,
            action: 'OFFICE_AUTOMATION_SCHEDULED_RUN',
            resourceType: 'FILE',
            resourceId: document.fileId,
            metadata: {
              officeAutomation: true,
              ruleId: rule.id,
              ruleName: entries[entries.length - 1]!.ruleName,
              ruleAction: entries[entries.length - 1]!.action,
              status: outcome.status,
              scheduler: true,
            } as Prisma.InputJsonValue,
          },
        })
        .catch(() => undefined);
    }

    await this.recordRunLog(document.id, document.orgId, claimId, entries, approvalTaskId);
    return { claimed: due.length, executed, failed, skippedClaim: 0 };
  }

  /** Merge execution log entries into the latest content, clearing our claim markers. */
  private async recordRunLog(
    documentId: string,
    orgId: string,
    claimId: string,
    entries: OfficeAutomationLogEntry[],
    approvalTaskId: string | null,
  ): Promise<void> {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const current = await this.prisma.officeDocument.findUnique({
        where: { id: documentId },
        select: { content: true, revision: true, orgId: true },
      });
      if (!current || current.orgId !== orgId) return;
      const content = cloneContent(current.content);
      if (!content.automation || typeof content.automation !== 'object') content.automation = { rules: [], log: [] };
      const rules = Array.isArray(content.automation.rules) ? content.automation.rules : [];
      for (const rule of rules) {
        if (rule?.schedulerClaimId === claimId) {
          delete rule.schedulerClaimId;
          delete rule.schedulerClaimedAt;
        }
      }
      const log = Array.isArray(content.automation.log) ? content.automation.log : [];
      content.automation.log = [...log, ...entries].slice(-100);
      if (approvalTaskId) content.automation.lastApprovalTaskId = approvalTaskId.slice(0, 100);
      const updated = await this.prisma.officeDocument.updateMany({
        where: { id: documentId, orgId, revision: current.revision },
        data: { content: content as Prisma.InputJsonValue, revision: { increment: 1 } },
      });
      if (updated.count) return;
    }
    this.logger.warn(`automation run log for document ${documentId} could not be merged after retries; run state (lastRunAt/runCount) is already recorded`);
  }

  private async executeRule(
    document: { orgId: string; fileId: string; type: string; file: { ownerId: string; name: string } },
    rule: OfficeAutomationRule,
    now: Date,
  ): Promise<{ status: 'ok' | 'error'; detail: string; approvalTaskId?: string }> {
    const action = typeof rule.action === 'string' ? rule.action : 'file-comment';
    try {
      if (action === 'file-comment') {
        const body = (typeof rule.message === 'string' && rule.message.trim()
          ? rule.message.trim()
          : `Scheduled automation "${typeof rule.name === 'string' ? rule.name : 'Rule'}" ran.`
        ).slice(0, 1000);
        await this.prisma.comment.create({
          data: { orgId: document.orgId, fileId: document.fileId, userId: document.file.ownerId, body },
        });
        return { status: 'ok', detail: 'File comment posted by scheduler' };
      }

      if (action === 'webhook') {
        if (typeof rule.url !== 'string' || !rule.url) return { status: 'error', detail: 'Webhook rule has no URL' };
        // SSRF guard at delivery time (https only, no private targets, DNS checked).
        const url = await assertSafeOutboundUrl(rule.url);
        const response = await fetch(url, {
          method: 'POST',
          redirect: 'error',
          signal: AbortSignal.timeout(10_000),
          headers: { 'content-type': 'application/json', 'user-agent': 'IMKAN-Office-Automation/1.0' },
          body: JSON.stringify({
            event: 'office.automation.scheduled',
            rule: { id: rule.id, name: rule.name ?? null, trigger: 'scheduled', action },
            file: { id: document.fileId, name: document.file.name, type: document.type },
            orgId: document.orgId,
            message: typeof rule.message === 'string' ? rule.message.slice(0, 1000) : null,
            runAt: now.toISOString(),
          }),
        });
        await response.text().catch(() => undefined);
        if (!response.ok) return { status: 'error', detail: `Webhook responded ${response.status}` };
        return { status: 'ok', detail: `Webhook delivered (${response.status})` };
      }

      if (action === 'approval') {
        if (!this.workflowEngine) return { status: 'error', detail: 'Workflow engine is not available to the scheduler' };
        if (typeof rule.workflowId !== 'string' || !rule.workflowId) {
          return { status: 'error', detail: 'Approval rule has no workflow' };
        }
        const actor = await this.ownerActor(document.orgId, document.file.ownerId);
        if (!actor) return { status: 'error', detail: 'File owner is not an active organisation member' };
        const result: any = await this.workflowEngine.startManual(actor, rule.workflowId, {
          fileId: document.fileId,
          resourceId: document.fileId,
          resourceType: 'FILE',
          eventType: 'manual',
          userId: actor.sub,
          name: document.file.name,
          startInput: { comment: typeof rule.message === 'string' ? rule.message.slice(0, 1000) : '' },
        });
        const taskId = typeof result?.id === 'string' ? result.id : undefined;
        return { status: 'ok', detail: 'Approval workflow started by scheduler', approvalTaskId: taskId };
      }

      return { status: 'error', detail: `Unsupported automation action: ${action}` };
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      this.logger.warn(`scheduled automation rule ${rule.id} (${action}) failed for file ${document.fileId}: ${detail}`);
      return { status: 'error', detail: detail.slice(0, 500) };
    }
  }

  /** Build an access-token-shaped actor for the file owner, if still an active member. */
  private async ownerActor(orgId: string, ownerId: string): Promise<AccessTokenPayload | null> {
    const [membership, owner] = await Promise.all([
      this.prisma.organizationMembership.findFirst({
        where: { userId: ownerId, organizationId: orgId, status: 'ACTIVE' },
        select: { id: true, role: true, status: true, isTemplateAdmin: true },
      }),
      this.prisma.user.findUnique({ where: { id: ownerId }, select: { email: true } }),
    ]);
    if (!membership || !owner) return null;
    return {
      sub: ownerId,
      org_id: orgId,
      email: owner.email,
      role: membership.role,
      membershipId: membership.id,
      membershipStatus: membership.status,
      templateAdmin: membership.isTemplateAdmin,
    };
  }
}

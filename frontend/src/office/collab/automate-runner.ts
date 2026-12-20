'use client';
import { getOfficeApprovalStatus, requestOfficeApproval } from '@/lib/api/office';
import { addFileComment } from '@/lib/api/comments';
import {
  applyAutomationResults,
  dueScheduledRules,
  rulesForTrigger,
  type AutomationRule,
  type AutomationTrigger,
  type OfficeAutomation,
} from './collab-logic';

/**
 * Real automation execution for IMKAN Office rules.
 * Actions use existing WorkDrive systems only:
 * - approval: starts a manual FILE workflow via the office approval API
 * - webhook: POSTs JSON to the rule's https URL from the browser
 *   (CORS/network failures are logged honestly, never faked as success)
 * - file-comment: posts a real file comment (mentions in the message
 *   create WorkDrive notifications through the comments service)
 * Rules fire while an editor is open; the execution log is persisted in
 * the native document. There is no server-side scheduler for these rules:
 * scheduled rules run by due-check on open and while open (see
 * docs/office-realtime-automation.md).
 */

async function runRule(rule: AutomationRule, ctx: { fileId: string; title: string; trigger: AutomationTrigger }) {
  const at = new Date().toISOString();
  try {
    if (rule.action === 'approval') {
      if (!rule.workflowId) throw new Error('No workflow selected');
      await requestOfficeApproval(ctx.fileId, { workflowId: rule.workflowId, comment: rule.message || undefined });
      return { rule, status: 'ok' as const, detail: `Approval workflow started${rule.workflowName ? `: ${rule.workflowName}` : ''}`, at };
    }
    if (rule.action === 'webhook') {
      if (!rule.url || !/^https:\/\//i.test(rule.url)) throw new Error('Webhook URL must be https');
      const response = await fetch(rule.url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          event: `office.${ctx.trigger}`,
          fileId: ctx.fileId,
          title: ctx.title,
          rule: rule.name,
          message: rule.message || undefined,
          at,
        }),
      });
      if (!response.ok) throw new Error(`Webhook responded ${response.status}`);
      return { rule, status: 'ok' as const, detail: `Webhook POST ${response.status}`, at };
    }
    const message = (rule.message || '').trim();
    if (!message) throw new Error('Empty comment message');
    await addFileComment(ctx.fileId, message);
    return { rule, status: 'ok' as const, detail: 'File comment posted', at };
  } catch (error: any) {
    return { rule, status: 'error' as const, detail: String(error?.message || error || 'Failed').slice(0, 300), at };
  }
}

/**
 * Fire all enabled rules for a trigger. Returns the updated automation
 * (log + counters) or null when nothing fired. Caller persists it into
 * the document through its normal commit path.
 */
export async function fireAutomation(
  automation: OfficeAutomation,
  trigger: AutomationTrigger,
  ctx: { fileId: string; title: string },
): Promise<OfficeAutomation | null> {
  const rules = rulesForTrigger(automation, trigger);
  if (!rules.length) return null;
  const results = [];
  for (const rule of rules) results.push(await runRule(rule, { ...ctx, trigger }));
  return applyAutomationResults(automation, results);
}

/**
 * Approval trigger: poll the existing approval status; when a workflow
 * task for this file completes (new completed task id), fire on-approval
 * rules once. Returns updated automation or null.
 */
export async function checkApprovalTrigger(
  automation: OfficeAutomation,
  ctx: { fileId: string; title: string },
): Promise<OfficeAutomation | null> {
  if (!rulesForTrigger(automation, 'on-approval').length) return null;
  const status = await getOfficeApprovalStatus(ctx.fileId);
  const history: any[] = Array.isArray(status.history) ? status.history : [];
  const completed = history.find((t) => t && t.status && t.status !== 'PENDING');
  if (!completed?.id || completed.id === automation.lastApprovalTaskId) return null;
  const fired = await fireAutomation(automation, 'on-approval', ctx);
  return { ...(fired || automation), lastApprovalTaskId: String(completed.id) };
}

/**
 * Due-check for scheduled rules: fire every enabled scheduled rule whose
 * interval has elapsed. Editors call this on open and on their existing
 * 30s automation interval. Returns updated automation or null.
 */
export async function fireDueScheduledRules(
  automation: OfficeAutomation,
  ctx: { fileId: string; title: string },
  now = Date.now(),
): Promise<OfficeAutomation | null> {
  const due = dueScheduledRules(automation, now);
  if (!due.length) return null;
  const results = [];
  for (const rule of due) results.push(await runRule(rule, { ...ctx, trigger: 'scheduled' }));
  return applyAutomationResults(automation, results);
}

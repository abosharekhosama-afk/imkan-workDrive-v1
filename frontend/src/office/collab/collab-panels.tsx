'use client';
import { useEffect, useState } from 'react';
import {
  getOfficeApprovalStatus,
  getOfficeDocumentVersionContent,
  listOfficeDocumentVersions,
  requestOfficeApproval,
  restoreOfficeDocumentVersion,
  type OfficeDocumentVersion,
} from '@/lib/api/office';
import { listWorkflows, type Workflow } from '@/lib/api/workflows';
import {
  summarizeVersionDiff,
  validateRule,
  type AutomationAction,
  type AutomationRule,
  type AutomationTrigger,
  type OfficeAppKind,
  type OfficeAutomation,
  type RemoteCursor,
  type VersionDiffSummary,
} from './collab-logic';

/**
 * Shared collaboration panels for Writer/Sheet/Show: presence name tags,
 * version compare/restore, and the automation rule builder. Colours use
 * the shell --wz-* tokens so light/dark follow the app theme; layout is
 * min-width:0 throughout so phone inspectors never overflow horizontally.
 */

const t = (ar: boolean, en: string, arabic: string) => (ar ? arabic : en);

const panelStyle: React.CSSProperties = {
  display: 'flex', flexDirection: 'column', height: '100%', minWidth: 0, minHeight: 0,
  background: 'var(--wz-surface, #fff)', color: 'var(--wz-text, #212121)', fontSize: 13,
};
const headStyle: React.CSSProperties = {
  display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8,
  padding: '10px 14px', borderBottom: '1px solid var(--wz-line, #e3e6ea)',
};
const bodyStyle: React.CSSProperties = { flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden', padding: 14, display: 'flex', flexDirection: 'column', gap: 10 };
const inputStyle: React.CSSProperties = {
  width: '100%', minWidth: 0, height: 34, borderRadius: 4, padding: '0 8px',
  border: '1px solid var(--wz-line, #d4d7da)', background: 'var(--wz-surface, #fff)', color: 'inherit', fontSize: 13,
};
const btnStyle: React.CSSProperties = {
  border: '1px solid var(--wz-line, #d4d7da)', borderRadius: 4, padding: '5px 10px',
  background: 'var(--wz-surface, #fff)', color: 'inherit', fontSize: 12, cursor: 'pointer',
};
const primaryStyle: React.CSSProperties = { ...btnStyle, background: 'var(--wz-accent, #2c66dd)', borderColor: 'transparent', color: '#fff', fontWeight: 600 };
const cardStyle: React.CSSProperties = { border: '1px solid var(--wz-line, #e3e6ea)', borderRadius: 6, padding: 10, minWidth: 0 };
const mutedStyle: React.CSSProperties = { color: 'var(--wz-muted, #5f6b7a)', fontSize: 12, lineHeight: 1.55 };
const errorStyle: React.CSSProperties = { border: '1px solid #f3b8b8', background: '#fdf0f0', color: '#a11', borderRadius: 6, padding: 8, fontSize: 12 };
const okStyle: React.CSSProperties = { border: '1px solid #a7d8b8', background: '#eefaf2', color: '#146c2e', borderRadius: 6, padding: 8, fontSize: 12 };

function PanelHead({ ar, title, onClose }: { ar: boolean; title: string; onClose: () => void }) {
  return (
    <div style={headStyle}>
      <strong style={{ fontSize: 14 }}>{title}</strong>
      <button type="button" style={btnStyle} onClick={onClose}>{t(ar, 'Close', 'إغلاق')}</button>
    </div>
  );
}

/** Coloured name tag for a remote editor's cursor (character/cell/object). */
export function PresenceTag({ cursor, label }: { cursor: RemoteCursor; label?: string }) {
  return (
    <span
      data-presence-tag={cursor.userId}
      title={label || cursor.name}
      style={{
        display: 'inline-flex', alignItems: 'center', gap: 4, maxWidth: '100%',
        background: cursor.color, color: '#fff', borderRadius: 3, padding: '1px 6px',
        fontSize: 10, fontWeight: 700, lineHeight: 1.5, whiteSpace: 'nowrap',
        overflow: 'hidden', textOverflow: 'ellipsis', pointerEvents: 'none',
      }}
    >
      <span aria-hidden style={{ width: 2, alignSelf: 'stretch', background: 'rgba(255,255,255,.75)' }} />
      {cursor.name}
    </span>
  );
}

/* ------------------------------- Versions ------------------------------- */

const DIFF_LABELS: Record<string, { en: string; ar: string }> = {
  blocks: { en: 'Blocks', ar: 'الفقرات' },
  words: { en: 'Words', ar: 'الكلمات' },
  comments: { en: 'Comments', ar: 'التعليقات' },
  sheets: { en: 'Sheets', ar: 'الأوراق' },
  filledCells: { en: 'Filled cells', ar: 'الخلايا الممتلئة' },
  slides: { en: 'Slides', ar: 'الشرائح' },
  objects: { en: 'Objects', ar: 'العناصر' },
  added: { en: 'Added since', ar: 'أُضيف منذها' },
  removed: { en: 'Removed since', ar: 'حُذف منذها' },
  changed: { en: 'Changed since', ar: 'تغيّر منذها' },
};

export function OfficeVersionsPanel({
  ar, kind, fileId, revision, currentContent, onRestored, onClose,
}: {
  ar: boolean;
  kind: OfficeAppKind;
  fileId: string;
  revision: number;
  currentContent: unknown;
  onRestored: () => void;
  onClose: () => void;
}) {
  const [items, setItems] = useState<OfficeDocumentVersion[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [compareId, setCompareId] = useState<string | null>(null);
  const [diff, setDiff] = useState<VersionDiffSummary | null>(null);

  const load = async () => {
    setBusy(true); setError('');
    try { setItems(await listOfficeDocumentVersions(fileId)); }
    catch (e: any) { setError(e?.message || t(ar, 'Unable to load version history', 'تعذر تحميل سجل الإصدارات')); }
    finally { setBusy(false); }
  };
  useEffect(() => { void load(); }, [fileId, revision]);

  const compare = async (version: OfficeDocumentVersion) => {
    if (compareId === version.id) { setCompareId(null); setDiff(null); return; }
    setBusy(true); setError('');
    try {
      const full = await getOfficeDocumentVersionContent(fileId, version.id);
      setDiff(summarizeVersionDiff(kind, full.content, currentContent));
      setCompareId(version.id);
    } catch (e: any) { setError(e?.message || t(ar, 'Compare failed', 'فشلت المقارنة')); }
    finally { setBusy(false); }
  };

  const restore = async (version: OfficeDocumentVersion) => {
    setBusy(true); setError('');
    try {
      await restoreOfficeDocumentVersion(fileId, version.id, revision);
      setConfirmId(null);
      onRestored();
      await load();
    } catch (e: any) { setError(e?.message || t(ar, 'Restore failed', 'فشلت الاستعادة')); }
    finally { setBusy(false); }
  };

  return (
    <aside style={panelStyle} dir={ar ? 'rtl' : 'ltr'} aria-label={t(ar, 'History & versions', 'السجل والإصدارات')} data-office-versions-panel>
      <PanelHead ar={ar} title={t(ar, 'History & versions', 'السجل والإصدارات')} onClose={onClose} />
      <div style={bodyStyle}>
        <p style={mutedStyle}>
          {t(ar,
            'Every successful save creates a restorable snapshot. Compare shows what changed since a version; restoring first auto-backs-up the current content as a new version.',
            'كل حفظ ناجح ينتج لقطة قابلة للاستعادة. المقارنة تُظهر ما تغيّر منذ الإصدار؛ والاستعادة تحفظ نسخة احتياطية تلقائية من المحتوى الحالي أولاً.')}
        </p>
        {error ? <div style={errorStyle}>{error}</div> : null}
        {busy && items.length === 0 ? <p style={mutedStyle}>{t(ar, 'Loading…', 'جارٍ التحميل…')}</p> : null}
        {!busy && items.length === 0 && !error ? <p style={mutedStyle}>{t(ar, 'No saved versions yet.', 'لا توجد إصدارات محفوظة بعد.')}</p> : null}
        {items.map((v) => (
          <div key={v.id} style={cardStyle}>
            <div style={{ fontWeight: 600, overflowWrap: 'anywhere' }}>
              v{v.versionNumber} · {v.label || `${t(ar, 'Revision', 'مراجعة')} ${v.revision}`}
              {v.revision === revision ? ` · ${t(ar, 'Current', 'الحالي')}` : ''}
            </div>
            <div style={{ ...mutedStyle, overflowWrap: 'anywhere' }}>
              {v.createdBy?.name || v.createdBy?.email} · {new Date(v.createdAt).toLocaleString(ar ? 'ar' : 'en')}
            </div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
              <button type="button" style={btnStyle} disabled={busy} onClick={() => void compare(v)}>
                {compareId === v.id ? t(ar, 'Hide compare', 'إخفاء المقارنة') : t(ar, 'Compare vs current', 'مقارنة بالحالي')}
              </button>
              {confirmId === v.id ? (
                <>
                  <button type="button" style={primaryStyle} disabled={busy} onClick={() => void restore(v)}>
                    {t(ar, 'Confirm restore (auto-backup first)', 'تأكيد الاستعادة (نسخة احتياطية أولاً)')}
                  </button>
                  <button type="button" style={btnStyle} disabled={busy} onClick={() => setConfirmId(null)}>{t(ar, 'Cancel', 'إلغاء')}</button>
                </>
              ) : (
                <button type="button" style={btnStyle} disabled={busy || v.revision === revision} onClick={() => setConfirmId(v.id)}>
                  {v.revision === revision ? t(ar, 'Current', 'الحالي') : t(ar, 'Restore…', 'استعادة…')}
                </button>
              )}
            </div>
            {compareId === v.id && diff ? (
              <div style={{ marginTop: 10, borderTop: '1px solid var(--wz-line, #e3e6ea)', paddingTop: 8 }} data-version-diff>
                {diff.identical ? (
                  <p style={mutedStyle}>{t(ar, 'Identical to the current document.', 'مطابق للمستند الحالي.')}</p>
                ) : (
                  <>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                      <tbody>
                        {diff.lines.map((line) => (
                          <tr key={line.label}>
                            <td style={{ padding: '2px 4px', color: 'var(--wz-muted, #5f6b7a)' }}>{DIFF_LABELS[line.label] ? t(ar, DIFF_LABELS[line.label].en, DIFF_LABELS[line.label].ar) : line.label}</td>
                            <td style={{ padding: '2px 4px', textAlign: 'end' }} dir="ltr">{line.before} → {line.after}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {([['added', diff.added], ['removed', diff.removed], ['changed', diff.changed]] as const).map(([key, samples]) =>
                      samples.length ? (
                        <div key={key} style={{ marginTop: 6 }}>
                          <div style={{ fontSize: 11, fontWeight: 700 }}>{t(ar, DIFF_LABELS[key].en, DIFF_LABELS[key].ar)}</div>
                          {samples.map((sample, i) => (
                            <div key={i} style={{ ...mutedStyle, overflowWrap: 'anywhere' }}>• {sample}</div>
                          ))}
                        </div>
                      ) : null,
                    )}
                  </>
                )}
              </div>
            ) : null}
          </div>
        ))}
      </div>
    </aside>
  );
}

/* ------------------------------- Automate ------------------------------- */

const TRIGGER_LABELS: Record<AutomationTrigger, { en: string; ar: string }> = {
  'on-save': { en: 'On save', ar: 'عند الحفظ' },
  'on-comment': { en: 'On comment', ar: 'عند التعليق' },
  'on-approval': { en: 'On approval completes', ar: 'عند اكتمال الموافقة' },
  scheduled: { en: 'On a schedule (checked when opened)', ar: 'حسب جدول (يُفحص عند الفتح)' },
};
const INTERVAL_LABELS: Array<{ minutes: number; en: string; ar: string }> = [
  { minutes: 15, en: 'Every 15 minutes', ar: 'كل 15 دقيقة' },
  { minutes: 60, en: 'Every hour', ar: 'كل ساعة' },
  { minutes: 360, en: 'Every 6 hours', ar: 'كل 6 ساعات' },
  { minutes: 1440, en: 'Every day', ar: 'كل يوم' },
  { minutes: 10080, en: 'Every week', ar: 'كل أسبوع' },
];
const ACTION_LABELS: Record<AutomationAction, { en: string; ar: string }> = {
  approval: { en: 'Start approval workflow', ar: 'بدء سير عمل موافقة' },
  webhook: { en: 'Send webhook (https POST)', ar: 'إرسال Webhook (POST آمن)' },
  'file-comment': { en: 'Post file comment / mention', ar: 'نشر تعليق ملف / إشارة' },
};

export function OfficeAutomatePanel({
  ar, fileId, automation, onChange, onClose,
}: {
  ar: boolean;
  fileId: string;
  automation: OfficeAutomation;
  onChange: (next: OfficeAutomation) => void;
  onClose: () => void;
}) {
  const [workflows, setWorkflows] = useState<Workflow[]>([]);
  const [approvalTitle, setApprovalTitle] = useState('');
  const [name, setName] = useState('');
  const [trigger, setTrigger] = useState<AutomationTrigger>('on-save');
  const [intervalMinutes, setIntervalMinutes] = useState(1440);
  const [action, setAction] = useState<AutomationAction>('file-comment');
  const [workflowId, setWorkflowId] = useState('');
  const [url, setUrl] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let dead = false;
    Promise.all([listWorkflows('mine').catch(() => []), getOfficeApprovalStatus(fileId).catch(() => null)])
      .then(([all, approval]) => {
        if (dead) return;
        setWorkflows((all as Workflow[]).filter((w) => w.status === 'ACTIVE' && w.mode === 'MANUAL' && w.resourceType === 'FILE'));
        setApprovalTitle(approval?.current?.title || approval?.current?.workflow?.name || '');
      });
    return () => { dead = true; };
  }, [fileId]);

  const addRule = () => {
    const workflow = workflows.find((w) => w.id === workflowId);
    const draft: AutomationRule = {
      id: crypto.randomUUID(),
      name: name.trim(),
      trigger,
      action,
      workflowId: action === 'approval' ? workflowId : undefined,
      workflowName: action === 'approval' ? workflow?.name : undefined,
      url: action === 'webhook' ? url.trim() : undefined,
      message: message.trim() || undefined,
      enabled: true,
      intervalMinutes: trigger === 'scheduled' ? intervalMinutes : undefined,
      createdAt: new Date().toISOString(),
      runCount: 0,
    };
    const invalid = validateRule(draft);
    if (invalid) {
      setError(t(ar,
        invalid === 'name' ? 'Give the rule a name.' : invalid === 'workflow' ? 'Choose a workflow.' : invalid === 'url' ? 'Webhook URL must start with https://' : 'Write the comment message (use @name to mention).',
        invalid === 'name' ? 'سمِّ القاعدة.' : invalid === 'workflow' ? 'اختر سير عمل.' : invalid === 'url' ? 'يجب أن يبدأ رابط Webhook بـ https://' : 'اكتب نص التعليق (استخدم @الاسم للإشارة).'));
      return;
    }
    setError('');
    onChange({ ...automation, rules: [...automation.rules, draft] });
    setName(''); setUrl(''); setMessage('');
    setNotice(t(ar, 'Rule saved in this document.', 'حُفظت القاعدة في هذا المستند.'));
  };

  const sendApprovalNow = async () => {
    if (!workflowId) { setError(t(ar, 'Choose a workflow first.', 'اختر سير عمل أولاً.')); return; }
    setBusy(true); setError(''); setNotice('');
    try {
      await requestOfficeApproval(fileId, { workflowId, comment: message.trim() || undefined });
      setNotice(t(ar, 'Approval request sent.', 'تم إرسال طلب الموافقة.'));
    } catch (e: any) {
      setError(e?.message || t(ar, 'Failed to send approval request', 'فشل إرسال طلب الموافقة'));
    } finally { setBusy(false); }
  };

  return (
    <aside style={panelStyle} dir={ar ? 'rtl' : 'ltr'} aria-label={t(ar, 'Automate', 'الأتمتة')} data-office-automate-panel>
      <PanelHead ar={ar} title={t(ar, 'Automate & workflows', 'الأتمتة وسير العمل')} onClose={onClose} />
      <div style={bodyStyle}>
        <p style={mutedStyle}>
          {t(ar,
            'Rules are saved inside this document and run while an editor is open: on save, on comment, when an approval completes, or on a schedule. Scheduled rules are checked when the document is opened and while it stays open — there is no server scheduler, so a rule due while the document is closed runs on next open. Actions use the real Workflows engine, an https webhook, or a file comment (mentions notify). No macros are simulated.',
            'تُحفظ القواعد داخل هذا المستند وتعمل أثناء فتح المحرر: عند الحفظ أو التعليق أو اكتمال موافقة أو حسب جدول. القواعد المجدولة تُفحص عند فتح المستند وأثناء بقائه مفتوحًا — لا توجد جدولة على الخادم، فالقاعدة المستحقة أثناء إغلاق المستند تعمل عند الفتح التالي. الإجراءات تستخدم محرك Workflows الحقيقي أو Webhook آمن أو تعليق ملف (الإشارات تُشعر). لا توجد وحدات ماكرو وهمية.')}
        </p>
        {approvalTitle ? (
          <div style={cardStyle}>
            <span style={mutedStyle}>{t(ar, 'Current approval: ', 'الموافقة الحالية: ')}</span>
            <strong>{approvalTitle}</strong>
          </div>
        ) : null}
        {error ? <div style={errorStyle}>{error}</div> : null}
        {notice ? <div style={okStyle}>{notice}</div> : null}

        <div style={cardStyle}>
          <div style={{ fontWeight: 700, marginBottom: 8 }}>{t(ar, 'New rule', 'قاعدة جديدة')}</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <input style={inputStyle} value={name} onChange={(e) => setName(e.target.value)} placeholder={t(ar, 'Rule name', 'اسم القاعدة')} aria-label={t(ar, 'Rule name', 'اسم القاعدة')} />
            <label style={mutedStyle}>
              {t(ar, 'When', 'عند')}
              <select style={{ ...inputStyle, marginTop: 4 }} value={trigger} onChange={(e) => setTrigger(e.target.value as AutomationTrigger)}>
                {(Object.keys(TRIGGER_LABELS) as AutomationTrigger[]).map((key) => (
                  <option key={key} value={key}>{t(ar, TRIGGER_LABELS[key].en, TRIGGER_LABELS[key].ar)}</option>
                ))}
              </select>
            </label>
            {trigger === 'scheduled' ? (
              <label style={mutedStyle}>
                {t(ar, 'How often', 'كل كم')}
                <select style={{ ...inputStyle, marginTop: 4 }} value={intervalMinutes} onChange={(e) => setIntervalMinutes(Number(e.target.value))}>
                  {INTERVAL_LABELS.map((option) => (
                    <option key={option.minutes} value={option.minutes}>{t(ar, option.en, option.ar)}</option>
                  ))}
                </select>
              </label>
            ) : null}
            <label style={mutedStyle}>
              {t(ar, 'Then', 'نفّذ')}
              <select style={{ ...inputStyle, marginTop: 4 }} value={action} onChange={(e) => setAction(e.target.value as AutomationAction)}>
                {(Object.keys(ACTION_LABELS) as AutomationAction[]).map((key) => (
                  <option key={key} value={key}>{t(ar, ACTION_LABELS[key].en, ACTION_LABELS[key].ar)}</option>
                ))}
              </select>
            </label>
            {action === 'approval' ? (
              workflows.length ? (
                <select style={inputStyle} value={workflowId} onChange={(e) => setWorkflowId(e.target.value)} aria-label={t(ar, 'Workflow', 'سير العمل')}>
                  <option value="">{t(ar, 'Choose a manual workflow…', 'اختر سير عمل يدوي…')}</option>
                  {workflows.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
                </select>
              ) : (
                <p style={mutedStyle}>{t(ar, 'No active manual file workflows are available to your account.', 'لا توجد سير عمل يدوية نشطة للملفات متاحة لحسابك.')}</p>
              )
            ) : null}
            {action === 'webhook' ? (
              <input style={inputStyle} dir="ltr" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://example.com/hook" aria-label="Webhook URL" />
            ) : null}
            <input
              style={inputStyle}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder={action === 'file-comment'
                ? t(ar, 'Comment… Use @name to mention', 'تعليق… استخدم @الاسم للإشارة')
                : t(ar, 'Optional message', 'رسالة اختيارية')}
              aria-label={t(ar, 'Message', 'الرسالة')}
            />
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <button type="button" style={primaryStyle} onClick={addRule}>{t(ar, 'Add rule', 'إضافة قاعدة')}</button>
              {action === 'approval' && workflows.length ? (
                <button type="button" style={btnStyle} disabled={busy || !workflowId} onClick={() => void sendApprovalNow()}>
                  {t(ar, 'Send approval now', 'إرسال موافقة الآن')}
                </button>
              ) : null}
            </div>
          </div>
        </div>

        <div style={{ fontWeight: 700 }}>{t(ar, 'Rules', 'القواعد')} ({automation.rules.length})</div>
        {automation.rules.length === 0 ? (
          <p style={mutedStyle}>{t(ar, 'No automation rules yet.', 'لا قواعد أتمتة بعد.')}</p>
        ) : automation.rules.map((rule) => (
          <div key={rule.id} style={{ ...cardStyle, opacity: rule.enabled ? 1 : 0.6 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, minWidth: 0 }}>
              <strong style={{ overflowWrap: 'anywhere' }}>{rule.name}</strong>
              <span style={mutedStyle}>{rule.runCount}×</span>
            </div>
            <div style={{ ...mutedStyle, overflowWrap: 'anywhere' }}>
              {t(ar, TRIGGER_LABELS[rule.trigger].en, TRIGGER_LABELS[rule.trigger].ar)} → {t(ar, ACTION_LABELS[rule.action].en, ACTION_LABELS[rule.action].ar)}
              {rule.trigger === 'scheduled' && rule.intervalMinutes ? ` · ${t(ar, 'every', 'كل')} ${rule.intervalMinutes} ${t(ar, 'min', 'دقيقة')}` : ''}
              {rule.workflowName ? ` · ${rule.workflowName}` : ''}
              {rule.url ? ` · ${rule.url}` : ''}
              {rule.lastRunAt ? ` · ${t(ar, 'last', 'آخر تشغيل')} ${new Date(rule.lastRunAt).toLocaleString(ar ? 'ar' : 'en')}` : ''}
            </div>
            <div style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
              <button type="button" style={btnStyle} onClick={() => onChange({ ...automation, rules: automation.rules.map((r) => r.id === rule.id ? { ...r, enabled: !r.enabled } : r) })}>
                {rule.enabled ? t(ar, 'Disable', 'تعطيل') : t(ar, 'Enable', 'تفعيل')}
              </button>
              <button type="button" style={btnStyle} onClick={() => onChange({ ...automation, rules: automation.rules.filter((r) => r.id !== rule.id) })}>
                {t(ar, 'Delete', 'حذف')}
              </button>
            </div>
          </div>
        ))}

        <div style={{ fontWeight: 700 }}>{t(ar, 'Execution log', 'سجل التنفيذ')}</div>
        {automation.log.length === 0 ? (
          <p style={mutedStyle}>{t(ar, 'Nothing has run yet.', 'لم يُنفَّذ شيء بعد.')}</p>
        ) : [...automation.log].reverse().slice(0, 30).map((entry) => (
          <div key={entry.id} style={{ ...mutedStyle, overflowWrap: 'anywhere' }}>
            <span style={{ color: entry.status === 'ok' ? '#146c2e' : '#a11', fontWeight: 700 }}>{entry.status === 'ok' ? '✓' : '✗'}</span>{' '}
            {entry.ruleName} · {t(ar, TRIGGER_LABELS[entry.trigger].en, TRIGGER_LABELS[entry.trigger].ar)} · {entry.detail} · {new Date(entry.at).toLocaleString(ar ? 'ar' : 'en')}
          </div>
        ))}
      </div>
    </aside>
  );
}

'use client';

/**
 * Title-bar approval status chip + drawer for IMKAN Office:
 *  - Approval tab: submit to an existing WorkDrive workflow, see status,
 *    approve/reject with a comment when you are a participant.
 *  - Signatures tab (Writer/Show): internal e-signature — ordered signers,
 *    draw/type signature with consent, status tracking, audit trail with
 *    document hashes. Clearly labelled internal, not certified-CA.
 * Opened from the chip or via window event 'imkan-office-open-sign-approval'
 * (detail: { tab?: 'approval' | 'signatures' }) from editor menus.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  cancelOfficeSignature, createOfficeSignatureRequest, decideOfficeApproval,
  declineOfficeSignature, getOfficeApprovalStatus, listOfficeSignatures,
  remindOfficeSignature, requestOfficeApproval, signOfficeSignature,
  type OfficeApprovalStatus, type OfficeSignatureList, type OfficeSignatureRequest,
} from '@/lib/api/office';
import { listWorkflows, type Workflow } from '@/lib/api/workflows';

export const SIGN_APPROVAL_EVENT = 'imkan-office-open-sign-approval';
export function openSignApproval(tab: 'approval' | 'signatures' = 'approval') {
  window.dispatchEvent(new CustomEvent(SIGN_APPROVAL_EVENT, { detail: { tab } }));
}

const TYPED_STYLES = [
  { id: 'script', font: "'Segoe Script','Brush Script MT',cursive" },
  { id: 'hand', font: "'Comic Sans MS','Segoe Print',cursive" },
  { id: 'serif', font: "Georgia,'Times New Roman',serif" },
  { id: 'sans', font: "Arial,Helvetica,sans-serif" },
] as const;

const panelStyle: React.CSSProperties = {
  background: 'var(--wz-surface,#fff)', color: 'var(--wz-text,#212121)',
  borderInlineStart: '1px solid var(--wz-line,#e3e6ea)',
};
const inputStyle: React.CSSProperties = {
  width: '100%', boxSizing: 'border-box', border: '1px solid var(--wz-line,#d4d7da)',
  borderRadius: 6, padding: '7px 9px', fontSize: 13,
  background: 'var(--wz-surface,#fff)', color: 'var(--wz-text,#212121)',
};
const btnStyle: React.CSSProperties = {
  border: '1px solid var(--wz-line,#d4d7da)', borderRadius: 6, padding: '6px 12px',
  fontSize: 12.5, background: 'var(--wz-surface,#fff)', color: 'var(--wz-text,#212121)', cursor: 'pointer',
};
const primaryStyle: React.CSSProperties = { ...btnStyle, background: 'var(--wz-accent,#2c66dd)', borderColor: 'var(--wz-accent,#2c66dd)', color: '#fff', fontWeight: 600 };
const cardStyle: React.CSSProperties = { border: '1px solid var(--wz-line,#e3e6ea)', borderRadius: 8, padding: 12 };
const muted: React.CSSProperties = { color: 'var(--wz-muted,#5f6b7a)', fontSize: 12 };

function statusLabel(ar: boolean, status: string): string {
  const map: Record<string, [string, string]> = {
    PENDING: ['Pending', 'قيد الانتظار'], WAITING: ['Waiting turn', 'بانتظار الدور'],
    SIGNED: ['Signed', 'تم التوقيع'], DECLINED: ['Declined', 'مرفوض'],
    COMPLETED: ['Completed', 'اكتمل'], CANCELLED: ['Cancelled', 'ملغي'],
    EXPIRED: ['Expired', 'منتهي'], SKIPPED: ['Skipped', 'تم تخطيه'],
  };
  const entry = map[status];
  return entry ? (ar ? entry[1] : entry[0]) : status;
}
function statusColor(status: string): string {
  if (status === 'SIGNED' || status === 'COMPLETED') return '#137333';
  if (status === 'DECLINED' || status === 'EXPIRED' || status === 'CANCELLED') return '#b3261e';
  if (status === 'PENDING') return '#b06000';
  return 'var(--wz-muted,#5f6b7a)';
}

function SignaturePad({ ar, onChange }: { ar: boolean; onChange: (dataUrl: string | null) => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const strokesRef = useRef<Array<Array<{ x: number; y: number }>>>([]);
  const drawingRef = useRef(false);
  const redraw = useCallback(() => {
    const canvas = canvasRef.current; if (!canvas) return;
    const ctx = canvas.getContext('2d'); if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = '#111827'; ctx.lineWidth = 2.4; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (const stroke of strokesRef.current) {
      ctx.beginPath();
      stroke.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.stroke();
    }
    onChange(strokesRef.current.some((s) => s.length > 1) ? canvas.toDataURL('image/png') : null);
  }, [onChange]);
  const point = (e: React.PointerEvent) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return { x: (e.clientX - rect.left) * (canvas.width / rect.width), y: (e.clientY - rect.top) * (canvas.height / rect.height) };
  };
  return (
    <div>
      <canvas
        ref={canvasRef} width={560} height={180}
        aria-label={ar ? 'لوحة رسم التوقيع' : 'Signature drawing pad'}
        style={{ width: '100%', height: 140, border: '1px dashed var(--wz-line,#c3c9d1)', borderRadius: 8, background: '#fff', touchAction: 'none', cursor: 'crosshair', boxSizing: 'border-box' }}
        onPointerDown={(e) => { drawingRef.current = true; (e.target as HTMLElement).setPointerCapture(e.pointerId); strokesRef.current.push([point(e)]); }}
        onPointerMove={(e) => { if (!drawingRef.current) return; strokesRef.current[strokesRef.current.length - 1].push(point(e)); redraw(); }}
        onPointerUp={() => { drawingRef.current = false; redraw(); }}
      />
      <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
        <button type="button" style={btnStyle} onClick={() => { strokesRef.current.pop(); redraw(); }}>{ar ? 'تراجع عن خط' : 'Undo stroke'}</button>
        <button type="button" style={btnStyle} onClick={() => { strokesRef.current = []; redraw(); }}>{ar ? 'مسح' : 'Clear'}</button>
      </div>
    </div>
  );
}

export function OfficeSignApprovalBar({ fileId, ar, app, onDocumentChanged }: {
  fileId: string; ar: boolean; app: 'writer' | 'sheet' | 'show'; onDocumentChanged?: () => void;
}) {
  const t = (en: string, arText: string) => (ar ? arText : en);
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<'approval' | 'signatures'>('approval');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [approval, setApproval] = useState<OfficeApprovalStatus | null>(null);
  const [workflows, setWorkflows] = useState<Workflow[]>([]);
  const [workflowId, setWorkflowId] = useState('');
  const [comment, setComment] = useState('');
  const [signatures, setSignatures] = useState<OfficeSignatureList | null>(null);
  // create-request form
  const [memberQuery, setMemberQuery] = useState('');
  const [signerIds, setSignerIds] = useState<string[]>([]);
  const [sigTitle, setSigTitle] = useState('');
  const [sigMessage, setSigMessage] = useState('');
  const [placement, setPlacement] = useState('');
  // sign form
  const [method, setMethod] = useState<'DRAWN' | 'TYPED'>('DRAWN');
  const [drawn, setDrawn] = useState<string | null>(null);
  const [typedName, setTypedName] = useState('');
  const [typedStyle, setTypedStyle] = useState<string>('script');
  const [consent, setConsent] = useState(false);
  const [declineReason, setDeclineReason] = useState('');

  const load = useCallback(async () => {
    setBusy(true); setError('');
    try {
      const [status, all, sigs] = await Promise.all([
        getOfficeApprovalStatus(fileId).catch(() => null),
        listWorkflows('mine').catch(() => [] as Workflow[]),
        app === 'sheet' ? Promise.resolve(null) : listOfficeSignatures(fileId).catch(() => null),
      ]);
      setApproval(status);
      setWorkflows(all.filter((w) => w.status === 'ACTIVE' && w.mode === 'MANUAL' && w.resourceType === 'FILE'));
      setSignatures(sigs);
    } finally { setBusy(false); }
  }, [fileId, app]);

  // Title-bar status chip: load once so pending state is visible.
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent).detail as { tab?: 'approval' | 'signatures' } | undefined;
      setTab(app === 'sheet' ? 'approval' : detail?.tab ?? 'approval');
      setOpen(true);
      void load();
    };
    window.addEventListener(SIGN_APPROVAL_EVENT, handler);
    return () => window.removeEventListener(SIGN_APPROVAL_EVENT, handler);
  }, [load, app]);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setError(''); setNotice('');
    try { await fn(); await load(); }
    catch (e: any) { setError(e?.message || t('Something went wrong', 'حدث خطأ')); }
    finally { setBusy(false); }
  };

  const pendingApproval = approval?.current;
  const activeRequest: OfficeSignatureRequest | undefined = signatures?.requests.find((r) => r.status === 'PENDING');
  const latestRequest = signatures?.requests[0];
  const chipLabel = pendingApproval
    ? `${t('Approval pending', 'موافقة معلقة')}${pendingApproval.canAct ? ` · ${t('your decision', 'قرارك مطلوب')}` : ''}`
    : activeRequest
      ? `${t('Signature', 'التوقيع')}: ${activeRequest.signers.filter((s) => s.status === 'SIGNED').length}/${activeRequest.signers.length}`
      : t('Approval & signatures', 'الموافقة والتوقيعات');

  const members = signatures?.members ?? [];
  const memberById = new Map(members.map((m) => [m.id, m]));
  const filteredMembers = members.filter((m) =>
    !signerIds.includes(m.id) &&
    (!memberQuery || `${m.name ?? ''} ${m.email}`.toLowerCase().includes(memberQuery.toLowerCase())),
  ).slice(0, 8);

  const renderRequest = (request: OfficeSignatureRequest) => {
    const mine = request.mySigner;
    const myTurn = request.status === 'PENDING' && mine?.status === 'PENDING';
    return (
      <div key={request.id} style={{ ...cardStyle, marginBottom: 12 }} data-signature-request={request.id}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
          <strong style={{ fontSize: 13.5 }}>{request.title}</strong>
          <span style={{ color: statusColor(request.status), fontWeight: 600, fontSize: 12 }}>{statusLabel(ar, request.status)}</span>
        </div>
        <div style={{ ...muted, marginTop: 4 }}>
          {t('Requested by', 'طلبها')} {request.requestedBy.name || request.requestedBy.email} · {new Date(request.createdAt).toLocaleString(ar ? 'ar' : 'en')}
          {request.placementLabel ? ` · ${request.placementLabel}` : ''}
        </div>
        {request.message ? <p style={{ fontSize: 12.5, margin: '8px 0 0' }}>{request.message}</p> : null}
        <ol style={{ margin: '10px 0 0', paddingInlineStart: 20 }}>
          {request.signers.map((signer) => (
            <li key={signer.id} style={{ fontSize: 12.5, marginBottom: 6 }}>
              <span style={{ fontWeight: 600 }}>{signer.user.name || signer.user.email}</span>{' '}
              <span style={{ color: statusColor(signer.status), fontWeight: 600 }}>{statusLabel(ar, signer.status)}</span>
              {signer.signedAt ? <span style={muted}> · {new Date(signer.signedAt).toLocaleString(ar ? 'ar' : 'en')} · {signer.method === 'DRAWN' ? t('drawn', 'مرسوم') : t('typed', 'مكتوب')}</span> : null}
              {signer.declineReason ? <div style={muted}>{signer.declineReason}</div> : null}
              {signer.status === 'SIGNED' && signer.signatureImage ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={signer.signatureImage} alt={t('Signature', 'التوقيع')} style={{ display: 'block', maxWidth: 220, maxHeight: 64, marginTop: 4, background: '#fff', borderRadius: 4 }} />
              ) : null}
              {signer.status === 'SIGNED' && signer.typedName ? (
                <div style={{ fontFamily: TYPED_STYLES.find((s) => s.id === signer.typedStyle)?.font, fontSize: 24, marginTop: 2 }}>{signer.typedName}</div>
              ) : null}
            </li>
          ))}
        </ol>
        {request.signedCopyFileId ? (
          <div style={{ ...muted, marginTop: 6 }}>{t('Signed copy saved in WorkDrive.', 'حُفظت نسخة موقعة في WorkDrive.')}</div>
        ) : null}
        {myTurn ? (
          <div style={{ marginTop: 12, borderTop: '1px solid var(--wz-line,#e3e6ea)', paddingTop: 12 }}>
            <div style={{ display: 'flex', gap: 8, marginBottom: 10 }} role="tablist" aria-label={t('Signature method', 'طريقة التوقيع')}>
              <button type="button" style={method === 'DRAWN' ? primaryStyle : btnStyle} onClick={() => setMethod('DRAWN')}>{t('Draw', 'رسم')}</button>
              <button type="button" style={method === 'TYPED' ? primaryStyle : btnStyle} onClick={() => setMethod('TYPED')}>{t('Type', 'كتابة')}</button>
            </div>
            {method === 'DRAWN' ? <SignaturePad ar={ar} onChange={setDrawn} /> : (
              <div>
                <input style={inputStyle} value={typedName} onChange={(e) => setTypedName(e.target.value)}
                  placeholder={t('Type your full name', 'اكتب اسمك الكامل')} aria-label={t('Typed signature name', 'اسم التوقيع المكتوب')} />
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
                  {TYPED_STYLES.map((style) => (
                    <button key={style.id} type="button" onClick={() => setTypedStyle(style.id)}
                      style={{ ...btnStyle, fontFamily: style.font, fontSize: 18, outline: typedStyle === style.id ? '2px solid var(--wz-accent,#2c66dd)' : undefined }}>
                      {typedName || t('Your name', 'اسمك')}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 12.5, marginTop: 12 }}>
              <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} style={{ marginTop: 2 }} />
              <span>{t('I agree to sign this document electronically (internal e-signature, not a certified-CA signature).', 'أوافق على توقيع هذا المستند إلكترونيًا (توقيع إلكتروني داخلي، وليس توقيعًا معتمدًا من جهة تصديق).')}</span>
            </label>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
              <button type="button" style={primaryStyle} disabled={busy || !consent || (method === 'DRAWN' ? !drawn : typedName.trim().length < 2)}
                onClick={() => void run(async () => {
                  await signOfficeSignature(fileId, request.id, method === 'DRAWN'
                    ? { consent: true, method: 'DRAWN', imageDataUrl: drawn! }
                    : { consent: true, method: 'TYPED', typedName: typedName.trim(), typedStyle });
                  setConsent(false); setDrawn(null);
                  setNotice(t('Signed. A new version was saved.', 'تم التوقيع وحُفظ إصدار جديد.'));
                  onDocumentChanged?.();
                })}>
                {t('Sign document', 'توقيع المستند')}
              </button>
            </div>
            <div style={{ marginTop: 14 }}>
              <input style={inputStyle} value={declineReason} onChange={(e) => setDeclineReason(e.target.value)}
                placeholder={t('Reason for declining (optional)', 'سبب الرفض (اختياري)')} aria-label={t('Decline reason', 'سبب الرفض')} />
              <button type="button" style={{ ...btnStyle, marginTop: 8, color: '#b3261e' }} disabled={busy}
                onClick={() => void run(async () => {
                  await declineOfficeSignature(fileId, request.id, declineReason.trim() || undefined);
                  setNotice(t('You declined to sign. The requester was notified.', 'رفضت التوقيع وتم إشعار الطالب.'));
                  onDocumentChanged?.();
                })}>
                {t('Decline to sign', 'رفض التوقيع')}
              </button>
            </div>
          </div>
        ) : null}
        {request.isRequester && request.status === 'PENDING' ? (
          <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
            <button type="button" style={btnStyle} disabled={busy} onClick={() => void run(async () => {
              await remindOfficeSignature(fileId, request.id);
              setNotice(t('Reminder sent to the current signer.', 'أُرسل تذكير للموقّع الحالي.'));
            })}>{t('Remind signer', 'تذكير الموقّع')}</button>
            <button type="button" style={{ ...btnStyle, color: '#b3261e' }} disabled={busy} onClick={() => void run(async () => {
              await cancelOfficeSignature(fileId, request.id);
              setNotice(t('Signature request cancelled.', 'أُلغي طلب التوقيع.'));
            })}>{t('Cancel request', 'إلغاء الطلب')}</button>
          </div>
        ) : null}
        <details style={{ marginTop: 12 }}>
          <summary style={{ fontSize: 12.5, fontWeight: 600, cursor: 'pointer' }}>{t('Audit trail', 'سجل التدقيق')}</summary>
          <div style={{ ...muted, marginTop: 6, wordBreak: 'break-all' }}>
            {t('Document SHA-256 at request:', 'بصمة SHA-256 للمستند عند الطلب:')} <span dir="ltr">{request.documentHash}</span>
          </div>
          <ul style={{ margin: '8px 0 0', paddingInlineStart: 18 }}>
            {request.events.map((event) => (
              <li key={event.id} style={{ fontSize: 12, marginBottom: 4 }}>
                <strong>{event.action}</strong> · {event.actor?.name || event.actor?.email || t('System', 'النظام')} · {new Date(event.createdAt).toLocaleString(ar ? 'ar' : 'en')}
                {event.metadata?.documentHashAfter ? <div style={{ ...muted, wordBreak: 'break-all' }} dir="ltr">SHA-256: {String(event.metadata.documentHashAfter)}</div> : null}
                {event.metadata?.reason ? <div style={muted}>{String(event.metadata.reason)}</div> : null}
              </li>
            ))}
          </ul>
        </details>
      </div>
    );
  };

  return (
    <>
      <button type="button" onClick={() => { setOpen(true); void load(); }}
        title={t('Approval and signatures', 'الموافقة والتوقيعات')}
        style={{
          border: '1px solid rgba(255,255,255,.55)', background: pendingApproval?.canAct || activeRequest?.mySigner?.status === 'PENDING' ? '#fff' : 'transparent',
          color: pendingApproval?.canAct || activeRequest?.mySigner?.status === 'PENDING' ? 'var(--wz-accent-dark,#1d4fae)' : '#fff',
          borderRadius: 999, padding: '3px 10px', fontSize: 11.5, fontWeight: 600, cursor: 'pointer',
          maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
        }}>
        {chipLabel}
      </button>
      {open ? (
        <div dir={ar ? 'rtl' : 'ltr'} role="dialog" aria-modal="true" aria-label={t('Approval and signatures', 'الموافقة والتوقيعات')}
          style={{ position: 'fixed', inset: 0, zIndex: 150, background: 'rgba(15,23,42,.35)', display: 'flex', justifyContent: 'flex-end' }}
          onMouseDown={(e) => { if (e.target === e.currentTarget) setOpen(false); }}>
          <aside style={{ ...panelStyle, width: 'min(480px,100vw)', height: '100%', overflowY: 'auto', padding: 16, boxSizing: 'border-box', boxShadow: 'var(--wz-menu-shadow,0 8px 24px rgba(15,23,42,.2))' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <strong style={{ fontSize: 15 }}>{t('Approval & signatures', 'الموافقة والتوقيعات')}</strong>
              <button type="button" style={btnStyle} onClick={() => setOpen(false)} aria-label={t('Close', 'إغلاق')}>×</button>
            </div>
            <div style={{ display: 'flex', gap: 8, margin: '12px 0' }} role="tablist">
              <button type="button" style={tab === 'approval' ? primaryStyle : btnStyle} onClick={() => setTab('approval')}>{t('Approval', 'الموافقة')}</button>
              {app !== 'sheet' ? (
                <button type="button" style={tab === 'signatures' ? primaryStyle : btnStyle} onClick={() => setTab('signatures')}>{t('Signatures', 'التوقيعات')}</button>
              ) : null}
            </div>
            {error ? <div role="alert" style={{ background: '#fce8e6', color: '#7a1a14', borderRadius: 8, padding: '8px 10px', fontSize: 12.5, marginBottom: 10 }}>{error}</div> : null}
            {notice ? <div role="status" style={{ background: '#e6f4ea', color: '#137333', borderRadius: 8, padding: '8px 10px', fontSize: 12.5, marginBottom: 10 }}>{notice}</div> : null}
            {busy && !approval && !signatures ? <p style={muted}>{t('Loading…', 'جارٍ التحميل…')}</p> : null}

            {tab === 'approval' ? (
              <div>
                <div style={cardStyle}>
                  <div style={muted}>{t('Current approval', 'الموافقة الحالية')}</div>
                  {pendingApproval ? (
                    <>
                      <div style={{ fontWeight: 600, marginTop: 4 }}>{pendingApproval.title}</div>
                      <div style={muted}>{pendingApproval.workflow?.name} · {pendingApproval.state?.name} · {pendingApproval.approvalPolicy}</div>
                      <div style={{ marginTop: 8, fontSize: 12.5 }}>
                        {(pendingApproval.participants ?? []).map((p: any) => (
                          <span key={p.id} style={{ display: 'inline-block', marginInlineEnd: 6, marginBottom: 4, padding: '2px 8px', borderRadius: 999, background: p.status === 'COMPLETED' ? '#e6f4ea' : '#fef7e0', color: p.status === 'COMPLETED' ? '#137333' : '#b06000', fontSize: 11.5 }}>
                            {p.user?.name || p.user?.email || p.userId} · {p.status === 'COMPLETED' ? t('done', 'تم') : t('pending', 'معلق')}
                          </span>
                        ))}
                      </div>
                      {pendingApproval.canAct ? (
                        <div style={{ marginTop: 12 }}>
                          <textarea style={{ ...inputStyle, resize: 'vertical' }} rows={2} value={comment} onChange={(e) => setComment(e.target.value)}
                            placeholder={t('Comment (optional)', 'تعليق (اختياري)')} aria-label={t('Decision comment', 'تعليق القرار')} />
                          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
                            {(pendingApproval.transitions ?? []).map((tr: any) => (
                              <button key={tr.id} type="button" style={primaryStyle} disabled={busy}
                                onClick={() => void run(async () => {
                                  await decideOfficeApproval(fileId, { taskId: pendingApproval.id, transitionId: tr.id, comment: comment.trim() || undefined });
                                  setComment('');
                                  setNotice(t('Decision recorded.', 'سُجّل القرار.'));
                                })}>
                                {tr.name}
                              </button>
                            ))}
                          </div>
                        </div>
                      ) : <p style={{ ...muted, marginTop: 8 }}>{t('Waiting for the participants to decide.', 'بانتظار قرار المشاركين.')}</p>}
                    </>
                  ) : <div style={{ marginTop: 4 }}>{t('No pending approval for this document.', 'لا توجد موافقة معلقة لهذا المستند.')}</div>}
                </div>
                <div style={{ ...cardStyle, marginTop: 12 }}>
                  <strong style={{ fontSize: 13 }}>{t('Submit for approval', 'إرسال للموافقة')}</strong>
                  <p style={muted}>{t('Uses an existing WorkDrive manual workflow for files.', 'يستخدم سير عمل يدويًا موجودًا في WorkDrive للملفات.')}</p>
                  <select style={inputStyle} value={workflowId} onChange={(e) => setWorkflowId(e.target.value)} aria-label={t('Approval workflow', 'سير عمل الموافقة')}>
                    <option value="">{t('Choose a manual workflow…', 'اختر سير عمل يدويًا…')}</option>
                    {workflows.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
                  </select>
                  {workflows.length === 0 ? <p style={muted}>{t('No active manual file workflows. Create one in WorkDrive → Workflows first.', 'لا توجد سير عمل يدوية نشطة للملفات. أنشئ واحدًا في WorkDrive ← سير العمل أولًا.')}</p> : null}
                  <textarea style={{ ...inputStyle, resize: 'vertical', marginTop: 8 }} rows={2} value={comment} onChange={(e) => setComment(e.target.value)}
                    placeholder={t('Comment (optional)', 'تعليق (اختياري)')} aria-label={t('Approval comment', 'تعليق الموافقة')} />
                  <button type="button" style={{ ...primaryStyle, marginTop: 8 }} disabled={busy || !workflowId}
                    onClick={() => void run(async () => {
                      await requestOfficeApproval(fileId, { workflowId, comment: comment.trim() || undefined });
                      setComment('');
                      setNotice(t('Approval request sent.', 'أُرسل طلب الموافقة.'));
                    })}>
                    {t('Send approval request', 'إرسال طلب الموافقة')}
                  </button>
                </div>
                {(approval?.history?.length ?? 0) > 0 ? (
                  <div style={{ marginTop: 14 }}>
                    <strong style={{ fontSize: 13 }}>{t('History', 'السجل')}</strong>
                    {(approval?.history ?? []).map((task: any) => (
                      <div key={task.id} style={{ fontSize: 12.5, padding: '7px 0', borderBottom: '1px solid var(--wz-line,#e3e6ea)' }}>
                        <div style={{ fontWeight: 600 }}>{task.title}</div>
                        <div style={muted}>{task.workflow?.name} · {task.status} · {new Date(task.createdAt).toLocaleString(ar ? 'ar' : 'en')}</div>
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : (
              <div>
                <div style={{ background: '#fef7e0', color: '#7a4a00', borderRadius: 8, padding: '8px 10px', fontSize: 12.5, marginBottom: 12 }}>
                  {t('Internal e-signature: drawn/typed mark + consent + audit trail with document hash. Not a certified-CA or qualified signature.',
                     'توقيع إلكتروني داخلي: علامة مرسومة/مكتوبة + موافقة + سجل تدقيق مع بصمة المستند. ليس توقيعًا معتمدًا من جهة تصديق أو توقيعًا مؤهلًا.')}
                </div>
                {(signatures?.requests ?? []).map(renderRequest)}
                {!activeRequest ? (
                  <div style={cardStyle}>
                    <strong style={{ fontSize: 13 }}>{t('Request signatures', 'طلب توقيعات')}</strong>
                    <p style={muted}>{t('Signers sign in the order you choose. A signature block for each signer is placed at the end of the document.', 'يوقّع الموقّعون بالترتيب الذي تختاره. يوضع مربع توقيع لكل موقّع في نهاية المستند.')}</p>
                    <input style={inputStyle} value={memberQuery} onChange={(e) => setMemberQuery(e.target.value)}
                      placeholder={t('Search organization members…', 'ابحث في أعضاء المؤسسة…')} aria-label={t('Search members', 'بحث الأعضاء')} />
                    <div style={{ marginTop: 6 }}>
                      {filteredMembers.map((m) => (
                        <button key={m.id} type="button" style={{ ...btnStyle, display: 'block', width: '100%', textAlign: 'start', marginBottom: 4 }}
                          onClick={() => { setSignerIds((ids) => [...ids, m.id]); setMemberQuery(''); }}>
                          + {m.name || m.email} <span style={muted}>{m.email}</span>
                        </button>
                      ))}
                    </div>
                    {signerIds.length ? (
                      <ol style={{ margin: '10px 0', paddingInlineStart: 20 }}>
                        {signerIds.map((id, index) => (
                          <li key={id} style={{ fontSize: 12.5, marginBottom: 4 }}>
                            {memberById.get(id)?.name || memberById.get(id)?.email || id}{' '}
                            <button type="button" style={btnStyle} disabled={index === 0} aria-label={t('Move up', 'نقل لأعلى')}
                              onClick={() => setSignerIds((ids) => { const next = [...ids]; [next[index - 1], next[index]] = [next[index], next[index - 1]]; return next; })}>↑</button>{' '}
                            <button type="button" style={btnStyle} disabled={index === signerIds.length - 1} aria-label={t('Move down', 'نقل لأسفل')}
                              onClick={() => setSignerIds((ids) => { const next = [...ids]; [next[index + 1], next[index]] = [next[index], next[index + 1]]; return next; })}>↓</button>{' '}
                            <button type="button" style={btnStyle} aria-label={t('Remove signer', 'إزالة الموقّع')}
                              onClick={() => setSignerIds((ids) => ids.filter((x) => x !== id))}>×</button>
                          </li>
                        ))}
                      </ol>
                    ) : null}
                    <input style={{ ...inputStyle, marginTop: 8 }} value={sigTitle} onChange={(e) => setSigTitle(e.target.value)}
                      placeholder={t('Title (optional)', 'العنوان (اختياري)')} aria-label={t('Signature request title', 'عنوان طلب التوقيع')} />
                    <input style={{ ...inputStyle, marginTop: 8 }} value={placement} onChange={(e) => setPlacement(e.target.value)}
                      placeholder={t('Placement label, e.g. “Sign on the last page” (optional)', 'وصف الموضع، مثل «وقّع في الصفحة الأخيرة» (اختياري)')} aria-label={t('Placement label', 'وصف الموضع')} />
                    <textarea style={{ ...inputStyle, resize: 'vertical', marginTop: 8 }} rows={2} value={sigMessage} onChange={(e) => setSigMessage(e.target.value)}
                      placeholder={t('Message to signers (optional)', 'رسالة للموقّعين (اختياري)')} aria-label={t('Message to signers', 'رسالة للموقّعين')} />
                    <button type="button" style={{ ...primaryStyle, marginTop: 10 }} disabled={busy || signerIds.length === 0}
                      onClick={() => void run(async () => {
                        await createOfficeSignatureRequest(fileId, {
                          signerIds, title: sigTitle.trim() || undefined,
                          message: sigMessage.trim() || undefined, placementLabel: placement.trim() || undefined,
                        });
                        setSignerIds([]); setSigTitle(''); setSigMessage(''); setPlacement('');
                        setNotice(t('Signature request sent. Signature blocks were placed in the document.', 'أُرسل طلب التوقيع ووُضعت مربعات التوقيع في المستند.'));
                        onDocumentChanged?.();
                      })}>
                      {t('Send signature request', 'إرسال طلب التوقيع')}
                    </button>
                  </div>
                ) : null}
                {latestRequest && !activeRequest && signatures?.requests.length === 0 ? null : null}
              </div>
            )}
          </aside>
        </div>
      ) : null}
    </>
  );
}

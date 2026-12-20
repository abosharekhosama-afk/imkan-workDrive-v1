'use client';

import { useEffect, useMemo, useState } from 'react';
import { FileCommentsPanel } from '@/components/preview/file-comments-panel';
import {
  getOfficeApprovalStatus,
  listOfficeDocumentVersions,
  requestOfficeApproval,
  restoreOfficeDocumentVersion,
  type OfficeDocumentVersion,
} from '@/lib/api/office';
import { listWorkflows, type Workflow } from '@/lib/api/workflows';
import { NUMBER_FORMAT_OPTIONS } from '../format-display';
import {
  SHEET_FUNCTION_CATEGORIES,
  SHEET_FUNCTION_CATEGORY_LABELS,
  searchSheetFunctionCatalog,
  type SheetFunctionCategory,
} from '../function-catalog';
import type { NumberFormat, SheetCell, SheetCustomFunction } from '../model';

const shellClass = 'flex h-full w-full min-w-0 flex-col overflow-hidden bg-white text-[13px] text-[#202428]';
const headClass = 'flex items-center justify-between gap-2 border-b border-[#e8eaed] px-4 py-3';
const titleClass = 'text-[15px] font-semibold';
const bodyClass = 'min-h-0 flex-1 space-y-3 overflow-y-auto overflow-x-hidden p-4';
const inputClass = 'h-9 w-full min-w-0 rounded border border-[#d4d7da] px-2 text-[13px] outline-none focus:border-[var(--wd-primary)]';
const btnClass = 'rounded border border-[#d4d7da] px-3 py-1.5 text-[12px] hover:bg-[#f3f5f7] disabled:opacity-40';
const primaryBtnClass = 'rounded bg-[var(--wd-primary)] px-3 py-1.5 text-[12px] font-medium text-white disabled:opacity-40';

function InspectorHead({ title, ar, onClose }: { title: string; ar?: boolean; onClose: () => void }) {
  return (
    <div className={headClass}>
      <h2 className={titleClass}>{title}</h2>
      <button type="button" className="rounded px-2 py-1 text-[12px] text-[#6d7278] hover:bg-[#f3f5f7]" onClick={onClose}>
        {ar ? 'إغلاق' : 'Close'}
      </button>
    </div>
  );
}

/* ---------------------------------- Functions --------------------------------- */

export function SheetFunctionsInspector({
  ar,
  selected,
  customFunctions = [],
  onInsert,
  onClose,
}: {
  ar?: boolean;
  selected: string;
  customFunctions?: SheetCustomFunction[];
  onInsert: (name: string) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<SheetFunctionCategory | 'All'>('All');
  const [active, setActive] = useState('SUM');
  const results = useMemo(
    () => searchSheetFunctionCatalog(query, category === 'All' ? undefined : category),
    [query, category],
  );
  const detail = results.find((f) => f.name === active) ?? results[0];

  return (
    <aside className={shellClass} dir={ar ? 'rtl' : 'ltr'} aria-label={ar ? 'الدوال' : 'Functions'}>
      <InspectorHead title={ar ? 'الدوال' : 'Functions'} ar={ar} onClose={onClose} />
      <div className={bodyClass}>
        <p className="text-[12px] text-[#6d7278]">
          {ar
            ? `اختر دالة لإدراجها في الخلية ${selected}.`
            : `Pick a function to insert it into cell ${selected}.`}
        </p>
        {customFunctions.length ? (
          <div>
            <div className="mb-1 text-[12px] font-semibold">{ar ? 'دوال مخصصة في هذا المصنف' : 'Custom functions in this workbook'}</div>
            <div className="overflow-hidden rounded border border-[#e8eaed]" role="listbox" aria-label={ar ? 'الدوال المخصصة' : 'Custom functions'}>
              {customFunctions
                .filter((fn) => !query.trim() || fn.name.toLowerCase().includes(query.trim().toLowerCase()))
                .map((fn) => (
                  <button
                    key={fn.id}
                    type="button"
                    role="option"
                    aria-selected={false}
                    onClick={() => onInsert(fn.name)}
                    className="block w-full px-3 py-1.5 text-start hover:bg-[#f3f5f7]"
                    title={fn.description || fn.body}
                  >
                    <span className="font-mono text-[12px] font-semibold" dir="ltr">{fn.name}({fn.params.join(', ')})</span>
                    <span className="ms-2 text-[11px] text-[#6d7278]">{fn.description || (ar ? 'دالة مخصصة' : 'Custom function')}</span>
                    <span className="block truncate font-mono text-[11px] text-[#6d7278]" dir="ltr">{fn.body}</span>
                  </button>
                ))}
            </div>
          </div>
        ) : null}
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={ar ? 'ابحث بالاسم أو الوصف…' : 'Search by name or description…'}
          aria-label={ar ? 'بحث في الدوال' : 'Search functions'}
          className={inputClass}
        />
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value as SheetFunctionCategory | 'All')}
          aria-label={ar ? 'الفئة' : 'Category'}
          className={inputClass}
        >
          <option value="All">{ar ? 'كل الفئات' : 'All categories'}</option>
          {SHEET_FUNCTION_CATEGORIES.map((cat) => (
            <option key={cat} value={cat}>
              {ar ? SHEET_FUNCTION_CATEGORY_LABELS[cat].ar : SHEET_FUNCTION_CATEGORY_LABELS[cat].en}
            </option>
          ))}
        </select>
        <div className="max-h-[46vh] overflow-y-auto rounded border border-[#e8eaed]" role="listbox" aria-label={ar ? 'قائمة الدوال' : 'Function list'}>
          {results.length === 0 ? (
            <div className="px-3 py-4 text-center text-[12px] text-[#6d7278]">
              {ar ? 'لا توجد دوال مطابقة.' : 'No matching functions.'}
            </div>
          ) : (
            results.map((fn) => (
              <button
                key={fn.name}
                type="button"
                role="option"
                aria-selected={fn.name === detail?.name}
                onClick={() => setActive(fn.name)}
                onDoubleClick={() => onInsert(fn.name)}
                className={`block w-full px-3 py-1.5 text-start ${fn.name === detail?.name ? 'bg-[#e7f0ff]' : 'hover:bg-[#f3f5f7]'}`}
              >
                <span className="font-mono text-[12px] font-semibold" dir="ltr">{fn.name}</span>
                <span className="ms-2 text-[11px] text-[#6d7278]">{ar ? fn.categoryAr : fn.category}</span>
              </button>
            ))
          )}
        </div>
        {detail ? (
          <div className="rounded border border-[#e8eaed] bg-[#fafbfc] p-3">
            <div className="font-mono text-[13px] font-semibold" dir="ltr">{detail.name}</div>
            <div className="mt-1 break-words font-mono text-[11px] text-[#444]" dir="ltr">{detail.syntax}</div>
            <p className="mt-2 text-[12px] leading-5 text-[#444]">{ar ? detail.descriptionAr : detail.description}</p>
            <button type="button" className={`${primaryBtnClass} mt-3 w-full`} onClick={() => onInsert(detail.name)}>
              {ar ? `إدراج =${detail.name}(` : `Insert =${detail.name}(`}
            </button>
          </div>
        ) : null}
      </div>
    </aside>
  );
}

/* --------------------------------- Properties --------------------------------- */

export function SheetPropertiesInspector({
  ar,
  selected,
  rangeLabel,
  sheetName,
  cell,
  display,
  numberFormat,
  wrap,
  onClose,
  onBold,
  onItalic,
  onUnderline,
  onStrike,
  onAlign,
  onWrap,
  onNumberFormat,
  onConditional,
  onValidation,
  onNamedRange,
  onCellNote,
}: {
  ar?: boolean;
  selected: string;
  rangeLabel: string;
  sheetName: string;
  cell?: SheetCell;
  display: string;
  numberFormat: NumberFormat;
  wrap: boolean;
  onClose: () => void;
  onBold: () => void;
  onItalic: () => void;
  onUnderline: () => void;
  onStrike: () => void;
  onAlign: (v: 'start' | 'center' | 'end') => void;
  onWrap: (v: boolean) => void;
  onNumberFormat: (v: NumberFormat) => void;
  onConditional: () => void;
  onValidation: () => void;
  onNamedRange: () => void;
  onCellNote: () => void;
}) {
  const f = cell?.format;
  const toggle = (label: string, active: boolean | undefined, onClick: () => void) => (
    <button
      type="button"
      aria-pressed={!!active}
      onClick={onClick}
      className={`rounded border px-2 py-1.5 text-[12px] ${active ? 'border-[var(--wd-primary)] bg-[#e7f0ff]' : 'border-[#d4d7da] hover:bg-[#f3f5f7]'}`}
    >
      {label}
    </button>
  );
  const row = (label: string, value: string) => (
    <div className="flex items-start justify-between gap-3 border-b border-[#f0f1f3] py-1.5">
      <span className="shrink-0 text-[12px] text-[#6d7278]">{label}</span>
      <span className="min-w-0 break-words text-end text-[12px] font-medium">{value || '—'}</span>
    </div>
  );

  return (
    <aside className={shellClass} dir={ar ? 'rtl' : 'ltr'} aria-label={ar ? 'الخصائص' : 'Properties'}>
      <InspectorHead title={ar ? 'الخصائص والتنسيق' : 'Properties & format'} ar={ar} onClose={onClose} />
      <div className={bodyClass}>
        <div>
          {row(ar ? 'الورقة' : 'Sheet', sheetName)}
          {row(ar ? 'التحديد' : 'Selection', rangeLabel)}
          {row(ar ? 'الخلية النشطة' : 'Active cell', selected)}
          {row(ar ? 'القيمة المعروضة' : 'Displayed value', display)}
          {row(ar ? 'الصيغة' : 'Formula', cell?.formula ?? '')}
          {row(ar ? 'ملاحظة' : 'Note', cell?.note ?? '')}
        </div>
        <div>
          <div className="mb-2 text-[12px] font-semibold">{ar ? 'النص' : 'Text'}</div>
          <div className="grid grid-cols-4 gap-1.5">
            {toggle(ar ? 'عريض' : 'Bold', f?.bold, onBold)}
            {toggle(ar ? 'مائل' : 'Italic', f?.italic, onItalic)}
            {toggle(ar ? 'تسطير' : 'Underline', f?.underline, onUnderline)}
            {toggle(ar ? 'شطب' : 'Strike', f?.strike, onStrike)}
          </div>
          <div className="mt-1.5 grid grid-cols-3 gap-1.5">
            {toggle(ar ? 'بداية' : 'Start', !f?.align || f.align === 'start', () => onAlign('start'))}
            {toggle(ar ? 'وسط' : 'Center', f?.align === 'center', () => onAlign('center'))}
            {toggle(ar ? 'نهاية' : 'End', f?.align === 'end', () => onAlign('end'))}
          </div>
          <label className="mt-3 flex items-center justify-between gap-2 text-[12px]">
            <span>{ar ? 'التفاف النص' : 'Wrap text'}</span>
            <input type="checkbox" checked={wrap} onChange={(e) => onWrap(e.target.checked)} />
          </label>
        </div>
        <label className="block text-[12px] font-semibold">
          {ar ? 'تنسيق الرقم' : 'Number format'}
          <select
            value={numberFormat}
            onChange={(e) => onNumberFormat(e.target.value as NumberFormat)}
            className={`${inputClass} mt-1`}
          >
            {NUMBER_FORMAT_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>
        </label>
        <div className="space-y-1.5">
          <button type="button" className={`${btnClass} w-full`} onClick={onConditional}>
            {ar ? 'التنسيق الشرطي…' : 'Conditional formatting…'}
          </button>
          <button type="button" className={`${btnClass} w-full`} onClick={onValidation}>
            {ar ? 'التحقق من البيانات…' : 'Data validation…'}
          </button>
          <button type="button" className={`${btnClass} w-full`} onClick={onNamedRange}>
            {ar ? 'النطاقات المسماة…' : 'Named ranges…'}
          </button>
          <button type="button" className={`${btnClass} w-full`} onClick={onCellNote}>
            {ar ? 'ملاحظة الخلية…' : 'Cell note…'}
          </button>
        </div>
      </div>
    </aside>
  );
}

/* ---------------------------------- Comments ---------------------------------- */

export function SheetCommentsInspector({
  ar,
  fileId,
  selected,
  notes,
  onSelectCell,
  onAddNote,
  onClose,
}: {
  ar?: boolean;
  fileId: string;
  selected: string;
  notes: { key: string; note: string }[];
  onSelectCell: (key: string) => void;
  onAddNote: () => void;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<'notes' | 'file'>('notes');
  return (
    <aside className={shellClass} dir={ar ? 'rtl' : 'ltr'} aria-label={ar ? 'التعليقات' : 'Comments'}>
      <InspectorHead title={ar ? 'التعليقات والملاحظات' : 'Comments & notes'} ar={ar} onClose={onClose} />
      <div className="flex gap-1.5 border-b border-[#e8eaed] px-4 py-2">
        <button type="button" aria-pressed={tab === 'notes'} onClick={() => setTab('notes')} className={tab === 'notes' ? primaryBtnClass : btnClass}>
          {ar ? 'ملاحظات الخلايا' : 'Cell notes'}
        </button>
        <button type="button" aria-pressed={tab === 'file'} onClick={() => setTab('file')} className={tab === 'file' ? primaryBtnClass : btnClass}>
          {ar ? 'تعليقات الملف' : 'File comments'}
        </button>
      </div>
      {tab === 'file' ? (
        <div className="min-h-0 flex-1 overflow-hidden">
          <FileCommentsPanel fileId={fileId} />
        </div>
      ) : (
        <div className={bodyClass}>
          <button type="button" className={`${primaryBtnClass} w-full`} onClick={onAddNote}>
            {ar ? `إضافة ملاحظة إلى ${selected}` : `Add note to ${selected}`}
          </button>
          {notes.length === 0 ? (
            <p className="py-6 text-center text-[12px] text-[#6d7278]">
              {ar ? 'لا توجد ملاحظات خلايا في هذه الورقة بعد.' : 'No cell notes on this sheet yet.'}
            </p>
          ) : (
            notes.map(({ key, note }) => (
              <button
                key={key}
                type="button"
                onClick={() => onSelectCell(key)}
                className={`block w-full rounded border p-3 text-start ${key === selected ? 'border-[var(--wd-primary)] bg-[#e7f0ff]' : 'border-[#e8eaed] hover:bg-[#f3f5f7]'}`}
              >
                <span className="font-mono text-[12px] font-semibold" dir="ltr">{key}</span>
                <span className="mt-1 block break-words text-[12px] leading-5 text-[#444]">{note}</span>
              </button>
            ))
          )}
        </div>
      )}
    </aside>
  );
}

/* ---------------------------------- History ----------------------------------- */

export function SheetHistoryInspector({
  ar,
  fileId,
  revision,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onRestored,
  onClose,
}: {
  ar?: boolean;
  fileId: string;
  revision: number;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onRestored: () => void;
  onClose: () => void;
}) {
  const [items, setItems] = useState<OfficeDocumentVersion[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirmId, setConfirmId] = useState<string | null>(null);

  const load = async () => {
    setBusy(true);
    setError('');
    try {
      setItems(await listOfficeDocumentVersions(fileId));
    } catch (e: any) {
      setError(e?.message || (ar ? 'تعذر تحميل سجل الإصدارات' : 'Unable to load version history'));
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => { void load(); }, [fileId, revision]);

  const restore = async (version: OfficeDocumentVersion) => {
    setBusy(true);
    setError('');
    try {
      await restoreOfficeDocumentVersion(fileId, version.id, revision);
      setConfirmId(null);
      onRestored();
    } catch (e: any) {
      setError(e?.message || (ar ? 'فشل الاستعادة' : 'Restore failed'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <aside className={shellClass} dir={ar ? 'rtl' : 'ltr'} aria-label={ar ? 'السجل والإصدارات' : 'History & versions'}>
      <InspectorHead title={ar ? 'السجل والإصدارات' : 'History & versions'} ar={ar} onClose={onClose} />
      <div className={bodyClass}>
        <div className="grid grid-cols-2 gap-1.5">
          <button type="button" className={btnClass} disabled={!canUndo} onClick={onUndo}>
            {ar ? 'تراجع' : 'Undo'} (Ctrl+Z)
          </button>
          <button type="button" className={btnClass} disabled={!canRedo} onClick={onRedo}>
            {ar ? 'إعادة' : 'Redo'} (Ctrl+Y)
          </button>
        </div>
        <p className="text-[12px] leading-5 text-[#6d7278]">
          {ar
            ? 'كل حفظ ناجح ينتج لقطة إصدار قابلة للاستعادة. الاستعادة تنشئ إصدارًا جديدًا.'
            : 'Every successful save creates a restorable version snapshot. Restoring creates a new version.'}
        </p>
        {error ? <div className="rounded border border-red-200 bg-red-50 p-2 text-[12px] text-red-700">{error}</div> : null}
        {busy && items.length === 0 ? (
          <p className="py-6 text-center text-[12px] text-[#6d7278]">{ar ? 'جارٍ التحميل…' : 'Loading…'}</p>
        ) : items.length === 0 ? (
          <p className="py-6 text-center text-[12px] text-[#6d7278]">{ar ? 'لا توجد إصدارات محفوظة بعد.' : 'No saved versions yet.'}</p>
        ) : (
          items.map((v) => (
            <div key={v.id} className="rounded border border-[#e8eaed] p-3">
              <div className="text-[12px] font-semibold">
                v{v.versionNumber} · {v.label || `${ar ? 'مراجعة' : 'Revision'} ${v.revision}`}
              </div>
              <div className="mt-1 break-words text-[11px] text-[#6d7278]">
                {v.createdBy?.name || v.createdBy?.email} · {new Date(v.createdAt).toLocaleString()}
              </div>
              {confirmId === v.id ? (
                <div className="mt-2 flex gap-1.5">
                  <button type="button" className={primaryBtnClass} disabled={busy} onClick={() => void restore(v)}>
                    {ar ? 'تأكيد الاستعادة' : 'Confirm restore'}
                  </button>
                  <button type="button" className={btnClass} disabled={busy} onClick={() => setConfirmId(null)}>
                    {ar ? 'إلغاء' : 'Cancel'}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  className={`${btnClass} mt-2`}
                  disabled={busy || v.revision === revision}
                  onClick={() => setConfirmId(v.id)}
                >
                  {v.revision === revision ? (ar ? 'الحالي' : 'Current') : (ar ? 'استعادة' : 'Restore')}
                </button>
              )}
            </div>
          ))
        )}
      </div>
    </aside>
  );
}

/* ---------------------------------- Automate ---------------------------------- */

/**
 * Real workflow entry: the same manual FILE approval workflows OfficeShell
 * exposes (listWorkflows + requestOfficeApproval). No macros are simulated.
 */
export function SheetAutomateInspector({
  ar,
  fileId,
  onClose,
}: {
  ar?: boolean;
  fileId: string;
  onClose: () => void;
}) {
  const [workflows, setWorkflows] = useState<Workflow[]>([]);
  const [workflowId, setWorkflowId] = useState('');
  const [comment, setComment] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState('');

  const load = async () => {
    setBusy(true);
    setError('');
    try {
      const [approval, all] = await Promise.all([getOfficeApprovalStatus(fileId), listWorkflows('mine')]);
      setWorkflows(all.filter((w) => w.status === 'ACTIVE' && w.mode === 'MANUAL' && w.resourceType === 'FILE'));
      setStatus(approval.current?.title || '');
    } catch (e: any) {
      setError(e?.message || (ar ? 'تعذر تحميل سير العمل' : 'Unable to load workflows'));
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => { void load(); }, [fileId]);

  const send = async () => {
    if (!workflowId) return;
    setBusy(true);
    setError('');
    setSent('');
    try {
      await requestOfficeApproval(fileId, { workflowId, comment: comment || undefined });
      setComment('');
      setSent(ar ? 'تم إرسال طلب الموافقة.' : 'Approval request sent.');
      await load();
    } catch (e: any) {
      setError(e?.message || (ar ? 'فشل إرسال طلب الموافقة' : 'Failed to send approval request'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <aside className={shellClass} dir={ar ? 'rtl' : 'ltr'} aria-label={ar ? 'الأتمتة' : 'Automate'}>
      <InspectorHead title={ar ? 'الأتمتة وسير العمل' : 'Automate & workflows'} ar={ar} onClose={onClose} />
      <div className={bodyClass}>
        <p className="text-[12px] leading-5 text-[#6d7278]">
          {ar
            ? 'اطلب موافقة على هذا الملف عبر محرك Workflows الحالي. لا توجد وحدات ماكرو في Sheet.'
            : 'Request approval for this file through the existing Workflows engine. Sheet has no macros.'}
        </p>
        {status ? (
          <div className="rounded border border-[#e8eaed] bg-[#fafbfc] p-3 text-[12px]">
            <span className="text-[#6d7278]">{ar ? 'الموافقة الحالية: ' : 'Current approval: '}</span>
            <span className="font-semibold">{status}</span>
          </div>
        ) : null}
        {error ? <div className="rounded border border-red-200 bg-red-50 p-2 text-[12px] text-red-700">{error}</div> : null}
        {sent ? <div className="rounded border border-emerald-200 bg-emerald-50 p-2 text-[12px] text-emerald-700">{sent}</div> : null}
        {busy && workflows.length === 0 ? (
          <p className="py-6 text-center text-[12px] text-[#6d7278]">{ar ? 'جارٍ التحميل…' : 'Loading…'}</p>
        ) : workflows.length === 0 ? (
          <p className="py-6 text-center text-[12px] text-[#6d7278]">
            {ar
              ? 'لا توجد سير عمل يدوية نشطة للملفات متاحة لحسابك.'
              : 'No active manual file workflows are available to your account.'}
          </p>
        ) : (
          <>
            <label className="block text-[12px] font-semibold">
              {ar ? 'سير العمل' : 'Workflow'}
              <select value={workflowId} onChange={(e) => setWorkflowId(e.target.value)} className={`${inputClass} mt-1`}>
                <option value="">{ar ? 'اختر سير عمل يدوي…' : 'Choose a manual workflow…'}</option>
                {workflows.map((w) => (
                  <option key={w.id} value={w.id}>{w.name}</option>
                ))}
              </select>
            </label>
            <label className="block text-[12px] font-semibold">
              {ar ? 'تعليق اختياري' : 'Optional comment'}
              <textarea
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                rows={3}
                className="mt-1 w-full min-w-0 resize-y rounded border border-[#d4d7da] px-2 py-1.5 text-[13px] outline-none focus:border-[var(--wd-primary)]"
              />
            </label>
            <button type="button" className={`${primaryBtnClass} w-full`} disabled={!workflowId || busy} onClick={() => void send()}>
              {ar ? 'إرسال طلب الموافقة' : 'Send approval request'}
            </button>
          </>
        )}
      </div>
    </aside>
  );
}

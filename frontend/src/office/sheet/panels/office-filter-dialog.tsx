'use client';

import { useEffect, useState } from 'react';
import { OfficeModal } from '@/office/shared/floating/office-modal';

const inputClass = 'mt-1 h-8 w-full rounded border border-[#d4d7da] px-2 text-[13px] outline-none focus:border-[var(--wd-primary)]';

const OPERATORS = [
  { value: '', en: 'Contains', ar: 'يحتوي على' },
  { value: '=', en: 'Equals', ar: 'يساوي' },
  { value: '<>', en: 'Does not equal', ar: 'لا يساوي' },
  { value: '>', en: 'Greater than', ar: 'أكبر من' },
  { value: '>=', en: 'Greater than or equal', ar: 'أكبر من أو يساوي' },
  { value: '<', en: 'Less than', ar: 'أصغر من' },
  { value: '<=', en: 'Less than or equal', ar: 'أصغر من أو يساوي' },
] as const;

export function OfficeFilterDialog({
  open, ar, column, currentQuery, distinctValues, activeFilters, onClose, onApply, onClearColumn, onClearAll,
}: {
  open: boolean;
  ar?: boolean;
  column: string;
  currentQuery: string;
  distinctValues: string[];
  activeFilters: Record<string, string>;
  onClose: () => void;
  onApply: (query: string) => void;
  onClearColumn: () => void;
  onClearAll: () => void;
}) {
  const [operator, setOperator] = useState('');
  const [value, setValue] = useState('');
  useEffect(() => {
    if (!open) return;
    const m = currentQuery.match(/^(<=|>=|<>|=|<|>)(.*)$/);
    setOperator(m ? m[1] : '');
    setValue(m ? m[2] : currentQuery);
  }, [open, currentQuery, column]);
  const t = (en: string, arText: string) => (ar ? arText : en);
  const active = Object.entries(activeFilters).filter(([, q]) => q.trim() !== '');

  return (
    <OfficeModal open={open} onClose={onClose} title={t(`Filter column ${column}`, `تصفية العمود ${column}`)} panelClassName="max-w-[440px]">
      <div className="space-y-3 p-4 text-[13px]" dir={ar ? 'rtl' : 'ltr'}>
        <p className="text-[12px] text-[#6d7278]">
          {t('Rows that do not match are hidden. Row 1 stays visible as the header.', 'تُخفى الصفوف غير المطابقة. يبقى الصف الأول ظاهرًا كعنوان.')}
        </p>
        {active.length ? (
          <div className="rounded border border-[#e8eaed] bg-[#fafbfc] p-2 text-[12px]">
            {active.map(([col, q]) => (
              <div key={col} dir="ltr" className="text-start">{col}: {q}</div>
            ))}
          </div>
        ) : null}
        <div className="grid grid-cols-2 gap-2">
          <label className="block">
            {t('Condition', 'الشرط')}
            <select value={operator} onChange={(e) => setOperator(e.target.value)} className={inputClass}>
              {OPERATORS.map((op) => (
                <option key={op.value || 'contains'} value={op.value}>{ar ? op.ar : op.en}</option>
              ))}
            </select>
          </label>
          <label className="block">
            {t('Value', 'القيمة')}
            <input value={value} onChange={(e) => setValue(e.target.value)} className={inputClass} />
          </label>
        </div>
        {distinctValues.length ? (
          <div>
            <div className="mb-1 text-[12px] font-medium">{t('Values in this column', 'القيم في هذا العمود')}</div>
            <div className="flex max-h-[120px] flex-wrap gap-1.5 overflow-auto">
              {distinctValues.slice(0, 60).map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => { setOperator('='); setValue(v); }}
                  className={`rounded-full border px-2 py-1 text-[11px] ${operator === '=' && value === v ? 'border-[var(--wd-primary)] bg-[#e7f0ff]' : 'border-[#d4d7da] hover:bg-[#f3f5f7]'}`}
                >
                  {v}
                </button>
              ))}
            </div>
          </div>
        ) : null}
        <div className="flex flex-wrap justify-between gap-2 pt-2">
          <div className="flex gap-2">
            <button type="button" className="rounded border border-[#d4d7da] px-3 py-1.5 text-[12px]" onClick={() => { onClearColumn(); onClose(); }}>
              {t('Clear column', 'مسح العمود')}
            </button>
            <button type="button" className="rounded border border-[#d4d7da] px-3 py-1.5 text-[12px]" onClick={() => { onClearAll(); onClose(); }}>
              {t('Clear all', 'مسح الكل')}
            </button>
          </div>
          <div className="flex gap-2">
            <button type="button" className="rounded border border-[#d4d7da] px-3 py-1.5" onClick={onClose}>{t('Cancel', 'إلغاء')}</button>
            <button
              type="button"
              className="rounded bg-[var(--wd-primary)] px-3 py-1.5 text-white"
              onClick={() => { onApply(`${operator}${value}`); onClose(); }}
            >
              {t('Apply filter', 'تطبيق التصفية')}
            </button>
          </div>
        </div>
      </div>
    </OfficeModal>
  );
}

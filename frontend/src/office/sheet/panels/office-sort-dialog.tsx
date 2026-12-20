'use client';

import { useEffect, useState } from 'react';
import { OfficeModal } from '@/office/shared/floating/office-modal';
import type { SortKey } from '../data/sort-filter-logic';

const inputClass = 'mt-1 h-8 w-full rounded border border-[#d4d7da] px-2 text-[13px] outline-none focus:border-[var(--wd-primary)]';

export function OfficeSortDialog({
  open, ar, rangeLabel, columns, onClose, onSort,
}: {
  open: boolean;
  ar?: boolean;
  rangeLabel: string;
  /** Header labels (or column letters) for each column in the range. */
  columns: string[];
  onClose: () => void;
  onSort: (keys: SortKey[], hasHeader: boolean) => void;
}) {
  const [hasHeader, setHasHeader] = useState(true);
  const [keys, setKeys] = useState<SortKey[]>([{ colOffset: 0, direction: 'asc' }]);
  useEffect(() => {
    if (!open) return;
    setHasHeader(true);
    setKeys([{ colOffset: 0, direction: 'asc' }]);
  }, [open, rangeLabel]);
  const t = (en: string, arText: string) => (ar ? arText : en);
  const patch = (i: number, next: Partial<SortKey>) =>
    setKeys((ks) => ks.map((k, idx) => (idx === i ? { ...k, ...next } : k)));

  return (
    <OfficeModal open={open} onClose={onClose} title={t('Sort range', 'ترتيب النطاق')} panelClassName="max-w-[440px]">
      <div className="space-y-3 p-4 text-[13px]" dir={ar ? 'rtl' : 'ltr'}>
        <div className="text-[12px] text-[#6d7278]">{t('Range', 'النطاق')}: <span dir="ltr">{rangeLabel}</span></div>
        <label className="flex items-center justify-between gap-2">
          <span>{t('First row is a header', 'الصف الأول عنوان')}</span>
          <input type="checkbox" checked={hasHeader} onChange={(e) => setHasHeader(e.target.checked)} />
        </label>
        {keys.map((key, i) => (
          <div key={i} className="grid grid-cols-[1fr_1fr_auto] items-end gap-2">
            <label className="block">
              {i === 0 ? t('Sort by', 'ترتيب حسب') : t('Then by', 'ثم حسب')}
              <select value={key.colOffset} onChange={(e) => patch(i, { colOffset: Number(e.target.value) })} className={inputClass}>
                {columns.map((label, col) => (
                  <option key={col} value={col}>{label}</option>
                ))}
              </select>
            </label>
            <label className="block">
              {t('Order', 'الاتجاه')}
              <select value={key.direction} onChange={(e) => patch(i, { direction: e.target.value as SortKey['direction'] })} className={inputClass}>
                <option value="asc">{t('A → Z / smallest first', 'تصاعدي')}</option>
                <option value="desc">{t('Z → A / largest first', 'تنازلي')}</option>
              </select>
            </label>
            <button
              type="button"
              disabled={keys.length === 1}
              onClick={() => setKeys((ks) => ks.filter((_, idx) => idx !== i))}
              className="h-8 rounded border border-[#d4d7da] px-2 disabled:opacity-40"
              aria-label={t('Remove sort level', 'إزالة مستوى الترتيب')}
            >
              ×
            </button>
          </div>
        ))}
        <button
          type="button"
          disabled={keys.length >= Math.max(1, columns.length)}
          onClick={() => setKeys((ks) => [...ks, { colOffset: Math.min(ks.length, columns.length - 1), direction: 'asc' }])}
          className="rounded border border-[#d4d7da] px-3 py-1.5 text-[12px] disabled:opacity-40"
        >
          {t('Add level', 'إضافة مستوى')}
        </button>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" className="rounded border border-[#d4d7da] px-3 py-1.5" onClick={onClose}>{t('Cancel', 'إلغاء')}</button>
          <button
            type="button"
            className="rounded bg-[var(--wd-primary)] px-3 py-1.5 text-white"
            onClick={() => { onSort(keys, hasHeader); onClose(); }}
          >
            {t('Sort', 'ترتيب')}
          </button>
        </div>
      </div>
    </OfficeModal>
  );
}

'use client';

import { PIVOT_AGGREGATIONS, type PivotAggregation } from '../pivot/pivot-logic';
import type { PivotResult } from '../table-pivot';
import type { PivotTable } from '../model';

type OfficePivotPanelProps = {
  /** Render inside the Zoho shell inspector slot instead of as a fixed drawer. */
  embedded?: boolean;
  ar?: boolean;
  pivot: PivotTable;
  result: PivotResult;
  onChange: (patch: Partial<PivotTable>) => void;
  onRefresh: () => void;
  onDelete: () => void;
  onClose: () => void;
};

const inputClass =
  'mt-1 h-8 w-full rounded border border-[#d4d7da] px-2 text-[13px] outline-none focus:border-[var(--wd-primary)]';
const labelClass = 'block text-[12px] font-medium text-[#30343b]';

export function OfficePivotPanel({ pivot, result, onChange, onRefresh, onDelete, onClose, embedded, ar }: OfficePivotPanelProps) {
  const t = (en: string, arText: string) => (ar ? arText : en);
  return (
    <aside dir={ar ? 'rtl' : 'ltr'} className={embedded ? "office-pivot-panel flex h-full w-full min-w-0 flex-col overflow-hidden bg-white" : "office-pivot-panel fixed right-0 top-0 z-[120] flex h-full w-[min(320px,92vw)] flex-col border-l border-[#dadde0] bg-white shadow-[-8px_0_24px_rgba(0,0,0,.08)]"}>
      <div className="flex items-center justify-between border-b px-4 py-3">
        <h2 className="text-[15px] font-semibold text-[#202428]">{t('Pivot Table', 'الجدول المحوري')}</h2>
        <button type="button" className="rounded px-2 py-1 text-[12px] text-[#6d7278] hover:bg-[#f3f5f7]" onClick={onClose}>
          {t('Close', 'إغلاق')}
        </button>
      </div>

      <div className="space-y-3 overflow-auto p-4 text-[13px]">
        <label className={labelClass}>
          {t('Name', 'الاسم')}
          <input value={pivot.name} onChange={(e) => onChange({ name: e.target.value })} className={inputClass} />
        </label>
        <label className={labelClass}>
          {t('Source range', 'نطاق المصدر')}
          <input
            value={pivot.sourceRange}
            onChange={(e) => onChange({ sourceRange: e.target.value.toUpperCase() })}
            className={inputClass}
          />
        </label>
        <label className={labelClass}>
          {t('Destination', 'الوجهة')}
          <input
            value={pivot.destinationRange ?? ''}
            onChange={(e) => onChange({ destinationRange: e.target.value.toUpperCase() || undefined })}
            className={inputClass}
            placeholder="E1"
          />
        </label>
        <label className={labelClass}>
          {t('Row field', 'حقل الصف')}
          <input value={pivot.rowField ?? ''} onChange={(e) => onChange({ rowField: e.target.value || undefined })} className={inputClass} />
        </label>
        <label className={labelClass}>
          {t('Column field (optional)', 'حقل العمود (اختياري)')}
          <input value={pivot.columnField ?? ''} onChange={(e) => onChange({ columnField: e.target.value || undefined })} className={inputClass} />
        </label>
        <label className={labelClass}>
          {t('Value field', 'حقل القيمة')}
          <input value={pivot.valueField ?? ''} onChange={(e) => onChange({ valueField: e.target.value || undefined })} className={inputClass} />
        </label>
        <div className="grid grid-cols-2 gap-2">
          <label className={labelClass}>
            {t('Filter field', 'حقل التصفية')}
            <input value={pivot.filterField ?? ''} onChange={(e) => onChange({ filterField: e.target.value || undefined })} className={inputClass} />
          </label>
          <label className={labelClass}>
            {t('Filter value', 'قيمة التصفية')}
            <input value={pivot.filterValue ?? ''} onChange={(e) => onChange({ filterValue: e.target.value || undefined })} className={inputClass} />
          </label>
        </div>
        <label className={labelClass}>
          {t('Aggregation', 'التجميع')}
          <select
            value={pivot.aggregation ?? 'sum'}
            onChange={(e) => onChange({ aggregation: e.target.value as PivotAggregation })}
            className={inputClass}
          >
            {PIVOT_AGGREGATIONS.map((agg) => (
              <option key={agg} value={agg}>
                {agg.charAt(0).toUpperCase() + agg.slice(1)}
              </option>
            ))}
          </select>
        </label>

        <div>
          <div className="mb-2 text-[12px] font-medium text-[#30343b]">{t('Preview', 'معاينة')}</div>
          <div className="overflow-auto rounded border border-[#e8eaed]"><div className="min-w-full">
            <table className="w-full border-collapse text-[11px]">
              <thead>
                <tr className="bg-[#f3f5f7]">
                  {result.headers.map((header) => (
                    <th key={header} className="border-b border-[#e8eaed] px-2 py-1 text-left font-medium text-[#30343b]">
                      {header}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {result.rows.map((row, rowIndex) => (
                  <tr key={rowIndex}>
                    {row.map((cell, cellIndex) => (
                      <td key={cellIndex} className="border-b border-[#f0f1f3] px-2 py-1 text-[#30343b]">
                        {String(cell)}
                      </td>
                    ))}
                  </tr>
                ))}
                {result.rows.length === 0 ? (
                  <tr>
                    <td colSpan={Math.max(1, result.headers.length)} className="px-2 py-3 text-center text-[#6d7278]">
                      No data
                    </td>
                  </tr>
                ) : null}
              </tbody>
              {result.rows.length > 0 ? (
                <tfoot>
                  <tr className="bg-[#fafbfc] font-medium">
                    <td className="px-2 py-1">{t('Grand Total', 'المجموع الكلي')}</td>
                    <td className="px-2 py-1">{result.grandTotal}</td>
                  </tr>
                </tfoot>
              ) : null}
            </table></div>
          </div>
        </div>
      </div>

      <div className="mt-auto space-y-2 border-t p-4">
        <button
          type="button"
          className="w-full rounded border px-3 py-1.5 text-[12px] hover:bg-[#f3f5f7]"
          onClick={onRefresh}
        >
          {t('Refresh', 'تحديث')}
        </button>
        <button
          type="button"
          className="w-full rounded border border-red-200 px-3 py-1.5 text-[12px] text-red-600 hover:bg-red-50"
          onClick={onDelete}
        >
          {t('Delete pivot', 'حذف المحوري')}
        </button>
      </div>
    </aside>
  );
}

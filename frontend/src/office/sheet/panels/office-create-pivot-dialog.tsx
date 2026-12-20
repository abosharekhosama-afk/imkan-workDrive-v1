'use client';

import { useEffect, useState } from 'react';
import { OfficeModal } from '@/office/shared/floating/office-modal';
import { PIVOT_AGGREGATIONS, type PivotAggregation } from '../pivot/pivot-logic';
import { defaultPivotDestination } from '../pivot/pivot-render-logic';
import type { PivotTable } from '../model';

type OfficeCreatePivotDialogProps = {
  open: boolean;
  ar?: boolean;
  defaultRange: string;
  fields: string[];
  onClose: () => void;
  onCreate: (input: Omit<PivotTable, 'id'>) => void;
};

const inputClass =
  'mt-1 h-8 w-full rounded border border-[#d4d7da] px-2 text-[13px] outline-none focus:border-[var(--wd-primary)]';
const labelClass = 'block text-[12px] font-medium text-[#30343b]';

export function OfficeCreatePivotDialog({
  open,
  ar,
  defaultRange,
  fields,
  onClose,
  onCreate,
}: OfficeCreatePivotDialogProps) {
  const t = (en: string, arText: string) => (ar ? arText : en);
  const [sourceRange, setSourceRange] = useState(defaultRange);
  const [name, setName] = useState('PivotTable1');
  const [rowField, setRowField] = useState('');
  const [valueField, setValueField] = useState('');
  const [aggregation, setAggregation] = useState<PivotAggregation>('sum');
  const [destinationRange, setDestinationRange] = useState('E1');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setSourceRange(defaultRange);
    setName('PivotTable1');
    setRowField(fields[0] ?? '');
    setValueField(fields[1] ?? fields[0] ?? '');
    setAggregation('sum');
    setDestinationRange(defaultPivotDestination(defaultRange));
    setError('');
  }, [open, defaultRange, fields]);

  const submit = () => {
    const cleanName = name.trim();
    if (!cleanName) {
      setError(t('Pivot name is required', 'اسم الجدول المحوري مطلوب'));
      return;
    }
    if (!sourceRange.trim()) {
      setError(t('Source range is required', 'نطاق المصدر مطلوب'));
      return;
    }
    onCreate({
      name: cleanName,
      sourceRange: sourceRange.trim().toUpperCase(),
      destinationRange: destinationRange.trim().toUpperCase(),
      rowField: rowField || undefined,
      valueField: valueField || undefined,
      aggregation,
    });
    onClose();
  };

  return (
    <OfficeModal open={open} onClose={onClose} title={t('Create Pivot Table', 'إنشاء جدول محوري')} panelClassName="max-w-[440px]">
      <div className="space-y-3 p-4 text-[13px]" dir={ar ? 'rtl' : 'ltr'}>
        <label className={labelClass}>
          {t('Source range', 'نطاق المصدر')}
          <input value={sourceRange} onChange={(e) => setSourceRange(e.target.value)} className={inputClass} />
        </label>
        <label className={labelClass}>
          {t('Pivot name', 'اسم الجدول المحوري')}
          <input value={name} onChange={(e) => setName(e.target.value)} className={inputClass} />
        </label>
        <label className={labelClass}>
          {t('Destination', 'الوجهة')}
          <input value={destinationRange} onChange={(e) => setDestinationRange(e.target.value)} className={inputClass} />
        </label>
        <label className={labelClass}>
          {t('Row field', 'حقل الصف')}
          <select value={rowField} onChange={(e) => setRowField(e.target.value)} className={inputClass}>
            <option value="">{t('None', 'لا شيء')}</option>
            {fields.map((field) => (
              <option key={field} value={field}>
                {field}
              </option>
            ))}
          </select>
        </label>
        <label className={labelClass}>
          {t('Value field', 'حقل القيمة')}
          <select value={valueField} onChange={(e) => setValueField(e.target.value)} className={inputClass}>
            <option value="">{t('None', 'لا شيء')}</option>
            {fields.map((field) => (
              <option key={field} value={field}>
                {field}
              </option>
            ))}
          </select>
        </label>
        <label className={labelClass}>
          {t('Aggregation', 'التجميع')}
          <select
            value={aggregation}
            onChange={(e) => setAggregation(e.target.value as PivotAggregation)}
            className={inputClass}
          >
            {PIVOT_AGGREGATIONS.map((agg) => (
              <option key={agg} value={agg}>
                {ar ? ({ sum: 'مجموع', count: 'عدد', average: 'متوسط', min: 'أدنى', max: 'أعلى' } as Record<string, string>)[agg] ?? agg : agg.charAt(0).toUpperCase() + agg.slice(1)}
              </option>
            ))}
          </select>
        </label>
        {error ? <div className="text-[12px] text-red-600">{error}</div> : null}
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" className="rounded border px-3 py-1.5 text-[12px] hover:bg-[#f3f5f7]" onClick={onClose}>
            {t('Cancel', 'إلغاء')}
          </button>
          <button type="button" className="rounded bg-[var(--wd-primary)] px-3 py-1.5 text-[12px] text-white" onClick={submit}>
            {t('Create', 'إنشاء')}
          </button>
        </div>
      </div>
    </OfficeModal>
  );
}

'use client';

import { useEffect, useState } from 'react';
import { OfficeModal } from '@/office/shared/floating/office-modal';
import type { ValidationRule } from '../model';

const inputClass = 'mt-1 h-8 w-full rounded border border-[#d4d7da] px-2 text-[13px] outline-none focus:border-[var(--wd-primary)]';

export function OfficeDataValidationDialog({
  open, ar, rangeLabel, validation, onClose, onApply,
}: {
  open: boolean;
  ar?: boolean;
  rangeLabel: string;
  validation?: ValidationRule;
  onClose: () => void;
  /** null removes validation from the range. */
  onApply: (rule: ValidationRule | null) => void;
}) {
  const [type, setType] = useState<ValidationRule['type']>('list');
  const [listText, setListText] = useState('');
  const [min, setMin] = useState('');
  const [max, setMax] = useState('');
  const [minDate, setMinDate] = useState('');
  const [maxDate, setMaxDate] = useState('');
  const [allowBlank, setAllowBlank] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setType(validation?.type ?? 'list');
    setListText((validation?.values ?? []).join(', '));
    setMin(validation?.min !== undefined ? String(validation.min) : '');
    setMax(validation?.max !== undefined ? String(validation.max) : '');
    setMinDate(validation?.minDate ?? '');
    setMaxDate(validation?.maxDate ?? '');
    setAllowBlank(validation?.allowBlank !== false);
    setErrorMessage(validation?.errorMessage ?? '');
    setError('');
  }, [open, validation]);

  const t = (en: string, arText: string) => (ar ? arText : en);

  const submit = () => {
    const rule: ValidationRule = { type, allowBlank, errorMessage: errorMessage.trim() || undefined };
    if (type === 'list') {
      const values = listText.split(',').map((v) => v.trim()).filter(Boolean);
      if (!values.length) { setError(t('Enter at least one allowed value, or remove validation.', 'أدخل قيمة مسموحة واحدة على الأقل، أو أزل التحقق.')); return; }
      if (values.length > 50) { setError(t('Maximum 50 list values', 'الحد الأقصى 50 قيمة')); return; }
      rule.values = values;
    } else if (type === 'date') {
      rule.minDate = minDate || undefined;
      rule.maxDate = maxDate || undefined;
      if (minDate && maxDate && minDate > maxDate) { setError(t('Start date must be before end date.', 'يجب أن يكون تاريخ البدء قبل تاريخ الانتهاء.')); return; }
    } else {
      rule.min = min.trim() === '' ? undefined : Number(min);
      rule.max = max.trim() === '' ? undefined : Number(max);
      if ((rule.min !== undefined && !Number.isFinite(rule.min)) || (rule.max !== undefined && !Number.isFinite(rule.max))) {
        setError(t('Minimum and maximum must be numbers.', 'يجب أن يكون الحدان الأدنى والأقصى رقمين.'));
        return;
      }
      if (rule.min !== undefined && rule.max !== undefined && rule.min > rule.max) {
        setError(t('Minimum must not exceed maximum.', 'يجب ألا يتجاوز الحد الأدنى الحد الأقصى.'));
        return;
      }
    }
    onApply(rule);
    onClose();
  };

  return (
    <OfficeModal open={open} onClose={onClose} title={t('Data validation', 'التحقق من البيانات')} panelClassName="max-w-[460px]">
      <div className="space-y-3 p-4 text-[13px]" dir={ar ? 'rtl' : 'ltr'}>
        <div className="text-[12px] text-[#6d7278]">
          {t('Applies to', 'ينطبق على')} <span dir="ltr">{rangeLabel}</span>
        </div>
        <label className="block">
          {t('Rule type', 'نوع القاعدة')}
          <select value={type} onChange={(e) => setType(e.target.value as ValidationRule['type'])} className={inputClass}>
            <option value="list">{t('List of values', 'قائمة قيم')}</option>
            <option value="number">{t('Number', 'رقم')}</option>
            <option value="whole">{t('Whole number', 'عدد صحيح')}</option>
            <option value="text">{t('Text length', 'طول النص')}</option>
            <option value="date">{t('Date', 'تاريخ')}</option>
          </select>
        </label>
        {type === 'list' ? (
          <label className="block">
            {t('Allowed values (comma-separated)', 'القيم المسموحة (مفصولة بفواصل)')}
            <textarea value={listText} onChange={(e) => setListText(e.target.value)} className={`${inputClass} min-h-[72px] py-2`} placeholder="Yes, No, Maybe" />
          </label>
        ) : type === 'date' ? (
          <div className="grid grid-cols-2 gap-2">
            <label className="block">{t('From', 'من')}<input type="date" value={minDate} onChange={(e) => setMinDate(e.target.value)} className={inputClass} /></label>
            <label className="block">{t('To', 'إلى')}<input type="date" value={maxDate} onChange={(e) => setMaxDate(e.target.value)} className={inputClass} /></label>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            <label className="block">{t('Minimum', 'الحد الأدنى')}<input type="number" value={min} onChange={(e) => setMin(e.target.value)} className={inputClass} /></label>
            <label className="block">{t('Maximum', 'الحد الأقصى')}<input type="number" value={max} onChange={(e) => setMax(e.target.value)} className={inputClass} /></label>
          </div>
        )}
        <label className="flex items-center justify-between gap-2">
          <span>{t('Allow blank cells', 'السماح بالخلايا الفارغة')}</span>
          <input type="checkbox" checked={allowBlank} onChange={(e) => setAllowBlank(e.target.checked)} />
        </label>
        <label className="block">
          {t('Error message (optional)', 'رسالة الخطأ (اختيارية)')}
          <input value={errorMessage} onChange={(e) => setErrorMessage(e.target.value)} className={inputClass} />
        </label>
        {error ? <div className="text-[12px] text-red-600">{error}</div> : null}
        <div className="flex justify-between gap-2 pt-2">
          <button type="button" className="rounded border border-red-200 px-3 py-1.5 text-[12px] text-red-600" onClick={() => { onApply(null); onClose(); }}>
            {t('Remove validation', 'إزالة التحقق')}
          </button>
          <div className="flex gap-2">
            <button type="button" className="rounded border border-[#d4d7da] px-3 py-1.5" onClick={onClose}>{t('Cancel', 'إلغاء')}</button>
            <button type="button" className="rounded bg-[var(--wd-primary)] px-3 py-1.5 text-white" onClick={submit}>{t('Apply', 'تطبيق')}</button>
          </div>
        </div>
      </div>
    </OfficeModal>
  );
}

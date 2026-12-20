'use client';

import { useEffect, useState } from 'react';
import { OfficeModal } from '@/office/shared/floating/office-modal';
import type { SheetPrintSettings } from '../model';
import { validatePrintArea } from '../print/print-setup-logic';

const inputClass = 'mt-1 h-8 w-full rounded border border-[#d4d7da] px-2 text-[13px] outline-none focus:border-[var(--wd-primary)]';

export function OfficePrintSetupDialog({
  open, ar, settings, selectionRange, onClose, onApply, onPrint,
}: {
  open: boolean;
  ar?: boolean;
  settings?: SheetPrintSettings;
  selectionRange: string;
  onClose: () => void;
  onApply: (settings: SheetPrintSettings) => void;
  onPrint: () => void;
}) {
  const [draft, setDraft] = useState<SheetPrintSettings>({});
  const [error, setError] = useState('');
  useEffect(() => {
    if (!open) return;
    setDraft({ orientation: 'portrait', paperSize: 'A4', marginMm: 12, scalePercent: 100, printGridlines: true, ...settings });
    setError('');
  }, [open, settings]);
  const t = (en: string, arText: string) => (ar ? arText : en);
  const patch = (next: Partial<SheetPrintSettings>) => setDraft((d) => ({ ...d, ...next }));
  const submit = (print: boolean) => {
    const areaError = validatePrintArea(draft.printArea ?? '');
    if (areaError) { setError(t(areaError, 'نطاق الطباعة غير صالح')); return; }
    onApply(draft);
    onClose();
    if (print) window.setTimeout(onPrint, 60);
  };

  return (
    <OfficeModal open={open} onClose={onClose} title={t('Print setup', 'إعداد الطباعة')} panelClassName="max-w-[480px]">
      <div className="space-y-3 p-4 text-[13px]" dir={ar ? 'rtl' : 'ltr'}>
        <div className="grid grid-cols-2 gap-2">
          <label className="block">
            {t('Orientation', 'الاتجاه')}
            <select value={draft.orientation} onChange={(e) => patch({ orientation: e.target.value as SheetPrintSettings['orientation'] })} className={inputClass}>
              <option value="portrait">{t('Portrait', 'عمودي')}</option>
              <option value="landscape">{t('Landscape', 'أفقي')}</option>
            </select>
          </label>
          <label className="block">
            {t('Paper size', 'حجم الورق')}
            <select value={draft.paperSize} onChange={(e) => patch({ paperSize: e.target.value as SheetPrintSettings['paperSize'] })} className={inputClass}>
              {(['A4', 'A3', 'Letter', 'Legal'] as const).map((size) => (
                <option key={size} value={size}>{size}</option>
              ))}
            </select>
          </label>
          <label className="block">
            {t('Margins (mm)', 'الهوامش (مم)')}
            <input type="number" min={0} max={50} value={draft.marginMm ?? 12} onChange={(e) => patch({ marginMm: Number(e.target.value) })} className={inputClass} />
          </label>
          <label className="block">
            {t('Scale (%)', 'المقياس (٪)')}
            <input type="number" min={25} max={200} disabled={draft.fitToPage} value={draft.scalePercent ?? 100} onChange={(e) => patch({ scalePercent: Number(e.target.value) })} className={inputClass} />
          </label>
        </div>
        <label className="flex items-center justify-between gap-2">
          <span>{t('Fit to page', 'ملاءمة للصفحة')}</span>
          <input type="checkbox" checked={!!draft.fitToPage} onChange={(e) => patch({ fitToPage: e.target.checked })} />
        </label>
        <label className="flex items-center justify-between gap-2">
          <span>{t('Print gridlines', 'طباعة خطوط الشبكة')}</span>
          <input type="checkbox" checked={draft.printGridlines !== false} onChange={(e) => patch({ printGridlines: e.target.checked })} />
        </label>
        <label className="block">
          {t('Print area (empty = whole sheet)', 'نطاق الطباعة (فارغ = الورقة كلها)')}
          <div className="flex gap-2">
            <input value={draft.printArea ?? ''} onChange={(e) => patch({ printArea: e.target.value.toUpperCase() })} placeholder="A1:F20" dir="ltr" className={inputClass} />
            <button type="button" className="mt-1 shrink-0 rounded border border-[#d4d7da] px-2 text-[12px]" onClick={() => patch({ printArea: selectionRange })}>
              {t('Use selection', 'استخدام التحديد')}
            </button>
          </div>
        </label>
        <label className="block">
          {t('Header', 'الترويسة')}
          <input value={draft.header ?? ''} onChange={(e) => patch({ header: e.target.value })} className={inputClass} />
        </label>
        <label className="block">
          {t('Footer', 'التذييل')}
          <input value={draft.footer ?? ''} onChange={(e) => patch({ footer: e.target.value })} className={inputClass} />
        </label>
        {error ? <div className="text-[12px] text-red-600">{error}</div> : null}
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" className="rounded border border-[#d4d7da] px-3 py-1.5" onClick={onClose}>{t('Cancel', 'إلغاء')}</button>
          <button type="button" className="rounded border border-[#d4d7da] px-3 py-1.5" onClick={() => submit(false)}>{t('Save setup', 'حفظ الإعداد')}</button>
          <button type="button" className="rounded bg-[var(--wd-primary)] px-3 py-1.5 text-white" onClick={() => submit(true)}>{t('Print', 'طباعة')}</button>
        </div>
      </div>
    </OfficeModal>
  );
}

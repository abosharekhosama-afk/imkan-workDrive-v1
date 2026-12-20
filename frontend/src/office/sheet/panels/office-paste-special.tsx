'use client';

import { useEffect, useState } from 'react';
import { OfficeModal } from '@/office/shared/floating/office-modal';
import type { PasteMode } from '../clipboard/paste-special-logic';

type OfficePasteSpecialProps = {
  open: boolean;
  ar?: boolean;
  onClose: () => void;
  onApply: (mode: PasteMode) => void;
};

const MODES: { value: PasteMode; label: string; labelAr: string }[] = [
  { value: 'all', label: 'All', labelAr: 'الكل' },
  { value: 'values', label: 'Values', labelAr: 'القيم' },
  { value: 'formulas', label: 'Formulas', labelAr: 'الصيغ' },
  { value: 'formats', label: 'Formats', labelAr: 'التنسيقات' },
];

export function OfficePasteSpecial({ open, ar, onClose, onApply }: OfficePasteSpecialProps) {
  const t = (en: string, arText: string) => (ar ? arText : en);
  const [mode, setMode] = useState<PasteMode>('all');

  useEffect(() => {
    if (open) setMode('all');
  }, [open]);

  const submit = () => {
    onApply(mode);
    onClose();
  };

  return (
    <OfficeModal open={open} onClose={onClose} title={t('Paste Special', 'لصق خاص')} panelClassName="max-w-[360px]">
      <div className="space-y-3 p-4 text-[13px]" dir={ar ? 'rtl' : 'ltr'}>
        <fieldset className="space-y-2">
          <legend className="mb-2 text-[12px] font-medium text-[#30343b]">{t('Paste', 'لصق')}</legend>
          {MODES.map((item) => (
            <label key={item.value} className="flex items-center gap-2 text-[12px] text-[#30343b]">
              <input type="radio" name="paste-mode" checked={mode === item.value} onChange={() => setMode(item.value)} />
              {ar ? item.labelAr : item.label}
            </label>
          ))}
        </fieldset>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" className="rounded border px-3 py-1.5 text-[12px] hover:bg-[#f3f5f7]" onClick={onClose}>
            {t('Cancel', 'إلغاء')}
          </button>
          <button type="button" className="rounded bg-[var(--wd-primary)] px-3 py-1.5 text-[12px] text-white" onClick={submit}>
            {t('Apply', 'تطبيق')}
          </button>
        </div>
      </div>
    </OfficeModal>
  );
}

'use client';

import { useEffect, useState } from 'react';
import { OfficeModal } from '@/office/shared/floating/office-modal';

type OfficeRenameSheetDialogProps = {
  open: boolean;
  ar?: boolean;
  currentName: string;
  existingNames: string[];
  onClose: () => void;
  onRename: (name: string) => void;
};

const inputClass = 'mt-1 h-8 w-full rounded border border-[#d4d7da] px-2 text-[13px] outline-none focus:border-[var(--wd-primary)]';

export function OfficeRenameSheetDialog({ open, ar, currentName, existingNames, onClose, onRename }: OfficeRenameSheetDialogProps) {
  const t = (en: string, arText: string) => (ar ? arText : en);
  const [name, setName] = useState(currentName);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setName(currentName);
    setError('');
  }, [open, currentName]);

  const submit = () => {
    const clean = name.trim().slice(0, 80);
    if (!clean) { setError(t('Sheet name cannot be empty', 'لا يمكن أن يكون اسم الورقة فارغًا')); return; }
    if (/[\\/?*[\]:]/u.test(clean)) { setError(t('Sheet name contains invalid characters', 'يحتوي اسم الورقة على أحرف غير صالحة')); return; }
    if (existingNames.some((n) => n.toLowerCase() === clean.toLowerCase() && n !== currentName)) {
      setError(t('A sheet with this name already exists', 'توجد ورقة بهذا الاسم بالفعل'));
      return;
    }
    onRename(clean);
    onClose();
  };

  return (
    <OfficeModal open={open} onClose={onClose} title={t('Rename Sheet', 'إعادة تسمية الورقة')} panelClassName="max-w-[360px]">
      <div className="space-y-3 p-4 text-[13px]" dir={ar ? 'rtl' : 'ltr'}>
        <label className="block">{t('Sheet name', 'اسم الورقة')}<input value={name} onChange={(e) => setName(e.target.value)} className={inputClass} autoFocus /></label>
        {error ? <div className="text-[12px] text-red-600">{error}</div> : null}
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" className="rounded border px-3 py-1.5" onClick={onClose}>{t('Cancel', 'إلغاء')}</button>
          <button type="button" className="rounded bg-[var(--wd-primary)] px-3 py-1.5 text-white" onClick={submit}>{t('Rename', 'إعادة تسمية')}</button>
        </div>
      </div>
    </OfficeModal>
  );
}

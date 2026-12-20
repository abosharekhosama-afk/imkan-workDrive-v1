'use client';

import { OfficeModal } from '@/office/shared/floating/office-modal';

type OfficeSheetHelpDialogProps = {
  open: boolean;
  ar?: boolean;
  onClose: () => void;
};

export function OfficeSheetHelpDialog({ open, ar, onClose }: OfficeSheetHelpDialogProps) {
  return (
    <OfficeModal open={open} onClose={onClose} title={ar ? 'IMKAN Sheet' : 'IMKAN Sheet'} panelClassName="max-w-[480px]">
      <div className="space-y-2 p-4 text-[13px] leading-6 text-[#30343b]" dir={ar ? 'rtl' : 'ltr'}>
        {ar ? (
          <p>واجهة جداول بيانات بأسلوب Office مع التحرير والصيغ والجداول والجداول المحورية والرسوم والمرشحات والتحقق والتجميد والتعاون وتصدير XLSX.</p>
        ) : (
          <p>Professional spreadsheet workspace with editing, formulas, tables, pivot tables, charts, filters, validation, freeze panes, collaboration, and XLSX export.</p>
        )}
        {ar ? (
          <p>صيغ المصفوفات: الدوال الديناميكية مثل FILTER وSORT وUNIQUE وSEQUENCE تنسكب تلقائيًا في الخلايا الفارغة المجاورة (وإذا كانت محجوبة يظهر ‎#SPILL!‎)، ويمكن الرجوع إلى الانسكاب بصيغة مثل ‎=SUM(C1#)‎. ولإدخال صيغة مصفوفة كلاسيكية حدّد النطاق ثم اضغط Ctrl+Shift+Enter فتُعرض الصيغة بين قوسين {'{=...}'}.</p>
        ) : (
          <p>Array formulas: dynamic functions such as FILTER, SORT, UNIQUE and SEQUENCE spill into neighbouring empty cells (blocked spills show #SPILL!), and a spill can be referenced as =SUM(C1#). For a classic array formula, select the range and press Ctrl+Shift+Enter; it is shown as {'{=...}'}.</p>
        )}
        <button type="button" className="mt-2 rounded border px-3 py-1.5 text-[12px]" onClick={onClose}>{ar ? 'إغلاق' : 'Close'}</button>
      </div>
    </OfficeModal>
  );
}

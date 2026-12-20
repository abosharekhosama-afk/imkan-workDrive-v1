'use client';

import type { ReactNode } from 'react';
import { NUMBER_FORMAT_OPTIONS } from './format-display';
import type { CellFormat, NumberFormat } from './model';

export type SheetRibbonTab = 'home' | 'insert' | 'formulas' | 'data' | 'layout' | 'review' | 'view';

type SheetRibbonProps = {
  ar?: boolean;
  onCleaning?: () => void;
  onWhatIf?: () => void;
  onProtection?: () => void;
  onExternalData?: () => void;
  onImage?: () => void;
  onSparkline?: () => void;
  onPrintPreview?: () => void;
  tab: SheetRibbonTab;
  onTabChange: (tab: SheetRibbonTab) => void;
  format?: CellFormat;
  canUndo: boolean;
  canRedo: boolean;
  gridlines: boolean;
  paintActive: boolean;
  fontFamily: string;
  fontSize: number;
  numberFormat: NumberFormat;
  verticalAlign: 'top' | 'middle' | 'bottom';
  wrap: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onCopy: () => void;
  onCut: () => void;
  onPaste: () => void;
  onPasteSpecial: () => void;
  onClear: () => void;
  onPaint: () => void;
  onBold: () => void;
  onItalic: () => void;
  onUnderline: () => void;
  onStrike: () => void;
  onColor: (v: string) => void;
  onBg: (v: string) => void;
  onAlign: (v: 'start' | 'center' | 'end') => void;
  onVerticalAlign: (v: 'top' | 'middle' | 'bottom') => void;
  onWrap: (v: boolean) => void;
  onNumberFormat: (v: NumberFormat) => void;
  onDecimalIncrease: () => void;
  onDecimalDecrease: () => void;
  onBorder: () => void;
  onMerge: () => void;
  onUnmerge: () => void;
  onAutoSum: () => void;
  onFillDown: () => void;
  onFind: () => void;
  onReplace: () => void;
  onOpenFunctions: () => void;
  onTable: () => void;
  onPivot: () => void;
  onChart: (type: 'column' | 'bar' | 'line' | 'pie' | 'area' | 'scatter') => void;
  onInsertRows: () => void;
  onDeleteRows: () => void;
  onInsertColumns: () => void;
  onDeleteColumns: () => void;
  onSortAsc: () => void;
  onSortDesc: () => void;
  onFilter: () => void;
  onValidation: () => void;
  onConditional: () => void;
  onNamedRange: () => void;
  onRemoveDuplicates: () => void;
  onTextToColumns: () => void;
  onCellNote: () => void;
  onFreezeTopRow: () => void;
  onFreezeFirstColumn: () => void;
  onFreezePanes: () => void;
  onGridlines: () => void;
  onHideRow: () => void;
  onHideColumn: () => void;
  onUnhideRows: () => void;
  onUnhideColumns: () => void;
  onAutoFitColumn: () => void;
  fontFamilyControl: ReactNode;
  fontSizeControl: ReactNode;
  textColorControl: ReactNode;
  fillColorControl: ReactNode;
};

const TABS: [SheetRibbonTab, string, string][] = [
  ['home', 'Home', 'الرئيسية'],
  ['insert', 'Insert', 'إدراج'],
  ['formulas', 'Formulas', 'الصيغ'],
  ['data', 'Data', 'بيانات'],
  ['layout', 'Layout', 'تخطيط'],
  ['review', 'Review', 'مراجعة'],
  ['view', 'View', 'عرض'],
];
const NUMBER_FORMAT_AR: Record<string, string> = {
  general: 'عام', number: 'رقم', currency: 'عملة', accounting: 'محاسبة',
  percent: 'نسبة مئوية', date: 'تاريخ', time: 'وقت', datetime: 'تاريخ ووقت', scientific: 'علمي',
};

function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="sheet-group">
      <div className="sheet-group-cmds">{children}</div>
      <div className="sheet-group-label">{label}</div>
    </div>
  );
}

function Divider() {
  return <span className="sheet-divider" />;
}

function Btn({ label, title, onClick, active, disabled, glyph }: { label: string; title?: string; onClick?: () => void; active?: boolean; disabled?: boolean; glyph?: string }) {
  return (
    <button
      type="button"
      title={title ?? label}
      aria-pressed={active || undefined}
      disabled={disabled || !onClick}
      onClick={onClick}
      className="sheet-cmd"
    >
      <span className="sheet-cmd-glyph" aria-hidden="true">{glyph ?? label.slice(0, 1)}</span>
      <span className="whitespace-nowrap leading-none">{label}</span>
    </button>
  );
}

export function SheetRibbon(p: SheetRibbonProps) {
  const t = (en: string, arText: string) => (p.ar ? arText : en);
  return (
    <div className="sheet-ribbon">
      <div className="sheet-ribbon-tabs" role="tablist">
        {TABS.map(([id, label, labelAr]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={p.tab === id}
            onClick={() => p.onTabChange(id)}
            className="sheet-ribbon-tab"
          >
            {p.ar ? labelAr : label}
          </button>
        ))}
      </div>
      <div className="sheet-ribbon-body">
        {p.tab === 'home' ? (
          <>
            <Group label={t("Clipboard", "الحافظة")}>
              <Btn label={t("Cut", "قص")} glyph="X" onClick={p.onCut} />
              <Btn label={t("Copy", "نسخ")} glyph="C" onClick={p.onCopy} />
              <Btn label={t("Paste", "لصق")} glyph="P" onClick={p.onPaste} />
              <Btn label={t("Special", "خاص")} title={t("Paste Special", "لصق خاص")} glyph="S" onClick={p.onPasteSpecial} />
              <Btn label={t("Painter", "نسخ التنسيق")} glyph="F" onClick={p.onPaint} active={p.paintActive} />
            </Group>
            <Divider />
            <Group label={t("Font", "الخط")}>
              {p.fontFamilyControl}
              {p.fontSizeControl}
              <Btn label={t("Bold", "عريض")} onClick={p.onBold} active={!!p.format?.bold} />
              <Btn label={t("Italic", "مائل")} onClick={p.onItalic} active={!!p.format?.italic} />
              <Btn label={t("Underline", "تسطير")} onClick={p.onUnderline} active={!!p.format?.underline} />
              <Btn label={t("Strike", "شطب")} onClick={p.onStrike} active={!!p.format?.strike} />
              {p.textColorControl}
              {p.fillColorControl}
            </Group>
            <Divider />
            <Group label={t("Alignment", "المحاذاة")}>
              <Btn label={t("Left", "يسار")} onClick={() => p.onAlign('start')} active={p.format?.align === 'start' || !p.format?.align} />
              <Btn label={t("Center", "وسط")} onClick={() => p.onAlign('center')} active={p.format?.align === 'center'} />
              <Btn label={t("Right", "يمين")} onClick={() => p.onAlign('end')} active={p.format?.align === 'end'} />
              <Btn label={t("Top", "أعلى")} onClick={() => p.onVerticalAlign('top')} active={p.verticalAlign === 'top'} />
              <Btn label={t("Middle", "منتصف")} onClick={() => p.onVerticalAlign('middle')} active={p.verticalAlign === 'middle'} />
              <Btn label={t("Bottom", "أسفل")} onClick={() => p.onVerticalAlign('bottom')} active={p.verticalAlign === 'bottom'} />
              <Btn label={t("Wrap", "التفاف")} onClick={() => p.onWrap(!p.wrap)} active={p.wrap} />
              <Btn label={t("Merge", "دمج")} onClick={p.onMerge} />
            </Group>
            <Divider />
            <Group label={t("Number", "الرقم")}>
              <select
                aria-label={t("Number format", "تنسيق الرقم")}
                value={p.numberFormat}
                onChange={(e) => p.onNumberFormat(e.target.value as NumberFormat)}
                className="sheet-combo max-w-[120px]"
              >
                {NUMBER_FORMAT_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>{p.ar ? (NUMBER_FORMAT_AR[opt.value] ?? opt.label) : opt.label}</option>
                ))}
              </select>
              <Btn label=".0+" title={t("Increase decimal", "زيادة المنازل العشرية")} onClick={p.onDecimalIncrease} />
              <Btn label=".0-" title={t("Decrease decimal", "تقليل المنازل العشرية")} onClick={p.onDecimalDecrease} />
            </Group>
            <Divider />
            <Group label={t("Editing", "تحرير")}>
              <Btn label={t("AutoSum", "جمع تلقائي")} onClick={p.onAutoSum} />
              <Btn label={t("Fill", "تعبئة")} onClick={p.onFillDown} />
              <Btn label={t("Clear", "مسح")} onClick={p.onClear} />
              <Btn label={t("Find", "بحث")} onClick={p.onFind} />
              <Btn label={t("Replace", "استبدال")} onClick={p.onReplace} />
            </Group>
          </>
        ) : null}
        {p.tab === 'insert' ? (
          <>
            <Group label={t("Tables", "جداول")}>
              <Btn label={t("Table", "جدول")} onClick={p.onTable} />
              <Btn label={t("Pivot", "محوري")} onClick={p.onPivot} />
            </Group>
            <Divider />
            <Group label={t("Charts", "مخططات")}>
              <Btn label={t("Column", "أعمدة")} onClick={() => p.onChart('column')} />
              <Btn label={t("Bar", "أشرطة")} onClick={() => p.onChart('bar')} />
              <Btn label={t("Line", "خطي")} onClick={() => p.onChart('line')} />
              <Btn label={t("Pie", "دائري")} onClick={() => p.onChart('pie')} />
              <Btn label={t("Area", "مساحي")} onClick={() => p.onChart('area')} />
              <Btn label={t("Scatter", "مبعثر")} onClick={() => p.onChart('scatter')} />
            </Group>
            <Divider />
            <Group label={t("Media", "وسائط")}>
              <Btn label={t("Image", "صورة")} glyph="▧" onClick={p.onImage} />
              <Btn label={t("Sparkline", "خط مصغر")} glyph="∿" onClick={p.onSparkline} />
            </Group>
            <Divider />
            <Group label={t("Rows / Columns", "صفوف / أعمدة")}>
              <Btn label={t("Insert Row", "إدراج صف")} onClick={p.onInsertRows} />
              <Btn label={t("Delete Row", "حذف صف")} onClick={p.onDeleteRows} />
              <Btn label={t("Insert Col", "إدراج عمود")} onClick={p.onInsertColumns} />
              <Btn label={t("Delete Col", "حذف عمود")} onClick={p.onDeleteColumns} />
            </Group>
          </>
        ) : null}
        {p.tab === 'formulas' ? (
          <>
            <Group label={t("Function Library", "مكتبة الدوال")}>
              <Btn label={t("Insert Function", "إدراج دالة")} onClick={p.onOpenFunctions} />
              <Btn label={t("AutoSum", "جمع تلقائي")} onClick={p.onAutoSum} />
            </Group>
            <Divider />
            <Group label={t("Defined Names", "أسماء معرّفة")}>
              <Btn label={t("Named Range", "نطاق مسمى")} onClick={p.onNamedRange} />
            </Group>
          </>
        ) : null}
        {p.tab === 'data' ? (
          <>
            <Group label={t("Sort & Filter", "فرز وتصفية")}>
              <Btn label={t("Sort A→Z", "فرز تصاعدي")} onClick={p.onSortAsc} />
              <Btn label={t("Sort Z→A", "فرز تنازلي")} onClick={p.onSortDesc} />
              <Btn label={t("Filter", "تصفية")} onClick={p.onFilter} />
            </Group>
            <Divider />
            <Group label={t("Data Tools", "أدوات البيانات")}>
              <Btn label={t("Validation", "التحقق")} onClick={p.onValidation} />
              <Btn label={t("Conditional", "شرطي")} onClick={p.onConditional} />
              <Btn label={t("Dedupe", "إزالة التكرار")} title={t("Remove Duplicates", "إزالة التكرارات")} onClick={p.onRemoveDuplicates} />
              <Btn label={t("Text→Cols", "نص إلى أعمدة")} title={t("Text to Columns", "تقسيم النص إلى أعمدة")} onClick={p.onTextToColumns} />
              <Btn label={t("Clean", "تنظيف")} title={t("Data cleaning", "تنظيف البيانات")} glyph="✦" onClick={p.onCleaning} />
            </Group>
            <Divider />
            <Group label={t("What-If", "ماذا لو")}>
              <Btn label={t("Goal Seek", "البحث عن هدف")} glyph="◎" onClick={p.onWhatIf} />
              <Btn label={t("Import CSV", "استيراد CSV")} glyph="⇩" onClick={p.onExternalData} />
            </Group>
          </>
        ) : null}
        {p.tab === 'review' ? (
          <>
            <Group label={t("Comments", "تعليقات")}>
              <Btn label={t("Note", "ملاحظة")} title={t("Cell note", "ملاحظة خلية")} onClick={p.onCellNote} />
            </Group>
            <Divider />
            <Group label={t("Protect", "حماية")}>
              <Btn label={t("Protect Sheet", "حماية الورقة")} glyph="⚿" onClick={p.onProtection} />
            </Group>
          </>
        ) : null}
        {p.tab === 'layout' ? (
          <>
            <Group label={t("Dimensions", "الأبعاد")}>
              <Btn label={t("AutoFit Col", "ملاءمة العمود")} onClick={p.onAutoFitColumn} />
              <Btn label={t("Hide Row", "إخفاء صف")} onClick={p.onHideRow} />
              <Btn label={t("Hide Col", "إخفاء عمود")} onClick={p.onHideColumn} />
              <Btn label={t("Unhide Rows", "إظهار الصفوف")} onClick={p.onUnhideRows} />
              <Btn label={t("Unhide Cols", "إظهار الأعمدة")} onClick={p.onUnhideColumns} />
            </Group>
            <Divider />
            <Group label={t("Freeze Panes", "تجميد الأجزاء")}>
              <Btn label={t("Top Row", "الصف العلوي")} onClick={p.onFreezeTopRow} />
              <Btn label={t("First Col", "العمود الأول")} onClick={p.onFreezeFirstColumn} />
              <Btn label={t("Both", "كلاهما")} onClick={p.onFreezePanes} />
            </Group>
            <Divider />
            <Group label={t("Cells", "خلايا")}>
              <Btn label={t("Merge", "دمج")} onClick={p.onMerge} />
              <Btn label={t("Unmerge", "إلغاء الدمج")} onClick={p.onUnmerge} />
              <Btn label={t("Borders", "حدود")} onClick={p.onBorder} />
            </Group>
          </>
        ) : null}
        {p.tab === 'view' ? (
          <>
            <Group label={t("Show", "إظهار")}>
              <Btn label={t("Gridlines", "خطوط الشبكة")} onClick={p.onGridlines} active={p.gridlines} />
              <Btn label={t("Print Preview", "معاينة الطباعة")} glyph="⎙" onClick={p.onPrintPreview} />
            </Group>
            <Divider />
            <Group label={t("History", "السجل")}>
              <Btn label={t("Undo", "تراجع")} onClick={p.onUndo} disabled={!p.canUndo} />
              <Btn label={t("Redo", "إعادة")} onClick={p.onRedo} disabled={!p.canRedo} />
            </Group>
          </>
        ) : null}
      </div>
    </div>
  );
}

'use client';

import { useRef, useState } from 'react';
import {
  FormulaAutocompletePopover,
  OfficeColorPicker,
  OfficePopover,
  useFormulaAutocompleteKeyboard,
} from '@/office/shared/floating';
import {
  applyAutocompleteInsert,
  buildAutocompleteInsert,
  formulaAutocompleteSuggestions,
} from './formula-autocomplete';
import type { CellFormat, NumberFormat } from './model';
import { SheetRibbon, type SheetRibbonTab } from './sheet-ribbon';

/**
 * Existing Sheet ribbon + formula bar, split out of the old ZohoSheetChrome so
 * OfficeZohoShell owns the title/menus/rail/status and this stays the toolbar
 * slot (ribbon) and the formula bar above the grid in the canvas.
 */
export type SheetZohoToolbarProps = {
  ar?: boolean;
  gridlines: boolean;
  canUndo: boolean;
  canRedo: boolean;
  fontFamily: string;
  fontSize: number;
  numberFormat: NumberFormat;
  verticalAlign: 'top' | 'middle' | 'bottom';
  wrap: boolean;
  paintActive: boolean;
  cellFormat?: CellFormat;
  ribbonTab: SheetRibbonTab;
  onRibbonTabChange: (tab: SheetRibbonTab) => void;
  onOpenFunctions: () => void;
  onFindReplace: (mode: 'find' | 'replace') => void;
  onAutoSum: () => void;
  onSortAsc: () => void;
  onSortDesc: () => void;
  onDecimalIncrease: () => void;
  onDecimalDecrease: () => void;
  onUnmerge: () => void;
  onFillDown: () => void;
  onChartType: (type: 'column' | 'bar' | 'line' | 'pie' | 'area' | 'scatter') => void;
  onFreezeTopRow: () => void;
  onFreezeFirstColumn: () => void;
  onAutoFitColumn: () => void;
  onFontFamily: (v: string) => void;
  onFontSize: (v: number) => void;
  onNumberFormat: (v: NumberFormat) => void;
  onVerticalAlign: (v: 'top' | 'middle' | 'bottom') => void;
  onWrap: (v: boolean) => void;
  onUndo: () => void;
  onRedo: () => void;
  onCopy: () => void;
  onCut: () => void;
  onPaste: () => void;
  onPasteSpecial: () => void;
  onClear: () => void;
  onPaint: () => void;
  onBorder: () => void;
  onBold: () => void;
  onItalic: () => void;
  onUnderline: () => void;
  onStrike: () => void;
  onColor: (v: string) => void;
  onBg: (v: string) => void;
  onAlign: (v: 'start' | 'center' | 'end') => void;
  onMerge: () => void;
  onFilter: () => void;
  onValidation: () => void;
  onConditional: () => void;
  onNamedRange: () => void;
  onTable: () => void;
  onPivot: () => void;
  onFreeze: () => void;
  onGridlines: () => void;
  onInsertRows: () => void;
  onDeleteRows: () => void;
  onInsertColumns: () => void;
  onDeleteColumns: () => void;
  onHideRow: () => void;
  onHideColumn: () => void;
  onUnhideRows: () => void;
  onUnhideColumns: () => void;
  onRemoveDuplicates: () => void;
  onTextToColumns: () => void;
  onCellNote: () => void;
  onCleaning?: () => void;
  onWhatIf?: () => void;
  onProtection?: () => void;
  onExternalData?: () => void;
  onImage?: () => void;
  onSparkline?: () => void;
  onPrintPreview?: () => void;
};

const fonts = ['Roboto', 'Zoho Puvi', 'Lato', 'Open Sans', 'Droid Sans', 'Droid Serif', 'Liberation Serif', 'Patrick Hand', 'Roboto Mono', 'Roboto Slab', 'Source Sans Pro', 'Ubuntu'];

export function SheetZohoToolbar(p: SheetZohoToolbarProps) {
  const [fontOpen, setFontOpen] = useState(false);
  const [sizeOpen, setSizeOpen] = useState(false);
  const [textColorOpen, setTextColorOpen] = useState(false);
  const [fillColorOpen, setFillColorOpen] = useState(false);
  const fontAnchorRef = useRef<HTMLButtonElement>(null);
  const sizeAnchorRef = useRef<HTMLButtonElement>(null);
  const textColorAnchorRef = useRef<HTMLButtonElement>(null);
  const fillColorAnchorRef = useRef<HTMLButtonElement>(null);

  return (
    <div className="print:hidden min-w-0 overflow-x-auto" dir={p.ar ? 'rtl' : 'ltr'}>
      <SheetRibbon
        ar={p.ar}
        onCleaning={p.onCleaning}
        onWhatIf={p.onWhatIf}
        onProtection={p.onProtection}
        onExternalData={p.onExternalData}
        onImage={p.onImage}
        onSparkline={p.onSparkline}
        onPrintPreview={p.onPrintPreview}
        tab={p.ribbonTab}
        onTabChange={p.onRibbonTabChange}
        format={p.cellFormat}
        canUndo={p.canUndo}
        canRedo={p.canRedo}
        gridlines={p.gridlines}
        paintActive={p.paintActive}
        fontFamily={p.fontFamily}
        fontSize={p.fontSize}
        numberFormat={p.numberFormat}
        verticalAlign={p.verticalAlign}
        wrap={p.wrap}
        onUndo={p.onUndo}
        onRedo={p.onRedo}
        onCopy={p.onCopy}
        onCut={p.onCut}
        onPaste={p.onPaste}
        onPasteSpecial={p.onPasteSpecial}
        onClear={p.onClear}
        onPaint={p.onPaint}
        onBold={p.onBold}
        onItalic={p.onItalic}
        onUnderline={p.onUnderline}
        onStrike={p.onStrike}
        onColor={p.onColor}
        onBg={p.onBg}
        onAlign={p.onAlign}
        onVerticalAlign={p.onVerticalAlign}
        onWrap={p.onWrap}
        onNumberFormat={p.onNumberFormat}
        onDecimalIncrease={p.onDecimalIncrease}
        onDecimalDecrease={p.onDecimalDecrease}
        onBorder={p.onBorder}
        onMerge={p.onMerge}
        onUnmerge={p.onUnmerge}
        onAutoSum={p.onAutoSum}
        onFillDown={p.onFillDown}
        onFind={() => p.onFindReplace('find')}
        onReplace={() => p.onFindReplace('replace')}
        onOpenFunctions={p.onOpenFunctions}
        onTable={p.onTable}
        onPivot={p.onPivot}
        onChart={p.onChartType}
        onInsertRows={p.onInsertRows}
        onDeleteRows={p.onDeleteRows}
        onInsertColumns={p.onInsertColumns}
        onDeleteColumns={p.onDeleteColumns}
        onSortAsc={p.onSortAsc}
        onSortDesc={p.onSortDesc}
        onFilter={p.onFilter}
        onValidation={p.onValidation}
        onConditional={p.onConditional}
        onNamedRange={p.onNamedRange}
        onRemoveDuplicates={p.onRemoveDuplicates}
        onTextToColumns={p.onTextToColumns}
        onCellNote={p.onCellNote}
        onFreezeTopRow={p.onFreezeTopRow}
        onFreezeFirstColumn={p.onFreezeFirstColumn}
        onFreezePanes={p.onFreeze}
        onGridlines={p.onGridlines}
        onHideRow={p.onHideRow}
        onHideColumn={p.onHideColumn}
        onUnhideRows={p.onUnhideRows}
        onUnhideColumns={p.onUnhideColumns}
        onAutoFitColumn={p.onAutoFitColumn}
        fontFamilyControl={(
          <div className="relative">
            <button ref={fontAnchorRef} type="button" onClick={() => { setFontOpen((v) => !v); setSizeOpen(false); }} className="sheet-combo min-w-[108px] justify-between">{p.fontFamily}</button>
            <OfficePopover open={fontOpen} onClose={() => setFontOpen(false)} anchorRef={fontAnchorRef} className="max-h-[280px] overflow-auto py-1">
              {fonts.map((f) => (
                <button key={f} type="button" onClick={() => { p.onFontFamily(f); setFontOpen(false); }} className={`block w-full px-3 py-2 text-left text-[14px] hover:bg-[#f2f4f6] ${f === p.fontFamily ? 'font-semibold' : ''}`}>{f}</button>
              ))}
            </OfficePopover>
          </div>
        )}
        fontSizeControl={(
          <div className="relative">
            <button ref={sizeAnchorRef} type="button" onClick={() => { setSizeOpen((v) => !v); setFontOpen(false); }} className="sheet-combo min-w-[48px] justify-center">{p.fontSize}</button>
            <OfficePopover open={sizeOpen} onClose={() => setSizeOpen(false)} anchorRef={sizeAnchorRef} className="p-1">
              <div className="grid w-[140px] grid-cols-4">
                {[8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 32].map((s) => (
                  <button key={s} type="button" onClick={() => { p.onFontSize(s); setSizeOpen(false); }} className="rounded px-2 py-2 text-[12px] hover:bg-[#f2f4f6]">{s}</button>
                ))}
              </div>
            </OfficePopover>
          </div>
        )}
        textColorControl={(
          <>
            <button ref={textColorAnchorRef} type="button" aria-label={p.ar ? 'لون النص' : 'Text color'} aria-haspopup="dialog" aria-expanded={textColorOpen} title={p.ar ? 'لون النص' : 'Text color'} className="grid h-8 w-8 place-items-center rounded hover:bg-[#eef1f4]" onClick={() => setTextColorOpen(true)}><span className="text-[15px] font-bold" style={{ color: p.cellFormat?.color ?? '#e21d3e' }}>A</span></button>
            <OfficeColorPicker open={textColorOpen} onClose={() => setTextColorOpen(false)} anchorRef={textColorAnchorRef} title={p.ar ? 'لون النص' : 'Text Color'} onPick={p.onColor} />
          </>
        )}
        fillColorControl={(
          <>
            <button ref={fillColorAnchorRef} type="button" aria-label={p.ar ? 'لون التعبئة' : 'Fill color'} aria-haspopup="dialog" aria-expanded={fillColorOpen} title={p.ar ? 'لون التعبئة' : 'Fill color'} className="grid h-8 w-8 place-items-center rounded hover:bg-[#eef1f4]" onClick={() => setFillColorOpen(true)}><span className="h-4 w-5 border-b-2 border-[#e6c900]" style={{ background: p.cellFormat?.background ?? '#fff' }} /></button>
            <OfficeColorPicker open={fillColorOpen} onClose={() => setFillColorOpen(false)} anchorRef={fillColorAnchorRef} title={p.ar ? 'لون التعبئة' : 'Fill Color'} onPick={p.onBg} />
          </>
        )}
      />
    </div>
  );
}

export type SheetFormulaBarProps = {
  ar?: boolean;
  selected: string;
  formulaValue: string;
  display: string;
  onFormulaChange: (v: string) => void;
  onFormulaCommit: (move?: 'enter' | 'tab' | 'shift-tab' | 'cancel') => void;
  onBeginEdit: () => void;
  onOpenFunctions: () => void;
  onNameBoxSubmit?: (value: string) => void;
  customFunctions?: Array<{ name: string; params: string[]; description?: string }>;
};

export function SheetFormulaBar(p: SheetFormulaBarProps) {
  const [acOpen, setAcOpen] = useState(false);
  const [acIndex, setAcIndex] = useState(0);
  const [cursor, setCursor] = useState(0);
  const [anchorEl, setAnchorEl] = useState<HTMLDivElement | null>(null);
  const formulaInputRef = useRef<HTMLInputElement>(null);
  const ac = formulaAutocompleteSuggestions(p.formulaValue, Math.min(cursor, p.formulaValue.length), p.customFunctions ?? []);
  const acHandleKey = useFormulaAutocompleteKeyboard(acOpen, ac.matches.length, acIndex, setAcIndex, () => {
    const match = ac.matches[acIndex];
    if (!match) return;
    const built = buildAutocompleteInsert(p.formulaValue, Math.min(cursor, p.formulaValue.length), match.name);
    p.onFormulaChange(applyAutocompleteInsert(p.formulaValue, built));
    setAcOpen(false);
  }, () => setAcOpen(false));
  const showAc = (value: string) => formulaAutocompleteSuggestions(value, value.length, p.customFunctions ?? []).matches.length > 0;

  return (
    <div className="sheet-formula print:hidden" dir="ltr">
      <input
        className="sheet-namebox"
        aria-label={p.ar ? 'مربع الاسم' : 'Name box'}
        defaultValue={p.selected}
        key={p.selected}
        title={p.ar ? 'اكتب مرجع خلية أو اسم نطاق ثم Enter' : 'Type a cell reference or named range, then Enter'}
        onKeyDown={(e) => {
          if (e.key === 'Enter') { e.preventDefault(); p.onNameBoxSubmit?.((e.target as HTMLInputElement).value); (e.target as HTMLInputElement).blur(); }
          if (e.key === 'Escape') { (e.target as HTMLInputElement).value = p.selected; (e.target as HTMLInputElement).blur(); }
        }}
      />
      <div className="sheet-fx">fx</div>
      <div ref={setAnchorEl} className="sheet-formula-input relative min-w-0">
        <input
          ref={formulaInputRef}
          aria-label={p.ar ? 'شريط الصيغة' : 'Formula bar'}
          value={p.formulaValue}
          placeholder={p.display || (p.ar ? 'أدخل قيمة أو صيغة' : 'Enter value or formula')}
          onFocus={() => { p.onBeginEdit(); setAcOpen(showAc(p.formulaValue)); }}
          onSelect={(e) => setCursor((e.target as HTMLInputElement).selectionStart ?? 0)}
          onChange={(e) => {
            setCursor(e.target.selectionStart ?? e.target.value.length);
            p.onFormulaChange(e.target.value);
            setAcOpen(showAc(e.target.value));
            setAcIndex(0);
          }}
          onKeyDown={(e) => {
            if (acHandleKey(e)) return;
            if (e.key === 'Enter') { e.preventDefault(); p.onFormulaCommit('enter'); setAcOpen(false); }
            else if (e.key === 'Escape') { e.preventDefault(); p.onFormulaCommit('cancel'); setAcOpen(false); }
            else if (e.key === 'Tab') { e.preventDefault(); p.onFormulaCommit(e.shiftKey ? 'shift-tab' : 'tab'); setAcOpen(false); }
          }}
        />
        <FormulaAutocompletePopover
          open={acOpen}
          anchorEl={anchorEl}
          matches={ac.matches}
          activeIndex={acIndex}
          onPick={(fn) => {
            const built = buildAutocompleteInsert(p.formulaValue, Math.min(cursor, p.formulaValue.length), fn.name);
            p.onFormulaChange(applyAutocompleteInsert(p.formulaValue, built));
            setAcOpen(false);
            formulaInputRef.current?.focus();
          }}
          onHover={setAcIndex}
          onClose={() => setAcOpen(false)}
        />
      </div>
      <button type="button" className="sheet-formula-action" aria-label={p.ar ? 'OK إدخال' : 'OK Enter'} title={p.ar ? 'إدخال' : 'Enter'} onClick={() => p.onFormulaCommit()}>OK</button>
      <button type="button" className="sheet-formula-action" title={p.ar ? 'إلغاء' : 'Cancel'} onClick={() => p.onFormulaCommit('cancel')}>{p.ar ? 'إلغاء' : 'Cancel'}</button>
      <button type="button" className="sheet-formula-action" aria-label={p.ar ? 'fx إدراج دالة' : 'fx Insert function'} title={p.ar ? 'إدراج دالة' : 'Insert function'} onClick={p.onOpenFunctions}>fx</button>
    </div>
  );
}

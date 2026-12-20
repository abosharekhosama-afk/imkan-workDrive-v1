import { parseKey, type SheetPrintSettings } from '../model.ts';

export const DEFAULT_PRINT_SETTINGS: Required<
  Pick<SheetPrintSettings, 'orientation' | 'paperSize' | 'marginMm' | 'scalePercent'>
> = { orientation: 'portrait', paperSize: 'A4', marginMm: 12, scalePercent: 100 };

const cssString = (value: string) => `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/[\n\r]/g, ' ')}"`;

/**
 * Print stylesheet for the sheet grid: @page size/orientation/margins,
 * header/footer margin boxes, optional print-area clipping (cells outside
 * the area are hidden via data-row/data-col), gridlines and fit/scale.
 * Repeat-rows cannot be honoured by the div grid in print; the setting is
 * stored on the sheet for exporters and not faked here.
 */
export function printSetupCss(settings: SheetPrintSettings | undefined): string {
  const s = { ...DEFAULT_PRINT_SETTINGS, ...(settings ?? {}) };
  const margin = Math.max(0, Math.min(50, s.marginMm));
  const scale = s.fitToPage ? 0.72 : Math.max(25, Math.min(200, s.scalePercent)) / 100;
  const parts: string[] = [
    `@page { size: ${s.paperSize} ${s.orientation}; margin: ${margin}mm;` +
      (s.header ? ` @top-center { content: ${cssString(s.header)}; font-size: 11px; color: #444; }` : '') +
      (s.footer ? ` @bottom-center { content: ${cssString(s.footer)}; font-size: 11px; color: #444; }` : '') +
      ' }',
    '@media print {',
    `  .imkan-sheet .sheet-grid { zoom: ${scale}; }`,
  ];
  if (s.printGridlines === false) {
    parts.push('  .imkan-sheet .sheet-cell { border-color: transparent !important; }');
  }
  const area = s.printArea?.trim();
  if (area) {
    const [start, end] = area.split(':');
    const a = parseKey(start);
    const b = parseKey(end ?? start);
    if (a && b) {
      const r0 = Math.min(a.row, b.row);
      const r1 = Math.max(a.row, b.row);
      const c0 = Math.min(a.col, b.col);
      const c1 = Math.max(a.col, b.col);
      const hideRows: string[] = [];
      for (let r = 0; r < 100; r++) if (r < r0 || r > r1) hideRows.push(`[data-row="${r}"]`);
      const hideCols: string[] = [];
      for (let c = 0; c < 26; c++) if (c < c0 || c > c1) hideCols.push(`[data-col="${c}"]`);
      if (hideRows.length) {
        parts.push(`  .imkan-sheet .sheet-cell:is(${hideRows.join(',')}) { display: none !important; }`);
      }
      if (hideCols.length) {
        parts.push(`  .imkan-sheet .sheet-cell:is(${hideCols.join(',')}) { display: none !important; }`);
      }
    }
  }
  parts.push('}');
  return parts.join('\n');
}

export function validatePrintArea(area: string): string | null {
  if (!area.trim()) return null;
  const [start, end] = area.trim().split(':');
  if (!parseKey(start) || !parseKey(end ?? start)) return 'Invalid print area';
  return null;
}

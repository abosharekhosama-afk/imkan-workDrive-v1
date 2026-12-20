import { cellKey, parseKey, type Sheet, type SheetPrintSettings } from '../model.ts';
import { DEFAULT_PRINT_SETTINGS } from './print-setup-logic.ts';

/**
 * Paginated print preview model: applies paper size, orientation, margins,
 * scale/fit, print area, repeat rows and header/footer placeholders.
 */
export const PAPER_MM: Record<string, { width: number; height: number }> = {
  A4: { width: 210, height: 297 },
  A3: { width: 297, height: 420 },
  Letter: { width: 216, height: 279 },
  Legal: { width: 216, height: 356 },
};
const PX_PER_MM = 96 / 25.4;
const DEFAULT_COL_PX = 112;
const DEFAULT_ROW_PX = 28;

export type PrintPage = {
  index: number;
  total: number;
  rows: number[];
  cols: number[];
  header: string;
  footer: string;
};
export type PrintPreview = {
  pages: PrintPage[];
  orientation: 'portrait' | 'landscape';
  paperSize: string;
  scalePercent: number;
  pageWidthMm: number;
  pageHeightMm: number;
  marginMm: number;
  repeatRows: number;
  gridlines: boolean;
};

export function usedRange(sheet: Sheet): { r0: number; r1: number; c0: number; c1: number } {
  let r1 = 0, c1 = 0, found = false;
  for (const [key, cell] of Object.entries(sheet.cells)) {
    if (!cell || (cell.value === null && !cell.formula)) continue;
    const p = parseKey(key);
    if (!p) continue;
    found = true;
    r1 = Math.max(r1, p.row);
    c1 = Math.max(c1, p.col);
  }
  for (const image of sheet.images ?? []) {
    found = true;
    r1 = Math.max(r1, image.anchor.row + Math.ceil(image.height / DEFAULT_ROW_PX));
    c1 = Math.max(c1, image.anchor.col + Math.ceil(image.width / DEFAULT_COL_PX));
  }
  return { r0: 0, r1: found ? r1 : 0, c0: 0, c1: found ? c1 : 0 };
}

export function substituteHeaderFooter(
  template: string | undefined,
  page: number,
  total: number,
  sheetName: string,
  date = new Date(),
): string {
  if (!template) return '';
  return template
    .replace(/&P/g, String(page))
    .replace(/&N/g, String(total))
    .replace(/&A/g, sheetName)
    .replace(/&D/g, date.toISOString().slice(0, 10))
    .replace(/&T/g, date.toISOString().slice(11, 16));
}

export function buildPrintPreview(sheet: Sheet, settingsOverride?: SheetPrintSettings): PrintPreview {
  const s = { ...DEFAULT_PRINT_SETTINGS, ...(sheet.printSettings ?? {}), ...(settingsOverride ?? {}) };
  const paper = PAPER_MM[s.paperSize] ?? PAPER_MM.A4;
  const landscape = s.orientation === 'landscape';
  const pageWidthMm = landscape ? paper.height : paper.width;
  const pageHeightMm = landscape ? paper.width : paper.height;
  const marginMm = Math.max(0, Math.min(50, s.marginMm));
  const printableW = (pageWidthMm - marginMm * 2) * PX_PER_MM;
  const printableH = (pageHeightMm - marginMm * 2) * PX_PER_MM;

  let range = usedRange(sheet);
  if (s.printArea?.trim()) {
    const [start, end] = s.printArea.split(':');
    const a = parseKey(start), b = parseKey(end ?? start);
    if (a && b) {
      range = {
        r0: Math.min(a.row, b.row), r1: Math.max(a.row, b.row),
        c0: Math.min(a.col, b.col), c1: Math.max(a.col, b.col),
      };
    }
  }
  const colWidth = (c: number) => sheet.columnWidths?.[cellKey(0, c).replace(/\d+$/, '')] ?? DEFAULT_COL_PX;
  const rowHeight = (r: number) => sheet.rowHeights?.[r] ?? DEFAULT_ROW_PX;
  const totalW = Array.from({ length: range.c1 - range.c0 + 1 }, (_, i) => colWidth(range.c0 + i)).reduce((a, b) => a + b, 0);
  const totalH = Array.from({ length: range.r1 - range.r0 + 1 }, (_, i) => rowHeight(range.r0 + i)).reduce((a, b) => a + b, 0);
  const repeatReserve = Math.max(0, Math.min(10, s.repeatRows ?? 0)) * DEFAULT_ROW_PX;
  const scale = s.fitToPage
    ? Math.min(1, printableW / Math.max(1, totalW), printableH / Math.max(1, totalH + repeatReserve))
    : Math.max(25, Math.min(200, s.scalePercent)) / 100;

  const repeatRows = Math.max(0, Math.min(10, s.repeatRows ?? 0));
  const repeatHeight = Array.from({ length: repeatRows }, (_, i) => rowHeight(range.r0 + i)).reduce((a, b) => a + b, 0) * scale;

  // paginate columns
  const colPages: number[][] = [];
  let currentCols: number[] = [], usedW = 0;
  for (let c = range.c0; c <= range.c1; c++) {
    const w = colWidth(c) * scale;
    if (currentCols.length && usedW + w > printableW) { colPages.push(currentCols); currentCols = []; usedW = 0; }
    currentCols.push(c); usedW += w;
  }
  if (currentCols.length) colPages.push(currentCols);
  // paginate rows (repeat rows appear on every page after the first)
  const rowPages: number[][] = [];
  let currentRows: number[] = [], usedH = 0;
  for (let r = range.r0; r <= range.r1; r++) {
    const h = rowHeight(r) * scale;
    const budget = printableH - (rowPages.length > 0 ? repeatHeight : 0);
    if (currentRows.length && usedH + h > budget) { rowPages.push(currentRows); currentRows = []; usedH = 0; }
    currentRows.push(r); usedH += h;
  }
  if (currentRows.length) rowPages.push(currentRows);
  if (!rowPages.length) rowPages.push([range.r0]);
  if (!colPages.length) colPages.push([range.c0]);

  const total = rowPages.length * colPages.length;
  const pages: PrintPage[] = [];
  rowPages.forEach((rows, ri) => {
    colPages.forEach((cols) => {
      const index = pages.length + 1;
      const withRepeat = ri > 0 && repeatRows > 0
        ? [...Array.from({ length: repeatRows }, (_, i) => range.r0 + i), ...rows]
        : rows;
      pages.push({
        index,
        total,
        rows: withRepeat,
        cols,
        header: substituteHeaderFooter(s.header, index, total, sheet.name),
        footer: substituteHeaderFooter(s.footer, index, total, sheet.name),
      });
    });
  });
  return {
    pages,
    orientation: s.orientation,
    paperSize: s.paperSize,
    scalePercent: Math.round(scale * 100),
    pageWidthMm,
    pageHeightMm,
    marginMm,
    repeatRows,
    gridlines: s.printGridlines !== false,
  };
}

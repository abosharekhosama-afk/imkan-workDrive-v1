import { cellKey, cloneWorkbook, formulaDisplay, parseKey, type Workbook } from '../model.ts';
import { rangeBounds } from '../selection-logic.ts';

/** Data-cleaning operations over a selected range. All return a new workbook + affected count. */
export type CleanResult = { workbook: Workbook; changed: number };
export type CaseMode = 'upper' | 'lower' | 'proper' | 'sentence';

function rangeKeys(start: string, end: string): string[] {
  const b = rangeBounds(start, end);
  const a = parseKey(b.start)!, c = parseKey(b.end)!;
  const keys: string[] = [];
  for (let r = a.row; r <= c.row; r++) for (let col = a.col; col <= c.col; col++) keys.push(cellKey(r, col));
  return keys;
}
function active(w: Workbook) {
  return w.sheets.find((s) => s.id === w.activeSheet) ?? w.sheets[0];
}
function setText(w: Workbook, key: string, text: string) {
  const sheet = active(w);
  const existing = sheet.cells[key];
  sheet.cells[key] = {
    ...(existing ?? { value: null }),
    value: text === '' ? null : /^[-+]?\d+(\.\d+)?$/.test(text) ? Number(text) : text,
    formula: undefined,
  };
  if (text === '' && !sheet.cells[key].format && !sheet.cells[key].validation && !sheet.cells[key].note) {
    delete sheet.cells[key];
  }
}

/** Trim leading/trailing and collapse inner whitespace in text cells (formulas untouched). */
export function trimRange(workbook: Workbook, start: string, end: string): CleanResult {
  const n = cloneWorkbook(workbook);
  const sheet = active(n);
  let changed = 0;
  for (const key of rangeKeys(start, end)) {
    const cell = sheet.cells[key];
    if (!cell || cell.formula || typeof cell.value !== 'string') continue;
    const next = cell.value.replace(/\s+/g, ' ').trim();
    if (next !== cell.value) { setText(n, key, next); changed++; }
  }
  return { workbook: n, changed };
}

export function convertCase(text: string, mode: CaseMode): string {
  if (mode === 'upper') return text.toUpperCase();
  if (mode === 'lower') return text.toLowerCase();
  if (mode === 'proper') {
    return text.toLowerCase().replace(/(^|[^\p{L}'])(\p{L})/gu, (_m, p, c) => p + c.toUpperCase());
  }
  const lower = text.toLowerCase();
  return lower.replace(/(^\s*\p{L}|[.!?]\s+\p{L})/gu, (m) => m.toUpperCase());
}

export function caseRange(workbook: Workbook, start: string, end: string, mode: CaseMode): CleanResult {
  const n = cloneWorkbook(workbook);
  const sheet = active(n);
  let changed = 0;
  for (const key of rangeKeys(start, end)) {
    const cell = sheet.cells[key];
    if (!cell || cell.formula || typeof cell.value !== 'string' || cell.value === '') continue;
    const next = convertCase(cell.value, mode);
    if (next !== cell.value) { setText(n, key, next); changed++; }
  }
  return { workbook: n, changed };
}

/** Fill blank cells in the range from the cell above ('down'), left ('right') or a fixed value. */
export function fillBlanks(
  workbook: Workbook,
  start: string,
  end: string,
  mode: 'down' | 'right' | 'value',
  value = '',
): CleanResult {
  const n = cloneWorkbook(workbook);
  const sheet = active(n);
  const b = rangeBounds(start, end);
  const a = parseKey(b.start)!, c = parseKey(b.end)!;
  let changed = 0;
  const isBlank = (key: string) => {
    const cell = sheet.cells[key];
    return !cell || (!cell.formula && (cell.value === null || cell.value === undefined || cell.value === ''));
  };
  for (let r = a.row; r <= c.row; r++) {
    for (let col = a.col; col <= c.col; col++) {
      const key = cellKey(r, col);
      if (!isBlank(key)) continue;
      let fill: string | null = null;
      if (mode === 'value') fill = value;
      else if (mode === 'down') {
        for (let rr = r - 1; rr >= a.row; rr--) {
          const src = sheet.cells[cellKey(rr, col)];
          if (src && !isBlank(cellKey(rr, col))) { fill = formulaDisplay(src, sheet, n, cellKey(rr, col)); break; }
        }
      } else {
        for (let cc = col - 1; cc >= a.col; cc--) {
          const src = sheet.cells[cellKey(r, cc)];
          if (src && !isBlank(cellKey(r, cc))) { fill = formulaDisplay(src, sheet, n, cellKey(r, cc)); break; }
        }
      }
      if (fill !== null && fill !== '') { setText(n, key, fill); changed++; }
    }
  }
  return { workbook: n, changed };
}

/** Find & replace within a range (or the whole used sheet when range is null). */
export function findReplaceInRange(
  workbook: Workbook,
  range: { start: string; end: string } | null,
  find: string,
  replace: string,
  options: { caseSensitive?: boolean; wholeCell?: boolean; inFormulas?: boolean } = {},
): CleanResult {
  const n = cloneWorkbook(workbook);
  const sheet = active(n);
  if (!find) return { workbook: n, changed: 0 };
  const keys = range ? rangeKeys(range.start, range.end) : Object.keys(sheet.cells);
  let changed = 0;
  const replaceIn = (text: string): string => {
    if (options.wholeCell) {
      const match = options.caseSensitive ? text === find : text.toLowerCase() === find.toLowerCase();
      return match ? replace : text;
    }
    if (options.caseSensitive) return text.split(find).join(replace);
    const re = new RegExp(find.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
    return text.replace(re, replace);
  };
  for (const key of keys) {
    const cell = sheet.cells[key];
    if (!cell) continue;
    if (cell.formula) {
      if (!options.inFormulas) continue;
      const next = replaceIn(cell.formula);
      if (next !== cell.formula) { sheet.cells[key] = { ...cell, formula: next }; changed++; }
      continue;
    }
    if (typeof cell.value !== 'string' || cell.value === '') continue;
    const next = replaceIn(cell.value);
    if (next !== cell.value) { setText(n, key, next); changed++; }
  }
  return { workbook: n, changed };
}

import {
  activeSheet,
  cellKey,
  cloneWorkbook,
  colIndex,
  evalFormula,
  parseKey,
  type Sheet,
  type Workbook,
} from '../model.ts';

export type SortKey = { colOffset: number; direction: 'asc' | 'desc' };

/** Evaluated cell value (formulas resolved), or null for empty/error cells. */
export function evaluatedCellValue(sheet: Sheet, workbook: Workbook, key: string): unknown {
  const cell = sheet.cells[key];
  if (!cell) return null;
  if (cell.formula) {
    try {
      return evalFormula(cell.formula, sheet, new Set(), workbook);
    } catch {
      return null;
    }
  }
  return cell.value ?? null;
}

const isBlank = (v: unknown) => v === null || v === undefined || v === '';

/**
 * Excel/Zoho ordering: numbers, then text (case-insensitive, numeric-aware),
 * then logicals. Blanks are handled by the caller so they stay last in both
 * directions.
 */
export function compareCellValues(a: unknown, b: unknown): number {
  const rank = (v: unknown) =>
    typeof v === 'number' || (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)))
      ? 0
      : typeof v === 'boolean'
        ? 2
        : 1;
  const ra = rank(a);
  const rb = rank(b);
  if (ra !== rb) return ra - rb;
  if (ra === 0) return Number(a) - Number(b);
  if (ra === 2) return Number(a) - Number(b);
  return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' });
}

/**
 * Sort the rows inside a range by one or more key columns (offsets from the
 * range's first column). Only cells inside the range move; the header row
 * stays put when hasHeader. Stable, blanks last in both directions, formula
 * cells sort by their evaluated value.
 */
export function sortRangeWorkbook(
  workbook: Workbook,
  start: string,
  end: string,
  keys: SortKey[],
  hasHeader = false,
): Workbook {
  const a = parseKey(start);
  const b = parseKey(end);
  if (!a || !b || keys.length === 0) return workbook;
  const r0 = Math.min(a.row, b.row) + (hasHeader ? 1 : 0);
  const r1 = Math.max(a.row, b.row);
  const c0 = Math.min(a.col, b.col);
  const c1 = Math.max(a.col, b.col);
  if (r1 <= r0) return workbook;

  const source = activeSheet(workbook);
  if (!source) return workbook;
  const rows: number[] = [];
  for (let r = r0; r <= r1; r++) rows.push(r);
  const sorted = [...rows].sort((ra, rb) => {
    for (const key of keys) {
      const col = c0 + Math.max(0, Math.min(c1 - c0, key.colOffset));
      const va = evaluatedCellValue(source, workbook, cellKey(ra, col));
      const vb = evaluatedCellValue(source, workbook, cellKey(rb, col));
      if (isBlank(va) && isBlank(vb)) continue;
      if (isBlank(va)) return 1;
      if (isBlank(vb)) return -1;
      const cmp = compareCellValues(va, vb);
      if (cmp !== 0) return key.direction === 'desc' ? -cmp : cmp;
    }
    return ra - rb;
  });

  const next = cloneWorkbook(workbook);
  const sheet = activeSheet(next)!;
  const snapshot = new Map<string, unknown>();
  for (const r of rows) {
    for (let c = c0; c <= c1; c++) snapshot.set(cellKey(r, c), sheet.cells[cellKey(r, c)]);
  }
  sorted.forEach((sourceRow, i) => {
    const targetRow = r0 + i;
    for (let c = c0; c <= c1; c++) {
      const cell = snapshot.get(cellKey(sourceRow, c)) as Sheet['cells'][string] | undefined;
      if (cell) sheet.cells[cellKey(targetRow, c)] = cell;
      else delete sheet.cells[cellKey(targetRow, c)];
    }
  });
  const firstKey = keys[0];
  sheet.sort = {
    column: cellKey(0, c0 + firstKey.colOffset).replace(/\d+$/, ''),
    direction: firstKey.direction,
  };
  return next;
}

/* ---------------------------------- Filtering --------------------------------- */

/**
 * Filter query semantics: plain text = case-insensitive "contains";
 * a leading >, >=, <, <=, =, <> compares (numeric when both sides numeric).
 */
export function filterMatches(value: unknown, query: string): boolean {
  const q = query.trim();
  if (!q) return true;
  const m = q.match(/^(<=|>=|<>|=|<|>)(.*)$/);
  if (!m) {
    return String(value ?? '').toLowerCase().includes(q.toLowerCase());
  }
  const rhs = m[2].trim();
  const cmp = compareCellValues(value, Number.isFinite(Number(rhs)) && rhs !== '' ? Number(rhs) : rhs);
  switch (m[1]) {
    case '=': return !isBlank(value) && cmp === 0;
    case '<>': return isBlank(value) || cmp !== 0;
    case '<': return !isBlank(value) && cmp < 0;
    case '>': return !isBlank(value) && cmp > 0;
    case '<=': return !isBlank(value) && cmp <= 0;
    default: return !isBlank(value) && cmp >= 0;
  }
}

/** Distinct displayed values in a column (below the header row), sorted. */
export function columnDistinctValues(
  sheet: Sheet,
  workbook: Workbook,
  column: string,
  headerRow = 0,
  maxRow = 99,
): string[] {
  const col = colIndex(column);
  const seen = new Map<string, string>();
  for (let r = headerRow + 1; r <= maxRow; r++) {
    const v = evaluatedCellValue(sheet, workbook, cellKey(r, col));
    if (isBlank(v)) continue;
    const label = String(v);
    if (!seen.has(label.toLowerCase())) seen.set(label.toLowerCase(), label);
  }
  return [...seen.values()].sort((x, y) => compareCellValues(x, y));
}

function recomputeFilterHiddenRows(sheet: Sheet, workbook: Workbook, maxRow = 99): number[] {
  const filters = Object.entries(sheet.filters ?? {}).filter(([, q]) => q.trim() !== '');
  if (!filters.length) return [];
  const hidden: number[] = [];
  for (let r = 1; r <= maxRow; r++) {
    const hasData = Object.keys(sheet.cells).some((key) => parseKey(key)?.row === r);
    if (!hasData) continue;
    const matches = filters.every(([column, query]) =>
      filterMatches(evaluatedCellValue(sheet, workbook, cellKey(r, colIndex(column))), query),
    );
    if (!matches) hidden.push(r);
  }
  return hidden;
}

/** Set/replace one column filter and hide non-matching rows (row 1 = header). */
export function applyColumnFilter(workbook: Workbook, column: string, query: string): Workbook {
  const next = cloneWorkbook(workbook);
  const sheet = activeSheet(next);
  if (!sheet) return workbook;
  sheet.filters = { ...(sheet.filters ?? {}), [column.toUpperCase()]: query };
  sheet.filterHiddenRows = recomputeFilterHiddenRows(sheet, next);
  return next;
}

/** Clear one column filter (or all) and unhide rows the filter had hidden. */
export function clearColumnFilter(workbook: Workbook, column?: string): Workbook {
  const next = cloneWorkbook(workbook);
  const sheet = activeSheet(next);
  if (!sheet) return workbook;
  if (!column) sheet.filters = null;
  else {
    const filters = { ...(sheet.filters ?? {}) };
    delete filters[column.toUpperCase()];
    sheet.filters = Object.keys(filters).length ? filters : null;
  }
  sheet.filterHiddenRows = recomputeFilterHiddenRows(sheet, next);
  return next;
}

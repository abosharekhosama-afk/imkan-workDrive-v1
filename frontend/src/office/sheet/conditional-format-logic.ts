import { parseKey, type CellFormat, type ConditionalFormat, type Sheet, type Workbook } from './model.ts';
import { evaluatedCellValue } from './data/sort-filter-logic.ts';

function inRange(key: string, range: string): boolean {
  const parts = range.split(':');
  const a = parseKey(parts[0]);
  const b = parseKey(parts[1] ?? parts[0]);
  const k = parseKey(key);
  if (!a || !b || !k) return false;
  return (
    k.row >= Math.min(a.row, b.row) && k.row <= Math.max(a.row, b.row) &&
    k.col >= Math.min(a.col, b.col) && k.col <= Math.max(a.col, b.col)
  );
}

function rangeKeys(range: string): string[] {
  const parts = range.split(':');
  const a = parseKey(parts[0]);
  const b = parseKey(parts[1] ?? parts[0]);
  if (!a || !b) return [];
  const keys: string[] = [];
  for (let r = Math.min(a.row, b.row); r <= Math.max(a.row, b.row); r++) {
    for (let c = Math.min(a.col, b.col); c <= Math.max(a.col, b.col); c++) {
      let col = '';
      for (let x = c + 1; x > 0; x = Math.floor((x - 1) / 26)) col = String.fromCharCode(65 + ((x - 1) % 26)) + col;
      keys.push(`${col}${r + 1}`);
    }
  }
  return keys;
}

const isBlank = (v: unknown) => v === null || v === undefined || v === '';

export function conditionalRuleMatches(
  rule: ConditionalFormat,
  sheet: Sheet,
  workbook: Workbook,
  key: string,
): boolean {
  if (!inRange(key, rule.range)) return false;
  const value = evaluatedCellValue(sheet, workbook, key);
  switch (rule.type) {
    case 'blank':
      return isBlank(value);
    case 'notBlank':
      return !isBlank(value);
    case 'containsText':
      return String(value ?? '').toLowerCase().includes(rule.value.toLowerCase());
    case 'between': {
      const n = Number(value);
      const lo = Math.min(Number(rule.value), Number(rule.value2 ?? rule.value));
      const hi = Math.max(Number(rule.value), Number(rule.value2 ?? rule.value));
      return Number.isFinite(n) && n >= lo && n <= hi;
    }
    case 'duplicate': {
      if (isBlank(value)) return false;
      const needle = String(value).toLowerCase();
      return rangeKeys(rule.range).some(
        (other) =>
          other !== key &&
          String(evaluatedCellValue(sheet, workbook, other) ?? '').toLowerCase() === needle,
      );
    }
    case 'topN': {
      const n = Number(value);
      if (!Number.isFinite(n)) return false;
      const count = Math.max(1, Math.trunc(Number(rule.value) || 10));
      const values = rangeKeys(rule.range)
        .map((k) => Number(evaluatedCellValue(sheet, workbook, k)))
        .filter(Number.isFinite)
        .sort((x, y) => y - x);
      return values.length > 0 && n >= values[Math.min(count, values.length) - 1];
    }
    default: {
      // cellIs
      const left = String(value ?? '');
      const lv = Number(value);
      const right = Number(rule.value);
      switch (rule.operator) {
        case '>': return Number.isFinite(lv) && lv > right;
        case '>=': return Number.isFinite(lv) && lv >= right;
        case '<': return Number.isFinite(lv) && lv < right;
        case '<=': return Number.isFinite(lv) && lv <= right;
        case '!=': return left !== rule.value;
        default: return left === rule.value;
      }
    }
  }
}

/** Merged conditional format for a cell; later rules win per property. */
export function conditionalFormatForCell(
  sheet: Sheet,
  workbook: Workbook,
  key: string,
): Partial<CellFormat> {
  let merged: Partial<CellFormat> = {};
  for (const rule of sheet.conditionalFormats ?? []) {
    if (conditionalRuleMatches(rule, sheet, workbook, key)) {
      merged = { ...merged, ...rule.format };
    }
  }
  return merged;
}

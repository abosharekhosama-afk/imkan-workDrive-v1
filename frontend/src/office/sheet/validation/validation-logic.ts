import {
  activeSheet,
  cellKey,
  cloneWorkbook,
  parseKey,
  type ValidationRule,
  type Workbook,
} from '../model.ts';

/** Returns an error message when the value breaks the rule, else null. */
export function validateCellValue(value: string, rule?: ValidationRule): string | null {
  if (!rule) return null;
  const fail = (message: string) => rule.errorMessage?.trim() || message;
  if (value.trim() === '') {
    return rule.allowBlank === false ? fail('Value is required') : null;
  }
  switch (rule.type) {
    case 'list':
      return (rule.values ?? []).includes(value) ? null : fail('Value is not in the allowed list');
    case 'number':
    case 'whole': {
      const n = Number(value);
      if (!Number.isFinite(n)) return fail('Value must be a number');
      if (rule.type === 'whole' && !Number.isInteger(n)) return fail('Value must be a whole number');
      if (rule.min !== undefined && n < rule.min) return fail(`Value must be >= ${rule.min}`);
      if (rule.max !== undefined && n > rule.max) return fail(`Value must be <= ${rule.max}`);
      return null;
    }
    case 'date': {
      const d = new Date(value);
      if (Number.isNaN(d.getTime())) return fail('Value must be a date');
      if (rule.minDate && d < new Date(rule.minDate)) return fail(`Date must be on or after ${rule.minDate}`);
      if (rule.maxDate && d > new Date(rule.maxDate)) return fail(`Date must be on or before ${rule.maxDate}`);
      return null;
    }
    case 'text':
      if (rule.min !== undefined && value.length < rule.min) return fail(`Text length must be >= ${rule.min}`);
      if (rule.max !== undefined && value.length > rule.max) return fail(`Text length must be <= ${rule.max}`);
      return null;
    default:
      return null;
  }
}

/** Apply (or clear, when rule is undefined) validation across a whole range. */
export function setValidationRange(
  workbook: Workbook,
  start: string,
  end: string,
  rule: ValidationRule | undefined,
): Workbook {
  const a = parseKey(start);
  const b = parseKey(end);
  if (!a || !b) return workbook;
  const next = cloneWorkbook(workbook);
  const sheet = activeSheet(next);
  if (!sheet) return workbook;
  for (let r = Math.min(a.row, b.row); r <= Math.max(a.row, b.row); r++) {
    for (let c = Math.min(a.col, b.col); c <= Math.max(a.col, b.col); c++) {
      const key = cellKey(r, c);
      const cell = sheet.cells[key] ?? { value: null };
      if (rule) sheet.cells[key] = { ...cell, validation: { ...rule } };
      else {
        const { validation: _removed, ...rest } = cell;
        if (rest.value == null && !rest.formula && !rest.format && !rest.note) delete sheet.cells[key];
        else sheet.cells[key] = rest;
      }
    }
  }
  return next;
}

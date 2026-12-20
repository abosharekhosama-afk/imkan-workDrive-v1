import { parseKey, type NamedRange, type Workbook } from '../model.ts';

const NAME_RE = /^[A-Za-z_][A-Za-z0-9_.]*$/;

export function validateNamedRangeName(name: string, existing: NamedRange[], excludeName?: string): string | null {
  const clean = name.trim().replace(/\s+/g, '_').slice(0, 80);
  if (!clean) return 'Name is required';
  if (!NAME_RE.test(clean)) return 'Name must start with a letter and contain only letters, numbers, or _';
  if (/^[A-Za-z]{1,3}[0-9]+$/.test(clean)) return 'Name cannot look like a cell reference (for example A1)';
  if (existing.some((r) => r.name.toLowerCase() === clean.toLowerCase() && r.name.toLowerCase() !== (excludeName ?? '').toLowerCase())) {
    return 'A named range with this name already exists';
  }
  return null;
}

export function validateNamedRangeReference(reference: string): string | null {
  const parts = reference.trim().toUpperCase().split(':');
  const a = parseKey(parts[0]);
  const b = parseKey(parts[1] ?? parts[0]);
  if (!a || !b) return 'Invalid range reference';
  if (a.row > b.row || a.col > b.col) return 'Range must be top-left to bottom-right';
  return null;
}

export function resolveNamedRange(workbook: Workbook, name: string, sheetId?: string): NamedRange | null {
  const clean = name.trim();
  return (
    workbook.namedRanges?.find(
      (r) => r.name.toLowerCase() === clean.toLowerCase() && (!r.scopeSheetId || !sheetId || r.scopeSheetId === sheetId),
    ) ?? null
  );
}

/**
 * Resolve name-box input: a cell (B12), a range (B2:D9), or a named range.
 * Returns the anchor/focus keys to select, or null when unrecognised.
 */
export function resolveNameBoxTarget(
  workbook: Workbook,
  sheetId: string,
  input: string,
): { anchor: string; focus: string } | null {
  const text = input.trim();
  if (!text) return null;
  const named = resolveNamedRange(workbook, text, sheetId);
  const reference = named ? named.reference : text;
  const parts = reference.split(':');
  const a = parseKey(parts[0]);
  const b = parseKey(parts[1] ?? parts[0]);
  if (!a || !b) return null;
  const key = (row: number, col: number) => {
    let name = '';
    for (let x = col + 1; x > 0; x = Math.floor((x - 1) / 26)) name = String.fromCharCode(65 + ((x - 1) % 26)) + name;
    return `${name}${row + 1}`;
  };
  return {
    anchor: key(Math.min(a.row, b.row), Math.min(a.col, b.col)),
    focus: key(Math.max(a.row, b.row), Math.max(a.col, b.col)),
  };
}

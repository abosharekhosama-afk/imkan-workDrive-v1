/**
 * Safe Sheet macros + custom functions.
 *
 * Custom functions are formulas with parameters (e.g. TAX(price, rate) =
 * price*rate) evaluated by the same sandboxed formula engine as cells —
 * never arbitrary JavaScript (no eval/Function). Macros are recorded
 * step lists (values, formulas, formatting, sort, filter, insert/delete
 * rows, clear) replayed through the normal workbook commands, with
 * {{parameter}} substitution in value/formula steps.
 */
import {
  activeSheet, cellKey, cloneWorkbook, parseKey,
  type CellFormat, type CellValue, type MacroStep, type Sheet, type SheetCustomFunction, type SheetMacro, type Workbook,
} from './model.ts';
export type { MacroStep, SheetCustomFunction, SheetMacro, SheetMacroParameter } from './model.ts';
import { clearFilter, deleteRows, insertRows, setFilter, sortSheet } from './commands.ts';
import { isSupportedFunctionName } from './function-registry.ts';

export const MAX_MACRO_STEPS = 500;

export function validateCustomFunction(
  input: { name: string; params: string[]; body: string },
  existing: SheetCustomFunction[] = [],
  selfId?: string,
): { ok: true; fn: Omit<SheetCustomFunction, 'id'> } | { ok: false; error: string } {
  const name = input.name.trim().toUpperCase();
  if (!/^[A-Z_][A-Z0-9_.]{0,63}$/.test(name)) return { ok: false, error: 'NAME_INVALID' };
  if (/^[A-Z]{1,3}\d+$/.test(name)) return { ok: false, error: 'NAME_IS_CELL_REF' };
  if (isSupportedFunctionName(name)) return { ok: false, error: 'NAME_BUILTIN' };
  if (existing.some((f) => f.name.toUpperCase() === name && f.id !== selfId)) return { ok: false, error: 'NAME_TAKEN' };
  const params = input.params.map((p) => p.trim()).filter(Boolean);
  if (params.length > 16) return { ok: false, error: 'TOO_MANY_PARAMS' };
  if (params.some((p) => !/^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(p))) return { ok: false, error: 'PARAM_INVALID' };
  if (new Set(params.map((p) => p.toLowerCase())).size !== params.length) return { ok: false, error: 'PARAM_DUPLICATE' };
  const body = input.body.trim().replace(/^=/, '');
  if (!body || body.length > 2000) return { ok: false, error: 'BODY_INVALID' };
  if (/[`\u0000-\u001f\u007f]/.test(body)) return { ok: false, error: 'BODY_INVALID' };
  return { ok: true, fn: { name, params, body } };
}

export function upsertCustomFunction(w: Workbook, fn: SheetCustomFunction): Workbook {
  const n = cloneWorkbook(w);
  n.customFunctions = [...(n.customFunctions ?? []).filter((f) => f.id !== fn.id && f.name.toUpperCase() !== fn.name.toUpperCase()), fn];
  return n;
}
export function deleteCustomFunction(w: Workbook, id: string): Workbook {
  const n = cloneWorkbook(w);
  n.customFunctions = (n.customFunctions ?? []).filter((f) => f.id !== id);
  return n;
}
export function upsertMacro(w: Workbook, macro: SheetMacro): Workbook {
  const n = cloneWorkbook(w);
  n.macros = [...(n.macros ?? []).filter((m) => m.id !== macro.id), { ...macro, steps: macro.steps.slice(0, MAX_MACRO_STEPS) }];
  return n;
}
export function deleteMacro(w: Workbook, id: string): Workbook {
  const n = cloneWorkbook(w);
  n.macros = (n.macros ?? []).filter((m) => m.id !== id);
  return n;
}

function rangeKeys(range: string): string[] {
  const [a, b] = range.split(':');
  const pa = parseKey(a ?? '');
  if (!pa) return [];
  const pb = b ? parseKey(b) : pa;
  if (!pb) return [cellKey(pa.row, pa.col)];
  const keys: string[] = [];
  for (let r = Math.min(pa.row, pb.row); r <= Math.max(pa.row, pb.row) && keys.length < 20000; r++) {
    for (let c = Math.min(pa.col, pb.col); c <= Math.max(pa.col, pb.col) && keys.length < 20000; c++) keys.push(cellKey(r, c));
  }
  return keys;
}

function substitute(text: string, params: Record<string, string>): string {
  return text.replace(/\{\{\s*([A-Za-z_][A-Za-z0-9_]*)\s*\}\}/g, (_m, name) => params[name] ?? '');
}

/** Replay a macro. Parameters substitute {{name}} in value/formula steps. */
export function runMacro(w: Workbook, macro: SheetMacro, params: Record<string, string> = {}): { workbook: Workbook; applied: number; skipped: string[] } {
  let current = cloneWorkbook(w);
  const skipped: string[] = [];
  let applied = 0;
  const withSheet = (sheetName: string | undefined, fn: (wb: Workbook) => Workbook): Workbook => {
    if (!sheetName) return fn(current);
    const target = current.sheets.find((s) => s.name.toLowerCase() === sheetName.toLowerCase());
    if (!target) { skipped.push(`sheet:${sheetName}`); return current; }
    const previousActive = current.activeSheet;
    current = { ...current, activeSheet: target.id };
    const next = fn(current);
    return { ...next, activeSheet: previousActive };
  };
  for (const step of macro.steps.slice(0, MAX_MACRO_STEPS)) {
    try {
      switch (step.type) {
        case 'setValue': {
          if (!step.cell || !parseKey(step.cell)) { skipped.push('setValue'); break; }
          const raw = typeof step.value === 'string' ? substitute(step.value, params) : step.value;
          const value: CellValue = typeof raw === 'string' && /^[-+]?\d+(\.\d+)?$/.test(raw.trim()) ? Number(raw) : (raw ?? null);
          current = withSheet(step.sheetName, (wb) => {
            const n = cloneWorkbook(wb); const s = activeSheet(n); if (!s) return wb;
            const key = step.cell!.toUpperCase();
            if (value === null || value === '') { const old = s.cells[key]; if (old) { const { formula: _f, ...rest } = old; s.cells[key] = { ...rest, value: null }; } }
            else s.cells[key] = { ...(s.cells[key] ?? { value: null }), value, formula: undefined };
            return n;
          });
          applied++;
          break;
        }
        case 'setFormula': {
          if (!step.cell || !parseKey(step.cell) || !step.formula) { skipped.push('setFormula'); break; }
          const formula = substitute(step.formula, params);
          if (!formula.startsWith('=')) { skipped.push('setFormula'); break; }
          current = withSheet(step.sheetName, (wb) => {
            const n = cloneWorkbook(wb); const s = activeSheet(n); if (!s) return wb;
            const key = step.cell!.toUpperCase();
            s.cells[key] = { ...(s.cells[key] ?? { value: null }), value: null, formula };
            return n;
          });
          applied++;
          break;
        }
        case 'format': {
          const range = step.range ?? step.cell;
          if (!range || !step.format) { skipped.push('format'); break; }
          current = withSheet(step.sheetName, (wb) => {
            const n = cloneWorkbook(wb); const s = activeSheet(n); if (!s) return wb;
            for (const key of rangeKeys(range)) {
              s.cells[key] = { ...(s.cells[key] ?? { value: null }), format: { ...(s.cells[key]?.format ?? {}), ...step.format } };
            }
            return n;
          });
          applied++;
          break;
        }
        case 'clearRange': {
          const range = step.range ?? step.cell;
          if (!range) { skipped.push('clearRange'); break; }
          current = withSheet(step.sheetName, (wb) => {
            const n = cloneWorkbook(wb); const s = activeSheet(n); if (!s) return wb;
            for (const key of rangeKeys(range)) delete s.cells[key];
            return n;
          });
          applied++;
          break;
        }
        case 'sort':
          if (!step.column) { skipped.push('sort'); break; }
          current = withSheet(step.sheetName, (wb) => sortSheet(wb, step.column!, step.direction ?? 'asc'));
          applied++;
          break;
        case 'filter': {
          if (!step.column) { skipped.push('filter'); break; }
          const value = typeof step.value === 'string' ? substitute(step.value, params) : '';
          current = withSheet(step.sheetName, (wb) => (value ? setFilter(wb, step.column!, value) : clearFilter(wb, step.column!)));
          applied++;
          break;
        }
        case 'insertRows':
          current = withSheet(step.sheetName, (wb) => insertRows(wb, step.atRow ?? 0, step.count ?? 1));
          applied++;
          break;
        case 'deleteRows':
          current = withSheet(step.sheetName, (wb) => deleteRows(wb, step.atRow ?? 0, step.count ?? 1));
          applied++;
          break;
        default:
          skipped.push(String((step as MacroStep).type));
      }
    } catch {
      skipped.push(step.type);
    }
  }
  return { workbook: current, applied, skipped };
}

const sameJson = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/**
 * Record steps by diffing two workbook states (one commit while recording).
 * Captures value/formula/format changes and filter changes on the active
 * sheet. Sort/insert-rows are recorded explicitly by their handlers
 * (their diffs are indistinguishable from bulk value edits).
 */
export function diffMacroSteps(before: Workbook, after: Workbook): MacroStep[] {
  const steps: MacroStep[] = [];
  const sheetBefore: Sheet | undefined = before.sheets.find((s) => s.id === after.activeSheet) ?? activeSheet(before);
  const sheetAfter: Sheet | undefined = activeSheet(after);
  if (!sheetBefore || !sheetAfter || sheetBefore.id !== sheetAfter.id) return steps;
  const sheetName = sheetAfter.name;
  const keys = new Set([...Object.keys(sheetBefore.cells), ...Object.keys(sheetAfter.cells)]);
  const formatGroups = new Map<string, { format: CellFormat; cells: string[] }>();
  for (const key of keys) {
    if (steps.length >= MAX_MACRO_STEPS) break;
    const a = sheetBefore.cells[key];
    const b = sheetAfter.cells[key];
    if (sameJson(a, b)) continue;
    if (b?.formula && b.formula !== a?.formula) {
      steps.push({ type: 'setFormula', cell: key, sheetName, formula: b.formula });
    } else if (!b || (b.value === null && !b.formula && a && (a.value !== null || a.formula))) {
      if (a && (a.value !== null || a.formula)) steps.push({ type: 'setValue', cell: key, sheetName, value: null });
    } else if (b && b.value !== a?.value) {
      steps.push({ type: 'setValue', cell: key, sheetName, value: b.value });
    }
    if (b && !sameJson(a?.format, b.format) && b.format) {
      const groupKey = JSON.stringify(b.format);
      const group = formatGroups.get(groupKey) ?? { format: b.format, cells: [] };
      group.cells.push(key);
      formatGroups.set(groupKey, group);
    }
  }
  for (const group of formatGroups.values()) {
    if (steps.length >= MAX_MACRO_STEPS) break;
    const parsed = group.cells.map((k) => parseKey(k)).filter(Boolean) as { row: number; col: number }[];
    if (!parsed.length) continue;
    const rows = parsed.map((p) => p.row); const cols = parsed.map((p) => p.col);
    const range = `${cellKey(Math.min(...rows), Math.min(...cols))}:${cellKey(Math.max(...rows), Math.max(...cols))}`;
    // Only collapse to a bounding range when every cell in it changed format.
    const area = (Math.max(...rows) - Math.min(...rows) + 1) * (Math.max(...cols) - Math.min(...cols) + 1);
    if (area === group.cells.length) steps.push({ type: 'format', range, sheetName, format: group.format });
    else for (const cell of group.cells) steps.push({ type: 'format', range: cell, sheetName, format: group.format });
  }
  const filtersBefore = sheetBefore.filters ?? {};
  const filtersAfter = sheetAfter.filters ?? {};
  for (const column of new Set([...Object.keys(filtersBefore), ...Object.keys(filtersAfter)])) {
    if (column === '_range') continue;
    if (filtersBefore[column] !== filtersAfter[column]) {
      steps.push({ type: 'filter', column, sheetName, value: filtersAfter[column] ?? '' });
    }
  }
  return steps.slice(0, MAX_MACRO_STEPS);
}

export function describeMacroStep(step: MacroStep, ar: boolean): string {
  const t = (en: string, arText: string) => (ar ? arText : en);
  switch (step.type) {
    case 'setValue': return `${t('Set', 'تعيين')} ${step.cell} = ${step.value === null ? t('(clear)', '(مسح)') : JSON.stringify(step.value)}`;
    case 'setFormula': return `${t('Formula', 'صيغة')} ${step.cell}: ${step.formula}`;
    case 'format': return `${t('Format', 'تنسيق')} ${step.range}`;
    case 'sort': return `${t('Sort column', 'فرز العمود')} ${step.column} ${step.direction === 'desc' ? '↓' : '↑'}`;
    case 'filter': return `${t('Filter column', 'تصفية العمود')} ${step.column}${step.value ? ` = ${step.value}` : ` (${t('clear', 'مسح')})`}`;
    case 'insertRows': return `${t('Insert', 'إدراج')} ${step.count ?? 1} ${t('row(s) at', 'صف عند')} ${(step.atRow ?? 0) + 1}`;
    case 'deleteRows': return `${t('Delete', 'حذف')} ${step.count ?? 1} ${t('row(s) at', 'صف عند')} ${(step.atRow ?? 0) + 1}`;
    case 'clearRange': return `${t('Clear', 'مسح')} ${step.range ?? step.cell}`;
    default: return step.type;
  }
}

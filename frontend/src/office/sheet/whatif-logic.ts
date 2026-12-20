import {
  cellKey, cloneWorkbook, evalFormula, parseKey,
  type CellValue, type SheetScenario, type Workbook,
} from './model.ts';
import { rangeBounds } from './selection-logic.ts';

/** Goal seek, one-variable data tables and scenarios (what-if analysis). */
function active(w: Workbook) {
  return w.sheets.find((s) => s.id === w.activeSheet) ?? w.sheets[0];
}
export function cellNumericValue(workbook: Workbook, key: string): number | null {
  const sheet = active(workbook);
  const cell = sheet.cells[key];
  if (!cell) return 0;
  if (cell.formula) {
    try {
      const v = evalFormula(cell.formula, sheet, new Set(), workbook);
      return typeof v === 'number' && Number.isFinite(v) ? v : null;
    } catch {
      return null;
    }
  }
  return typeof cell.value === 'number' ? cell.value : null;
}
function withInput(workbook: Workbook, key: string, value: number): Workbook {
  const n = cloneWorkbook(workbook);
  const sheet = active(n);
  sheet.cells[key] = { ...(sheet.cells[key] ?? { value: null }), value, formula: undefined };
  return n;
}

export type GoalSeekResult = {
  ok: boolean;
  inputValue?: number;
  achievedValue?: number;
  iterations: number;
  message?: string;
};

/**
 * Find the input-cell value that makes the target cell reach targetValue.
 * Secant iteration with a bisection fallback over an expanding bracket.
 */
export function goalSeek(
  workbook: Workbook,
  targetCell: string,
  targetValue: number,
  inputCell: string,
  options: { maxIterations?: number; tolerance?: number } = {},
): GoalSeekResult {
  const maxIterations = options.maxIterations ?? 100;
  const tolerance = options.tolerance ?? 1e-9;
  if (targetCell.toUpperCase() === inputCell.toUpperCase()) {
    return { ok: false, iterations: 0, message: 'Target and input cells must differ.' };
  }
  const sheet = active(workbook);
  if (!sheet.cells[targetCell]?.formula && targetCell.toUpperCase() !== inputCell.toUpperCase()) {
    // A constant target can only be "solved" if it already equals the goal.
    const current = cellNumericValue(workbook, targetCell);
    if (current !== null && Math.abs(current - targetValue) > tolerance) {
      return { ok: false, iterations: 0, message: 'Target cell does not contain a formula that depends on the input cell.' };
    }
  }
  const f = (x: number) => {
    const v = cellNumericValue(withInput(workbook, inputCell, x), targetCell);
    return v === null ? NaN : v - targetValue;
  };
  const start = cellNumericValue(workbook, inputCell) ?? 0;
  let x0 = start;
  let f0 = f(x0);
  if (!Number.isFinite(f0)) return { ok: false, iterations: 0, message: 'Target cell did not evaluate to a number.' };
  if (Math.abs(f0) <= tolerance) return { ok: true, inputValue: x0, achievedValue: targetValue + f0, iterations: 0 };
  let x1 = x0 === 0 ? 1 : x0 * 1.1 + 0.1;
  let f1 = f(x1);
  let iterations = 0;
  // secant phase
  while (iterations < maxIterations) {
    iterations++;
    if (!Number.isFinite(f1)) break;
    if (Math.abs(f1) <= tolerance) {
      return { ok: true, inputValue: x1, achievedValue: targetValue + f1, iterations };
    }
    const denom = f1 - f0;
    if (denom === 0) break;
    const x2 = x1 - f1 * (x1 - x0) / denom;
    if (!Number.isFinite(x2) || Math.abs(x2) > 1e15) break;
    x0 = x1; f0 = f1; x1 = x2; f1 = f(x1);
  }
  // bisection over an expanding bracket around the start
  let lo = Math.min(start, x1) - 1, hi = Math.max(start, x1) + 1;
  let flo = f(lo), fhi = f(hi);
  for (let expand = 0; expand < 60 && Number.isFinite(flo) && Number.isFinite(fhi) && flo * fhi > 0; expand++) {
    const width = hi - lo;
    lo -= width; hi += width;
    flo = f(lo); fhi = f(hi);
    iterations++;
    if (Math.abs(lo) > 1e15) break;
  }
  if (!Number.isFinite(flo) || !Number.isFinite(fhi) || flo * fhi > 0) {
    return { ok: false, iterations, message: 'Could not bracket a solution; try a different starting value.' };
  }
  for (let i = 0; i < 200; i++) {
    iterations++;
    const mid = (lo + hi) / 2;
    const fm = f(mid);
    if (!Number.isFinite(fm)) break;
    if (Math.abs(fm) <= tolerance || hi - lo < 1e-12) {
      return { ok: true, inputValue: mid, achievedValue: targetValue + fm, iterations };
    }
    if (flo * fm < 0) { hi = mid; fhi = fm; } else { lo = mid; flo = fm; }
  }
  const mid = (lo + hi) / 2;
  const fm = f(mid);
  return Math.abs(fm) <= Math.max(tolerance, 1e-6)
    ? { ok: true, inputValue: mid, achievedValue: targetValue + fm, iterations }
    : { ok: false, iterations, message: 'Goal seek did not converge.' };
}

export function applyGoalSeek(workbook: Workbook, inputCell: string, inputValue: number): Workbook {
  return withInput(workbook, inputCell, inputValue);
}

export type DataTableResult = { input: number; results: (number | string | null)[] }[];

/** One-variable data table: substitute each input value and read result cells. */
export function dataTableOneVariable(
  workbook: Workbook,
  inputCell: string,
  inputValues: number[],
  resultCells: string[],
): DataTableResult {
  return inputValues.map((input) => {
    const w = withInput(workbook, inputCell, input);
    const sheet = active(w);
    return {
      input,
      results: resultCells.map((key) => {
        const cell = sheet.cells[key];
        if (!cell) return null;
        if (cell.formula) {
          try {
            const v = evalFormula(cell.formula, sheet, new Set(), w);
            return typeof v === 'number' || typeof v === 'string' ? v : String(v);
          } catch {
            return '#VALUE!';
          }
        }
        return typeof cell.value === 'number' || typeof cell.value === 'string' ? cell.value : null;
      }),
    };
  });
}

/** Write a data table into the sheet at an anchor (header row = result cells). */
export function writeDataTable(
  workbook: Workbook,
  anchor: string,
  inputCell: string,
  resultCells: string[],
  table: DataTableResult,
): Workbook {
  const n = cloneWorkbook(workbook);
  const sheet = active(n);
  const p = parseKey(anchor);
  if (!p) return workbook;
  const put = (r: number, c: number, value: CellValue) => {
    const key = cellKey(r, c);
    sheet.cells[key] = { ...(sheet.cells[key] ?? { value: null }), value, formula: undefined };
  };
  put(p.row, p.col, inputCell.toUpperCase());
  resultCells.forEach((key, i) => put(p.row, p.col + 1 + i, key.toUpperCase()));
  table.forEach((row, ri) => {
    put(p.row + 1 + ri, p.col, row.input);
    row.results.forEach((v, ci) => put(p.row + 1 + ri, p.col + 1 + ci, v as CellValue));
  });
  return n;
}

/* ---------------- scenarios ---------------- */
export function captureScenario(
  workbook: Workbook,
  name: string,
  start: string,
  end: string,
): Workbook {
  const n = cloneWorkbook(workbook);
  const sheet = active(n);
  const b = rangeBounds(start, end);
  const a = parseKey(b.start)!, c = parseKey(b.end)!;
  const values: Record<string, CellValue> = {};
  for (let r = a.row; r <= c.row; r++) {
    for (let col = a.col; col <= c.col; col++) {
      const key = cellKey(r, col);
      const cell = sheet.cells[key];
      values[key] = cell && !cell.formula ? cell.value : null;
    }
  }
  const scenario: SheetScenario = {
    id: `scenario-${Date.now()}-${(n.scenarios?.length ?? 0)}`,
    name: name.trim().slice(0, 80) || `Scenario ${(n.scenarios?.length ?? 0) + 1}`,
    sheetId: sheet.id,
    values,
    createdAt: new Date().toISOString(),
  };
  n.scenarios = [...(n.scenarios ?? []).filter((sc) => sc.name.toLowerCase() !== scenario.name.toLowerCase()), scenario];
  return n;
}

export function applyScenario(workbook: Workbook, scenarioId: string): Workbook {
  const scenario = workbook.scenarios?.find((sc) => sc.id === scenarioId);
  if (!scenario) return workbook;
  const n = cloneWorkbook(workbook);
  const sheet = n.sheets.find((s) => s.id === scenario.sheetId) ?? active(n);
  for (const [key, value] of Object.entries(scenario.values)) {
    sheet.cells[key] = { ...(sheet.cells[key] ?? { value: null }), value, formula: undefined };
  }
  return n;
}

export function deleteScenario(workbook: Workbook, scenarioId: string): Workbook {
  const n = cloneWorkbook(workbook);
  n.scenarios = (n.scenarios ?? []).filter((sc) => sc.id !== scenarioId);
  return n;
}

export type ScenarioComparisonRow = { key: string; current: CellValue; scenario: CellValue; changed: boolean };
export function compareScenario(workbook: Workbook, scenarioId: string): ScenarioComparisonRow[] {
  const scenario = workbook.scenarios?.find((sc) => sc.id === scenarioId);
  if (!scenario) return [];
  const sheet = workbook.sheets.find((s) => s.id === scenario.sheetId) ?? active(workbook);
  return Object.entries(scenario.values)
    .sort(([a], [b]) => {
      const pa = parseKey(a)!, pb = parseKey(b)!;
      return pa.row - pb.row || pa.col - pb.col;
    })
    .map(([key, value]) => {
      const cell = sheet.cells[key];
      const current = cell && !cell.formula ? cell.value : null;
      return { key, current, scenario: value, changed: String(current ?? '') !== String(value ?? '') };
    });
}

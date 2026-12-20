import { computeSpillState, evalFormula, evalFormulaArray, isSpillFormula, parseKey, type CellValue, type Sheet, type SheetCell, type Workbook } from './model.ts';
import { formatCellValue } from './format-display.ts';
import { formulaErrorCode } from './formula-errors.ts';

const ERROR_RE = /^#(?:VALUE!|DIV\/0!|REF!|NAME\?|NUM!|N\/A|SPILL!|CALC!|ERROR!)$/;

export function formulaDisplay(cell: SheetCell | undefined, sheet: Sheet, workbook?: Workbook, key?: string): string {
  if (!cell) return '';
  if (!cell.formula) return formatCellValue(cell.value, cell.format);
  try {
    // Legacy CSE array formula: each cell in arrayRange shows its element.
    if (cell.arrayFormula && cell.arrayRange && key) {
      const [start] = cell.arrayRange.split(':');
      const a = parseKey(start), p = parseKey(key);
      if (a && p) {
        const arr = evalFormulaArray(cell.formula, sheet, new Set(), workbook);
        const result = arr[p.row - a.row]?.[p.col - a.col];
        if (result === undefined) return '#N/A';
        if (typeof result === 'string' && ERROR_RE.test(result)) return result;
        return formatCellValue(result as CellValue, cell.format);
      }
    }
    if (key && isSpillFormula(cell.formula)) {
      const state = computeSpillState(sheet, workbook);
      if (state.blockedOrigins.has(key)) return '#SPILL!';
    }
    const result = evalFormula(cell.formula, sheet, new Set(), workbook);
    if (typeof result === 'string' && ERROR_RE.test(result)) return result;
    return formatCellValue(result as CellValue, cell.format);
  } catch (e) {
    return formulaErrorCode(e);
  }
}

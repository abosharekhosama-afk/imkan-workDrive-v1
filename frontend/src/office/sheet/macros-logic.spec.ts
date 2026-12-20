import test from 'node:test';
import assert from 'node:assert/strict';
import { activeSheet, defaultWorkbook, evalFormula, type Workbook } from './model.ts';
import {
  deleteCustomFunction,
  deleteMacro,
  diffMacroSteps,
  runMacro,
  upsertCustomFunction,
  upsertMacro,
  validateCustomFunction,
} from './macros-logic.ts';

function workbook(cells: Record<string, any> = {}): Workbook {
  const w = defaultWorkbook();
  w.sheets[0].cells = cells;
  return w;
}

test('validateCustomFunction accepts a formula function and normalises the name', () => {
  const r = validateCustomFunction({ name: 'tax', params: ['price', 'rate'], body: '=price*rate' });
  assert.equal(r.ok, true);
  if (r.ok) assert.deepEqual(r.fn, { name: 'TAX', params: ['price', 'rate'], body: 'price*rate' });
});

test('validateCustomFunction rejects built-ins, cell refs, duplicates and unsafe bodies', () => {
  assert.deepEqual(validateCustomFunction({ name: 'SUM', params: ['x'], body: 'x' }), { ok: false, error: 'NAME_BUILTIN' });
  assert.deepEqual(validateCustomFunction({ name: 'A1', params: ['x'], body: 'x' }), { ok: false, error: 'NAME_IS_CELL_REF' });
  assert.deepEqual(validateCustomFunction({ name: '1BAD', params: ['x'], body: 'x' }), { ok: false, error: 'NAME_INVALID' });
  assert.deepEqual(
    validateCustomFunction({ name: 'TAX', params: ['x'], body: 'x' }, [{ id: 'f1', name: 'TAX', params: ['x'], body: 'x' }]),
    { ok: false, error: 'NAME_TAKEN' },
  );
  assert.deepEqual(validateCustomFunction({ name: 'TAX', params: ['x', 'X'], body: 'x' }), { ok: false, error: 'PARAM_DUPLICATE' });
  assert.deepEqual(validateCustomFunction({ name: 'TAX', params: ['x'], body: 'x`+1' }), { ok: false, error: 'BODY_INVALID' });
  assert.deepEqual(validateCustomFunction({ name: 'TAX', params: ['x'], body: '' }), { ok: false, error: 'BODY_INVALID' });
});

test('custom functions evaluate in cells through the sandboxed formula engine', () => {
  let w = workbook({ A1: { value: 200 }, A2: { value: 0.15 } });
  w = upsertCustomFunction(w, { id: 'f1', name: 'TAX', params: ['price', 'rate'], body: 'price*rate' });
  const sheet = activeSheet(w);
  assert.equal(evalFormula('=TAX(A1,A2)', sheet, new Set(), w), 30);
  assert.equal(evalFormula('=TAX(100,0.2)+1', sheet, new Set(), w), 21);
  // Built-ins cannot be shadowed by a stored custom function.
  const shadow = upsertCustomFunction(w, { id: 'f2', name: 'SUM', params: ['x'], body: '999' });
  assert.equal(evalFormula('=SUM(A1:A2)', activeSheet(shadow), new Set(), shadow), 200.15);
});

test('nested custom functions work and recursion is depth-capped, not a hang', () => {
  let w = workbook();
  w = upsertCustomFunction(w, { id: 'f1', name: 'DOUBLE', params: ['x'], body: 'x*2' });
  w = upsertCustomFunction(w, { id: 'f2', name: 'QUAD', params: ['x'], body: 'DOUBLE(DOUBLE(x))' });
  assert.equal(evalFormula('=QUAD(3)', activeSheet(w), new Set(), w), 12);
  w = upsertCustomFunction(w, { id: 'f3', name: 'LOOP', params: ['x'], body: 'LOOP(x)+1' });
  assert.equal(evalFormula('=LOOP(1)', activeSheet(w), new Set(), w), '#CALC!');
});

test('upsert/delete custom functions and macros', () => {
  let w = workbook();
  w = upsertCustomFunction(w, { id: 'f1', name: 'TAX', params: ['x'], body: 'x' });
  w = upsertCustomFunction(w, { id: 'f1', name: 'TAX', params: ['x'], body: 'x*2' });
  assert.equal(w.customFunctions?.length, 1);
  assert.equal(w.customFunctions?.[0].body, 'x*2');
  w = deleteCustomFunction(w, 'f1');
  assert.equal(w.customFunctions?.length, 0);
  w = upsertMacro(w, { id: 'm1', name: 'M', steps: [{ type: 'setValue', cell: 'A1', value: 1 }] });
  assert.equal(w.macros?.length, 1);
  w = deleteMacro(w, 'm1');
  assert.equal(w.macros?.length, 0);
});

test('runMacro replays values, formulas, format, filter and parameters', () => {
  const w = workbook({ A1: { value: 'x' }, A2: { value: 'y' } });
  const { workbook: next, applied, skipped } = runMacro(w, {
    id: 'm1',
    name: 'M',
    parameters: [{ name: 'amount', label: 'Amount' }],
    steps: [
      { type: 'setValue', cell: 'B1', value: '{{amount}}' },
      { type: 'setFormula', cell: 'B2', formula: '=B1*2' },
      { type: 'format', range: 'B1:B2', format: { bold: true } },
      { type: 'filter', column: 'A', value: 'x' },
      { type: 'clearRange', range: 'A2' },
    ],
  }, { amount: '21' });
  assert.equal(applied, 5);
  assert.deepEqual(skipped, []);
  const sheet = activeSheet(next);
  assert.equal(sheet.cells.B1.value, 21);
  assert.equal(sheet.cells.B2.formula, '=B1*2');
  assert.equal(evalFormula('=B2', sheet, new Set(), next), 42);
  assert.equal(sheet.cells.B1.format?.bold, true);
  assert.equal(sheet.filters?.A, 'x');
  assert.equal(sheet.cells.A2, undefined);
});

test('runMacro replays sort, insert rows and delete rows', () => {
  // sortSheet keeps row 1 as the header, exactly like the toolbar sort.
  const w = workbook({ A1: { value: 'n' }, A2: { value: 3 }, A3: { value: 1 }, A4: { value: 2 } });
  const sorted = runMacro(w, { id: 'm', name: 'M', steps: [{ type: 'sort', column: 'A', direction: 'asc' }] }).workbook;
  const s = activeSheet(sorted);
  assert.deepEqual([s.cells.A1.value, s.cells.A2.value, s.cells.A3.value, s.cells.A4.value], ['n', 1, 2, 3]);

  const inserted = runMacro(w, { id: 'm', name: 'M', steps: [{ type: 'insertRows', atRow: 0, count: 1 }] }).workbook;
  assert.equal(activeSheet(inserted).cells.A3.value, 3);
  const deleted = runMacro(inserted, { id: 'm', name: 'M', steps: [{ type: 'deleteRows', atRow: 0, count: 1 }] }).workbook;
  assert.equal(activeSheet(deleted).cells.A2.value, 3);
});

test('diffMacroSteps records value, formula, format and filter changes', () => {
  const before = workbook({ A1: { value: 1 }, B1: { value: 'a' } });
  const after = workbook({
    A1: { value: 2 },
    B1: { value: 'a', format: { bold: true } },
    C1: { value: null, formula: '=A1*10' },
  });
  after.sheets[0].filters = { B: 'a' };
  const steps = diffMacroSteps(before, after);
  assert.ok(steps.some((s) => s.type === 'setValue' && s.cell === 'A1' && s.value === 2));
  assert.ok(steps.some((s) => s.type === 'setFormula' && s.cell === 'C1' && s.formula === '=A1*10'));
  assert.ok(steps.some((s) => s.type === 'format' && (s.range === 'B1' || s.range === 'B1:B1' || s.cell === 'B1')));
  assert.ok(steps.some((s) => s.type === 'filter' && s.column === 'B' && s.value === 'a'));
  // Replaying the recorded steps on the before-state reproduces the values.
  const replayed = runMacro(before, { id: 'm', name: 'M', steps }).workbook;
  const sheet = activeSheet(replayed);
  assert.equal(sheet.cells.A1.value, 2);
  assert.equal(sheet.cells.C1.formula, '=A1*10');
  assert.equal(sheet.filters?.B, 'a');
});

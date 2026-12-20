import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultPivotDestination, findPivotAtCell, refreshPivotToSheet } from './pivot-render-logic.ts';
import { defaultWorkbook, type Workbook } from '../model.ts';
import { buildPivot } from '../table-pivot.ts';

test('pivot destination defaults beside source range', () => {
  assert.equal(defaultPivotDestination('A1:C5'), 'E5');
});

test('findPivotAtCell selects pivot by destination range', () => {
  const sheet = defaultWorkbook().sheets[0];
  sheet.pivotTables = [{ id: 'p1', name: 'Pivot1', sourceRange: 'A1:B3', destinationRange: 'E1:F5' }];
  assert.equal(findPivotAtCell(sheet, 'E3')?.id, 'p1');
  assert.equal(findPivotAtCell(sheet, 'A1'), null);
});

test('refreshPivotToSheet writes headers and totals', () => {
  let w = defaultWorkbook();
  const sheet = w.sheets[0];
  sheet.cells = {
    A1: { value: 'Item' },
    B1: { value: 'Qty' },
    A2: { value: 'Apple' },
    B2: { value: 2 },
    A3: { value: 'Apple' },
    B3: { value: 3 },
  };
  sheet.pivotTables = [{
    id: 'p1',
    name: 'Pivot1',
    sourceRange: 'A1:B3',
    destinationRange: 'E1',
    rowField: 'Item',
    valueField: 'Qty',
    aggregation: 'sum',
  }];
  w = refreshPivotToSheet(w, 'p1');
  const out = w.sheets[0].cells;
  assert.equal(out.E1?.value, 'Item');
  assert.equal(out.F1?.value, 'Qty');
  assert.equal(out.E2?.value, 'Apple');
  assert.equal(out.F2?.value, 5);
});

test('pivot cross-tab with column field and filter field', () => {
  const w: Workbook = {
    schema: 7, type: 'SHEET', title: 'T', activeSheet: 's1',
    sheets: [{ id: 's1', name: 'Sheet1', cells: {
      A1: { value: 'Team' }, B1: { value: 'Quarter' }, C1: { value: 'Sales' }, D1: { value: 'Region' },
      A2: { value: 'Red' }, B2: { value: 'Q1' }, C2: { value: 10 }, D2: { value: 'North' },
      A3: { value: 'Red' }, B3: { value: 'Q2' }, C3: { value: 20 }, D3: { value: 'North' },
      A4: { value: 'Blue' }, B4: { value: 'Q1' }, C4: { value: 5 }, D4: { value: 'South' },
      A5: { value: 'Blue' }, B5: { value: 'Q1' }, C5: { value: 7 }, D5: { value: 'North' },
    } }],
  };
  const cross = buildPivot(w.sheets[0], {
    id: 'p', name: 'P', sourceRange: 'A1:D5', rowField: 'Team', columnField: 'Quarter',
    valueField: 'Sales', aggregation: 'sum',
  }, w);
  assert.deepEqual(cross.headers, ['Team', 'Q1', 'Q2', 'Grand Total']);
  assert.deepEqual(cross.rows, [['Blue', 12, 0, 12], ['Red', 10, 20, 30]]);
  assert.equal(cross.grandTotal, 42);
  const filtered = buildPivot(w.sheets[0], {
    id: 'p', name: 'P', sourceRange: 'A1:D5', rowField: 'Team', valueField: 'Sales',
    aggregation: 'sum', filterField: 'Region', filterValue: 'North',
  }, w);
  assert.deepEqual(filtered.rows, [['Blue', 7], ['Red', 30]]);
});

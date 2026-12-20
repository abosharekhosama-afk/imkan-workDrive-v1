import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Workbook } from '../model.ts';
import {
  applyColumnFilter,
  clearColumnFilter,
  columnDistinctValues,
  compareCellValues,
  filterMatches,
  sortRangeWorkbook,
} from './sort-filter-logic.ts';

const base = (): Workbook => ({
  schema: 7,
  type: 'SHEET',
  title: 'T',
  activeSheet: 's1',
  sheets: [{
    id: 's1',
    name: 'Sheet1',
    cells: {
      A1: { value: 'Name' }, B1: { value: 'Score' }, C1: { value: 'Team' },
      A2: { value: 'Sara' }, B2: { value: 30 }, C2: { value: 'Red' },
      A3: { value: 'Omar' }, B3: { value: 10 }, C3: { value: 'Blue' },
      A4: { value: 'Lina' }, B4: { formula: '=B2+B3', value: null }, C4: { value: 'Red' },
      A5: { value: 'Adam' }, C5: { value: 'Blue' },
      D2: { value: 'outside' },
    },
  }],
});
const col = (w: Workbook, c: string, rows: number[]) =>
  rows.map((r) => w.sheets[0].cells[`${c}${r}`]?.value ?? null);

describe('sortRangeWorkbook', () => {
  it('sorts by evaluated formula values with header kept and blanks last', () => {
    const w = sortRangeWorkbook(base(), 'A1', 'C5', [{ colOffset: 1, direction: 'desc' }], true);
    assert.deepEqual(col(w, 'A', [1, 2, 3, 4, 5]), ['Name', 'Lina', 'Sara', 'Omar', 'Adam']);
    // cells outside the range do not move
    assert.equal(w.sheets[0].cells.D2.value, 'outside');
  });
  it('supports multi-key sort', () => {
    const w = sortRangeWorkbook(base(), 'A1', 'C5', [
      { colOffset: 2, direction: 'asc' },
      { colOffset: 0, direction: 'asc' },
    ], true);
    assert.deepEqual(col(w, 'A', [2, 3, 4, 5]), ['Adam', 'Omar', 'Lina', 'Sara']);
  });
  it('compareCellValues orders numbers before text, numeric-aware', () => {
    assert.ok(compareCellValues(2, 10) < 0);
    assert.ok(compareCellValues(10, 'a') < 0);
    assert.ok(compareCellValues('item2', 'item10') < 0);
    assert.ok(compareCellValues(true, 'a') > 0);
  });
});

describe('column filtering', () => {
  it('filterMatches handles contains and comparison operators', () => {
    assert.equal(filterMatches('Red Team', 'red'), true);
    assert.equal(filterMatches(30, '>20'), true);
    assert.equal(filterMatches(10, '>20'), false);
    assert.equal(filterMatches(null, '>20'), false);
    assert.equal(filterMatches('Blue', '=blue'), true);
    assert.equal(filterMatches('Blue', '<>blue'), false);
  });
  it('applyColumnFilter hides non-matching rows, clear restores them', () => {
    const w = applyColumnFilter(base(), 'C', '=Red');
    assert.deepEqual(w.sheets[0].filterHiddenRows, [2, 4]); // Omar + Adam rows (0-based)
    const cleared = clearColumnFilter(w, 'C');
    assert.deepEqual(cleared.sheets[0].filterHiddenRows, []);
    assert.equal(cleared.sheets[0].filters, null);
  });
  it('multiple column filters combine with AND', () => {
    let w = applyColumnFilter(base(), 'C', '=Red');
    w = applyColumnFilter(w, 'B', '>35');
    assert.deepEqual(w.sheets[0].filterHiddenRows, [1, 2, 4]); // only Lina (40) stays
  });
  it('columnDistinctValues lists sorted distinct values below header', () => {
    assert.deepEqual(columnDistinctValues(base().sheets[0], base(), 'C'), ['Blue', 'Red']);
  });
});

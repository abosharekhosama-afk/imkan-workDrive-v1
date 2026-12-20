import test from 'node:test';
import assert from 'node:assert/strict';
import { validateNamedRangeName, validateNamedRangeReference, resolveNamedRange, resolveNameBoxTarget } from './named-range-logic.ts';
import { defaultWorkbook } from '../model.ts';

test('named range validation rejects duplicates and invalid references', () => {
  const existing = [{ name: 'Sales', reference: 'A1:B2' }];
  assert.equal(validateNamedRangeName('Sales', existing), 'A named range with this name already exists');
  assert.equal(validateNamedRangeName('1bad', existing), 'Name must start with a letter and contain only letters, numbers, or _');
  assert.equal(validateNamedRangeReference('NOT_A_RANGE'), 'Invalid range reference');
});

test('resolveNamedRange finds scoped workbook entry', () => {
  const w = defaultWorkbook();
  w.namedRanges = [{ name: 'Total', reference: 'A1', scopeSheetId: w.activeSheet }];
  assert.equal(resolveNamedRange(w, 'Total')?.reference, 'A1');
});

test('name box resolves cells, ranges and named ranges; cell-like names rejected', () => {
  const w = defaultWorkbook();
  w.namedRanges = [{ name: 'Sales', reference: 'B2:D9', scopeSheetId: w.activeSheet }];
  assert.deepEqual(resolveNameBoxTarget(w, w.activeSheet, 'C5'), { anchor: 'C5', focus: 'C5' });
  assert.deepEqual(resolveNameBoxTarget(w, w.activeSheet, 'sales'), { anchor: 'B2', focus: 'D9' });
  assert.equal(resolveNameBoxTarget(w, w.activeSheet, 'nope!'), null);
  assert.match(validateNamedRangeName('A1', []) ?? '', /cell reference/);
});

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Workbook } from '../model.ts';
import { setValidationRange, validateCellValue } from './validation-logic.ts';

describe('data validation', () => {
  it('validates list, number, whole, text and date rules', () => {
    assert.equal(validateCellValue('Yes', { type: 'list', values: ['Yes', 'No'] }), null);
    assert.ok(validateCellValue('Maybe', { type: 'list', values: ['Yes', 'No'] }));
    assert.ok(validateCellValue('5', { type: 'number', min: 10 }));
    assert.equal(validateCellValue('15', { type: 'number', min: 10, max: 20 }), null);
    assert.ok(validateCellValue('1.5', { type: 'whole' }));
    assert.ok(validateCellValue('ab', { type: 'text', min: 3 }));
    assert.ok(validateCellValue('not-a-date', { type: 'date' }));
    assert.ok(validateCellValue('2025-01-01', { type: 'date', minDate: '2026-01-01' }));
    assert.equal(validateCellValue('2026-06-01', { type: 'date', minDate: '2026-01-01', maxDate: '2026-12-31' }), null);
  });
  it('honours allowBlank and custom error messages', () => {
    assert.equal(validateCellValue('', { type: 'number' }), null);
    assert.ok(validateCellValue('', { type: 'number', allowBlank: false }));
    assert.equal(
      validateCellValue('x', { type: 'number', errorMessage: 'أدخل رقمًا' }),
      'أدخل رقمًا',
    );
  });
  it('applies and clears validation across a range', () => {
    const w: Workbook = {
      schema: 7, type: 'SHEET', title: 'T', activeSheet: 's1',
      sheets: [{ id: 's1', name: 'Sheet1', cells: { A1: { value: 'x' } } }],
    };
    const withRule = setValidationRange(w, 'A1', 'B2', { type: 'whole', min: 0 });
    assert.equal(withRule.sheets[0].cells.B2.validation?.type, 'whole');
    assert.equal(withRule.sheets[0].cells.A1.value, 'x');
    const cleared = setValidationRange(withRule, 'A1', 'B2', undefined);
    assert.equal(cleared.sheets[0].cells.B2, undefined);
    assert.equal(cleared.sheets[0].cells.A1.validation, undefined);
  });
});

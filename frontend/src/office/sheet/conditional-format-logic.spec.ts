import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { ConditionalFormat, Workbook } from './model.ts';
import { conditionalFormatForCell, conditionalRuleMatches } from './conditional-format-logic.ts';

const rule = (patch: Partial<ConditionalFormat>): ConditionalFormat => ({
  id: 'r1', range: 'A1:A5', type: 'cellIs', operator: '>', value: '10',
  format: { background: '#fee2e2' }, ...patch,
});
const base = (rules: ConditionalFormat[]): Workbook => ({
  schema: 7, type: 'SHEET', title: 'T', activeSheet: 's1',
  sheets: [{
    id: 's1', name: 'Sheet1', conditionalFormats: rules,
    cells: {
      A1: { value: 5 }, A2: { value: 20 }, A3: { value: 20 },
      A4: { formula: '=A1*3', value: null }, A5: { value: 'hello' },
    },
  }],
});

describe('conditional formatting', () => {
  it('cellIs uses evaluated formula values', () => {
    const w = base([rule({})]);
    assert.equal(conditionalRuleMatches(w.sheets[0].conditionalFormats![0], w.sheets[0], w, 'A4'), true); // 15 > 10
    assert.equal(conditionalRuleMatches(w.sheets[0].conditionalFormats![0], w.sheets[0], w, 'A1'), false);
  });
  it('between, duplicate, topN, blank rules match correctly', () => {
    const between = rule({ type: 'between', value: '10', value2: '25' });
    const duplicate = rule({ type: 'duplicate', value: '' });
    const top2 = rule({ type: 'topN', value: '2' });
    const blank = rule({ type: 'blank', range: 'A1:B5', value: '' });
    const w = base([between, duplicate, top2, blank]);
    const sheet = w.sheets[0];
    assert.equal(conditionalRuleMatches(between, sheet, w, 'A2'), true);
    assert.equal(conditionalRuleMatches(between, sheet, w, 'A1'), false);
    assert.equal(conditionalRuleMatches(duplicate, sheet, w, 'A2'), true);
    assert.equal(conditionalRuleMatches(duplicate, sheet, w, 'A1'), false);
    assert.equal(conditionalRuleMatches(top2, sheet, w, 'A2'), true);
    assert.equal(conditionalRuleMatches(top2, sheet, w, 'A4'), false);
    assert.equal(conditionalRuleMatches(blank, sheet, w, 'B1'), true);
    assert.equal(conditionalRuleMatches(blank, sheet, w, 'A1'), false);
  });
  it('later rules win per property when merging', () => {
    const w = base([
      rule({ id: 'a', format: { background: '#111111', color: '#ffffff' } }),
      rule({ id: 'b', format: { background: '#222222' } }),
    ]);
    assert.deepEqual(conditionalFormatForCell(w.sheets[0], w, 'A2'), { background: '#222222', color: '#ffffff' });
  });
});

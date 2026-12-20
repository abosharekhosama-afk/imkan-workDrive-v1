import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Workbook } from '../model.ts';
import { addChart, chartSvgMarkup, rangeValues } from '../charts.ts';

const base = (): Workbook => ({
  schema: 7, type: 'SHEET', title: 'T', activeSheet: 's1',
  sheets: [{
    id: 's1', name: 'Sheet1',
    cells: {
      A1: { value: 'Month' }, B1: { value: 'Sales' }, C1: { value: 'Costs' },
      A2: { value: 'Jan' }, B2: { value: 10 }, C2: { value: 4 },
      A3: { value: 'Feb' }, B3: { formula: '=B2*2', value: null }, C3: { value: 6 },
    },
  }],
});

describe('chart data from ranges', () => {
  it('extracts labels, series names and evaluated values', () => {
    const w = base();
    const data = rangeValues(w.sheets[0], 'A1', 'C3', w);
    assert.deepEqual(data.labels, ['Jan', 'Feb']);
    assert.deepEqual(data.seriesNames, ['Sales', 'Costs']);
    assert.deepEqual(data.series, [[10, 20], [4, 6]]);
  });
  it('single numeric column with a header becomes one named series', () => {
    const w = base();
    const data = rangeValues(w.sheets[0], 'B1', 'B3', w);
    assert.deepEqual(data.seriesNames, ['Sales']);
    assert.deepEqual(data.series, [[10, 20]]);
    assert.deepEqual(data.labels, ['1', '2']);
  });
  it('addChart + SVG markup render the data', () => {
    const w = addChart(base(), 'column', 'A1', 'C3', 'Sales chart');
    const chart = w.sheets[0].charts![0];
    const svg = chartSvgMarkup(chart, w.sheets[0], w);
    assert.match(svg, /Sales chart/);
    assert.match(svg, /Jan/);
    assert.match(svg, /<rect/);
  });
});

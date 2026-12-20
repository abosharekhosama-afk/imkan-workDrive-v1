import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Workbook } from './model.ts';
import { caseRange, convertCase, fillBlanks, findReplaceInRange, trimRange } from './data/cleaning-logic.ts';
import {
  applyGoalSeek, applyScenario, captureScenario, compareScenario,
  dataTableOneVariable, goalSeek, writeDataTable,
} from './whatif-logic.ts';
import {
  firstProtectedInRange, hashPassword, isCellProtected, protectRange, protectSheet,
  removeRangeProtection, setCellsLocked, sha256Hex, unprotectSheet, verifyPassword,
} from './protection-logic.ts';
import {
  addImage, addSparkline, deleteImage, sparklineGeometry, sparklineValues,
  updateImage, validateImageSrc,
} from './images-sparklines-logic.ts';
import { importCsv, parseCsv, parseMappingText, refreshExternalData } from './external-data-logic.ts';
import { buildPrintPreview, substituteHeaderFooter } from './print/print-preview-logic.ts';
import { computeGridWindow, scrollOffsetForCell } from './virtual-grid-logic.ts';

const base = (): Workbook => ({
  schema: 7, type: 'SHEET', title: 'Book', activeSheet: 's1',
  sheets: [{
    id: 's1', name: 'Sheet1',
    cells: {
      A1: { value: '  hello   world ' }, A2: { value: 'APPLE pie' }, A3: { value: null },
      B1: { value: 'Group' }, B3: { value: null }, B4: { value: 'Other' },
      C1: { value: 100 }, C2: { formula: '=C1*1.1', value: null },
    },
  }],
});

describe('data cleaning', () => {
  it('trims and converts case', () => {
    const trimmed = trimRange(base(), 'A1', 'A2');
    assert.equal(trimmed.changed, 1);
    assert.equal(trimmed.workbook.sheets[0].cells.A1.value, 'hello world');
    assert.equal(convertCase('hello world', 'proper'), 'Hello World');
    assert.equal(convertCase('HELLO. WORLD', 'sentence'), 'Hello. World');
    const upper = caseRange(base(), 'A1', 'A2', 'upper');
    assert.equal(upper.workbook.sheets[0].cells.A2.value, 'APPLE PIE');
  });
  it('fills blanks down and with a value', () => {
    const filled = fillBlanks(base(), 'B1', 'B4', 'down');
    assert.equal(filled.workbook.sheets[0].cells.B2.value, 'Group');
    assert.equal(filled.workbook.sheets[0].cells.B3.value, 'Group');
    const valued = fillBlanks(base(), 'A3', 'A3', 'value', 'n/a');
    assert.equal(valued.workbook.sheets[0].cells.A3.value, 'n/a');
  });
  it('finds and replaces in range and whole sheet', () => {
    const replaced = findReplaceInRange(base(), { start: 'A1', end: 'A2' }, 'hello', 'hi');
    assert.equal(replaced.changed, 1);
    assert.match(String(replaced.workbook.sheets[0].cells.A1.value), /hi/);
    const whole = findReplaceInRange(base(), null, 'APPLE pie', 'tart', { wholeCell: true, caseSensitive: true });
    assert.equal(whole.workbook.sheets[0].cells.A2.value, 'tart');
  });
});

describe('goal seek and what-if', () => {
  it('goal seek solves a linear model', () => {
    const result = goalSeek(base(), 'C2', 165, 'C1');
    assert.equal(result.ok, true);
    assert.ok(Math.abs((result.inputValue ?? 0) - 150) < 1e-6);
    const applied = applyGoalSeek(base(), 'C1', result.inputValue!);
    assert.ok(Math.abs(Number(applied.sheets[0].cells.C1.value) - 150) < 1e-6);
  });
  it('goal seek solves a quadratic via bracketing', () => {
    const w = base();
    w.sheets[0].cells.C1 = { value: 1 };
    w.sheets[0].cells.C2 = { formula: '=C1^2+2*C1', value: null };
    const result = goalSeek(w, 'C2', 24, 'C1');
    assert.equal(result.ok, true);
    assert.ok(Math.abs((result.inputValue ?? 0) - 4) < 1e-6, String(result.inputValue));
  });
  it('one-variable data table substitutes inputs', () => {
    const table = dataTableOneVariable(base(), 'C1', [100, 200], ['C2']);
    assert.deepEqual(table.map((r) => r.results[0]), [110.00000000000001, 220.00000000000003].map((v) => v));
    const written = writeDataTable(base(), 'E1', 'C1', ['C2'], table);
    assert.equal(written.sheets[0].cells.E1.value, 'C1');
    assert.equal(written.sheets[0].cells.F2.value, table[0].results[0]);
  });
  it('scenarios capture, compare and apply', () => {
    let w = captureScenario(base(), 'High', 'C1', 'C1');
    w.sheets[0].cells.C1 = { value: 999 };
    const id = w.scenarios![0].id;
    const comparison = compareScenario(w, id);
    assert.equal(comparison[0].changed, true);
    assert.equal(comparison[0].scenario, 100);
    w = applyScenario(w, id);
    assert.equal(w.sheets[0].cells.C1.value, 100);
  });
});

describe('protection', () => {
  it('hashes passwords with SHA-256 and salt', () => {
    assert.equal(sha256Hex('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    const hash = hashPassword('secret', 'salt123');
    assert.equal(verifyPassword('secret', 'salt123', hash), true);
    assert.equal(verifyPassword('wrong', 'salt123', hash), false);
    assert.ok(!hash.includes('secret'));
  });
  it('sheet protection blocks locked cells, unlock flow works', () => {
    let w = setCellsLocked(base(), 'A2', 'A2', false);
    w = protectSheet(w, 'pw123');
    const sheet = w.sheets[0];
    assert.equal(sheet.protection?.enabled, true);
    assert.ok(sheet.protection?.passwordHash);
    assert.ok(!JSON.stringify(sheet.protection).includes('pw123'));
    assert.equal(isCellProtected(sheet, 'A1'), true);
    assert.equal(isCellProtected(sheet, 'A2'), false); // unlocked cell
    assert.equal(isCellProtected(sheet, 'A1', new Set(['sheet:s1'])), false);
    assert.equal(unprotectSheet(w, 'bad').ok, false);
    const opened = unprotectSheet(w, 'pw123');
    assert.equal(opened.ok, true);
    assert.equal(isCellProtected(opened.workbook.sheets[0], 'A1'), false);
  });
  it('range protection blocks only its range', () => {
    const w = protectRange(base(), 'C1', 'C2', 'range-pw');
    const sheet = w.sheets[0];
    assert.equal(isCellProtected(sheet, 'C1'), true);
    assert.equal(isCellProtected(sheet, 'A1'), false);
    const id = sheet.protection!.ranges![0].id;
    assert.equal(isCellProtected(sheet, 'C1', new Set([`range:${id}`])), false);
    assert.equal(removeRangeProtection(w, id, 'nope').ok, false);
    assert.equal(removeRangeProtection(w, id, 'range-pw').ok, true);
    assert.equal(firstProtectedInRange(sheet, 'A1', 'D4'), 'C1');
    assert.equal(firstProtectedInRange(sheet, 'A1', 'B4'), null);
    // Huge ranges are reasoned about without enumerating every cell.
    assert.equal(firstProtectedInRange(sheet, 'A1', 'Z10000'), 'C1');
  });
});

describe('images and sparklines', () => {
  it('adds, moves, resizes and deletes anchored images', () => {
    assert.equal(validateImageSrc('https://example.com/a.png'), null);
    assert.ok(validateImageSrc('http://example.com/a.png'));
    assert.ok(validateImageSrc('javascript:alert(1)'));
    let w = addImage(base(), 'https://example.com/a.png', 'B2', { alt: 'Chart', width: 200, height: 100 });
    const image = w.sheets[0].images![0];
    assert.deepEqual(image.anchor, { row: 1, col: 1 });
    w = updateImage(w, image.id, { width: 400, anchor: { row: 3, col: 2 } });
    assert.equal(w.sheets[0].images![0].width, 400);
    assert.deepEqual(w.sheets[0].images![0].anchor, { row: 3, col: 2 });
    w = deleteImage(w, image.id);
    assert.equal(w.sheets[0].images!.length, 0);
  });
  it('sparkline values and geometry', () => {
    const w = base();
    w.sheets[0].cells = { A1: { value: 1 }, A2: { value: 3 }, A3: { value: -2 }, A4: { value: 2 } };
    assert.deepEqual(sparklineValues(w.sheets[0], w, 'A1:A4'), [1, 3, -2, 2]);
    const line = sparklineGeometry([1, 3, -2, 2], 'line', 100, 24);
    assert.equal(line.points.length, 4);
    assert.ok(line.points[1].y < line.points[2].y);
    const bars = sparklineGeometry([1, -1, 0], 'winLoss', 90, 24);
    assert.equal(bars.bars.length, 3);
    assert.equal(bars.bars[1].negative, true);
    const withSpark = addSparkline(w, 'B1', 'A1:A4', 'column', '#056dff');
    assert.equal(withSpark.sheets[0].sparklines![0].type, 'column');
  });
});

describe('external CSV import and refresh', () => {
  it('parses quoted CSV and detects delimiters', () => {
    assert.deepEqual(parseCsv('a,b\n"x,y",2'), [['a', 'b'], ['x,y', '2']]);
    assert.deepEqual(parseCsv('a;b\n1;2'), [['a', 'b'], ['1', '2']]);
  });
  it('imports with mapping and refreshes in place', () => {
    const csv = 'Name,Qty,Note\nApple,10,fresh\nPear,20,ripe';
    const imported = importCsv(base(), csv, {
      anchor: 'A5', hasHeader: true, mapping: [0, 1],
      source: { name: 'Stock', kind: 'url', url: 'https://example.com/stock.csv' },
    });
    assert.equal(imported.rows, 3);
    assert.equal(imported.workbook.sheets[0].cells.A6.value, 'Apple');
    assert.equal(imported.workbook.sheets[0].cells.B6.value, 10);
    assert.equal(imported.workbook.sheets[0].cells.A5.format?.bold, true);
    const refreshed = refreshExternalData(
      imported.workbook,
      imported.sourceId!,
      'Name,Qty,Note\nApple,99,fresh',
    );
    assert.equal(refreshed.rows, 2);
    assert.equal(refreshed.workbook.sheets[0].cells.B6.value, 99);
    // stale row from the previous import is cleared
    assert.equal(refreshed.workbook.sheets[0].cells.A7, undefined);
    assert.deepEqual(parseMappingText('1,3,skip,2'), [0, 2, null, 1]);
    assert.equal(parseMappingText('a,b'), null);
  });
});

describe('print preview', () => {
  it('paginates with headers, footers, repeat rows and print area', () => {
    const w = base();
    for (let r = 0; r < 80; r++) w.sheets[0].cells[`A${r + 1}`] = { value: r };
    w.sheets[0].printSettings = {
      orientation: 'portrait', paperSize: 'A4', marginMm: 12, scalePercent: 100,
      header: 'Report &A', footer: 'Page &P of &N', repeatRows: 1,
    };
    const preview = buildPrintPreview(w.sheets[0]);
    assert.ok(preview.pages.length >= 2);
    assert.equal(preview.pages[0].header, 'Report Sheet1');
    assert.match(preview.pages[0].footer, /^Page 1 of \d+$/);
    assert.equal(preview.pages[1].rows[0], 0); // repeated first row
    assert.equal(substituteHeaderFooter('&P/&N', 2, 5, 'S'), '2/5');
    const fit = buildPrintPreview(w.sheets[0], { fitToPage: true });
    assert.equal(fit.pages.length, 1);
  });
});

describe('virtualised grid window', () => {
  it('renders a bounded window for 10,000 rows', () => {
    const rowHeights = Array.from({ length: 10000 }, () => 28);
    const colWidths = Array.from({ length: 52 }, () => 112);
    const win = computeGridWindow({
      rowHeights, colWidths,
      scrollTop: 28 * 5000, scrollLeft: 112 * 20,
      viewportHeight: 700, viewportWidth: 1200,
      frozenRows: 1, frozenCols: 1,
    });
    assert.ok(win.renderedRows < 60, `rendered ${win.renderedRows} rows`);
    assert.ok(win.renderedCols < 25, `rendered ${win.renderedCols} cols`);
    assert.ok(win.rowStart <= 5000 && win.rowEnd > 5000);
    assert.equal(win.totalHeight, 280000);
    assert.ok(win.topSpacer > 0 && win.bottomSpacer > 0);
    // spacers + rendered band reconstruct the full height
    const renderedHeight = rowHeights.slice(win.rowStart, win.rowEnd).reduce((a, b) => a + b, 0);
    assert.equal(win.topSpacer + renderedHeight + win.bottomSpacer + 28, win.totalHeight);
  });
  it('scrolls a far cell into view', () => {
    const rowHeights = Array.from({ length: 10000 }, () => 28);
    const colWidths = Array.from({ length: 52 }, () => 112);
    const offset = scrollOffsetForCell({
      rowHeights, colWidths, row: 9999, col: 51,
      scrollTop: 0, scrollLeft: 0, viewportHeight: 700, viewportWidth: 1200,
    });
    assert.ok(offset && offset.scrollTop > 270000);
    assert.equal(scrollOffsetForCell({
      rowHeights, colWidths, row: 2, col: 2,
      scrollTop: 0, scrollLeft: 0, viewportHeight: 700, viewportWidth: 1200,
    }), null);
  });
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { applyTableAction } from './table-ops.ts';
import type { WriterDocument } from './model.ts';

function doc(rows: string[][], headerRows = 0): WriterDocument {
  return {
    schema: 7, type: 'WRITER', title: 'T', language: 'en',
    page: { size: 'A4', marginTopMm: 20, marginRightMm: 20, marginBottomMm: 20, marginLeftMm: 20, orientation: 'portrait' },
    blocks: [{
      id: 't1', type: 'table', align: 'start', runs: [],
      table: { bordered: true, headerRows, rows: rows.map((row, r) => row.map((text, c) => ({ id: `c${r}-${c}`, runs: [{ text }] }))) },
    }],
    sections: [{ id: 's1', columns: 1, columnGapMm: 8 }],
    citations: [], citationSources: [], citationStyle: 'numeric', captions: [], crossReferences: [], indexEntries: [],
    review: { comments: [], changes: [], snapshots: [], trackChanges: false },
    bookmarks: [], footnotes: [], endnotes: [],
  } as WriterDocument;
}
const texts = (d: WriterDocument) => d.blocks[0].table!.rows.map((row) => row.map((c) => c.runs.map((r) => r.text).join('')));

test('sort ascending is numeric-aware and keeps header row pinned', () => {
  const d = doc([['Name', 'Score'], ['b', '10'], ['a', '2'], ['c', '30']], 1);
  const next = applyTableAction(d, 't1', 'sort-asc', [{ row: 1, col: 1 }]).document;
  assert.deepEqual(texts(next), [['Name', 'Score'], ['a', '2'], ['b', '10'], ['c', '30']]);
});

test('sort descending by text column', () => {
  const d = doc([['apple'], ['cherry'], ['banana']]);
  const next = applyTableAction(d, 't1', 'sort-desc', [{ row: 0, col: 0 }]).document;
  assert.deepEqual(texts(next), [['cherry'], ['banana'], ['apple']]);
});

test('cell alignment applies to the whole selection only', () => {
  const d = doc([['a', 'b'], ['c', 'd']]);
  const next = applyTableAction(d, 't1', 'align-center', [{ row: 0, col: 0 }, { row: 1, col: 1 }]).document;
  assert.equal(next.blocks[0].table!.rows[0][0].align, 'center');
  assert.equal(next.blocks[0].table!.rows[1][1].align, 'center');
  assert.equal(next.blocks[0].table!.rows[0][1].align, undefined);
});

test('duplicate row copies content with fresh cell ids', () => {
  const d = doc([['a', 'b'], ['c', 'd']]);
  const next = applyTableAction(d, 't1', 'duplicate-row', [{ row: 0, col: 0 }]).document;
  assert.deepEqual(texts(next), [['a', 'b'], ['a', 'b'], ['c', 'd']]);
  assert.notEqual(next.blocks[0].table!.rows[1][0].id, next.blocks[0].table!.rows[0][0].id);
});

test('insert/delete row and column still flow through applyTableAction', () => {
  let d = doc([['a', 'b'], ['c', 'd']]);
  d = applyTableAction(d, 't1', 'insert-row-below', [{ row: 0, col: 0 }]).document;
  assert.equal(d.blocks[0].table!.rows.length, 3);
  d = applyTableAction(d, 't1', 'insert-col-right', [{ row: 0, col: 1 }]).document;
  assert.equal(d.blocks[0].table!.rows[0].length, 3);
  d = applyTableAction(d, 't1', 'delete-row', [{ row: 2, col: 0 }]).document;
  assert.equal(d.blocks[0].table!.rows.length, 2);
  d = applyTableAction(d, 't1', 'delete-col', [{ row: 0, col: 2 }]).document;
  assert.equal(d.blocks[0].table!.rows[0].length, 2);
});

test('merge then split round-trips cell content', () => {
  const d = doc([['a', 'b'], ['c', 'd']]);
  const merged = applyTableAction(d, 't1', 'merge', [{ row: 0, col: 0 }, { row: 0, col: 1 }, { row: 1, col: 0 }, { row: 1, col: 1 }]).document;
  assert.equal(merged.blocks[0].table!.rows[0][0].colSpan, 2);
  assert.equal(merged.blocks[0].table!.rows[0][1].hidden, true);
  const split = applyTableAction(merged, 't1', 'split', [{ row: 0, col: 0 }]).document;
  assert.equal(split.blocks[0].table!.rows[0][1].hidden, false);
  assert.match(texts(split)[0][0], /a/);
});

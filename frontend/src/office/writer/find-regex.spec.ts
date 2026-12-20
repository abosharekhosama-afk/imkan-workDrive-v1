import test from 'node:test';
import assert from 'node:assert/strict';
import { findMatches, isValidFindPattern, replaceAllMatches, replaceCurrentMatch } from './find-replace.ts';
import type { WriterDocument } from './model.ts';

function doc(text: string): WriterDocument {
  return {
    schema: 7, type: 'WRITER', title: 'F', language: 'en',
    page: { size: 'A4', marginTopMm: 20, marginRightMm: 20, marginBottomMm: 20, marginBottomMm: 20, marginLeftMm: 20, orientation: 'portrait' },
    blocks: [{ id: 'b1', type: 'paragraph', align: 'start', runs: [{ text }] }],
    sections: [{ id: 's1', columns: 1, columnGapMm: 8 }],
    citations: [], citationSources: [], citationStyle: 'numeric', captions: [], crossReferences: [], indexEntries: [],
    review: { comments: [], changes: [], snapshots: [], trackChanges: false },
    bookmarks: [], footnotes: [], endnotes: [],
  } as unknown as WriterDocument;
}
const text = (d: WriterDocument) => d.blocks[0].runs.map((r) => r.text).join('');

test('regex find matches patterns with capture groups', () => {
  const matches = findMatches(doc('Order 12 and order 345'), 'order (\\d+)', { regex: true });
  assert.equal(matches.length, 2);
  assert.deepEqual(matches.map((m) => m.groups?.[0]), ['12', '345']);
});

test('regex replace-all expands $1 and $$', () => {
  const result = replaceAllMatches(doc('a1 b2'), '([a-z])(\\d)', '$2$1$$', { regex: true });
  assert.equal(result.count, 2);
  assert.equal(text(result.doc), '1a$ 2b$');
});

test('regex replace-current only replaces the chosen match', () => {
  const d = doc('x1 x2 x3');
  const matches = findMatches(d, 'x(\\d)', { regex: true });
  const result = replaceCurrentMatch(d, 'x(\\d)', 'y$1', matches[1], { regex: true });
  assert.equal(text(result.doc), 'x1 y2 x3');
});

test('invalid regex is reported and matches nothing', () => {
  assert.equal(isValidFindPattern('(', { regex: true }), false);
  assert.equal(isValidFindPattern('(', {}), true);
  assert.deepEqual(findMatches(doc('('), '(', { regex: true }), []);
});

test('regex respects case sensitivity and whole word', () => {
  assert.equal(findMatches(doc('Cat cat scatter'), 'cat', { regex: true, caseSensitive: true }).length, 2);
  assert.equal(findMatches(doc('Cat cat scatter'), 'cat', { regex: true, wholeWord: true }).length, 2);
});

test('plain find/replace still works across table cells', () => {
  const d = doc('hello');
  d.blocks.push({ id: 't1', type: 'table', align: 'start', runs: [], table: { bordered: true, rows: [[{ id: 'c1', runs: [{ text: 'hello cell' }] }]] } });
  const result = replaceAllMatches(d, 'hello', 'hi');
  assert.equal(result.count, 2);
  assert.equal(d.blocks[1].table!.rows[0][0].runs[0].text, 'hello cell'); // source untouched
  assert.equal(result.doc.blocks[1].table!.rows[0][0].runs.map((r) => r.text).join(''), 'hi cell');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { computeListMarkers } from './lists.ts';
import { changeListLevel, restartListNumbering, setListLevel, toggleList } from './commands.ts';
import { applyBackspaceAtBlockStart, applyEnterAtBlock } from './editing-keys.ts';
import { normalizeWriterDocument, type WriterBlock, type WriterDocument } from './model.ts';

function doc(blocks: WriterBlock[]): WriterDocument {
  return {
    schema: 7, type: 'WRITER', title: 'Lists', language: 'en',
    page: { size: 'A4', marginTopMm: 20, marginRightMm: 20, marginBottomMm: 20, marginLeftMm: 20, orientation: 'portrait' },
    blocks, sections: [{ id: 's1', columns: 1, columnGapMm: 8 }],
    citations: [], citationSources: [], citationStyle: 'numeric', captions: [], crossReferences: [], indexEntries: [],
    review: { comments: [], changes: [], snapshots: [], trackChanges: false },
    bookmarks: [], footnotes: [], endnotes: [],
  } as WriterDocument;
}
const item = (id: string, level = 0, ordered = true, extra: Partial<WriterBlock> = {}): WriterBlock =>
  ({ id, type: 'list-item', align: 'start', ordered, listLevel: level, runs: [{ text: id }], ...extra });
const para = (id: string): WriterBlock => ({ id, type: 'paragraph', align: 'start', runs: [{ text: id }] });
const markers = (d: WriterDocument) => [...computeListMarkers(d).values()].map((m) => m.marker);

test('ordered numbering flows and restarts after a non-list block', () => {
  const d = doc([item('a'), item('b'), para('p'), item('c'), item('d')]);
  assert.deepEqual(markers(d), ['1.', '2.', '1.', '2.']);
});

test('multi-level markers nest and sub-lists restart under a new parent', () => {
  const d = doc([item('a'), item('a1', 1), item('a2', 1), item('a2i', 2), item('b'), item('b1', 1)]);
  assert.deepEqual(markers(d), ['1.', '1.1.', '1.2.', '1.2.1.', '2.', '2.1.']);
});

test('bullet glyphs cycle by level and do not consume ordered counters', () => {
  const d = doc([item('a', 0, false), item('b', 1, false), item('c', 2, false), item('d', 0, true)]);
  assert.deepEqual(markers(d), ['•', '◦', '▪', '1.']);
});

test('listRestart restarts numbering mid-run', () => {
  const d = doc([item('a'), item('b'), item('c', 0, true, { listRestart: true }), item('d')]);
  assert.deepEqual(markers(d), ['1.', '2.', '1.', '2.']);
});

test('level ops clamp to 0..8 and only apply to list items', () => {
  const d = doc([item('a', 0), para('p')]);
  assert.equal(changeListLevel(d, 'a', 1).blocks[0].listLevel, 1);
  assert.equal(changeListLevel(d, 'a', -1).blocks[0].listLevel, 0);
  assert.equal(setListLevel(d, 'a', 99).blocks[0].listLevel, 8);
  assert.equal(setListLevel(d, 'p', 3).blocks[1].listLevel, undefined);
  assert.equal(restartListNumbering(d, 'a').blocks[0].listRestart, true);
  assert.equal(restartListNumbering(toggleList(d, 'a', false), 'a').blocks[0].listRestart, undefined);
});

test('toggleList preserves level and clears list state when toggled off', () => {
  const d = doc([item('a', 2, true, { listRestart: true })]);
  const bullet = toggleList(d, 'a', false);
  assert.equal(bullet.blocks[0].listLevel, 2);
  const off = toggleList(bullet, 'a', false);
  assert.equal(off.blocks[0].type, 'paragraph');
  assert.equal(off.blocks[0].listLevel, undefined);
  assert.equal(off.blocks[0].listRestart, undefined);
});

test('Enter on empty sub-item outdents, then exits; split keeps level', () => {
  const empty = doc([{ ...item('a', 1), runs: [{ text: '' }] }]);
  const outdented = applyEnterAtBlock(empty, 'a', null).document;
  assert.equal(outdented.blocks[0].type, 'list-item');
  assert.equal(outdented.blocks[0].listLevel, 0);
  const exited = applyEnterAtBlock(outdented, 'a', null).document;
  assert.equal(exited.blocks[0].type, 'paragraph');

  const split = applyEnterAtBlock(doc([item('a', 2)]), 'a', { before: [{ text: 'a' }], after: [{ text: '' }] }).document;
  assert.deepEqual(split.blocks.map((b) => b.listLevel), [2, 2]);
});

test('Backspace at start outdents before exiting the list', () => {
  const d = doc([item('a', 1)]);
  const outdented = applyBackspaceAtBlockStart(d, 'a').document;
  assert.equal(outdented.blocks[0].listLevel, 0);
  assert.equal(applyBackspaceAtBlockStart(outdented, 'a').document.blocks[0].type, 'paragraph');
});

test('normalize preserves list level and restart', () => {
  const d = normalizeWriterDocument(doc([item('a', 3, true, { listRestart: true })]));
  assert.equal(d.blocks[0].listLevel, 3);
  assert.equal(d.blocks[0].listRestart, true);
});

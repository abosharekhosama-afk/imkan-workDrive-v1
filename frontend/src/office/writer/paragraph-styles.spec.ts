import test from 'node:test';
import assert from 'node:assert/strict';
import { setParagraphStyle } from './commands.ts';
import { normalizeWriterDocument, type WriterDocument } from './model.ts';

function doc(): WriterDocument {
  return {
    schema: 7, type: 'WRITER', title: 'Styles', language: 'en',
    page: { size: 'A4', widthMm: 210, heightMm: 297, marginTopMm: 20, marginRightMm: 20, marginBottomMm: 20, marginLeftMm: 20, orientation: 'portrait' },
    blocks: [{ id: 'b1', type: 'paragraph', align: 'start', runs: [{ text: 'Hello' }] }],
    sections: [{ id: 's1', columns: 1, columnGapMm: 8 }],
    citations: [], citationSources: [], citationStyle: 'numeric', captions: [], crossReferences: [], indexEntries: [],
    review: { comments: [], changes: [], snapshots: [], trackChanges: false },
    bookmarks: [], footnotes: [], endnotes: [],
  } as WriterDocument;
}

test('quote and code paragraph styles apply without mutating the source', () => {
  const source = doc();
  assert.equal(setParagraphStyle(source, 'b1', 'quote').blocks[0].type, 'quote');
  assert.equal(setParagraphStyle(source, 'b1', 'code').blocks[0].type, 'code');
  assert.equal(source.blocks[0].type, 'paragraph');
});

test('normalize preserves quote/code and existing special block types', () => {
  const source = doc();
  source.blocks = [
    { id: 'q', type: 'quote', align: 'start', runs: [{ text: 'Q' }] },
    { id: 'c', type: 'code', align: 'start', runs: [{ text: 'x=1' }] },
    { id: 'e', type: 'equation', align: 'center', runs: [{ text: 'x=y' }] },
  ];
  assert.deepEqual(normalizeWriterDocument(source).blocks.map((b) => b.type), ['quote', 'code', 'equation']);
});

test('paragraph style does not corrupt table/image blocks', async () => {
  const { setParagraphStyle: apply } = await import('./commands.ts');
  const source = doc();
  source.blocks = [
    { id: 't', type: 'table', align: 'start', runs: [], table: { bordered: true, rows: [[{ id: 'c', runs: [{ text: 'x' }] }]] } },
    { id: 'i', type: 'image', align: 'center', runs: [], image: { src: 'data:,', alt: '' } },
  ] as typeof source.blocks;
  assert.equal(apply(source, 't', 'heading1').blocks[0].type, 'table');
  assert.equal(apply(source, 'i', 'quote').blocks[1].type, 'image');
});

test('headings keep with next; applying a style to a list item clears list state', async () => {
  const { setParagraphStyle: apply } = await import('./commands.ts');
  const source = doc();
  source.blocks = [{ id: 'b1', type: 'list-item', align: 'start', ordered: true, listLevel: 2, listRestart: true, runs: [{ text: 'Item' }] }];
  const next = apply(source, 'b1', 'heading2');
  assert.equal(next.blocks[0].type, 'heading2');
  assert.equal(next.blocks[0].keepWithNext, true);
  assert.equal(next.blocks[0].listLevel, undefined);
  assert.equal(apply(next, 'b1', 'paragraph').blocks[0].keepWithNext, false);
});

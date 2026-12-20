import test from 'node:test';
import assert from 'node:assert/strict';
import {
  acceptAllChanges, acceptChange, addComment, recordChange, rejectAllChanges, rejectChange,
  reopenAllComments, resolveAllComments, toggleCommentResolved, toggleTrackChanges,
} from './review.ts';
import type { WriterDocument } from './model.ts';

function doc(text = 'Hello'): WriterDocument {
  return {
    schema: 7, type: 'WRITER', title: 'R', language: 'en',
    page: { size: 'A4', marginTopMm: 20, marginRightMm: 20, marginBottomMm: 20, marginLeftMm: 20, orientation: 'portrait' },
    blocks: [{ id: 'b1', type: 'paragraph', align: 'start', runs: [{ text }] }],
    sections: [{ id: 's1', columns: 1, columnGapMm: 8 }],
    citations: [], citationSources: [], citationStyle: 'numeric', captions: [], crossReferences: [], indexEntries: [],
    review: { comments: [], changes: [], snapshots: [], trackChanges: true },
    bookmarks: [], footnotes: [], endnotes: [],
  } as WriterDocument;
}
const text = (d: WriterDocument) => d.blocks[0].runs.map((r) => r.text).join('');
/** Simulate tracked typing: mutate block text and record the change. */
function type(d: WriterDocument, next: string): WriterDocument {
  const before = d.blocks[0].runs;
  const edited = { ...d, blocks: [{ ...d.blocks[0], runs: [{ text: next }] }] } as WriterDocument;
  return recordChange(edited, 'b1', before, [{ text: next }], 'insert');
}

test('consecutive tracked edits coalesce into one change', () => {
  let d = doc('H');
  d = type(d, 'He'); d = type(d, 'Hel'); d = type(d, 'Hell'); d = type(d, 'Hello');
  assert.equal(d.review.changes.length, 1);
  assert.equal(d.review.changes[0].before[0].text, 'H');
  assert.equal(d.review.changes[0].after[0].text, 'Hello');
});

test('editing back to the original removes the pending change', () => {
  let d = doc('Hello');
  d = type(d, 'Hello!');
  assert.equal(d.review.changes.length, 1);
  d = type(d, 'Hello');
  assert.equal(d.review.changes.length, 0);
});

test('reject restores original text; accept keeps edited text', () => {
  let d = type(doc('Hello'), 'Hello world');
  const id = d.review.changes[0].id;
  assert.equal(text(rejectChange(d, id)), 'Hello');
  const accepted = acceptChange(d, id);
  assert.equal(text(accepted), 'Hello world');
  assert.equal(accepted.review.changes[0].status, 'accepted');
});

test('accept/reject preserve later edits outside the change', () => {
  let d = type(doc('Hello'), 'Hello world');
  const id = d.review.changes[0].id;
  // Later untracked edit appended after the tracked change.
  d = { ...d, blocks: [{ ...d.blocks[0], runs: [{ text: 'Hello world!' }] }] } as WriterDocument;
  assert.equal(text(acceptChange(d, id)), 'Hello world!');
  assert.equal(text(rejectChange(d, id)), 'Hello!');
});

test('reject-all walks back to the original across separate changes', () => {
  let d = doc('A');
  d = type(d, 'AB');
  // A second, non-coalescing change on the same block (format-style jump).
  const before = d.blocks[0].runs;
  d = { ...d, blocks: [{ ...d.blocks[0], runs: [{ text: 'ABC' }] }] } as WriterDocument;
  d = recordChange({ ...d, review: { ...d.review, changes: d.review.changes.map((c) => ({ ...c, status: 'accepted' as const })) } }, 'b1', before, [{ text: 'ABC' }], 'insert');
  d.review.changes[0].status = 'pending';
  assert.equal(d.review.changes.length, 2);
  assert.equal(text(rejectAllChanges(d)), 'A');
  assert.equal(text(acceptAllChanges(d)), 'ABC');
  assert.ok(rejectAllChanges(d).review.changes.every((c) => c.status === 'rejected'));
});

test('already-decided changes cannot be re-decided', () => {
  let d = type(doc('Hello'), 'Hello world');
  const id = d.review.changes[0].id;
  const accepted = acceptChange(d, id);
  assert.equal(text(rejectChange(accepted, id)), 'Hello world');
});

test('track changes off records nothing', () => {
  const d = toggleTrackChanges(doc('Hello'));
  assert.equal(type(d, 'Hello world').review.changes.length, 0);
});

test('comments resolve, resolve-all, reopen-all; deleted stay deleted', () => {
  let d = doc();
  d = addComment(d, 'b1', 'First @sami');
  d = addComment(d, 'b1', 'Second');
  assert.equal(d.review.comments.length, 2);
  assert.deepEqual(d.review.comments[0].mentions, ['sami']);
  d = toggleCommentResolved(d, d.review.comments[0].id);
  assert.equal(d.review.comments[0].resolved, true);
  d = resolveAllComments(d);
  assert.ok(d.review.comments.every((c) => c.resolved));
  d = reopenAllComments(d);
  assert.ok(d.review.comments.every((c) => !c.resolved));
  d.review.comments[0].deleted = true;
  const after = toggleCommentResolved(d, d.review.comments[0].id);
  assert.equal(after.review.comments[0].resolved, false);
});

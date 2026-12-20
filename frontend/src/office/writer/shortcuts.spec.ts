import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveWriterShortcut } from './shortcuts.ts';

const base = { ctrlKey: false, metaKey: false, shiftKey: false, altKey: false };

test('maps common writer shortcuts', () => {
  assert.equal(resolveWriterShortcut({ ...base, key: 'b', ctrlKey: true }), 'bold');
  assert.equal(resolveWriterShortcut({ ...base, key: 'f', ctrlKey: true }), 'find');
  assert.equal(resolveWriterShortcut({ ...base, key: 'h', ctrlKey: true }), 'replace');
  assert.equal(resolveWriterShortcut({ ...base, key: 'g', ctrlKey: true }), 'find-next');
  assert.equal(resolveWriterShortcut({ ...base, key: 'g', ctrlKey: true, shiftKey: true }), 'find-previous');
  assert.equal(resolveWriterShortcut({ ...base, key: 'F3', shiftKey: false }), 'find-next');
  assert.equal(resolveWriterShortcut({ ...base, key: 'F3', shiftKey: true }), 'find-previous');
  assert.equal(resolveWriterShortcut({ ...base, key: 'x', ctrlKey: true, shiftKey: true }), 'strike');
  assert.equal(resolveWriterShortcut({ ...base, key: 'l', ctrlKey: true }), 'align-start');
  assert.equal(resolveWriterShortcut({ ...base, key: 'e', ctrlKey: true }), 'align-center');
  assert.equal(resolveWriterShortcut({ ...base, key: 'r', ctrlKey: true }), 'align-end');
  assert.equal(resolveWriterShortcut({ ...base, key: 'j', ctrlKey: true }), 'align-justify');
  assert.equal(resolveWriterShortcut({ ...base, key: 'e', ctrlKey: true, shiftKey: true }), 'track-changes');
  assert.equal(resolveWriterShortcut({ ...base, key: 'a', ctrlKey: true }), 'select-all');
  assert.equal(resolveWriterShortcut({ ...base, key: 'Escape' }), 'close-panel');
  assert.equal(resolveWriterShortcut({ ...base, key: 't', ctrlKey: true, shiftKey: true }), 'track-changes');
  assert.equal(resolveWriterShortcut({ ...base, key: 'c', ctrlKey: true, shiftKey: true }), 'review-panel');
  assert.equal(resolveWriterShortcut({ ...base, key: 'n', ctrlKey: true, shiftKey: true }), 'next-change');
});

test('maps standard writer shortcuts added in the help audit', () => {
  assert.equal(resolveWriterShortcut({ ...base, key: 'k', ctrlKey: true }), 'link');
  assert.equal(resolveWriterShortcut({ ...base, key: '1', ctrlKey: true }), 'heading1');
  assert.equal(resolveWriterShortcut({ ...base, key: '2', ctrlKey: true }), 'heading2');
  assert.equal(resolveWriterShortcut({ ...base, key: '3', ctrlKey: true }), 'heading3');
  assert.equal(resolveWriterShortcut({ ...base, key: 'L', ctrlKey: true, shiftKey: true }), 'bullet-list');
  assert.equal(resolveWriterShortcut({ ...base, key: ' ', ctrlKey: true }), 'clear-formatting');
  assert.equal(resolveWriterShortcut({ ...base, key: 'ArrowUp', altKey: true, shiftKey: true }), 'move-block-up');
  assert.equal(resolveWriterShortcut({ ...base, key: 'ArrowDown', altKey: true, shiftKey: true }), 'move-block-down');
  // Plain typing / unmodified keys stay unmapped.
  assert.equal(resolveWriterShortcut({ ...base, key: 'k' }), null);
  assert.equal(resolveWriterShortcut({ ...base, key: 'ArrowUp' }), null);
});

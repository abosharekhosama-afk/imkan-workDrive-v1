import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  SHELL_CONTRAST_PAIRS,
  contrastRatio,
  isDialogCloseLabel,
  nextRovingIndex,
  nextTrapIndex,
} from './office-a11y-logic.ts';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('contrast math matches WCAG reference values', () => {
  assert.ok(Math.abs(contrastRatio('#000000', '#ffffff') - 21) < 0.01);
  assert.ok(Math.abs(contrastRatio('#ffffff', '#ffffff') - 1) < 0.01);
  // Known failing pair before this phase: white on the old Sheet accent.
  assert.ok(contrastRatio('#ffffff', '#1e9e57') < 4.5);
  assert.ok(contrastRatio('#ffffff', '#e4572e') < 4.5);
});

test('every shell colour pair meets its WCAG minimum (light + dark)', () => {
  for (const pair of SHELL_CONTRAST_PAIRS) {
    const ratio = contrastRatio(pair.foreground, pair.background);
    assert.ok(ratio >= pair.minimum, `${pair.name}: ${ratio.toFixed(2)} < ${pair.minimum}`);
  }
});

test('shell CSS carries the contrast-checked accents + a11y rules', () => {
  const css = read('../../components/office-zoho.css');
  for (const accent of ['#2c66dd', '#15803d', '#c2410c', '#1d4fae', '#14703d', '#b23e1c']) {
    assert.ok(css.includes(accent), `office-zoho.css missing ${accent}`);
  }
  assert.ok(!css.includes('#1e9e57') && !css.includes('#e4572e'), 'old failing accents must be gone');
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
  assert.match(css, /:focus-visible/);
  assert.match(css, /\.wz-skip-link/);
  // Phone: bottom-sheet inspector + >=40px touch targets.
  assert.match(css, /@media \(max-width: 767px\)[\s\S]*\.wz-inspector \{[^}]*bottom:/);
  assert.match(css, /min-height: 40px/);
  assert.match(css, /min-width: 40px/);
});

test('shell markup: skip links, landmarks, toolbar/menubar/rail roles', () => {
  const shell = read('../../components/office-zoho-shell.tsx');
  assert.match(shell, /wz-skip-link/);
  assert.match(shell, /id="wz-canvas"/);
  assert.match(shell, /role="menubar"/);
  assert.match(shell, /role="toolbar"/);
  assert.match(shell, /role="menu"/);
  assert.match(shell, /aria-haspopup="menu"/);
  assert.match(shell, /onInspectorClose/);
  assert.match(shell, /Escape/);
});

test('focus trap index wraps both ways', () => {
  assert.equal(nextTrapIndex(3, 2, false), 0);
  assert.equal(nextTrapIndex(3, 0, true), 2);
  assert.equal(nextTrapIndex(3, -1, false), 0);
  assert.equal(nextTrapIndex(3, -1, true), 2);
  assert.equal(nextTrapIndex(0, 0, false), -1);
});

test('roving index honours orientation and RTL', () => {
  assert.equal(nextRovingIndex('ArrowRight', 4, 1), 2);
  assert.equal(nextRovingIndex('ArrowRight', 4, 1, { rtl: true }), 0);
  assert.equal(nextRovingIndex('ArrowLeft', 4, 1, { rtl: true }), 2);
  assert.equal(nextRovingIndex('ArrowDown', 4, 3, { orientation: 'vertical' }), 0);
  assert.equal(nextRovingIndex('ArrowUp', 4, 0, { orientation: 'vertical' }), 3);
  assert.equal(nextRovingIndex('Home', 4, 2), 0);
  assert.equal(nextRovingIndex('End', 4, 2), 3);
  assert.equal(nextRovingIndex('Tab', 4, 2), null);
  assert.equal(nextRovingIndex('ArrowDown', 4, 2), null);
});

test('dialog close labels match ar/en close controls only', () => {
  for (const label of ['×', 'Close', 'Close help', 'إغلاق', 'إلغاء', 'Cancel', 'لاحقًا']) {
    assert.ok(isDialogCloseLabel(label), label);
  }
  for (const label of ['Save', 'حفظ', 'Delete', 'حذف', 'Apply', '']) {
    assert.ok(!isDialogCloseLabel(label), label);
  }
});

test('shared dialogs are modal-labelled (help, sign/approval, conflict, modal)', () => {
  for (const path of [
    '../../components/office-help-panel.tsx',
    '../../components/office-sign-approval.tsx',
    '../../components/office-conflict-dialog.tsx',
    './floating/office-modal.tsx',
  ]) {
    const source = read(path);
    assert.match(source, /role="dialog"/, path);
    assert.match(source, /aria-modal="true"/, path);
    assert.match(source, /aria-label/, path);
  }
});

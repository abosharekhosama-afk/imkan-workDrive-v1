import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyAutomationResults,
  clampIntervalMinutes,
  createRealtimeDedupe,
  dueScheduledRules,
  scheduledRuleDueAt,
  extractMentions,
  normalizeAutomationClient,
  parsePresenceCursor,
  presenceColor,
  remoteCursors,
  rulesForTrigger,
  summarizeVersionDiff,
  validateRule,
} from './collab-logic.ts';

test('presence cursors parse per app and reject junk', () => {
  assert.deepEqual(parsePresenceCursor({ blockId: 'b1', offset: 12.7 }, 'writer'), { app: 'writer', blockId: 'b1', offset: 12 });
  assert.deepEqual(parsePresenceCursor({ sheetId: 's1', cell: 'c5' }, 'sheet'), { app: 'sheet', sheetId: 's1', cell: 'C5' });
  assert.deepEqual(parsePresenceCursor({ slideId: 'sl1', elementId: 'e9' }, 'show'), { app: 'show', slideId: 'sl1', elementId: 'e9' });
  assert.equal(parsePresenceCursor({ cell: 'not-a-cell' }, 'sheet'), null);
  assert.equal(parsePresenceCursor(null, 'writer'), null);
  assert.equal(parsePresenceCursor({ blockId: '' }, 'writer'), null);
});

test('remote cursors exclude self/idle and colour by user', () => {
  const presence = [
    { sessionId: 'me', userId: 'u1', status: 'ACTIVE', cursor: { blockId: 'b1' }, user: { id: 'u1', name: 'Me' } },
    { sessionId: 's2', userId: 'u2', status: 'ACTIVE', cursor: { blockId: 'b2', offset: 3 }, user: { id: 'u2', name: 'Sara' } },
    { sessionId: 's3', userId: 'u3', status: 'IDLE', cursor: { blockId: 'b3' }, user: { id: 'u3', name: 'Idle' } },
  ];
  const cursors = remoteCursors(presence, 'writer', 'me');
  assert.equal(cursors.length, 1);
  assert.equal(cursors[0].name, 'Sara');
  assert.equal(cursors[0].color, presenceColor('u2'));
  assert.equal(presenceColor('u2'), presenceColor('u2'));
});

test('mentions extract name and email tokens', () => {
  assert.deepEqual(extractMentions('Hi @Sara and @omar@example.com, cc @Sara'), ['Sara', 'omar@example.com']);
  assert.deepEqual(extractMentions('no mentions'), []);
});

test('version diff summary: writer blocks added/changed/removed', () => {
  const before = { blocks: [
    { id: 'a', type: 'paragraph', runs: [{ text: 'Keep me' }] },
    { id: 'b', type: 'paragraph', runs: [{ text: 'Old text' }] },
    { id: 'c', type: 'paragraph', runs: [{ text: 'Gone' }] },
  ], review: { comments: [] } };
  const after = { blocks: [
    { id: 'a', type: 'paragraph', runs: [{ text: 'Keep me' }] },
    { id: 'b', type: 'paragraph', runs: [{ text: 'New text here' }] },
    { id: 'd', type: 'paragraph', runs: [{ text: 'Fresh block' }] },
  ], review: { comments: [{ id: 'x' }] } };
  const diff = summarizeVersionDiff('writer', before, after);
  assert.equal(diff.identical, false);
  assert.deepEqual(diff.added, ['Fresh block']);
  assert.deepEqual(diff.removed, ['Gone']);
  assert.deepEqual(diff.changed, ['New text here']);
  assert.equal(summarizeVersionDiff('writer', before, before).identical, true);
});

test('version diff summary: sheet cells and show objects', () => {
  const sheetBefore = { sheets: [{ name: 'S', cells: { A1: { value: 1 }, A2: { value: 'x' } } }] };
  const sheetAfter = { sheets: [{ name: 'S', cells: { A1: { value: 2 }, B1: { value: 'y' } } }] };
  const sheetDiff = summarizeVersionDiff('sheet', sheetBefore, sheetAfter);
  assert.equal(sheetDiff.lines.find((l) => l.label === 'changed')?.after, 1);
  assert.equal(sheetDiff.lines.find((l) => l.label === 'added')?.after, 1);
  assert.equal(sheetDiff.lines.find((l) => l.label === 'removed')?.before, 1);

  const showBefore = { slides: [{ elements: [{ id: 'e1', text: 'Title' }] }], comments: [] };
  const showAfter = { slides: [{ elements: [{ id: 'e1', text: 'Title v2' }, { id: 'e2', text: 'New' }] }], comments: [{}] };
  const showDiff = summarizeVersionDiff('show', showBefore, showAfter);
  assert.deepEqual(showDiff.changed, ['Title v2']);
  assert.deepEqual(showDiff.added, ['New']);
});

test('automation rules: validate, select by trigger, log results', () => {
  assert.equal(validateRule({ name: '', action: 'file-comment', message: 'x' }), 'name');
  assert.equal(validateRule({ name: 'r', action: 'webhook', url: 'http://x.example' }), 'url');
  assert.equal(validateRule({ name: 'r', action: 'approval' }), 'workflow');
  assert.equal(validateRule({ name: 'r', action: 'file-comment', message: 'hi @Sara' }), null);

  const automation = normalizeAutomationClient({
    rules: [
      { id: 'r1', name: 'Save hook', trigger: 'on-save', action: 'webhook', url: 'https://example.com/h', enabled: true },
      { id: 'r2', name: 'Off', trigger: 'on-save', action: 'file-comment', message: 'x', enabled: false },
      { id: 'r3', name: 'Comment', trigger: 'on-comment', action: 'file-comment', message: 'y', enabled: true },
    ],
    log: [],
  });
  assert.deepEqual(rulesForTrigger(automation, 'on-save').map((r) => r.id), ['r1']);
  const next = applyAutomationResults(automation, [
    { rule: automation.rules[0], status: 'ok', detail: 'Webhook POST 200', at: '2026-12-20T00:00:00Z' },
  ]);
  assert.equal(next.rules[0].runCount, 1);
  assert.equal(next.log.length, 1);
  assert.equal(next.log[0].detail, 'Webhook POST 200');
  assert.deepEqual(normalizeAutomationClient(undefined), { rules: [], log: [] });
});

test('scheduled rules: due-check on open, interval clamp, disabled excluded', () => {
  const automation = normalizeAutomationClient({
    rules: [
      { id: 'due', name: 'Daily comment', trigger: 'scheduled', action: 'file-comment', message: 'hi', enabled: true, intervalMinutes: 1440, createdAt: '2026-12-18T00:00:00Z' },
      { id: 'fresh', name: 'Hourly hook', trigger: 'scheduled', action: 'webhook', url: 'https://example.com/h', enabled: true, intervalMinutes: 60, createdAt: '2026-12-20T00:00:00Z', lastRunAt: '2026-12-20T00:30:00Z' },
      { id: 'off', name: 'Off', trigger: 'scheduled', action: 'file-comment', message: 'x', enabled: false, intervalMinutes: 15, createdAt: '2026-12-01T00:00:00Z' },
      { id: 'save', name: 'On save', trigger: 'on-save', action: 'file-comment', message: 'x', enabled: true },
    ],
    log: [],
  });
  const now = Date.parse('2026-12-20T01:00:00Z');
  assert.deepEqual(dueScheduledRules(automation, now).map((r) => r.id), ['due']);
  // After firing, lastRunAt moves the next due time a full interval out.
  const fired = applyAutomationResults(automation, [
    { rule: automation.rules[0], status: 'ok', detail: 'File comment posted', at: '2026-12-20T01:00:00Z' },
  ]);
  assert.deepEqual(dueScheduledRules(fired, now).map((r) => r.id), []);
  assert.equal(scheduledRuleDueAt(fired.rules[0]), Date.parse('2026-12-21T01:00:00Z'));
  assert.equal(scheduledRuleDueAt(automation.rules[3]), null);
  assert.equal(clampIntervalMinutes(1), 15);
  assert.equal(clampIntervalMinutes(999999), 10080);
  assert.equal(clampIntervalMinutes('junk'), undefined);
  // Scheduled trigger survives normalization (not downgraded to on-save).
  assert.equal(automation.rules[0].trigger, 'scheduled');
  assert.equal(automation.rules[0].intervalMinutes, 1440);
});

test('realtime dedupe: duplicate ops and reconnect replays applied once', () => {
  const dedupe = createRealtimeDedupe(4);
  assert.equal(dedupe.accept({ id: 'ev1', type: 'document-saved', revision: 5 }), true);
  assert.equal(dedupe.accept({ id: 'ev1', type: 'document-saved', revision: 5 }), false);
  assert.equal(dedupe.accept({ operationId: 'op1', type: 'document-saved', revision: 6 }), true);
  assert.equal(dedupe.accept({ operationId: 'op1', type: 'document-saved', revision: 6 }), false);
  assert.equal(dedupe.accept({ fileId: 'f1', type: 'document-saved', revision: 7 }), true);
  assert.equal(dedupe.accept({ fileId: 'f1', type: 'document-saved', revision: 7 }), false);
  // Presence events have no identity and always pass.
  assert.equal(dedupe.accept({ type: 'presence-cursor' }), true);
  assert.equal(dedupe.accept({ type: 'presence-cursor' }), true);
  // Capacity eviction keeps the set bounded.
  dedupe.accept({ id: 'ev2' });
  dedupe.accept({ id: 'ev3' });
  assert.ok(dedupe.size <= 4);
});

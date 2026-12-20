import test from 'node:test';
import assert from 'node:assert/strict';
import {
  OFFICE_HELP_TOPICS,
  OFFICE_SHORTCUTS,
  searchHelpTopics,
  shortcutsForApp,
} from './office-help-logic.ts';

test('help topics cover every app with Arabic and English content', () => {
  for (const app of ['writer', 'sheet', 'show'] as const) {
    const topics = searchHelpTopics(app, '');
    assert.ok(topics.length >= 10, `${app} topics`);
    assert.ok(topics.some((t) => t.app === app), `${app} has app-specific topics`);
    for (const topic of topics) {
      assert.ok(topic.titleEn.trim() && topic.titleAr.trim(), topic.id);
      assert.ok(topic.bodyEn.trim().length > 40 && topic.bodyAr.trim().length > 20, topic.id);
    }
  }
  const ids = OFFICE_HELP_TOPICS.map((t) => t.id);
  assert.equal(new Set(ids).size, ids.length, 'topic ids are unique');
});

test('help search finds topics in English and Arabic', () => {
  assert.ok(searchHelpTopics('sheet', 'macro').some((t) => t.id.includes('macro')));
  assert.ok(searchHelpTopics('sheet', 'ماكرو').some((t) => t.id.includes('macro')));
  assert.ok(searchHelpTopics('writer', 'signature').length > 0);
  assert.ok(searchHelpTopics('writer', 'توقيع').length > 0);
  assert.ok(searchHelpTopics('show', 'موافقة').length > 0);
  assert.equal(searchHelpTopics('writer', 'zzz-no-such-topic').length, 0);
});

test('signature help labels the internal, non-certified scope in both languages', () => {
  const topic = OFFICE_HELP_TOPICS.find((t) => t.id.includes('signature'));
  assert.ok(topic, 'signature topic exists');
  assert.match(topic.bodyEn, /internal/i);
  assert.match(topic.bodyEn, /not.*certified|not a qualified/i);
  assert.match(topic.bodyAr, /داخلي/);
  assert.match(topic.bodyAr, /ليس|غير/);
});

test('shortcut registry covers common and per-app standard shortcuts', () => {
  for (const app of ['writer', 'sheet', 'show'] as const) {
    const keys = shortcutsForApp(app).map((s) => s.keys).join(' | ');
    assert.match(keys, /Ctrl\+S/);
    assert.match(keys, /Ctrl\+Z/);
    assert.match(keys, /F1/);
  }
  assert.ok(shortcutsForApp('writer').some((s) => s.keys.includes('Ctrl+K')));
  assert.ok(shortcutsForApp('writer').some((s) => s.keys.includes('Alt+Shift')));
  assert.ok(shortcutsForApp('sheet').some((s) => s.keys.includes('Alt+=')));
  assert.ok(shortcutsForApp('sheet').some((s) => s.keys.includes('Ctrl+;')));
  assert.ok(shortcutsForApp('show').some((s) => s.keys.includes('F5')));
  assert.ok(shortcutsForApp('show').some((s) => s.keys.includes('PageUp')));
  for (const shortcut of OFFICE_SHORTCUTS) {
    assert.ok(shortcut.en.trim() && shortcut.ar.trim(), shortcut.keys);
  }
});

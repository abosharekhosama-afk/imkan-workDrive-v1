import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AR_BASE_WORDS, AR_EXTRA_WORDS, EN_BASE_WORDS, EN_EXTRA_WORDS } from './wordlists.ts';
import { AR_REPO_WORDS, EN_REPO_WORDS } from './wordlists-repo.ts';
import { dictionaryCoverage, isKnownWord } from './deep-ops.ts';

// Phase 3d dictionary expansion. Sources (no external lexicon is bundled:
// /usr/share/dict is empty, no hunspell/aspell/node wordlist exists in the
// build environment, and the LibreOffice technical wordbook is mostly
// proper nouns — only its generic terms were curated in):
//  - wordlists-repo.ts: harvested from frontend/backend string literals,
//    i18n messages, templates, help text, docs and root markdown prose.
//  - EN/AR_EXTRA_WORDS: authored general/business/academic vocabulary,
//    deduped against base + repo lists.
// Before: EN 3,484 unique / AR 4,933 unique. After: EN 5,896 / AR 7,487.
describe('spellcheck wordlists (phase 3d expansion)', () => {
  it('has the expanded exact list sizes', () => {
    assert.equal(EN_BASE_WORDS.length, 1440);
    assert.equal(AR_BASE_WORDS.length, 1223);
    assert.equal(EN_EXTRA_WORDS.length, 2783);
    assert.equal(AR_EXTRA_WORDS.length, 2668);
    assert.equal(EN_REPO_WORDS.length, 3808);
    assert.equal(AR_REPO_WORDS.length, 5023);
  });
  it('unique coverage grew substantially in both languages', () => {
    const enUnique = new Set([...EN_BASE_WORDS, ...EN_EXTRA_WORDS, ...EN_REPO_WORDS].map((w) => w.toLowerCase())).size;
    const arUnique = new Set([...AR_BASE_WORDS, ...AR_EXTRA_WORDS, ...AR_REPO_WORDS]).size;
    assert.equal(enUnique, 5896);
    assert.equal(arUnique, 7487);
    const coverage = dictionaryCoverage();
    assert.equal(coverage.enBase, 5896);
    assert.ok(coverage.arBase > 7000, `arBase ${coverage.arBase}`);
    assert.ok(coverage.enExpanded > coverage.enBase * 10);
  });
  it('extra and repo lists contain no duplicates', () => {
    for (const list of [EN_EXTRA_WORDS, AR_EXTRA_WORDS, EN_REPO_WORDS, AR_REPO_WORDS]) {
      assert.equal(new Set(list).size, list.length);
    }
  });
  it('stays within the sane bundled-size budget (<400KB total)', () => {
    const dir = dirname(fileURLToPath(import.meta.url));
    const total = statSync(join(dir, 'wordlists.ts')).size + statSync(join(dir, 'wordlists-repo.ts')).size;
    assert.ok(total < 400_000, `wordlists total ${total} bytes`);
  });
  it('knows newly added English vocabulary (authored + harvested + technical)', () => {
    for (const word of ['notebook', 'workplace', 'algorithm', 'photosynthesis', 'cybersecurity', 'phishing', 'ethernet', 'dashboard', 'procurement', 'syllabus']) {
      assert.equal(isKnownWord(word), true, word);
    }
  });
  it('knows newly added Arabic vocabulary, with clitic stripping', () => {
    for (const word of ['مبرمج', 'المبرمج', 'الخوارزمية', 'المهندس', 'المكتبة', 'الجامعة', 'المستشفى', 'الذكاء', 'الاصطناعي', 'والمستندات']) {
      assert.equal(isKnownWord(word), true, word);
    }
  });
  it('still flags misspellings in both languages', () => {
    assert.equal(isKnownWord('zorblax'), false);
    assert.equal(isKnownWord('documnet'), false);
    assert.equal(isKnownWord('المستنددد'), false);
  });
});

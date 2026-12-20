import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { emptyWriterDocument, normalizeWriterDocument } from './model.ts';
import type { WriterDocument } from './model.ts';
import {
  addCustomDictionaryWord, applyAllGrammarFixes, applyMergeRecord, changeHeadingLevel,
  combinedMergeDocument, diffStats, diffWords, dictionaryCoverage, formFieldsOf, formValuesCsv,
  grammarCheckDocument, groupBlocksBySection, insertFormField, isKnownWord, mergeFieldNames,
  mergePreviewText, missingRequiredFormFields, outlineHasChildren, parseCsv, replaceTextRange,
  setFormFieldValue, spellCheckDocument, suggestionsFor, visibleOutlineItems,
} from './deep-ops.ts';

function docWith(texts: string[]): WriterDocument {
  const doc = emptyWriterDocument();
  doc.blocks = texts.map((text, i) => ({ id: `b${i + 1}`, type: 'paragraph' as const, align: 'start' as const, runs: [{ text }] }));
  return doc;
}

describe('spellcheck engine (ar/en)', () => {
  it('bundles expanded dictionaries for both languages', () => {
    const coverage = dictionaryCoverage();
    // Phase 3c: base+curated+repo vocabulary; Arabic forms are recognised
    // by morphological stripping, not a materialised expansion set.
    assert.ok(coverage.enBase > 3000 && coverage.enExpanded > coverage.enBase);
    assert.ok(coverage.arBase > 4000);
    assert.ok(coverage.enRepo > 1000 && coverage.arRepo > 3000);
  });
  it('coverage probe: common office/academic words (was EN 138/262, AR 168/281)', () => {
    const en = 'schedule deadline collaboration management weather available necessary possible responsible successful beautiful interesting solution quality appendix abstract summary conclusion introduction analyses criteria curriculum syllabus assessment evaluation feedback assignment lecture seminar workshop conference scholarship tuition semester faculty laboratory experiment publication journal article author editor publisher archive catalog inventory warehouse logistics procurement tender proposal quotation estimate discount revenue asset liability equity audit compliance regulation procedure guideline standard specification implementation deployment maintenance recruitment interview candidate vacancy benefit insurance pension holiday absence attendance performance objective strategy analysis dashboard metric indicator target achievement milestone timeline resource allocation priority risk request revision draft final publish restore backup access login logout register preference graph diagram average minimum maximum percentage ratio growth decline trend forecast actual variance'.split(' ');
    const ar = 'صلاحية تطوير حكومة طقس متاح ناجح جميل معلومات تسليم ملحق ملخص خاتمة مقدمة تحليل منهج تقييم تغذية محاضرة ندوة ورشة مؤتمر مجلس سلطة معهد منحة كلية مختبر تجربة نشر مجلة مقال مؤلف محرر ناشر أرشيف مخزون مستودع لوجستيات مشتريات مناقصة خصم إيراد مصروف ربح خسارة التزام امتثال لائحة إجراء دليل معيار متطلب مواصفة تنفيذ صيانة دعم توظيف مرشح شاغر مزايا تأمين تقاعد إجازة عطلة أداء استراتيجية تخطيط مؤشر غاية إنجاز زمني موارد تخصيص أولوية مخاطر قضية تغيير مسودة نهائي استعادة احتياطي وصول دخول خروج تسجيل إعداد تفضيل تحرير إنشاء تحديث إزالة إدراج بياني متوسط أدنى أقصى نمو انخفاض توقع تباين ميزانية فرعي ضريبة إجمالي'.split(' ');
    const enKnown = en.filter((w) => isKnownWord(w)).length;
    const arKnown = ar.filter((w) => isKnownWord(w)).length;
    assert.ok(enKnown / en.length >= 0.95, `EN probe ${enKnown}/${en.length}`);
    assert.ok(arKnown / ar.length >= 0.95, `AR probe ${arKnown}/${ar.length}`);
  });
  it('knows common English, inflections and acronyms', () => {
    assert.equal(isKnownWord('document'), true);
    assert.equal(isKnownWord('documents'), true);
    assert.equal(isKnownWord('writing'), true);
    assert.equal(isKnownWord('IMKAN'), true);
    assert.equal(isKnownWord('documnet'), false);
  });
  it('knows Arabic with clitic prefixes, suffixes and hamza variants', () => {
    assert.equal(isKnownWord('المستند'), true);
    assert.equal(isKnownWord('والمستندات'), true);
    assert.equal(isKnownWord('مدرستي'), true);
    assert.equal(isKnownWord('إدارة'), true);
    assert.equal(isKnownWord('المستنددد'), false);
  });
  it('flags misspellings with edit-distance suggestions in both languages', () => {
    const doc = docWith(['This documnet is importent.', 'هذا المستندد مهم جدا']);
    const issues = spellCheckDocument(doc);
    const en = issues.find(i => i.word === 'documnet');
    assert.ok(en && en.lang === 'en');
    assert.ok(en.suggestions.includes('document'));
    const ar = issues.find(i => i.lang === 'ar');
    assert.ok(ar && ar.suggestions.length > 0);
    assert.ok(suggestionsFor('teh').includes('the') || suggestionsFor('recieve').includes('receive'));
  });
  it('honours ignore-once, ignore-all and custom dictionary (model + passed)', () => {
    const doc = docWith(['Zorblax Zorblax Zorblax']);
    assert.equal(spellCheckDocument(doc).length, 3);
    const first = spellCheckDocument(doc)[0];
    assert.equal(spellCheckDocument(doc, { ignoredOnce: [first.id] }).length, 2);
    assert.equal(spellCheckDocument(doc, { ignoredWords: ['zorblax'] }).length, 0);
    const withCustom = addCustomDictionaryWord(doc, 'Zorblax');
    assert.equal(spellCheckDocument(withCustom).length, 0);
    assert.deepEqual(normalizeWriterDocument(withCustom).customDictionary, ['Zorblax']);
  });
  it('treats frequent document vocabulary as known', () => {
    const doc = docWith(['Qarate Qarate Qarate Qarate']);
    assert.equal(spellCheckDocument(doc).length, 0);
  });
});

describe('grammar-lite rules', () => {
  it('finds and fixes double spaces, repeated words and punctuation spacing', () => {
    const doc = docWith(['Hello  world world . Next,please']);
    const issues = grammarCheckDocument(doc);
    const kinds = issues.map(i => i.kind);
    assert.ok(kinds.includes('double-space'));
    assert.ok(kinds.includes('repeated-word'));
    assert.ok(kinds.includes('space-before-punctuation'));
    assert.ok(kinds.includes('missing-space-after-punctuation'));
    const fixed = applyAllGrammarFixes(doc, issues);
    assert.equal(fixed.blocks[0].runs.map(r => r.text).join(''), 'Hello world. Next, please');
  });
  it('fixes Arabic punctuation spacing and repeated words', () => {
    const doc = docWith(['مرحبا مرحبا بالعالم ، كيف الحال ؟']);
    const fixed = applyAllGrammarFixes(doc, grammarCheckDocument(doc));
    assert.equal(fixed.blocks[0].runs.map(r => r.text).join(''), 'مرحبا بالعالم، كيف الحال؟');
  });
  it('capitalises English sentence starts and standalone i', () => {
    const doc = docWith(['hello. i am here']);
    const fixed = applyAllGrammarFixes(doc, grammarCheckDocument(doc));
    assert.equal(fixed.blocks[0].runs.map(r => r.text).join(''), 'Hello. I am here');
  });
  it('replaceTextRange preserves surrounding run marks', () => {
    const doc = docWith(['']);
    doc.blocks[0].runs = [{ text: 'Hello ', bold: true }, { text: 'wrld' }];
    const next = replaceTextRange(doc, 'b1', 6, 10, 'world');
    assert.equal(next.blocks[0].runs.map(r => r.text).join(''), 'Hello world');
    assert.equal(next.blocks[0].runs[0].bold, true);
  });
});

describe('mail merge', () => {
  it('parses quoted CSV, semicolon CSV and Sheet-style tab exports', () => {
    const csv = parseCsv('name,city\n"Osama, A.","Gaza"\nSara,Ramallah');
    assert.deepEqual(csv.fields, ['name', 'city']);
    assert.equal(csv.records[0].name, 'Osama, A.');
    assert.equal(parseCsv('name;city\nSara;Nablus').records[0].city, 'Nablus');
    assert.equal(parseCsv('name\tcity\nSara\tJenin').records[0].city, 'Jenin');
    assert.ok(parseCsv('').errors.includes('empty'));
  });
  it('inserts, previews and generates merged documents', () => {
    const doc = docWith(['Dear {{name}}, welcome to {{city}}.']);
    assert.deepEqual(mergeFieldNames(doc).sort(), ['city', 'name']);
    const record = { name: 'Sara', city: 'Nablus' };
    assert.equal(mergePreviewText(doc, record), 'Dear Sara, welcome to Nablus.');
    assert.equal(applyMergeRecord(doc, record).blocks[0].runs[0].text, 'Dear Sara, welcome to Nablus.');
    const combined = combinedMergeDocument(doc, [record, { name: 'Omar', city: 'Gaza' }]);
    assert.equal(combined.blocks.filter(b => b.type === 'page-break').length, 1);
    assert.ok(combined.blocks.some(b => b.runs.some(r => r.text.includes('Omar'))));
    assert.equal(new Set(combined.blocks.map(b => b.id)).size, combined.blocks.length);
  });
});

describe('fillable form fields', () => {
  it('inserts, fills, persists through normalize and exports values', () => {
    let doc = docWith(['Application']);
    doc = insertFormField(doc, { kind: 'text', label: 'Full name', required: true }, 'b1');
    doc = insertFormField(doc, { kind: 'checkbox', label: 'Agree' });
    doc = insertFormField(doc, { kind: 'date', label: 'Birth date' });
    doc = insertFormField(doc, { kind: 'dropdown', label: 'City', options: ['Gaza', 'Nablus'] });
    assert.equal(formFieldsOf(doc).length, 4);
    assert.deepEqual(missingRequiredFormFields(doc), ['Full name']);
    const textBlock = formFieldsOf(doc)[0].blockId;
    doc = setFormFieldValue(doc, textBlock, 'Sara Haddad');
    doc = setFormFieldValue(doc, formFieldsOf(doc)[1].blockId, true);
    doc = setFormFieldValue(doc, formFieldsOf(doc)[3].blockId, 'Nablus');
    assert.deepEqual(missingRequiredFormFields(doc), []);
    const roundTripped = normalizeWriterDocument(JSON.parse(JSON.stringify(doc)));
    assert.equal(formFieldsOf(roundTripped)[0].field.value, 'Sara Haddad');
    assert.equal(formFieldsOf(roundTripped)[1].field.value, true);
    assert.ok(formValuesCsv(doc).includes('Full name,text,Sara Haddad'));
    assert.ok(doc.blocks.some(b => b.runs.some(r => r.text.includes('☑'))));
  });
});

describe('document compare', () => {
  it('diffs insertions and deletions at word level (ar/en)', () => {
    const segments = diffWords('the quick brown fox', 'the quick red fox jumps');
    const stats = diffStats(segments);
    assert.equal(stats.deletions, 1);
    assert.equal(stats.insertions, 2);
    assert.ok(segments.some(s => s.kind === 'delete' && s.text.includes('brown')));
    const ar = diffWords('هذا مستند مهم', 'هذا مستند جديد ومهم');
    assert.ok(diffStats(ar).insertions >= 1);
    assert.deepEqual(diffWords('same text', 'same text').map(s => s.kind), ['same']);
  });
});

describe('outline actions', () => {
  it('promotes/demotes headings, demoting h3 to paragraph', () => {
    const doc = docWith(['A', 'B', 'C']);
    doc.blocks[0].type = 'heading2'; doc.blocks[1].type = 'heading1'; doc.blocks[2].type = 'heading3';
    assert.equal(changeHeadingLevel(doc, 'b1', -1).blocks[0].type, 'heading1');
    assert.equal(changeHeadingLevel(doc, 'b2', -1).blocks[1].type, 'heading1');
    assert.equal(changeHeadingLevel(doc, 'b3', 1).blocks[2].type, 'paragraph');
  });
  it('collapses nested outline items', () => {
    const items = [
      { blockId: 'a', level: 1 }, { blockId: 'b', level: 2 }, { blockId: 'c', level: 3 }, { blockId: 'd', level: 1 },
    ];
    assert.deepEqual(visibleOutlineItems(items, ['a']).map(i => i.blockId), ['a', 'd']);
    assert.equal(outlineHasChildren(items, 'a'), true);
    assert.equal(outlineHasChildren(items, 'd'), false);
  });
});

describe('sections / multi-column grouping', () => {
  it('groups consecutive blocks by section for per-section columns', () => {
    const doc = docWith(['one', 'two', 'three', 'four']);
    doc.sections = [
      { id: 's1', columns: 1, columnGapMm: 8 },
      { id: 's2', columns: 2, columnGapMm: 6, breakType: 'continuous' },
    ];
    doc.blocks[2].sectionId = 's2'; doc.blocks[3].sectionId = 's2';
    const groups = groupBlocksBySection(doc, doc.blocks);
    assert.equal(groups.length, 2);
    assert.equal(groups[1].section?.columns, 2);
    assert.deepEqual(groups[1].blocks.map(b => b.id), ['b3', 'b4']);
  });
  it('footnotes/endnotes/bibliography data survives normalize (existing model)', () => {
    const doc = docWith(['Body [1]']);
    doc.footnotes = [{ id: 'f1', marker: '1', text: 'Note', blockId: 'b1' }];
    doc.endnotes = [{ id: 'e1', marker: '1', text: 'End', blockId: 'b1' }];
    doc.citationSources = [{ id: 's1', type: 'book', author: 'A', title: 'T', year: '2026' }];
    const next = normalizeWriterDocument(JSON.parse(JSON.stringify(doc)));
    assert.equal(next.footnotes[0].text, 'Note');
    assert.equal(next.endnotes[0].text, 'End');
    assert.equal(next.citationSources[0].title, 'T');
  });
});

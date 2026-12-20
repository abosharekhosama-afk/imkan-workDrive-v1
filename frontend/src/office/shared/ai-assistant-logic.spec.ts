import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeRange,
  applyStyleSuggestion,
  askData,
  detectAiLang,
  diffWords,
  extractKeywords,
  grammarStyleSuggestions,
  outlineFromTitle,
  readability,
  splitSentences,
  suggestFormula,
  suggestSlideLayout,
  suggestSpeakerNotes,
  summariseDeck,
  summariseText,
} from './ai-assistant-logic.ts';

const EN = 'Cats sleep for long hours every day. Dogs need daily walks and play. '
  + 'Cats groom themselves carefully and sleep in warm places. Birds sing early in the morning. '
  + 'Cats are independent animals that sleep through much of the day.';
const AR = 'تُعد الطاقة الشمسية مصدرًا متجددًا مهمًا للكهرباء. تعتمد الطاقة الشمسية على ضوء الشمس المباشر. '
  + 'تنخفض تكلفة الألواح الشمسية كل عام. وتساعد الطاقة الشمسية على تقليل الانبعاثات الضارة.';

test('detectAiLang and splitSentences handle ar/en', () => {
  assert.equal(detectAiLang(EN), 'en');
  assert.equal(detectAiLang(AR), 'ar');
  assert.equal(splitSentences(EN).length, 5);
  assert.equal(splitSentences('هل هذا صحيح؟ نعم! بالتأكيد.').length, 3);
  assert.deepEqual(splitSentences('   '), []);
});

test('extractive summary keeps original sentences, labelled local', () => {
  const s = summariseText(EN, { maxSentences: 2 });
  assert.equal(s.method, 'extractive-local');
  assert.equal(s.sourceSentenceCount, 5);
  assert.equal(s.sentences.length, 2);
  for (const sentence of s.sentences) assert.ok(EN.includes(sentence.text), sentence.text);
  assert.ok(s.summary.toLowerCase().includes('cats'));
  const ar = summariseText(AR, { maxSentences: 2 });
  assert.equal(ar.lang, 'ar');
  assert.ok(ar.summary.includes('الطاقة الشمسية'));
  assert.equal(summariseText('').summary, '');
});

test('readability metrics ar/en with grade', () => {
  const easy = readability('The cat sat. The dog ran. We had fun.');
  assert.equal(easy.lang, 'en');
  assert.ok(easy.score >= 70, String(easy.score));
  assert.equal(easy.level, 'easy');
  const hard = readability('The institutionalisation of interdisciplinary conceptualisations necessitates comprehensive re-evaluation of organisational operationalisation frameworks and methodological prioritisation mechanisms.');
  assert.ok(hard.score < easy.score);
  assert.ok(hard.gradeEn.length > 0 && hard.gradeAr.length > 0);
  const ar = readability(AR);
  assert.equal(ar.lang, 'ar');
  assert.ok(ar.words > 10 && ar.avgSentenceLength > 0 && ar.score >= 0 && ar.score <= 100);
  assert.equal(readability('').words, 0);
});

test('keywords are weighted word-cloud data, stopwords removed', () => {
  const kw = extractKeywords(EN, 5);
  assert.equal(kw[0].word, 'cats');
  assert.ok(kw[0].count >= 3);
  assert.ok(kw[0].size > kw[kw.length - 1].size || kw.length === 1);
  assert.ok(!kw.some((k) => k.word === 'the'));
  const ar = extractKeywords(AR, 5);
  assert.ok(ar.some((k) => k.word.includes('طاقة') || k.word.includes('شمسية')));
});

test('grammar/style suggestions reuse local patterns ar/en and apply', () => {
  const text = 'the the report is ready . Sales grew,fast!!';
  const issues = grammarStyleSuggestions(text);
  const kinds = new Set(issues.map((i) => i.kind));
  assert.ok(kinds.has('repeated-word'), [...kinds].join(','));
  assert.ok(kinds.has('space-before-punctuation'));
  assert.ok(kinds.has('missing-space-after-punctuation'));
  assert.ok(kinds.has('capitalisation'));
  assert.ok(kinds.has('repeated-punctuation'));
  const repeated = issues.find((i) => i.kind === 'repeated-word')!;
  assert.equal(applyStyleSuggestion(text, repeated).includes('the report'), true);
  const ar = grammarStyleSuggestions('هذا  النص  فيه مسافات .');
  assert.ok(ar.some((i) => i.kind === 'double-space'));
  assert.ok(ar.some((i) => i.kind === 'space-before-punctuation'));
  const long = grammarStyleSuggestions(`${'word '.repeat(40).trim()}.`);
  assert.ok(long.some((i) => i.kind === 'long-sentence' && i.replacement === null));
  assert.deepEqual(grammarStyleSuggestions('Clean sentence here.'), []);
});

test('diffWords marks additions and removals', () => {
  const parts = diffWords('the quick fox', 'the slow fox jumps');
  assert.ok(parts.some((p) => p.type === 'remove' && p.text.includes('quick')));
  assert.ok(parts.some((p) => p.type === 'add' && p.text.includes('slow')));
  assert.ok(parts.some((p) => p.type === 'same' && p.text.includes('fox')));
});

test('analyzeRange: stats, trend, anomalies, top values', () => {
  const stats = analyzeRange([[10, 'a'], [20, 'b'], [30, 'a'], [40, null], [1000, 'a']]);
  assert.equal(stats.numericCount, 5);
  assert.equal(stats.textCount, 4);
  assert.equal(stats.sum, 1100);
  assert.equal(stats.average, 220);
  assert.equal(stats.min?.value, 10);
  assert.equal(stats.max?.value, 1000);
  assert.equal(stats.median, 30);
  assert.equal(stats.topValues[0].value, 1000);
  assert.equal(stats.topText[0].value, 'a');
  const up = analyzeRange([[1], [2], [3], [4], [5], [6]]);
  assert.equal(up.trend.direction, 'up');
  assert.ok((up.trend.changePercent ?? 0) > 0);
  const down = analyzeRange([[60], [50], [40], [30], [20], [10]]);
  assert.equal(down.trend.direction, 'down');
  const many = analyzeRange(Array.from({ length: 20 }, (_, i) => [i === 19 ? 500 : 10 + (i % 3)]));
  assert.ok(many.anomalies.some((a) => a.value === 500), JSON.stringify(many.anomalies));
  const empty = analyzeRange([[null, ''], [undefined, null]]);
  assert.equal(empty.count, 0);
  assert.equal(empty.average, null);
  assert.equal(empty.trend.direction, 'none');
});

test('askData parses ar/en intents', () => {
  const data = [[10], [20], [30]];
  assert.equal(askData('What is the total?', data).value, 60);
  assert.equal(askData('ما المجموع؟', data).value, 60);
  assert.equal(askData('average please', data).value, 20);
  assert.equal(askData('ما المتوسط؟', data).intent, 'average');
  assert.equal(askData('highest value?', data).value, 30);
  assert.equal(askData('أكبر قيمة؟', data).value, 30);
  assert.equal(askData('أصغر قيمة؟', data).value, 10);
  assert.equal(askData('how many cells?', data).value, 3);
  assert.equal(askData('كم عدد الخلايا؟', data).intent, 'count');
  assert.equal(askData('what is the trend?', [[1], [2], [9], [10]]).intent, 'trend');
  assert.equal(askData('ما الاتجاه؟', [[1], [2], [9], [10]]).intent, 'trend');
  assert.equal(askData('any anomalies?', data).intent, 'anomalies');
  assert.equal(askData('هل توجد قيم شاذة؟', data).intent, 'anomalies');
  const unknown = askData('tell me a story', data);
  assert.equal(unknown.intent, 'unknown');
  assert.ok(unknown.answerAr.includes('المجموع'));
});

test('suggestFormula patterns ar/en', () => {
  assert.equal(suggestFormula('sum of the column', 'B2:B9').formula, '=SUM(B2:B9)');
  assert.equal(suggestFormula('مجموع العمود', 'B2:B9').formula, '=SUM(B2:B9)');
  assert.equal(suggestFormula('average of A1:A5').formula, '=AVERAGE(A1:A5)');
  assert.equal(suggestFormula('متوسط القيم', 'C1:C4').formula, '=AVERAGE(C1:C4)');
  assert.equal(suggestFormula('count if greater than 100', 'A1:A9').formula, '=COUNTIF(A1:A9,">100")');
  assert.equal(suggestFormula('عدد القيم الأكبر من 50', 'A1:A9').formula, '=COUNTIF(A1:A9,">50")');
  assert.equal(suggestFormula('count cells equal to "paid"', 'A1:A9').formula, '=COUNTIF(A1:A9,"paid")');
  assert.match(suggestFormula('look up "apple" in A1:B10').formula, /^=VLOOKUP\("apple",A1:B10,2,FALSE\)$/);
  assert.match(suggestFormula('بحث عن قيمة في الجدول', 'A1:B10').formula, /^=VLOOKUP\(/);
  assert.equal(suggestFormula('if A1 greater than 10 show "Pass"').formula, '=IF(A1>10,"Pass","")');
  assert.equal(suggestFormula('إذا كانت A1 أكبر من 10', 'A1:A9').matched, 'if');
  assert.equal(suggestFormula('largest value', 'D1:D3').formula, '=MAX(D1:D3)');
  assert.equal(suggestFormula('something else entirely', 'D1:D3').matched, 'unknown');
});

test('suggestSlideLayout from content', () => {
  assert.equal(suggestSlideLayout({}).layoutId, 'blank');
  assert.equal(suggestSlideLayout({ title: 'Roadmap' }).layoutId, 'title');
  assert.equal(suggestSlideLayout({ title: 'Part two', isSectionStart: true }).layoutId, 'section-header');
  assert.equal(suggestSlideLayout({ title: 'Results', bullets: ['one', 'two'] }).layoutId, 'title-content');
  assert.equal(suggestSlideLayout({ title: 'Team', bullets: ['a'], hasImage: true }).layoutId, 'image-text');
  assert.equal(suggestSlideLayout({ title: 'Many', bullets: ['1', '2', '3', '4', '5', '6', '7'] }).layoutId, 'two-column');
  assert.equal(suggestSlideLayout({ bodyText: '“Simplicity is the soul of efficiency.” — Austin Freeman' }).layoutId, 'quote');
  const ar = suggestSlideLayout({ title: 'النتائج', bullets: ['نقطة'] });
  assert.ok(ar.reasonAr.length > 0 && ar.reasonEn.length > 0);
});

test('deck summary, speaker notes and local outline skeleton', () => {
  const deck = summariseDeck([
    { title: 'Intro', text: 'Sales grew this year. Sales growth came from new markets.' },
    { title: 'Plan', bullets: ['Hire two engineers', 'Launch in June'] },
  ]);
  assert.equal(deck.slideCount, 2);
  assert.equal(deck.method, 'extractive-local');
  assert.ok(deck.perSlide[0].keyLine.length > 0);
  assert.ok(deck.keywords.length > 0);
  const notes = suggestSpeakerNotes({ title: 'Intro', text: 'Sales grew this year. Costs stayed flat.' });
  assert.ok(notes.includes('Sales'));
  const outline = outlineFromTitle('خطة التسويق 2027');
  assert.equal(outline.lang, 'ar');
  assert.equal(outline.method, 'local-skeleton');
  assert.equal(outline.labelledLocal, true);
  assert.equal(outline.slides[0].title, 'خطة التسويق 2027');
  assert.ok(outline.slides.length >= 5);
  const en = outlineFromTitle('Marketing plan');
  assert.equal(en.lang, 'en');
  assert.ok(en.slides.some((s) => /summary/i.test(s.title)));
});

test('AI status failure classification distinguishes stale backend, auth, unreachable', async () => {
  const { classifyAiStatusFailure, aiStatusFailureMessage } = await import('./ai-assistant-logic.ts');
  assert.equal(classifyAiStatusFailure(404), 'backend-not-updated');
  assert.equal(classifyAiStatusFailure(405), 'backend-not-updated');
  assert.equal(classifyAiStatusFailure(401), 'auth');
  assert.equal(classifyAiStatusFailure(403), 'auth');
  assert.equal(classifyAiStatusFailure(502), 'unreachable');
  assert.equal(classifyAiStatusFailure(null), 'unreachable');
  assert.ok(aiStatusFailureMessage('backend-not-updated', 'en').includes('Render'));
  assert.ok(aiStatusFailureMessage('no-provider', 'ar').includes('AI_PROVIDER'));
});

/**
 * IMKAN Office AI assistant — deterministic LOCAL engine.
 *
 * Everything in this module is pure, offline and reproducible: extractive
 * summarisation, readability metrics, keyword extraction, grammar/style
 * pattern checks, spreadsheet statistics, local ask-data, formula-pattern
 * suggestions and slide-layout heuristics. It never calls a network and it
 * never invents generated prose — results are labelled "local" in the UI.
 * Generative actions (rewrite/continue/translate/generate) are only
 * available when an admin configures a provider on the backend
 * (AI_PROVIDER / AI_API_KEY / AI_MODEL); see ai-assistant-panel.tsx.
 */

export type AiLang = 'ar' | 'en';

const ARABIC_RE = /[؀-ۿ]/g;
const LATIN_RE = /[A-Za-z]/g;

export function detectAiLang(text: string, fallback: AiLang = 'en'): AiLang {
  const ar = (text.match(ARABIC_RE) ?? []).length;
  const en = (text.match(LATIN_RE) ?? []).length;
  if (ar === 0 && en === 0) return fallback;
  return ar >= en ? 'ar' : 'en';
}

/** Strip Arabic diacritics/tatweel and normalise alef forms for matching. */
export function normalizeArabic(text: string): string {
  return text
    .replace(/[ً-ٰٟـ]/g, '')
    .replace(/[إأآ]/g, 'ا')
    .replace(/ى/g, 'ي');
}

const STOP_EN = new Set(('the a an and or but if then else of at by for with about into through after over between out against during without before under around among is are was were be been being have has had do does did will would shall should can could may might must i you he she it we they this that these those am an as to in on from not no yes so than too very just also more most other some such only own same s t don should now').split(' '));
const STOP_AR = new Set(('في من إلى على أن إن ما لا لم لن هو هي كان كانت يكون تكون هذا هذه ذلك تلك التي الذي مع عن بعد قبل عند لدى بين غير كل أي أيضا أو ثم بل لكن حتى إذا لو كما قد لقد يتم تم كون ذات نفس نحو لدى عليه فيها منه بها له لها بهم الذي التي الذين الا إلا اما أما ان أنا نحن أنت هو هي هم هن كانوا تكونون').split(' ').map(normalizeArabic));

export function tokenizeWords(text: string): string[] {
  return (text.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) ?? []).map((w) => w.trim()).filter(Boolean);
}

function contentWords(text: string): string[] {
  return tokenizeWords(text)
    .map((w) => (ARABIC_RE.test(w) ? normalizeArabic(w) : w.toLowerCase()))
    .filter((w) => w.length > 2 && !STOP_EN.has(w) && !STOP_AR.has(w) && !/^\d+$/.test(w));
}

export function splitSentences(text: string): string[] {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return [];
  const parts = cleaned.match(/[^.!?؟۔…]+[.!?؟۔…]+["'»”)]*|[^.!?؟۔…]+$/g) ?? [cleaned];
  return parts.map((s) => s.trim()).filter((s) => tokenizeWords(s).length > 0);
}

// ---------------------------------------------------------------- summarise
export type SummarySentence = { text: string; score: number; index: number };
export type ExtractiveSummary = {
  summary: string;
  sentences: SummarySentence[];
  lang: AiLang;
  method: 'extractive-local';
  sourceSentenceCount: number;
  sourceWordCount: number;
};

/**
 * Extractive summary: sentences are scored by content-word frequency
 * (normalised), a small position bonus for early sentences and a length
 * penalty for very short/long sentences. Selected sentences keep their
 * original order and wording — nothing is rewritten.
 */
export function summariseText(text: string, options: { maxSentences?: number; lang?: AiLang } = {}): ExtractiveSummary {
  const lang = options.lang ?? detectAiLang(text);
  const sentences = splitSentences(text);
  const words = tokenizeWords(text);
  const max = Math.max(1, Math.min(options.maxSentences ?? 3, sentences.length || 1));
  if (sentences.length === 0) {
    return { summary: '', sentences: [], lang, method: 'extractive-local', sourceSentenceCount: 0, sourceWordCount: 0 };
  }
  const freq = new Map<string, number>();
  for (const w of contentWords(text)) freq.set(w, (freq.get(w) ?? 0) + 1);
  const maxFreq = Math.max(1, ...freq.values());
  const scored: SummarySentence[] = sentences.map((sentence, index) => {
    const cw = contentWords(sentence);
    const base = cw.length ? cw.reduce((sum, w) => sum + (freq.get(w) ?? 0) / maxFreq, 0) / Math.sqrt(cw.length) : 0;
    const positionBonus = index === 0 ? 0.35 : index === 1 ? 0.15 : 0;
    const len = tokenizeWords(sentence).length;
    const lengthPenalty = len < 4 ? 0.4 : len > 45 ? 0.25 : 0;
    return { text: sentence, index, score: Number((base + positionBonus - lengthPenalty).toFixed(4)) };
  });
  const picked = [...scored].sort((a, b) => b.score - a.score || a.index - b.index).slice(0, max)
    .sort((a, b) => a.index - b.index);
  return {
    summary: picked.map((s) => s.text).join(' '),
    sentences: picked,
    lang,
    method: 'extractive-local',
    sourceSentenceCount: sentences.length,
    sourceWordCount: words.length,
  };
}

// --------------------------------------------------------------- readability
export type ReadabilityReport = {
  lang: AiLang;
  words: number;
  sentences: number;
  characters: number;
  avgSentenceLength: number;
  avgWordLength: number;
  longWordPercent: number;
  /** 0 (very hard) … 100 (very easy), deterministic local estimate. */
  score: number;
  level: 'easy' | 'moderate' | 'hard' | 'very-hard';
  gradeEn: string;
  gradeAr: string;
  method: 'local-metrics';
};

function countSyllablesEn(word: string): number {
  const w = word.toLowerCase().replace(/[^a-z]/g, '');
  if (!w) return 0;
  if (w.length <= 3) return 1;
  const groups = w.replace(/e$/, '').match(/[aeiouy]+/g);
  return Math.max(1, groups ? groups.length : 1);
}

export function readability(text: string, lang?: AiLang): ReadabilityReport {
  const detected = lang ?? detectAiLang(text);
  const words = tokenizeWords(text);
  const sentences = Math.max(1, splitSentences(text).length);
  const characters = words.join('').length;
  const avgSentenceLength = words.length ? words.length / sentences : 0;
  const avgWordLength = words.length ? characters / words.length : 0;
  const longWords = words.filter((w) => w.length >= 7).length;
  const longWordPercent = words.length ? (longWords / words.length) * 100 : 0;
  let score: number;
  if (!words.length) score = 0;
  else if (detected === 'en') {
    // Flesch Reading Ease approximation.
    const syllables = words.reduce((sum, w) => sum + countSyllablesEn(w), 0);
    score = 206.835 - 1.015 * avgSentenceLength - 84.6 * (syllables / words.length);
  } else {
    // Arabic local estimate from sentence/word length (no syllable model).
    score = 110 - avgSentenceLength * 1.6 - avgWordLength * 6 - longWordPercent * 0.35;
  }
  score = Math.max(0, Math.min(100, Math.round(score)));
  const level: ReadabilityReport['level'] = score >= 70 ? 'easy' : score >= 50 ? 'moderate' : score >= 30 ? 'hard' : 'very-hard';
  const grades = {
    easy: ['Easy — general audience', 'سهل — جمهور عام'],
    moderate: ['Moderate — secondary school and up', 'متوسط — ثانوي فأعلى'],
    hard: ['Hard — university level', 'صعب — مستوى جامعي'],
    'very-hard': ['Very hard — specialist/academic', 'صعب جدًا — متخصص/أكاديمي'],
  } as const;
  return {
    lang: detected,
    words: words.length,
    sentences: words.length ? sentences : 0,
    characters,
    avgSentenceLength: Number(avgSentenceLength.toFixed(1)),
    avgWordLength: Number(avgWordLength.toFixed(1)),
    longWordPercent: Number(longWordPercent.toFixed(1)),
    score,
    level,
    gradeEn: grades[level][0],
    gradeAr: grades[level][1],
    method: 'local-metrics',
  };
}

// ----------------------------------------------------------------- keywords
export type KeywordEntry = { word: string; count: number; weight: number; /** word-cloud font size px */ size: number };

export function extractKeywords(text: string, limit = 24): KeywordEntry[] {
  const freq = new Map<string, number>();
  for (const w of contentWords(text)) freq.set(w, (freq.get(w) ?? 0) + 1);
  const sorted = [...freq.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, Math.max(1, limit));
  const max = Math.max(1, ...sorted.map(([, c]) => c));
  return sorted.map(([word, count]) => {
    const weight = Number((count / max).toFixed(3));
    return { word, count, weight, size: Math.round(12 + weight * 20) };
  });
}

// ----------------------------------------------------------- grammar / style
export type StyleSuggestion = {
  id: string;
  kind: 'double-space' | 'repeated-word' | 'space-before-punctuation' | 'missing-space-after-punctuation'
    | 'capitalisation' | 'repeated-punctuation' | 'bracket-spacing' | 'long-sentence';
  start: number;
  end: number;
  original: string;
  /** null when the suggestion needs a human rewrite (e.g. long sentence). */
  replacement: string | null;
  messageEn: string;
  messageAr: string;
};

const STYLE_MESSAGES: Record<StyleSuggestion['kind'], [string, string]> = {
  'double-space': ['Double space', 'مسافة مزدوجة'],
  'repeated-word': ['Repeated word', 'كلمة مكررة'],
  'space-before-punctuation': ['Space before punctuation', 'مسافة قبل علامة الترقيم'],
  'missing-space-after-punctuation': ['Missing space after punctuation', 'مسافة مفقودة بعد علامة الترقيم'],
  capitalisation: ['Capitalisation', 'حرف كبير في بداية الجملة'],
  'repeated-punctuation': ['Repeated punctuation', 'علامة ترقيم مكررة'],
  'bracket-spacing': ['Spacing inside brackets', 'مسافة داخل القوسين'],
  'long-sentence': ['Long sentence — consider splitting it', 'جملة طويلة — فكّر في تقسيمها'],
};

/**
 * Local grammar/style pattern checks for plain text (same pattern family as
 * the Writer deep-ops grammar check, applied to a selection/document string).
 */
export function grammarStyleSuggestions(text: string): StyleSuggestion[] {
  const out: StyleSuggestion[] = [];
  const push = (kind: StyleSuggestion['kind'], start: number, end: number, original: string, replacement: string | null) =>
    out.push({ id: `${kind}:${start}`, kind, start, end, original, replacement, messageEn: STYLE_MESSAGES[kind][0], messageAr: STYLE_MESSAGES[kind][1] });
  for (const m of text.matchAll(/ {2,}/g)) {
    if (m.index === 0) continue;
    push('double-space', m.index, m.index + m[0].length, m[0], ' ');
  }
  for (const m of text.matchAll(/(?<![\p{L}])([\p{L}]+)([ ]+)\1(?![\p{L}])/giu)) {
    push('repeated-word', m.index, m.index + m[0].length, m[0], m[1]);
  }
  for (const m of text.matchAll(/ +([.,!?;:،؛؟%])/g)) {
    push('space-before-punctuation', m.index, m.index + m[0].length, m[0], m[1]);
  }
  for (const m of text.matchAll(/([\p{L}])([.,;:!?،؛؟])([\p{L}])/gu)) {
    push('missing-space-after-punctuation', m.index, m.index + m[0].length, m[0], `${m[1]}${m[2]} ${m[3]}`);
  }
  for (const m of text.matchAll(/([.!?؟،؛])\1+/g)) {
    if (m[0] === '...' || m[1] === '.') continue;
    push('repeated-punctuation', m.index, m.index + m[0].length, m[0], m[1]);
  }
  for (const m of text.matchAll(/([(«]) +| +([)»])/g)) {
    push('bracket-spacing', m.index, m.index + m[0].length, m[0], m[1] ?? m[2]);
  }
  for (const m of text.matchAll(/(^|[.!?]\s+)([a-z])/g)) {
    const at = m.index + m[1].length;
    push('capitalisation', at, at + 1, m[2], m[2].toUpperCase());
  }
  for (const m of text.matchAll(/(^|\s)i(?=[\s.,!?;:'’]|$)/g)) {
    const at = m.index + m[1].length;
    push('capitalisation', at, at + 1, 'i', 'I');
  }
  // Long sentences (style only, no automatic replacement).
  let cursor = 0;
  for (const sentence of splitSentences(text)) {
    const at = text.indexOf(sentence, cursor);
    const start = at >= 0 ? at : cursor;
    if (tokenizeWords(sentence).length > 35) {
      push('long-sentence', start, start + sentence.length, sentence, null);
    }
    cursor = start + sentence.length;
  }
  out.sort((a, b) => a.start - b.start || (b.end - b.start) - (a.end - a.start));
  // Overlapping suggestions of different kinds are kept: the panel applies
  // one accepted fix at a time and then recomputes, so offsets stay valid.
  const seen = new Set<string>();
  const deduped = out.filter((s) => {
    const key = `${s.kind}:${s.start}:${s.end}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return deduped.slice(0, 200);
}

/** Apply one accepted style suggestion to plain text. */
export function applyStyleSuggestion(text: string, suggestion: StyleSuggestion): string {
  if (suggestion.replacement === null) return text;
  return text.slice(0, suggestion.start) + suggestion.replacement + text.slice(suggestion.end);
}

// -------------------------------------------------------------------- diff
export type DiffPart = { type: 'same' | 'add' | 'remove'; text: string };

/** Small deterministic word-level diff for suggestion previews. */
export function diffWords(before: string, after: string): DiffPart[] {
  const a = before.split(/(\s+)/).filter((x) => x !== '');
  const b = after.split(/(\s+)/).filter((x) => x !== '');
  const dp: number[][] = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const parts: DiffPart[] = [];
  const emit = (type: DiffPart['type'], text: string) => {
    const last = parts[parts.length - 1];
    if (last && last.type === type) last.text += text;
    else parts.push({ type, text });
  };
  let i = 0; let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { emit('same', a[i]); i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) { emit('remove', a[i]); i++; }
    else { emit('add', b[j]); j++; }
  }
  while (i < a.length) emit('remove', a[i++]);
  while (j < b.length) emit('add', b[j++]);
  return parts;
}

// --------------------------------------------------------------- sheet stats
export type RangeCellRef = { row: number; col: number; value: number };
export type RangeStats = {
  rows: number;
  cols: number;
  count: number;
  numericCount: number;
  textCount: number;
  emptyCount: number;
  sum: number;
  average: number | null;
  min: RangeCellRef | null;
  max: RangeCellRef | null;
  median: number | null;
  stdev: number | null;
  trend: { direction: 'up' | 'down' | 'flat' | 'none'; slope: number; firstHalfAverage: number | null; secondHalfAverage: number | null; changePercent: number | null };
  anomalies: Array<RangeCellRef & { zScore: number }>;
  topValues: RangeCellRef[];
  topText: Array<{ value: string; count: number }>;
};

function toNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const cleaned = value.trim().replace(/,/g, '').replace(/%$/, '');
    if (cleaned !== '' && /^[-+]?(\d+\.?\d*|\.\d+)$/.test(cleaned)) {
      const n = Number(cleaned);
      return Number.isFinite(n) ? n : null;
    }
  }
  return null;
}

const round2 = (n: number) => Number(n.toFixed(2));

/** Statistics over a 2D range of raw cell values (row-major). */
export function analyzeRange(values: unknown[][]): RangeStats {
  const rows = values.length;
  const cols = values.reduce((m, r) => Math.max(m, r.length), 0);
  const numeric: RangeCellRef[] = [];
  const textFreq = new Map<string, number>();
  let textCount = 0;
  let emptyCount = 0;
  values.forEach((row, r) => {
    for (let c = 0; c < cols; c++) {
      const value = row[c];
      if (value === null || value === undefined || (typeof value === 'string' && value.trim() === '')) { emptyCount++; continue; }
      const n = toNumber(value);
      if (n !== null) numeric.push({ row: r, col: c, value: n });
      else {
        textCount++;
        const key = String(value).trim();
        textFreq.set(key, (textFreq.get(key) ?? 0) + 1);
      }
    }
  });
  const nums = numeric.map((x) => x.value);
  const sum = nums.reduce((a, b) => a + b, 0);
  const average = nums.length ? sum / nums.length : null;
  const sorted = [...nums].sort((a, b) => a - b);
  const median = nums.length
    ? (nums.length % 2 ? sorted[(nums.length - 1) / 2] : (sorted[nums.length / 2 - 1] + sorted[nums.length / 2]) / 2)
    : null;
  const stdev = nums.length > 1 && average !== null
    ? Math.sqrt(nums.reduce((a, b) => a + (b - average) ** 2, 0) / nums.length)
    : nums.length === 1 ? 0 : null;
  // Trend: least-squares slope over the row-major numeric sequence.
  let slope = 0;
  if (nums.length > 1) {
    const meanX = (nums.length - 1) / 2;
    const meanY = average ?? 0;
    let num = 0; let den = 0;
    nums.forEach((y, x) => { num += (x - meanX) * (y - meanY); den += (x - meanX) ** 2; });
    slope = den ? num / den : 0;
  }
  const half = Math.floor(nums.length / 2);
  const firstHalf = half ? nums.slice(0, half) : [];
  const secondHalf = half ? nums.slice(nums.length - half) : [];
  const avgOf = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  const firstHalfAverage = avgOf(firstHalf);
  const secondHalfAverage = avgOf(secondHalf);
  const changePercent = firstHalfAverage && secondHalfAverage !== null
    ? ((secondHalfAverage - firstHalfAverage) / Math.abs(firstHalfAverage)) * 100
    : null;
  const direction: RangeStats['trend']['direction'] = nums.length < 2 ? 'none'
    : Math.abs(slope) < 1e-9 || (changePercent !== null && Math.abs(changePercent) < 1) ? 'flat'
      : slope > 0 ? 'up' : 'down';
  const anomalies = stdev && stdev > 0 && average !== null
    ? numeric
      .map((cell) => ({ ...cell, zScore: round2((cell.value - average) / stdev) }))
      .filter((cell) => Math.abs(cell.zScore) >= 2)
      .sort((a, b) => Math.abs(b.zScore) - Math.abs(a.zScore))
    : [];
  return {
    rows,
    cols,
    count: numeric.length + textCount,
    numericCount: numeric.length,
    textCount,
    emptyCount,
    sum: round2(sum),
    average: average === null ? null : round2(average),
    min: numeric.length ? numeric.reduce((a, b) => (b.value < a.value ? b : a)) : null,
    max: numeric.length ? numeric.reduce((a, b) => (b.value > a.value ? b : a)) : null,
    median: median === null ? null : round2(median),
    stdev: stdev === null ? null : round2(stdev),
    trend: {
      direction,
      slope: round2(slope),
      firstHalfAverage: firstHalfAverage === null ? null : round2(firstHalfAverage),
      secondHalfAverage: secondHalfAverage === null ? null : round2(secondHalfAverage),
      changePercent: changePercent === null ? null : round2(changePercent),
    },
    anomalies,
    topValues: [...numeric].sort((a, b) => b.value - a.value).slice(0, 5),
    topText: [...textFreq.entries()].map(([value, count]) => ({ value, count }))
      .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value)).slice(0, 5),
  };
}

// ---------------------------------------------------------------- ask data
export type AskDataIntent = 'total' | 'average' | 'max' | 'min' | 'count' | 'median' | 'trend' | 'anomalies' | 'top' | 'unknown';
export type AskDataAnswer = {
  intent: AskDataIntent;
  value: number | null;
  answerEn: string;
  answerAr: string;
  stats: RangeStats;
  method: 'local-ask-data';
};

const INTENT_PATTERNS: Array<[AskDataIntent, RegExp]> = [
  ['anomalies', /anomal|outlier|شاذ|شواذ|قيم شاذة|غير طبيعي/i],
  ['trend', /trend|going up|going down|increase|decrease|اتجاه|تزايد|تناقص|يزيد|ينقص|نمو/i],
  ['average', /average|mean|متوسط/i],
  ['median', /median|وسيط/i],
  ['total', /total|sum|مجموع|إجمالي|اجمالي|جمع/i],
  ['max', /max|maximum|highest|largest|biggest|أكبر|اكبر|أعلى|اعلى|الأقصى/i],
  ['min', /min|minimum|lowest|smallest|أصغر|اصغر|أدنى|ادنى|الأقل/i],
  ['top', /top|أعلى قيم|أكبر قيم/i],
  ['count', /count|how many|عدد|كم/i],
];

export function parseAskIntent(question: string): AskDataIntent {
  const q = normalizeArabic(question);
  for (const [intent, re] of INTENT_PATTERNS) {
    if (re.test(question) || re.test(q)) return intent;
  }
  return 'unknown';
}

/** Local natural-language Q&A over a range — intent parsing, no model. */
export function askData(question: string, values: unknown[][]): AskDataAnswer {
  const stats = analyzeRange(values);
  const intent = parseAskIntent(question);
  const fmt = (n: number | null) => (n === null ? '—' : String(round2(n)));
  let value: number | null = null;
  let answerEn = '';
  let answerAr = '';
  switch (intent) {
    case 'total':
      value = stats.sum;
      answerEn = `Total of ${stats.numericCount} numeric cells: ${fmt(value)}.`;
      answerAr = `مجموع ${stats.numericCount} خلية رقمية: ${fmt(value)}.`;
      break;
    case 'average':
      value = stats.average;
      answerEn = `Average of ${stats.numericCount} numeric cells: ${fmt(value)}.`;
      answerAr = `متوسط ${stats.numericCount} خلية رقمية: ${fmt(value)}.`;
      break;
    case 'median':
      value = stats.median;
      answerEn = `Median: ${fmt(value)}.`;
      answerAr = `الوسيط: ${fmt(value)}.`;
      break;
    case 'max':
      value = stats.max?.value ?? null;
      answerEn = `Maximum value: ${fmt(value)}.`;
      answerAr = `أكبر قيمة: ${fmt(value)}.`;
      break;
    case 'min':
      value = stats.min?.value ?? null;
      answerEn = `Minimum value: ${fmt(value)}.`;
      answerAr = `أصغر قيمة: ${fmt(value)}.`;
      break;
    case 'count':
      value = stats.count;
      answerEn = `${stats.count} non-empty cells (${stats.numericCount} numeric, ${stats.textCount} text).`;
      answerAr = `${stats.count} خلية غير فارغة (${stats.numericCount} رقمية، ${stats.textCount} نصية).`;
      break;
    case 'trend': {
      const dirEn = { up: 'trending up', down: 'trending down', flat: 'roughly flat', none: 'not enough numeric data' }[stats.trend.direction];
      const dirAr = { up: 'في اتجاه صاعد', down: 'في اتجاه هابط', flat: 'مستقرة تقريبًا', none: 'لا توجد بيانات رقمية كافية' }[stats.trend.direction];
      value = stats.trend.changePercent;
      answerEn = `Values are ${dirEn} (first-half avg ${fmt(stats.trend.firstHalfAverage)}, second-half avg ${fmt(stats.trend.secondHalfAverage)}${stats.trend.changePercent !== null ? `, ${fmt(stats.trend.changePercent)}% change` : ''}).`;
      answerAr = `القيم ${dirAr} (متوسط النصف الأول ${fmt(stats.trend.firstHalfAverage)}، متوسط النصف الثاني ${fmt(stats.trend.secondHalfAverage)}${stats.trend.changePercent !== null ? `، تغيّر ${fmt(stats.trend.changePercent)}٪` : ''}).`;
      break;
    }
    case 'anomalies':
      value = stats.anomalies.length;
      answerEn = stats.anomalies.length
        ? `${stats.anomalies.length} anomalous value(s) (|z| ≥ 2): ${stats.anomalies.map((a) => `${a.value} (z=${a.zScore})`).join(', ')}.`
        : 'No anomalous values found (|z| ≥ 2).';
      answerAr = stats.anomalies.length
        ? `${stats.anomalies.length} قيمة شاذة (|z| ≥ 2): ${stats.anomalies.map((a) => `${a.value} (z=${a.zScore})`).join('، ')}.`
        : 'لا توجد قيم شاذة (|z| ≥ 2).';
      break;
    case 'top':
      value = stats.topValues[0]?.value ?? null;
      answerEn = `Top values: ${stats.topValues.map((v) => v.value).join(', ') || '—'}.`;
      answerAr = `أعلى القيم: ${stats.topValues.map((v) => v.value).join('، ') || '—'}.`;
      break;
    default:
      answerEn = 'Local ask-data understands: total, average, median, max, min, count, trend, anomalies, top values. Try “What is the total?”';
      answerAr = 'يفهم السؤال المحلي: المجموع، المتوسط، الوسيط، الأكبر، الأصغر، العدد، الاتجاه، القيم الشاذة، أعلى القيم. جرّب «ما المجموع؟»';
  }
  return { intent, value, answerEn, answerAr, stats, method: 'local-ask-data' };
}

// ---------------------------------------------------------- formula suggest
export type FormulaSuggestion = {
  formula: string;
  matched: 'sum' | 'average' | 'count' | 'countif' | 'max' | 'min' | 'vlookup' | 'if' | 'sumif' | 'unknown';
  explanationEn: string;
  explanationAr: string;
  method: 'local-pattern';
};

function extractRange(description: string, fallback: string): string {
  const m = description.match(/\$?[A-Za-z]{1,3}\$?\d+\s*:\s*\$?[A-Za-z]{1,3}\$?\d+/);
  return m ? m[0].replace(/\s+/g, '').toUpperCase() : fallback;
}
function extractNumber(description: string): string | null {
  const m = description.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).match(/-?\d+(?:\.\d+)?/);
  return m ? m[0] : null;
}
function extractQuoted(description: string): string | null {
  const m = description.match(/["«“]([^"»”]+)["»”]/) ?? description.match(/'([^']+)'/);
  return m ? m[1].trim() : null;
}

/**
 * Formula suggestion from a plain-language description (ar/en) using local
 * patterns: sum / average / count / countif / sumif / max / min / vlookup / if.
 */
export function suggestFormula(description: string, range = 'A1:A10'): FormulaSuggestion {
  const text = description.trim();
  const norm = normalizeArabic(text);
  const rng = extractRange(text, range);
  const num = extractNumber(text.replace(/\$?[A-Za-z]{1,3}\$?\d+(\s*:\s*\$?[A-Za-z]{1,3}\$?\d+)?/g, ' '));
  const quoted = extractQuoted(text);
  const has = (re: RegExp) => re.test(text) || re.test(norm);
  const greater = has(/greater|more than|above|over|أكبر من|اكبر من|أعلى من|يزيد عن/i);
  const less = has(/less|fewer|below|under|أصغر من|اصغر من|أقل من|اقل من/i);
  const criteria = quoted ? `"${quoted.replace(/"/g, '""')}"`
    : num !== null && (greater || less) ? `">${num}"`.replace('>', greater ? '>' : '<')
      : num !== null ? `"${num}"` : null;

  if (has(/vlookup|look\s*up|lookup|بحث عن|ابحث|استرجع|جلب قيمة/i)) {
    const lookupValue = quoted ? `"${quoted.replace(/"/g, '""')}"` : 'A1';
    return {
      formula: `=VLOOKUP(${lookupValue},${rng.includes(':') ? rng : 'A1:B10'},2,FALSE)`,
      matched: 'vlookup',
      explanationEn: 'Looks up a value in the first column and returns the matching value from column 2.',
      explanationAr: 'يبحث عن قيمة في العمود الأول ويعيد القيمة المقابلة من العمود الثاني.',
      method: 'local-pattern',
    };
  }
  if (has(/sumif|مجموع.*(إذا|اذا|شرط|حيث)|اجمع.*شرط/i) && criteria) {
    return {
      formula: `=SUMIF(${rng},${criteria})`,
      matched: 'sumif',
      explanationEn: `Sums only the cells in ${rng} matching the criterion.`,
      explanationAr: `يجمع فقط الخلايا في ${rng} المطابقة للشرط.`,
      method: 'local-pattern',
    };
  }
  if (has(/countif|count.*(greater|less|above|below|equal|matching)|عدد.*(أكبر|اكبر|أصغر|اصغر|أقل|يساوي|شرط)|احسب عدد/i) && criteria) {
    return {
      formula: `=COUNTIF(${rng},${criteria})`,
      matched: 'countif',
      explanationEn: `Counts the cells in ${rng} matching the criterion.`,
      explanationAr: `يعدّ الخلايا في ${rng} المطابقة للشرط.`,
      method: 'local-pattern',
    };
  }
  if (has(/\bif\b|إذا|اذا|في حال/i) && num !== null) {
    const cell = (text.match(/\$?[A-Za-z]{1,3}\$?\d+/)?.[0] ?? 'A1').toUpperCase();
    const yes = quoted ?? 'Yes';
    return {
      formula: `=IF(${cell}${less ? '<' : '>'}${num},"${yes.replace(/"/g, '""')}","${yes === 'Yes' ? 'No' : ''}")`,
      matched: 'if',
      explanationEn: `Returns a label when ${cell} is ${less ? 'less' : 'greater'} than ${num}.`,
      explanationAr: `يعيد نصًا عندما تكون ${cell} ${less ? 'أصغر' : 'أكبر'} من ${num}.`,
      method: 'local-pattern',
    };
  }
  if (has(/average|mean|متوسط/i)) {
    return { formula: `=AVERAGE(${rng})`, matched: 'average', explanationEn: `Average of ${rng}.`, explanationAr: `متوسط ${rng}.`, method: 'local-pattern' };
  }
  if (has(/maximum|highest|largest|\bmax\b|أكبر قيمة|اكبر قيمة|الأقصى/i)) {
    return { formula: `=MAX(${rng})`, matched: 'max', explanationEn: `Largest value in ${rng}.`, explanationAr: `أكبر قيمة في ${rng}.`, method: 'local-pattern' };
  }
  if (has(/minimum|lowest|smallest|\bmin\b|أصغر قيمة|اصغر قيمة|الأدنى/i)) {
    return { formula: `=MIN(${rng})`, matched: 'min', explanationEn: `Smallest value in ${rng}.`, explanationAr: `أصغر قيمة في ${rng}.`, method: 'local-pattern' };
  }
  if (has(/count|how many|عدد|كم/i)) {
    return { formula: `=COUNT(${rng})`, matched: 'count', explanationEn: `Counts numeric cells in ${rng}.`, explanationAr: `يعدّ الخلايا الرقمية في ${rng}.`, method: 'local-pattern' };
  }
  if (has(/sum|total|add up|مجموع|إجمالي|اجمالي|اجمع/i)) {
    return { formula: `=SUM(${rng})`, matched: 'sum', explanationEn: `Sum of ${rng}.`, explanationAr: `مجموع ${rng}.`, method: 'local-pattern' };
  }
  return {
    formula: `=SUM(${rng})`,
    matched: 'unknown',
    explanationEn: 'No local pattern matched — showing a SUM over the selection as a starting point. Try describing: sum, average, count if greater than 100, lookup…',
    explanationAr: 'لم يطابق أي نمط محلي — يُعرض SUM على التحديد كنقطة بداية. صف مثلًا: مجموع، متوسط، عدد الأكبر من 100، بحث…',
    method: 'local-pattern',
  };
}

// -------------------------------------------------------------------- show
export type SlideLayoutId = 'blank' | 'title' | 'title-content' | 'two-column' | 'image-text' | 'section-header' | 'quote';
export type SlideContentInput = {
  title?: string;
  bullets?: string[];
  bodyText?: string;
  hasImage?: boolean;
  imageCount?: number;
  hasChartOrTable?: boolean;
  isSectionStart?: boolean;
};
export type LayoutSuggestion = { layoutId: SlideLayoutId; reasonEn: string; reasonAr: string; confidence: number; method: 'local-heuristic' };

export function suggestSlideLayout(input: SlideContentInput): LayoutSuggestion {
  const title = (input.title ?? '').trim();
  const bullets = (input.bullets ?? []).filter((b) => b.trim());
  const body = (input.bodyText ?? '').trim();
  const bodyWords = tokenizeWords(body).length;
  const hasImage = Boolean(input.hasImage || (input.imageCount ?? 0) > 0);
  const make = (layoutId: SlideLayoutId, reasonEn: string, reasonAr: string, confidence: number): LayoutSuggestion =>
    ({ layoutId, reasonEn, reasonAr, confidence, method: 'local-heuristic' });
  if (!title && !bullets.length && !body && !hasImage) {
    return make('blank', 'The slide has no title, text or image yet.', 'لا تحتوي الشريحة بعد على عنوان أو نص أو صورة.', 0.9);
  }
  if (/^[“"«].*[”"»]\s*(—|-|–)?\s*.{0,40}$/.test(body) && bullets.length === 0 && bodyWords <= 40) {
    return make('quote', 'The body is a short quotation.', 'النص اقتباس قصير.', 0.85);
  }
  if (input.isSectionStart && title && bullets.length === 0 && bodyWords <= 12 && !hasImage) {
    return make('section-header', 'A lone title at a section start works as a section header.', 'عنوان وحيد في بداية قسم يناسب تخطيط عنوان القسم.', 0.85);
  }
  if (title && bullets.length === 0 && bodyWords === 0 && !hasImage) {
    return make('title', 'Only a title — use the title layout.', 'عنوان فقط — استخدم تخطيط العنوان.', 0.9);
  }
  if (hasImage && (bullets.length > 0 || bodyWords > 0)) {
    return make('image-text', 'The slide mixes an image with text.', 'تجمع الشريحة بين صورة ونص.', 0.85);
  }
  if (bullets.length >= 7 || (bullets.length >= 5 && bodyWords > 60)) {
    return make('two-column', 'Many bullets read better split across two columns.', 'النقاط الكثيرة تُقرأ أفضل موزعة على عمودين.', 0.75);
  }
  if (input.hasChartOrTable) {
    return make('title-content', 'A chart/table fits the standard title + content layout.', 'المخطط/الجدول يناسب تخطيط العنوان + المحتوى القياسي.', 0.7);
  }
  return make('title-content', 'Title with a moderate amount of content.', 'عنوان مع محتوى متوسط الحجم.', 0.7);
}

export type DeckSlideInput = { title?: string; text?: string; bullets?: string[]; notes?: string };
export type DeckSummary = {
  summary: string;
  slideCount: number;
  perSlide: Array<{ index: number; title: string; keyLine: string }>;
  keywords: KeywordEntry[];
  method: 'extractive-local';
};

export function summariseDeck(slides: DeckSlideInput[], lang?: AiLang): DeckSummary {
  const perSlide = slides.map((slide, index) => {
    const text = [slide.text ?? '', ...(slide.bullets ?? [])].join('. ');
    const key = summariseText(text, { maxSentences: 1, lang }).summary;
    return { index, title: (slide.title ?? '').trim(), keyLine: key };
  });
  const allText = slides.map((s) => [s.title ?? '', s.text ?? '', ...(s.bullets ?? [])].join('. ')).join(' ');
  return {
    summary: summariseText(allText, { maxSentences: 4, lang }).summary,
    slideCount: slides.length,
    perSlide,
    keywords: extractKeywords(allText, 12),
    method: 'extractive-local',
  };
}

/** Extractive speaker-notes draft for one slide (its own sentences). */
export function suggestSpeakerNotes(slide: DeckSlideInput, lang?: AiLang): string {
  const text = [slide.text ?? '', ...(slide.bullets ?? [])].join('. ');
  const summary = summariseText(text, { maxSentences: 3, lang }).summary;
  return summary;
}

export type OutlineSlide = { title: string; bullets: string[] };
export type LocalOutline = { title: string; slides: OutlineSlide[]; lang: AiLang; method: 'local-skeleton'; labelledLocal: true };

/**
 * Local outline skeleton from a title. This is a fixed structure template
 * with placeholders — NOT generated content — and is labelled as such.
 */
export function outlineFromTitle(title: string, lang?: AiLang): LocalOutline {
  const clean = title.trim() || (lang === 'ar' ? 'عرض تقديمي' : 'Presentation');
  const detected = lang ?? detectAiLang(clean);
  const slides: OutlineSlide[] = detected === 'ar'
    ? [
      { title: clean, bullets: ['الهدف من هذا العرض', 'لمن هذا العرض؟'] },
      { title: 'السياق والمشكلة', bullets: ['الوضع الحالي', 'لماذا يهم الآن؟', 'أمثلة/أرقام داعمة'] },
      { title: 'النقاط الرئيسية', bullets: ['النقطة الأولى', 'النقطة الثانية', 'النقطة الثالثة'] },
      { title: 'الحل / المقترح', bullets: ['ماذا نقترح؟', 'كيف يعمل؟', 'الفوائد المتوقعة'] },
      { title: 'الخطة والخطوات التالية', bullets: ['الخطوة التالية مباشرة', 'المسؤوليات والمواعيد', 'كيف نقيس النجاح؟'] },
      { title: 'الخلاصة والأسئلة', bullets: ['أهم ثلاث رسائل', 'أسئلة ومناقشة'] },
    ]
    : [
      { title: clean, bullets: ['Goal of this presentation', 'Who is it for?'] },
      { title: 'Context & problem', bullets: ['Current situation', 'Why it matters now', 'Supporting examples/numbers'] },
      { title: 'Key points', bullets: ['First key point', 'Second key point', 'Third key point'] },
      { title: 'Proposal / solution', bullets: ['What we propose', 'How it works', 'Expected benefits'] },
      { title: 'Plan & next steps', bullets: ['Immediate next step', 'Owners and dates', 'How we measure success'] },
      { title: 'Summary & questions', bullets: ['Three takeaways', 'Questions & discussion'] },
    ];
  return { title: clean, slides, lang: detected, method: 'local-skeleton', labelledLocal: true };
}

/**
 * Why the AI status check failed, so the panel can say the true thing:
 * a 404/405/501 means the deployed backend predates the Office AI routes
 * (frontend deployed, backend not yet), 401/403 is session/permission,
 * anything else (5xx, network) is an unreachable backend. A successful
 * status with no provider is separate: 'no-provider'.
 */
export type AiStatusFailure = 'backend-not-updated' | 'auth' | 'unreachable' | 'no-provider';

export function classifyAiStatusFailure(httpStatus: number | null | undefined): AiStatusFailure {
  if (httpStatus === 404 || httpStatus === 405 || httpStatus === 501) return 'backend-not-updated';
  if (httpStatus === 401 || httpStatus === 403) return 'auth';
  return 'unreachable';
}

export function aiStatusFailureMessage(kind: AiStatusFailure, lang: AiLang): string {
  const messages: Record<AiStatusFailure, { en: string; ar: string }> = {
    'backend-not-updated': {
      en: 'The backend has not been updated yet, so AI actions are unavailable. An admin must deploy the latest backend (Render) and set AI_PROVIDER, AI_API_KEY and AI_MODEL. Local tools still work.',
      ar: 'الخادم لم يُحدَّث بعد، لذا إجراءات الذكاء الاصطناعي غير متاحة. يجب على المسؤول نشر أحدث خادم (Render) وضبط AI_PROVIDER وAI_API_KEY وAI_MODEL. الأدوات المحلية تعمل.',
    },
    auth: {
      en: 'Your session could not be verified for AI actions. Sign in again to retry. Local tools still work.',
      ar: 'تعذر التحقق من جلستك لإجراءات الذكاء الاصطناعي. سجّل الدخول مجددًا للمحاولة. الأدوات المحلية تعمل.',
    },
    unreachable: {
      en: 'The AI service could not be reached. Local tools still work; try again later.',
      ar: 'تعذر الوصول إلى خدمة الذكاء الاصطناعي. الأدوات المحلية تعمل؛ حاول لاحقًا.',
    },
    'no-provider': {
      en: 'No AI provider is configured on the backend. An admin must set AI_PROVIDER, AI_API_KEY and AI_MODEL. Local tools still work.',
      ar: 'لا يوجد مزوّد ذكاء اصطناعي مُهيّأ في الخادم. يجب على المسؤول ضبط AI_PROVIDER وAI_API_KEY وAI_MODEL. الأدوات المحلية تعمل.',
    },
  };
  return messages[kind][lang];
}

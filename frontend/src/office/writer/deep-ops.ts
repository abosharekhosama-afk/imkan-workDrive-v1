// Writer deepening: spellcheck, grammar-lite, mail merge, form fields,
// document compare, outline actions and section grouping. Pure logic only —
// UI lives in deep-panels.tsx and the Writer page.
import type { WriterBlock, WriterDocument, WriterFormField, WriterRun, WriterSection } from './model.ts';
import { AR_BASE_WORDS, AR_EXTRA_WORDS, EN_BASE_WORDS, EN_EXTRA_WORDS } from './wordlists.ts';
import { AR_REPO_WORDS, EN_REPO_WORDS } from './wordlists-repo.ts';

const clone = (doc: WriterDocument): WriterDocument => JSON.parse(JSON.stringify(doc)) as WriterDocument;
export const blockPlainText = (block: WriterBlock): string =>
  block.type === 'table' && block.table
    ? block.table.rows.map(row => row.map(cell => cell.runs.map(r => r.text).join('')).join('\t')).join('\n')
    : block.runs.map(r => r.text).join('');
export const documentPlainText = (doc: WriterDocument): string =>
  doc.blocks.filter(b => b.type !== 'page-break').map(blockPlainText).join('\n');

// ---------------------------------------------------------------- spellcheck
export type SpellIssue = { id: string; blockId: string; start: number; end: number; word: string; lang: 'ar' | 'en'; suggestions: string[] };

export function normalizeArabic(word: string): string {
  return word
    .replace(/[ً-ٰٟ]/g, '') // harakat / superscript alef
    .replace(/ـ/g, '') // tatweel
    .replace(/[إأآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي');
}
const isArabicWord = (word: string) => /[؀-ۿ]/.test(word);

const EN_ALL_WORDS = [...EN_BASE_WORDS, ...EN_EXTRA_WORDS, ...EN_REPO_WORDS];
const AR_ALL_WORDS = [...AR_BASE_WORDS, ...AR_EXTRA_WORDS, ...AR_REPO_WORDS];

function expandEnglish(base: string[]): Set<string> {
  const out = new Set<string>();
  for (const w of base) {
    out.add(w);
    if (w.length < 3) continue;
    out.add(`${w}s`); out.add(`${w}es`); out.add(`${w}d`); out.add(`${w}ed`);
    out.add(`${w}ing`); out.add(`${w}er`); out.add(`${w}ers`); out.add(`${w}est`);
    out.add(`${w}ly`); out.add(`${w}ness`); out.add(`${w}ment`); out.add(`${w}ments`);
    out.add(`${w}able`); out.add(`${w}ably`); out.add(`${w}ful`); out.add(`${w}less`);
    out.add(`${w}ally`); out.add(`${w}ity`); out.add(`${w}ities`);
    if (w.endsWith('e')) { out.add(`${w.slice(0, -1)}ing`); out.add(`${w.slice(0, -1)}ed`); out.add(`${w.slice(0, -1)}able`); }
    if (w.endsWith('y')) { out.add(`${w.slice(0, -1)}ies`); out.add(`${w.slice(0, -1)}ied`); out.add(`${w.slice(0, -1)}ily`); out.add(`${w.slice(0, -1)}iness`); }
    if (/[^aeiou][aeiou][^aeiouwxy]$/.test(w)) { const d = w + w[w.length - 1]; out.add(`${d}ed`); out.add(`${d}ing`); out.add(`${d}er`); }
    if (w.length >= 4) for (const prefix of ['un', 're', 'pre', 'dis', 'over', 'under', 'non', 'anti']) out.add(`${prefix}${w}`);
  }
  return out;
}

/**
 * Arabic lookup by morphological stripping instead of generating every
 * clitic combination (the old expansion materialised ~245k forms and made
 * suggestion scans slow). The dictionary is the normalized base set;
 * a word is known when stripping clitic prefixes (و/ف/ب/ل/ك/ال…) and/or
 * pronoun/plural suffixes (ها/هم/نا/ات/ون/ين…) reaches a base word,
 * including the ة→ت stem change (مدرسة → مدرستي).
 */
const AR_PREFIXES = ['وال', 'فال', 'بال', 'كال', 'لال', 'ال', 'لل', 'و', 'ف', 'ب', 'ل', 'ك', 'س'];
const AR_SUFFIXES = ['تهما', 'تهن', 'تهم', 'تها', 'هما', 'تي', 'ته', 'ها', 'هم', 'هن', 'نا', 'كم', 'كن', 'تم', 'تن', 'ات', 'ون', 'ين', 'ان', 'وا', 'ه', 'ي', 'ك', 'ت'];
function arabicBaseSet(base: string[]): Set<string> {
  const out = new Set<string>();
  for (const raw of base) {
    const w = normalizeArabic(raw);
    if (w) out.add(w);
  }
  return out;
}
export function isKnownArabicWord(word: string, base: Set<string>): boolean {
  const normalized = normalizeArabic(word);
  if (!normalized) return true;
  const candidates = new Set<string>([normalized]);
  for (const prefix of AR_PREFIXES) {
    if (normalized.startsWith(prefix) && normalized.length - prefix.length >= 2) {
      candidates.add(normalized.slice(prefix.length));
    }
  }
  // Verb person prefixes (يذهب/تذهب/نذهب/أذهب) over a known stem.
  if (/^[يتنا]/.test(normalized) && normalized.length >= 4) candidates.add(normalized.slice(1));
  for (const candidate of [...candidates]) {
    if (base.has(candidate)) return true;
    for (const suffix of AR_SUFFIXES) {
      if (!candidate.endsWith(suffix) || candidate.length - suffix.length < 2) continue;
      const stem = candidate.slice(0, -suffix.length);
      if (base.has(stem)) return true;
      // ة-final stems: مدرست + ي -> مدرسة (normalized مدرسه)
      if (stem.endsWith('ت') && base.has(`${stem.slice(0, -1)}ه`)) return true;
    }
    if (candidate.endsWith('ت') && base.has(`${candidate.slice(0, -1)}ه`)) return true;
  }
  return false;
}

let enSet: Set<string> | null = null;
let arSet: Set<string> | null = null;
export const englishDictionary = () => (enSet ??= expandEnglish(EN_ALL_WORDS));
export const arabicDictionary = () => (arSet ??= arabicBaseSet(AR_ALL_WORDS));
export const dictionaryCoverage = () => ({
  enBase: new Set(EN_ALL_WORDS).size, enExpanded: englishDictionary().size,
  arBase: arabicDictionary().size, arExpanded: arabicDictionary().size,
  enRepo: EN_REPO_WORDS.length, arRepo: AR_REPO_WORDS.length,
});

export function isKnownWord(word: string, custom: Iterable<string> = []): boolean {
  const clean = word.replace(/^['’]+|['’]+$/g, '');
  if (!clean || /\d/.test(clean)) return true;
  if (/^[A-Z]{2,}$/.test(clean)) return true; // acronym
  for (const c of custom) if (normalizeArabic(c.toLowerCase()) === normalizeArabic(clean.toLowerCase())) return true;
  if (isArabicWord(clean)) return isKnownArabicWord(clean, arabicDictionary());
  const lower = clean.toLowerCase().replace(/'s$/, '').replace(/n't$/, '');
  return englishDictionary().has(lower);
}

function editDistance(a: string, b: string, cap = 2): number {
  if (Math.abs(a.length - b.length) > cap) return cap + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]; let best = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      best = Math.min(best, cur[j]);
    }
    if (best > cap) return cap + 1;
    prev = cur;
  }
  return prev[b.length];
}

export function suggestionsFor(word: string, limit = 5): string[] {
  const ar = isArabicWord(word);
  const dict = ar ? arabicDictionary() : englishDictionary();
  const probe = ar ? normalizeArabic(word) : word.toLowerCase();
  const cap = probe.length <= 4 ? 1 : 2;
  const scored: Array<{ w: string; d: number }> = [];
  for (const candidate of dict) {
    if (Math.abs(candidate.length - probe.length) > cap) continue;
    if (candidate[0] !== probe[0] && editDistance(candidate.slice(0, 2), probe.slice(0, 2), 1) > 1) continue;
    const d = editDistance(probe, candidate, cap);
    if (d <= cap && d > 0) scored.push({ w: candidate, d });
  }
  scored.sort((x, y) => x.d - y.d || Math.abs(x.w.length - probe.length) - Math.abs(y.w.length - probe.length) || x.w.localeCompare(y.w));
  const out: string[] = [];
  for (const s of scored) {
    const surface = !ar && /^[A-Z]/.test(word) ? s.w[0].toUpperCase() + s.w.slice(1) : s.w;
    if (!out.includes(surface)) out.push(surface);
    if (out.length >= limit) break;
  }
  return out;
}

const WORD_RE = /[A-Za-zÀ-ÖØ-öø-ÿ]+(?:['’][A-Za-z]+)?|[؀-ۿ]+/g;
export function tokenizeWords(text: string): Array<{ word: string; start: number; end: number }> {
  const out: Array<{ word: string; start: number; end: number }> = [];
  for (const m of text.matchAll(WORD_RE)) out.push({ word: m[0], start: m.index, end: m.index + m[0].length });
  return out;
}

export function spellCheckDocument(
  doc: WriterDocument,
  opts: { custom?: Iterable<string>; ignoredWords?: Iterable<string>; ignoredOnce?: Iterable<string> } = {},
): SpellIssue[] {
  const custom = [...(doc.customDictionary ?? []), ...(opts.custom ?? [])];
  const ignored = new Set([...(opts.ignoredWords ?? [])].map(w => normalizeArabic(w.toLowerCase())));
  const once = new Set(opts.ignoredOnce ?? []);
  // Frequent document vocabulary is treated as known (names/terms the author
  // uses consistently); disclosed in the UI.
  const freq = new Map<string, number>();
  for (const block of doc.blocks) for (const t of tokenizeWords(blockPlainText(block))) {
    const key = normalizeArabic(t.word.toLowerCase()); freq.set(key, (freq.get(key) ?? 0) + 1);
  }
  const issues: SpellIssue[] = [];
  for (const block of doc.blocks) {
    if (['code', 'equation', 'symbol', 'form-field', 'page-break'].includes(block.type)) continue;
    const text = block.runs.map(r => r.text).join('');
    const mergeSpans = [...text.matchAll(MERGE_FIELD_RE)].map(m => [m.index, m.index + m[0].length] as const);
    for (const t of tokenizeWords(text)) {
      if (mergeSpans.some(([a, b]) => t.start >= a && t.end <= b)) continue;
      const key = normalizeArabic(t.word.toLowerCase());
      const id = `${block.id}:${t.start}:${t.word}`;
      if (ignored.has(key) || once.has(id)) continue;
      if ((freq.get(key) ?? 0) >= 4) continue;
      if (isKnownWord(t.word, custom)) continue;
      issues.push({ id, blockId: block.id, start: t.start, end: t.end, word: t.word, lang: isArabicWord(t.word) ? 'ar' : 'en', suggestions: suggestionsFor(t.word) });
      if (issues.length >= 500) return issues;
    }
  }
  return issues;
}

export function addCustomDictionaryWord(doc: WriterDocument, word: string): WriterDocument {
  const next = clone(doc);
  const clean = word.trim().slice(0, 80);
  next.customDictionary = [...new Set([...(next.customDictionary ?? []), clean].filter(Boolean))].slice(0, 2000);
  return next;
}

// ------------------------------------------------------------- text surgery
/** Replace [start,end) of a block's plain text, keeping the marks of the
 *  first overlapped run for the replacement. */
export function replaceTextRange(doc: WriterDocument, blockId: string, start: number, end: number, replacement: string): WriterDocument {
  const next = clone(doc);
  const block = next.blocks.find(b => b.id === blockId);
  if (!block) return next;
  const runs: WriterRun[] = [];
  let offset = 0; let inserted = false;
  for (const run of block.runs) {
    const runStart = offset; const runEnd = offset + run.text.length; offset = runEnd;
    if (runEnd <= start || runStart >= end) { runs.push(run); continue; }
    const before = run.text.slice(0, Math.max(0, start - runStart));
    const after = run.text.slice(Math.max(0, end - runStart));
    if (before) runs.push({ ...run, text: before });
    if (!inserted) { if (replacement) runs.push({ ...run, text: replacement }); inserted = true; }
    if (after) runs.push({ ...run, text: after });
  }
  if (!inserted && replacement) runs.push({ text: replacement });
  block.runs = runs.length ? runs : [{ text: '' }];
  return next;
}
export function appendTextToBlock(doc: WriterDocument, blockId: string, text: string): WriterDocument {
  const block = doc.blocks.find(b => b.id === blockId);
  if (!block) return clone(doc);
  const len = block.runs.reduce((n, r) => n + r.text.length, 0);
  const needsSpace = len > 0 && !/\s$/.test(block.runs.map(r => r.text).join(''));
  return replaceTextRange(doc, blockId, len, len, (needsSpace ? ' ' : '') + text);
}

// ------------------------------------------------------------------ grammar
export type GrammarIssue = {
  id: string; blockId: string; start: number; end: number;
  kind: 'double-space' | 'repeated-word' | 'space-before-punctuation' | 'missing-space-after-punctuation' | 'capitalisation' | 'repeated-punctuation' | 'bracket-spacing';
  text: string; replacement: string;
};

export function grammarCheckDocument(doc: WriterDocument): GrammarIssue[] {
  const issues: GrammarIssue[] = [];
  const push = (blockId: string, kind: GrammarIssue['kind'], start: number, end: number, text: string, replacement: string) =>
    issues.push({ id: `${blockId}:${kind}:${start}`, blockId, kind, start, end, text, replacement });
  for (const block of doc.blocks) {
    if (['code', 'equation', 'symbol', 'form-field', 'page-break', 'table'].includes(block.type)) continue;
    const text = block.runs.map(r => r.text).join('');
    for (const m of text.matchAll(/ {2,}/g)) {
      if (m.index === 0) continue;
      push(block.id, 'double-space', m.index, m.index + m[0].length, m[0], ' ');
    }
    for (const m of text.matchAll(/(?<![A-Za-zÀ-ÿ؀-ۿ])([A-Za-zÀ-ÿ]+|[؀-ۿ]+)([ ]+)\1(?![A-Za-zÀ-ÿ؀-ۿ])/gi)) {
      // Arabic و/ف clitics repeat legitimately rarely; still flag real repeats.
      push(block.id, 'repeated-word', m.index, m.index + m[0].length, m[0], m[1]);
    }
    for (const m of text.matchAll(/ +([.,!?;:،؛؟%])/g)) {
      push(block.id, 'space-before-punctuation', m.index, m.index + m[0].length, m[0], m[1]);
    }
    for (const m of text.matchAll(/([A-Za-z؀-ۿ])([.,;:!?،؛؟])([A-Za-z؀-ۿ])/g)) {
      push(block.id, 'missing-space-after-punctuation', m.index, m.index + m[0].length, m[0], `${m[1]}${m[2]} ${m[3]}`);
    }
    for (const m of text.matchAll(/([.!?؟،؛])\1+/g)) {
      if (m[0] === '...' || m[1] === '.') continue; // ellipsis is legitimate
      push(block.id, 'repeated-punctuation', m.index, m.index + m[0].length, m[0], m[1]);
    }
    for (const m of text.matchAll(/([(«]) +| +([)»])/g)) {
      push(block.id, 'bracket-spacing', m.index, m.index + m[0].length, m[0], m[1] ?? m[2]);
    }
    // English capitalisation: sentence starts and standalone "i".
    for (const m of text.matchAll(/(^|[.!?]\s+)([a-z])/g)) {
      const at = m.index + m[1].length;
      push(block.id, 'capitalisation', at, at + 1, m[2], m[2].toUpperCase());
    }
    for (const m of text.matchAll(/(^|\s)i(?=[\s.,!?;:'’]|$)/g)) {
      const at = m.index + m[1].length;
      push(block.id, 'capitalisation', at, at + 1, 'i', 'I');
    }
  }
  // Drop overlaps (earliest, then longest wins) so apply-fix stays valid.
  issues.sort((a, b) => a.blockId.localeCompare(b.blockId) || a.start - b.start || (b.end - b.start) - (a.end - a.start));
  const out: GrammarIssue[] = [];
  for (const issue of issues) {
    const prev = out[out.length - 1];
    if (prev && prev.blockId === issue.blockId && issue.start < prev.end) continue;
    out.push(issue);
  }
  return out.slice(0, 500);
}
export const applyGrammarFix = (doc: WriterDocument, issue: GrammarIssue): WriterDocument =>
  replaceTextRange(doc, issue.blockId, issue.start, issue.end, issue.replacement);
/** Apply every fix; ranges are applied back-to-front per block. */
export function applyAllGrammarFixes(doc: WriterDocument, issues: GrammarIssue[]): WriterDocument {
  let next = doc;
  for (const issue of [...issues].sort((a, b) => b.start - a.start)) next = applyGrammarFix(next, issue);
  return next;
}

// ---------------------------------------------------------------- mail merge
export type MergeData = { fields: string[]; records: Array<Record<string, string>>; errors: string[] };

export function parseCsv(input: string): MergeData {
  const text = input.replace(/^﻿/, '');
  const firstLine = text.split(/\r?\n/, 1)[0] ?? '';
  const delimiter = ['\t', ';', ','].map(d => ({ d, n: firstLine.split(d).length })).sort((a, b) => b.n - a.n)[0].d;
  const rows: string[][] = [];
  let row: string[] = []; let cell = ''; let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === delimiter) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); cell = ''; rows.push(row); row = [];
    } else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const errors: string[] = [];
  if (quoted) errors.push('unterminated-quote');
  const clean = rows.filter(r => r.some(c => c.trim() !== ''));
  if (!clean.length) return { fields: [], records: [], errors: [...errors, 'empty'] };
  const fields = clean[0].map((f, i) => f.trim() || `field${i + 1}`);
  const records = clean.slice(1).map(r => Object.fromEntries(fields.map((f, i) => [f, (r[i] ?? '').trim()])));
  if (!records.length) errors.push('no-records');
  return { fields, records, errors };
}

export const MERGE_FIELD_RE = /\{\{\s*([^{}]+?)\s*\}\}/g;
export function mergeFieldNames(doc: WriterDocument): string[] {
  const names = new Set<string>();
  for (const m of documentPlainText(doc).matchAll(MERGE_FIELD_RE)) names.add(m[1].trim());
  return [...names];
}
export function applyMergeRecord(doc: WriterDocument, record: Record<string, string>): WriterDocument {
  const next = clone(doc);
  const sub = (text: string) => text.replace(MERGE_FIELD_RE, (_all, name: string) => record[name.trim()] ?? '');
  for (const block of next.blocks) {
    block.runs = block.runs.map(r => ({ ...r, text: sub(r.text) }));
    if (block.table) for (const row of block.table.rows) for (const cell of row) cell.runs = cell.runs.map(r => ({ ...r, text: sub(r.text) }));
  }
  return next;
}
export function combinedMergeDocument(doc: WriterDocument, records: Array<Record<string, string>>): WriterDocument {
  const parts = records.map(record => applyMergeRecord(doc, record));
  const base = clone(doc);
  base.blocks = parts.flatMap((part, i) => [
    ...(i ? [{ id: crypto.randomUUID(), type: 'page-break' as const, align: 'start' as const, runs: [] }] : []),
    ...part.blocks.map(b => ({ ...b, id: crypto.randomUUID() })),
  ]);
  return base;
}
export const mergePreviewText = (doc: WriterDocument, record: Record<string, string>): string =>
  documentPlainText(applyMergeRecord(doc, record));

// --------------------------------------------------------------- form fields
export function formFieldDisplayText(field: WriterFormField): string {
  const value = field.kind === 'checkbox' ? (field.value === true || field.value === 'true' ? '☑' : '☐') : String(field.value ?? '');
  return `${field.label}: ${value}`;
}
export function insertFormField(doc: WriterDocument, field: Omit<WriterFormField, 'id' | 'value'> & { value?: string | boolean }, afterId?: string): WriterDocument {
  const next = clone(doc);
  const value = field.value ?? (field.kind === 'checkbox' ? false : '');
  const full: WriterFormField = { ...field, id: crypto.randomUUID(), value };
  const block: WriterBlock = {
    id: crypto.randomUUID(), type: 'form-field', align: 'start', spaceAfter: 8, lineSpacing: 1.5,
    formField: full, runs: [{ text: formFieldDisplayText(full) }],
  };
  const i = afterId ? next.blocks.findIndex(b => b.id === afterId) : -1;
  next.blocks.splice(i < 0 ? next.blocks.length : i + 1, 0, block);
  return next;
}
export function setFormFieldValue(doc: WriterDocument, blockId: string, value: string | boolean): WriterDocument {
  const next = clone(doc);
  const block = next.blocks.find(b => b.id === blockId);
  if (!block?.formField) return next;
  block.formField = { ...block.formField, value };
  block.runs = [{ text: formFieldDisplayText(block.formField) }];
  return next;
}
export function formFieldsOf(doc: WriterDocument): Array<{ blockId: string; field: WriterFormField }> {
  return doc.blocks.filter(b => b.type === 'form-field' && b.formField).map(b => ({ blockId: b.id, field: b.formField as WriterFormField }));
}
export function formValuesCsv(doc: WriterDocument): string {
  const esc = (v: string) => /[",\n]/.test(v) ? `"${v.replaceAll('"', '""')}"` : v;
  const rows = formFieldsOf(doc).map(({ field }) => [field.label, field.kind, String(field.value ?? '')].map(esc).join(','));
  return ['label,kind,value', ...rows].join('\n');
}
export function missingRequiredFormFields(doc: WriterDocument): string[] {
  return formFieldsOf(doc)
    .filter(({ field }) => field.required && (field.kind === 'checkbox' ? field.value !== true : !String(field.value ?? '').trim()))
    .map(({ field }) => field.label);
}

// ------------------------------------------------------------------- compare
export type DiffSegment = { kind: 'same' | 'insert' | 'delete'; text: string };
export function diffWords(before: string, after: string): DiffSegment[] {
  const tokenize = (s: string) => s.split(/(\s+)/).filter(t => t !== '');
  const a = tokenize(before); const b = tokenize(after);
  // LCS with a safety cap: very large inputs fall back to line-level tokens.
  if (a.length * b.length > 4_000_000) {
    const aLines = before.split('\n'); const bLines = after.split('\n');
    return diffWords(aLines.join('\n'), bLines.join('\n')).length && aLines.length + bLines.length < a.length
      ? diffTokenArrays(aLines.map(l => l + '\n'), bLines.map(l => l + '\n'))
      : [{ kind: 'delete', text: before }, { kind: 'insert', text: after }];
  }
  return diffTokenArrays(a, b);
}
function diffTokenArrays(a: string[], b: string[]): DiffSegment[] {
  const dp: number[][] = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--)
    dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const raw: DiffSegment[] = [];
  let i = 0; let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { raw.push({ kind: 'same', text: a[i] }); i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) { raw.push({ kind: 'delete', text: a[i] }); i++; }
    else { raw.push({ kind: 'insert', text: b[j] }); j++; }
  }
  while (i < a.length) raw.push({ kind: 'delete', text: a[i++] });
  while (j < b.length) raw.push({ kind: 'insert', text: b[j++] });
  const out: DiffSegment[] = [];
  for (const seg of raw) {
    const prev = out[out.length - 1];
    if (prev && prev.kind === seg.kind) prev.text += seg.text; else out.push({ ...seg });
  }
  return out.filter(s => s.text !== '');
}
export function diffStats(segments: DiffSegment[]): { insertions: number; deletions: number } {
  const count = (kind: DiffSegment['kind']) => segments.filter(s => s.kind === kind)
    .reduce((n, s) => n + s.text.trim().split(/\s+/).filter(Boolean).length, 0);
  return { insertions: count('insert'), deletions: count('delete') };
}

// ------------------------------------------------------------------- outline
const HEADING_LEVEL: Record<string, number> = { heading1: 1, heading2: 2, heading3: 3 };
export function changeHeadingLevel(doc: WriterDocument, blockId: string, delta: 1 | -1): WriterDocument {
  const next = clone(doc);
  const block = next.blocks.find(b => b.id === blockId);
  if (!block) return next;
  const level = HEADING_LEVEL[block.type];
  if (!level) return next;
  const target = level + delta;
  if (target < 1) return next;
  block.type = target > 3 ? 'paragraph' : (`heading${target}` as WriterBlock['type']);
  return next;
}
export type OutlineLike = { blockId: string; level: number };
/** Hide outline items nested under a collapsed heading. */
export function visibleOutlineItems<T extends OutlineLike>(items: T[], collapsed: Iterable<string>): T[] {
  const hidden = new Set(collapsed);
  const out: T[] = [];
  let hideBelowLevel: number | null = null;
  for (const item of items) {
    if (hideBelowLevel !== null && item.level > hideBelowLevel) continue;
    hideBelowLevel = null;
    out.push(item);
    if (hidden.has(item.blockId)) hideBelowLevel = item.level;
  }
  return out;
}
export function outlineHasChildren<T extends OutlineLike>(items: T[], blockId: string): boolean {
  const i = items.findIndex(x => x.blockId === blockId);
  return i >= 0 && i + 1 < items.length && items[i + 1].level > items[i].level;
}

// ------------------------------------------------------------------ sections
export type SectionGroup = { section?: WriterSection; blocks: WriterBlock[] };
/** Group consecutive blocks by their section so each run renders with its
 *  own column layout (continuous section breaks share a page). */
export function groupBlocksBySection(doc: WriterDocument, blocks: WriterBlock[]): SectionGroup[] {
  const groups: SectionGroup[] = [];
  for (const block of blocks) {
    const section = doc.sections.find(s => s.id === block.sectionId) ?? doc.sections[0];
    const last = groups[groups.length - 1];
    if (last && last.section?.id === section?.id) last.blocks.push(block);
    else groups.push({ section, blocks: [block] });
  }
  return groups;
}

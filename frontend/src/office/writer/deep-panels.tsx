'use client';

// Writer deepening panels: spellcheck + grammar, mail merge, form fields,
// document compare. Logic lives in deep-ops.ts; this file is UI wiring only.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { WriterDocument, WriterFormFieldKind } from './model';
import {
  addCustomDictionaryWord, appendTextToBlock, applyAllGrammarFixes, applyGrammarFix,
  applyMergeRecord, combinedMergeDocument, dictionaryCoverage, diffStats, diffWords,
  documentPlainText, formFieldsOf, formValuesCsv, grammarCheckDocument, insertFormField,
  mergeFieldNames, mergePreviewText, missingRequiredFormFields, parseCsv, replaceTextRange,
  spellCheckDocument, type GrammarIssue, type MergeData, type SpellIssue,
} from './deep-ops';

export type WriterDeepTab = 'spell' | 'merge' | 'form' | 'compare';
const t = (ar: boolean, en: string, arText: string) => (ar ? arText : en);
const CUSTOM_DICT_KEY = 'imkan-writer-custom-dictionary';

function download(name: string, content: string, mime = 'text/plain;charset=utf-8') {
  const url = URL.createObjectURL(new Blob([content], { type: mime }));
  const link = document.createElement('a');
  link.href = url; link.download = name; link.click();
  URL.revokeObjectURL(url);
}
function readLocalDictionary(): string[] {
  try { const v = JSON.parse(localStorage.getItem(CUSTOM_DICT_KEY) || '[]'); return Array.isArray(v) ? v.filter(x => typeof x === 'string') : []; }
  catch { return []; }
}

const btn = 'rounded-md border border-slate-200 px-2 py-1 text-[11px] hover:bg-slate-50 disabled:opacity-40 dark:border-slate-600 dark:hover:bg-slate-700';
const primaryBtn = 'rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-40';
const input = 'w-full min-w-0 rounded-lg border border-slate-200 px-2 py-1.5 text-xs dark:border-slate-600 dark:bg-slate-800';

const GRAMMAR_LABELS: Record<GrammarIssue['kind'], [string, string]> = {
  'double-space': ['Double space', 'مسافة مزدوجة'],
  'repeated-word': ['Repeated word', 'كلمة مكررة'],
  'space-before-punctuation': ['Space before punctuation', 'مسافة قبل علامة الترقيم'],
  'missing-space-after-punctuation': ['Missing space after punctuation', 'مسافة مفقودة بعد علامة الترقيم'],
  'capitalisation': ['Capitalisation', 'حرف كبير'],
  'repeated-punctuation': ['Repeated punctuation', 'علامة ترقيم مكررة'],
  'bracket-spacing': ['Bracket spacing', 'مسافة داخل القوسين'],
};

export function WriterDeepPanel(props: {
  ar: boolean;
  doc: WriterDocument;
  tab: WriterDeepTab;
  activeBlockId?: string;
  fillMode: boolean;
  onFillMode: (on: boolean) => void;
  onCommit: (doc: WriterDocument) => void;
  onNavigate: (blockId: string, start?: number, end?: number) => void;
  onSpellIssues: (issues: SpellIssue[] | null) => void;
  onCreateMerged: (docs: Array<{ title: string; doc: WriterDocument }>) => Promise<void>;
  onClose: () => void;
}) {
  const { ar, doc, tab } = props;
  const [spellOn, setSpellOn] = useState(true);
  const [ignoredWords, setIgnoredWords] = useState<string[]>([]);
  const [ignoredOnce, setIgnoredOnce] = useState<string[]>([]);
  const [localDict, setLocalDict] = useState<string[]>(() => readLocalDictionary());
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');

  const spellIssues = useMemo(
    () => (spellOn ? spellCheckDocument(doc, { custom: localDict, ignoredWords, ignoredOnce }) : []),
    [doc, spellOn, localDict, ignoredWords, ignoredOnce],
  );
  const grammarIssues = useMemo(() => (spellOn ? grammarCheckDocument(doc) : []), [doc, spellOn]);
  const { onSpellIssues } = props;
  useEffect(() => { onSpellIssues(tab === 'spell' && spellOn ? spellIssues : null); }, [tab, spellOn, spellIssues, onSpellIssues]);
  useEffect(() => () => onSpellIssues(null), [onSpellIssues]);

  // ---- mail merge state
  const [csvText, setCsvText] = useState('');
  const [mergeData, setMergeData] = useState<MergeData | null>(null);
  const [recordIndex, setRecordIndex] = useState(0);
  const csvInputRef = useRef<HTMLInputElement>(null);
  const docFields = useMemo(() => mergeFieldNames(doc), [doc]);

  // ---- form state
  const [fieldLabel, setFieldLabel] = useState('');
  const [fieldKind, setFieldKind] = useState<WriterFormFieldKind>('text');
  const [fieldOptions, setFieldOptions] = useState('');
  const [fieldRequired, setFieldRequired] = useState(false);
  const fields = formFieldsOf(doc);
  const missing = missingRequiredFormFields(doc);

  // ---- compare state
  const [compareText, setCompareText] = useState('');
  const [compareSnapshotId, setCompareSnapshotId] = useState('');
  const compareInputRef = useRef<HTMLInputElement>(null);
  const otherText = useMemo(() => {
    if (compareSnapshotId) {
      const snap = doc.review.snapshots.find(s => s.id === compareSnapshotId);
      if (snap) return snap.blocks.filter(b => b.type !== 'page-break').map(b => b.runs.map(r => r.text).join('')).join('\n');
    }
    return compareText;
  }, [compareSnapshotId, compareText, doc.review.snapshots]);
  const segments = useMemo(() => (otherText ? diffWords(otherText, documentPlainText(doc)) : []), [otherText, doc]);
  const stats = diffStats(segments);

  const addToDictionary = (word: string) => {
    const nextLocal = [...new Set([...localDict, word])];
    setLocalDict(nextLocal);
    try { localStorage.setItem(CUSTOM_DICT_KEY, JSON.stringify(nextLocal)); } catch { /* storage unavailable */ }
    props.onCommit(addCustomDictionaryWord(doc, word));
  };

  const createMerged = async (mode: 'combined' | 'each') => {
    if (!mergeData?.records.length || busy) return;
    setBusy(true); setNotice('');
    try {
      const docs = mode === 'combined'
        ? [{ title: `${doc.title || 'Document'} — ${t(ar, 'merged', 'مدمج')}`, doc: combinedMergeDocument(doc, mergeData.records) }]
        : mergeData.records.slice(0, 100).map((record, i) => ({
            title: `${doc.title || 'Document'} — ${Object.values(record)[0] || i + 1}`,
            doc: applyMergeRecord(doc, record),
          }));
      await props.onCreateMerged(docs);
      setNotice(t(ar, `Created ${docs.length} merged document(s) in your files.`, `تم إنشاء ${docs.length} مستند مدمج في ملفاتك.`));
    } catch {
      setNotice(t(ar, 'Could not create the merged documents. Check your connection and try again.', 'تعذر إنشاء المستندات المدمجة. تحقق من الاتصال وحاول مجددا.'));
    } finally { setBusy(false); }
  };

  const titles: Record<WriterDeepTab, string> = {
    spell: t(ar, 'Spell & grammar', 'الإملاء والقواعد'),
    merge: t(ar, 'Mail merge', 'دمج المراسلات'),
    form: t(ar, 'Form fields', 'حقول النموذج'),
    compare: t(ar, 'Compare document', 'مقارنة المستند'),
  };
  const coverage = dictionaryCoverage();

  return (
    <aside className="flex h-full min-h-0 w-full min-w-0 flex-col print:hidden" data-writer-deep-panel={tab}>
      <div className="flex items-center justify-between border-b border-slate-100 px-3 py-2 dark:border-slate-700">
        <div className="text-sm font-semibold">{titles[tab]}</div>
        <button type="button" onClick={props.onClose} className="rounded px-2 py-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-700" aria-label={t(ar, 'Close', 'إغلاق')}>×</button>
      </div>
      <div className="min-h-0 min-w-0 flex-1 space-y-3 overflow-y-auto overflow-x-hidden p-3 text-xs">
        {notice && <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1.5 text-emerald-800">{notice}</div>}

        {tab === 'spell' && <>
          <label className="flex items-center gap-2 font-medium">
            <input type="checkbox" checked={spellOn} onChange={e => setSpellOn(e.target.checked)} />
            {t(ar, 'Check spelling & grammar (Arabic + English, on this device)', 'تدقيق الإملاء والقواعد (عربي + إنجليزي، على هذا الجهاز)')}
          </label>
          <p className="leading-5 text-slate-500 dark:text-slate-400">
            {t(ar,
              `Local dictionary: ${coverage.enBase} English + ${coverage.arBase} Arabic base words, expanded by word forms. It is a common-word list, not a full lexicon — rare or technical words may be flagged; add them to your dictionary. Words used 4+ times in this document are treated as known.`,
              `قاموس محلي: ${coverage.arBase} كلمة عربية و${coverage.enBase} إنجليزية أساسية، موسعة بصيغ الكلمات. هي قائمة كلمات شائعة وليست معجما كاملا — قد تُعلَّم الكلمات النادرة أو التقنية؛ أضفها إلى قاموسك. الكلمات المستخدمة 4 مرات فأكثر في هذا المستند تُعد معروفة.`)}
          </p>
          <div className="font-semibold">{t(ar, 'Spelling', 'الإملاء')} ({spellIssues.length})</div>
          {spellOn && spellIssues.length === 0 && <div className="text-slate-400">{t(ar, 'No spelling issues found.', 'لا توجد أخطاء إملائية.')}</div>}
          {spellIssues.slice(0, 100).map(issue => (
            <div key={issue.id} className="rounded-lg border border-slate-200 p-2 dark:border-slate-600">
              <button type="button" className="font-semibold text-red-700 underline decoration-wavy" onClick={() => props.onNavigate(issue.blockId, issue.start, issue.end)}>{issue.word}</button>
              <span className="ms-2 text-slate-400">{issue.lang === 'ar' ? t(ar, 'Arabic', 'عربي') : t(ar, 'English', 'إنجليزي')}</span>
              {issue.suggestions.length > 0 && <div className="mt-1.5 flex flex-wrap gap-1">
                {issue.suggestions.map(s => (
                  <button key={s} type="button" className={btn} onClick={() => props.onCommit(replaceTextRange(doc, issue.blockId, issue.start, issue.end, s))}>{s}</button>
                ))}
              </div>}
              <div className="mt-1.5 flex flex-wrap gap-1">
                <button type="button" className={btn} onClick={() => setIgnoredOnce(v => [...v, issue.id])}>{t(ar, 'Ignore once', 'تجاهل مرة')}</button>
                <button type="button" className={btn} onClick={() => setIgnoredWords(v => [...v, issue.word])}>{t(ar, 'Ignore all', 'تجاهل الكل')}</button>
                <button type="button" className={btn} onClick={() => addToDictionary(issue.word)}>{t(ar, 'Add to dictionary', 'إضافة إلى القاموس')}</button>
              </div>
            </div>
          ))}
          <div className="flex items-center justify-between pt-1">
            <div className="font-semibold">{t(ar, 'Grammar', 'القواعد')} ({grammarIssues.length})</div>
            {grammarIssues.length > 0 && <button type="button" className={btn} onClick={() => props.onCommit(applyAllGrammarFixes(doc, grammarIssues))}>{t(ar, 'Fix all', 'إصلاح الكل')}</button>}
          </div>
          {spellOn && grammarIssues.length === 0 && <div className="text-slate-400">{t(ar, 'No grammar issues found.', 'لا توجد ملاحظات قواعد.')}</div>}
          {grammarIssues.slice(0, 100).map(issue => (
            <div key={issue.id} className="rounded-lg border border-slate-200 p-2 dark:border-slate-600">
              <div className="font-medium">{t(ar, ...GRAMMAR_LABELS[issue.kind])}</div>
              <div className="mt-0.5 break-words text-slate-500" dir="auto">«{issue.text}» ← «{issue.replacement}»</div>
              <div className="mt-1.5 flex gap-1">
                <button type="button" className={btn} onClick={() => props.onNavigate(issue.blockId, issue.start, issue.end)}>{t(ar, 'Show', 'إظهار')}</button>
                <button type="button" className={btn} onClick={() => props.onCommit(applyGrammarFix(doc, issue))}>{t(ar, 'Apply fix', 'تطبيق الإصلاح')}</button>
              </div>
            </div>
          ))}
        </>}

        {tab === 'merge' && <>
          <p className="leading-5 text-slate-500 dark:text-slate-400">
            {t(ar, 'Import CSV data (including a CSV exported from IMKAN Sheet), insert merge fields like {{name}} into the document, preview each record, then generate filled documents.',
              'استورد بيانات CSV (بما فيها CSV مصدّر من IMKAN Sheet)، وأدرج حقول دمج مثل {{name}} في المستند، وعاين كل سجل، ثم أنشئ المستندات المعبأة.')}
          </p>
          <input ref={csvInputRef} type="file" accept=".csv,.tsv,.txt,text/csv" className="hidden" onChange={e => {
            const file = e.target.files?.[0]; e.target.value = '';
            if (!file) return;
            void file.text().then(text => { setCsvText(text); setMergeData(parseCsv(text)); setRecordIndex(0); });
          }} />
          <div className="flex flex-wrap gap-1">
            <button type="button" className={primaryBtn} onClick={() => csvInputRef.current?.click()}>{t(ar, 'Import CSV…', 'استيراد CSV…')}</button>
            <button type="button" className={btn} disabled={!csvText.trim()} onClick={() => { setMergeData(parseCsv(csvText)); setRecordIndex(0); }}>{t(ar, 'Use pasted data', 'استخدام البيانات الملصقة')}</button>
          </div>
          <textarea value={csvText} onChange={e => setCsvText(e.target.value)} rows={5} dir="auto" className={input}
            placeholder={'name,city\nSara,Nablus\nOmar,Gaza'} aria-label={t(ar, 'CSV data', 'بيانات CSV')} />
          {mergeData && (mergeData.fields.length === 0
            ? <div className="text-red-600">{t(ar, 'No data rows found. The first row must contain field names.', 'لا توجد صفوف بيانات. يجب أن يحتوي الصف الأول على أسماء الحقول.')}</div>
            : <div className="text-slate-500">{mergeData.records.length} {t(ar, 'record(s)', 'سجل')} · {mergeData.fields.length} {t(ar, 'field(s)', 'حقل')}</div>)}
          {mergeData && mergeData.fields.length > 0 && <>
            <div className="font-semibold">{t(ar, 'Insert field into document', 'إدراج حقل في المستند')}</div>
            <div className="flex flex-wrap gap-1">
              {mergeData.fields.map(field => (
                <button key={field} type="button" className={btn} disabled={!props.activeBlockId}
                  onClick={() => props.activeBlockId && props.onCommit(appendTextToBlock(doc, props.activeBlockId, `{{${field}}}`))}>
                  {`{{${field}}}`}
                </button>
              ))}
            </div>
            {!props.activeBlockId && <div className="text-slate-400">{t(ar, 'Click in a paragraph first, then insert fields.', 'انقر داخل فقرة أولا، ثم أدرج الحقول.')}</div>}
          </>}
          {docFields.length > 0 && <div className="text-slate-500">{t(ar, 'Fields in document:', 'الحقول في المستند:')} {docFields.map(f => `{{${f}}}`).join(' ')}</div>}
          {mergeData && mergeData.records.length > 0 && <>
            <div className="flex items-center justify-between">
              <div className="font-semibold">{t(ar, 'Preview', 'معاينة')} {recordIndex + 1} / {mergeData.records.length}</div>
              <div className="flex gap-1">
                <button type="button" className={btn} disabled={recordIndex === 0} onClick={() => setRecordIndex(i => Math.max(0, i - 1))}>{t(ar, 'Previous', 'السابق')}</button>
                <button type="button" className={btn} disabled={recordIndex >= mergeData.records.length - 1} onClick={() => setRecordIndex(i => Math.min(mergeData.records.length - 1, i + 1))}>{t(ar, 'Next', 'التالي')}</button>
              </div>
            </div>
            <div className="max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-slate-200 bg-slate-50 p-2 leading-6 dark:border-slate-600 dark:bg-slate-800" dir="auto">
              {mergePreviewText(doc, mergeData.records[recordIndex]) || t(ar, '(empty document)', '(مستند فارغ)')}
            </div>
            <div className="flex flex-wrap gap-1">
              <button type="button" className={primaryBtn} disabled={busy} onClick={() => void createMerged('combined')}>{t(ar, 'Create combined document', 'إنشاء مستند مجمّع')}</button>
              <button type="button" className={btn} disabled={busy} onClick={() => void createMerged('each')}>{t(ar, 'Create one document per record', 'إنشاء مستند لكل سجل')}</button>
              <button type="button" className={btn} onClick={() => download(`${doc.title || 'merged'}.txt`,
                mergeData.records.map(r => mergePreviewText(doc, r)).join('\n\n---\n\n'))}>{t(ar, 'Download combined TXT', 'تنزيل TXT مجمّع')}</button>
            </div>
          </>}
        </>}

        {tab === 'form' && <>
          <label className="flex items-center gap-2 font-medium">
            <input type="checkbox" checked={props.fillMode} onChange={e => props.onFillMode(e.target.checked)} />
            {t(ar, 'Fill mode (only form fields can be edited)', 'وضع التعبئة (تُحرَّر حقول النموذج فقط)')}
          </label>
          <div className="space-y-2 rounded-lg border border-slate-200 p-2 dark:border-slate-600">
            <div className="font-semibold">{t(ar, 'Insert field', 'إدراج حقل')}</div>
            <input value={fieldLabel} onChange={e => setFieldLabel(e.target.value)} className={input}
              placeholder={t(ar, 'Field label, e.g. Full name', 'اسم الحقل، مثل: الاسم الكامل')} aria-label={t(ar, 'Field label', 'اسم الحقل')} />
            <select value={fieldKind} onChange={e => setFieldKind(e.target.value as WriterFormFieldKind)} className={input} aria-label={t(ar, 'Field type', 'نوع الحقل')}>
              <option value="text">{t(ar, 'Text', 'نص')}</option>
              <option value="checkbox">{t(ar, 'Checkbox', 'خانة اختيار')}</option>
              <option value="date">{t(ar, 'Date', 'تاريخ')}</option>
              <option value="dropdown">{t(ar, 'Dropdown', 'قائمة منسدلة')}</option>
            </select>
            {fieldKind === 'dropdown' && <input value={fieldOptions} onChange={e => setFieldOptions(e.target.value)} className={input}
              placeholder={t(ar, 'Options separated by commas', 'الخيارات مفصولة بفواصل')} aria-label={t(ar, 'Dropdown options', 'خيارات القائمة')} />}
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={fieldRequired} onChange={e => setFieldRequired(e.target.checked)} />
              {t(ar, 'Required', 'إلزامي')}
            </label>
            <button type="button" className={primaryBtn} disabled={!fieldLabel.trim()} onClick={() => {
              props.onCommit(insertFormField(doc, {
                kind: fieldKind, label: fieldLabel.trim(), required: fieldRequired,
                options: fieldKind === 'dropdown' ? fieldOptions.split(',').map(o => o.trim()).filter(Boolean) : undefined,
              }, props.activeBlockId));
              setFieldLabel('');
            }}>{t(ar, 'Insert field', 'إدراج الحقل')}</button>
          </div>
          <div className="font-semibold">{t(ar, 'Fields in document', 'حقول المستند')} ({fields.length})</div>
          {fields.length === 0 && <div className="text-slate-400">{t(ar, 'No form fields yet.', 'لا توجد حقول بعد.')}</div>}
          {fields.map(({ blockId, field }) => (
            <button key={blockId} type="button" className="block w-full rounded-lg border border-slate-200 p-2 text-start hover:bg-slate-50 dark:border-slate-600 dark:hover:bg-slate-700"
              onClick={() => props.onNavigate(blockId)}>
              <span className="font-medium">{field.label}</span>
              {field.required && <span className="text-red-600"> *</span>}
              <span className="ms-2 text-slate-400">{{ text: t(ar, 'Text', 'نص'), checkbox: t(ar, 'Checkbox', 'خانة اختيار'), date: t(ar, 'Date', 'تاريخ'), dropdown: t(ar, 'Dropdown', 'قائمة منسدلة') }[field.kind]}</span>
              <span className="block break-words text-slate-500">{field.kind === 'checkbox' ? (field.value ? t(ar, 'Yes', 'نعم') : t(ar, 'No', 'لا')) : String(field.value ?? '') || t(ar, '(empty)', '(فارغ)')}</span>
            </button>
          ))}
          {missing.length > 0 && <div className="rounded-lg border border-amber-200 bg-amber-50 px-2 py-1.5 text-amber-800">
            {t(ar, 'Required fields still empty:', 'حقول إلزامية ما تزال فارغة:')} {missing.join(', ')}
          </div>}
          <div className="flex flex-wrap gap-1">
            <button type="button" className={btn} disabled={!fields.length} onClick={() => download(`${doc.title || 'form'}-values.csv`, formValuesCsv(doc), 'text/csv;charset=utf-8')}>{t(ar, 'Export values CSV', 'تصدير القيم CSV')}</button>
            <button type="button" className={btn} disabled={!fields.length} onClick={() => download(`${doc.title || 'form'}-values.json`,
              JSON.stringify(Object.fromEntries(fields.map(({ field }) => [field.label, field.value])), null, 2), 'application/json')}>{t(ar, 'Export values JSON', 'تصدير القيم JSON')}</button>
          </div>
        </>}

        {tab === 'compare' && <>
          <p className="leading-5 text-slate-500 dark:text-slate-400">
            {t(ar, 'Compare the current document with pasted/uploaded text or a saved snapshot. Insertions are green, deletions red.',
              'قارن المستند الحالي مع نص ملصق/مرفوع أو لقطة محفوظة. الإضافات بالأخضر والحذف بالأحمر.')}
          </p>
          {doc.review.snapshots.length > 0 && <select value={compareSnapshotId} onChange={e => setCompareSnapshotId(e.target.value)} className={input}
            aria-label={t(ar, 'Snapshot to compare', 'لقطة للمقارنة')}>
            <option value="">{t(ar, 'Compare with pasted text…', 'المقارنة مع نص ملصق…')}</option>
            {doc.review.snapshots.slice().reverse().map(s => (
              <option key={s.id} value={s.id}>{t(ar, 'Snapshot', 'لقطة')} · {new Date(s.createdAt).toLocaleString()}</option>
            ))}
          </select>}
          <input ref={compareInputRef} type="file" accept=".txt,.md,text/plain" className="hidden" onChange={e => {
            const file = e.target.files?.[0]; e.target.value = '';
            if (file) void file.text().then(text => { setCompareText(text); setCompareSnapshotId(''); });
          }} />
          <button type="button" className={btn} onClick={() => compareInputRef.current?.click()}>{t(ar, 'Upload text file…', 'رفع ملف نصي…')}</button>
          <textarea value={compareText} onChange={e => { setCompareText(e.target.value); setCompareSnapshotId(''); }} rows={6} dir="auto" className={input}
            placeholder={t(ar, 'Paste the other version here…', 'الصق النسخة الأخرى هنا…')} aria-label={t(ar, 'Other version text', 'نص النسخة الأخرى')} />
          {otherText && <>
            <div className="font-semibold">
              +{stats.insertions} {t(ar, 'inserted word(s)', 'كلمة مضافة')} · −{stats.deletions} {t(ar, 'deleted word(s)', 'كلمة محذوفة')}
            </div>
            <div className="whitespace-pre-wrap break-words rounded-lg border border-slate-200 p-2 leading-6 dark:border-slate-600" dir="auto" data-writer-compare-diff>
              {segments.map((seg, i) => seg.kind === 'same'
                ? <span key={i}>{seg.text}</span>
                : seg.kind === 'insert'
                  ? <ins key={i} className="bg-emerald-100 text-emerald-900 no-underline dark:bg-emerald-900 dark:text-emerald-100">{seg.text}</ins>
                  : <del key={i} className="bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-100">{seg.text}</del>)}
            </div>
          </>}
        </>}
      </div>
    </aside>
  );
}

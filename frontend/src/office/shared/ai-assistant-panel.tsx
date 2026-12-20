'use client';

/**
 * IMKAN Office AI assistant panel (Zoho Zia-style right rail).
 *
 * Two honest modes:
 *  - Provider mode: the backend reports a configured AI provider via
 *    GET /ai/office/status; generative actions POST to /ai/office.
 *  - Local mode (default): only the deterministic local engine in
 *    ai-assistant-logic.ts runs, clearly labelled "local" in ar/en.
 *    Generative buttons stay visible but disabled, with the reason and the
 *    admin setup note (AI_PROVIDER / AI_API_KEY / AI_MODEL).
 *
 * Every suggestion is previewed (with a word diff when it replaces text)
 * and only applied when the user clicks Accept — nothing is overwritten
 * silently. Editors supply context getters and accept callbacks.
 */
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { ApiError, apiRequest } from '@/lib/api/client';
import {
  aiStatusFailureMessage,
  analyzeRange,
  classifyAiStatusFailure,
  applyStyleSuggestion,
  askData,
  diffWords,
  extractKeywords,
  grammarStyleSuggestions,
  outlineFromTitle,
  readability,
  suggestFormula,
  suggestSlideLayout,
  suggestSpeakerNotes,
  summariseDeck,
  summariseText,
  type DeckSlideInput,
  type OutlineSlide,
  type SlideContentInput,
  type SlideLayoutId,
  type StyleSuggestion,
} from './ai-assistant-logic';

export type AiAssistantApp = 'writer' | 'sheet' | 'show';
export type WriterAiContext = { selection: string; document: string; blockText: string; hasSelection: boolean };
export type SheetAiContext = { rangeLabel: string; values: unknown[][]; targetCellLabel: string };
export type ShowAiContext = {
  slide: SlideContentInput & DeckSlideInput & { notes?: string; layout?: string };
  deck: DeckSlideInput[];
  deckTitle: string;
};

export type AiAssistantPanelProps = {
  ar: boolean;
  app: AiAssistantApp;
  onClose: () => void;
  getWriterContext?: () => WriterAiContext;
  onWriterAccept?: (text: string, mode: 'replace-selection' | 'insert') => void;
  onWriterStyleFix?: (fixedText: string, scope: 'selection' | 'block') => void;
  getSheetContext?: () => SheetAiContext;
  onSheetInsertFormula?: (formula: string) => void;
  onSheetInsertNote?: (text: string) => void;
  onSheetInsertChart?: (type: 'column' | 'line' | 'pie') => void;
  getShowContext?: () => ShowAiContext;
  onShowApplyLayout?: (layoutId: SlideLayoutId) => void;
  onShowApplyNotes?: (notes: string) => void;
  onShowAddSlides?: (slides: OutlineSlide[]) => void;
};

type AiMode = 'checking' | 'local' | 'provider';
type Suggestion = {
  id: number;
  title: string;
  before?: string;
  after: string;
  note?: string;
  actions: Array<{ label: string; onAccept: () => void }>;
};

type StatusResponse = {
  mode?: string;
  configured?: boolean;
  providerConfigured?: boolean;
  generative?: boolean;
  available?: boolean;
  provider?: string;
  model?: string;
};

function providerTextFrom(response: unknown): string {
  if (!response || typeof response !== 'object') return '';
  const r = response as Record<string, unknown>;
  for (const key of ['text', 'result', 'output', 'content', 'suggestion', 'answer']) {
    if (typeof r[key] === 'string' && (r[key] as string).trim()) return (r[key] as string).trim();
  }
  return '';
}

function parseProviderOutline(text: string): OutlineSlide[] {
  const slides: OutlineSlide[] = [];
  for (const block of text.split(/\n\s*\n/)) {
    const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
    if (!lines.length) continue;
    const title = lines[0].replace(/^#+\s*/, '').replace(/^\d+[.)]\s*/, '');
    const bullets = lines.slice(1).map((l) => l.replace(/^[-*•]\s*/, ''));
    slides.push({ title, bullets });
  }
  return slides.slice(0, 20);
}

let suggestionSeq = 0;

export function AiAssistantPanel(props: AiAssistantPanelProps) {
  const { ar, app, onClose } = props;
  const t = useCallback((en: string, arText: string) => (ar ? arText : en), [ar]);
  const [mode, setMode] = useState<AiMode>('checking');
  const [providerLabel, setProviderLabel] = useState('');
  const [statusNote, setStatusNote] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [suggestion, setSuggestion] = useState<Suggestion | null>(null);
  const [info, setInfo] = useState<{ title: string; body: ReactNode } | null>(null);
  const [askInput, setAskInput] = useState('');
  const [formulaInput, setFormulaInput] = useState('');
  const [outlineTitle, setOutlineTitle] = useState('');
  const [grammar, setGrammar] = useState<{ scope: 'selection' | 'block'; source: string; issues: StyleSuggestion[] } | null>(null);

  useEffect(() => {
    let alive = true;
    apiRequest<StatusResponse>('/ai/office/status')
      .then((status) => {
        if (!alive) return;
        const isProvider = status?.mode === 'provider' || status?.providerConfigured === true || status?.configured === true || status?.available === true;
        setMode(isProvider ? 'provider' : 'local');
        if (isProvider) setProviderLabel([status.provider, status.model].filter(Boolean).join(' · '));
        else setStatusNote(aiStatusFailureMessage('no-provider', ar ? 'ar' : 'en'));
      })
      .catch((error: unknown) => {
        if (!alive) return;
        setMode('local');
        const httpStatus = error instanceof ApiError ? error.status : null;
        setStatusNote(aiStatusFailureMessage(classifyAiStatusFailure(httpStatus), ar ? 'ar' : 'en'));
      });
    return () => { alive = false; };
  }, [t, ar]);

  const propose = (s: Omit<Suggestion, 'id'>) => {
    setError('');
    setSuggestion({ ...s, id: ++suggestionSeq });
  };
  const showInfo = (title: string, body: ReactNode) => { setError(''); setInfo({ title, body }); };

  const callProvider = async (action: string, payload: Record<string, unknown>): Promise<string> => {
    setBusy(action);
    setError('');
    try {
      const response = await apiRequest<unknown>('/ai/office', {
        method: 'POST',
        body: JSON.stringify({ action, app, language: ar ? 'ar' : 'en', ...payload }),
      });
      const text = providerTextFrom(response);
      if (!text) {
        const r = (response ?? {}) as { mode?: string; reason?: string; setupNote?: string };
        if (r.mode === 'local') {
          setMode('local');
          throw new Error(r.setupNote || r.reason || t('No AI provider is configured — local mode.', 'لا يوجد مزوّد ذكاء اصطناعي مُهيّأ — الوضع المحلي.'));
        }
        throw new Error(t('The AI provider returned no text.', 'لم يُعد مزوّد الذكاء الاصطناعي أي نص.'));
      }
      return text;
    } finally {
      setBusy('');
    }
  };

  const runProvider = async (action: string, build: () => Promise<Omit<Suggestion, 'id'>>) => {
    try {
      propose(await build());
    } catch (e) {
      setError(e instanceof Error ? e.message : t('AI request failed.', 'فشل طلب الذكاء الاصطناعي.'));
      setBusy('');
    }
  };

  // ------------------------------------------------------------ writer
  const writerSource = () => {
    const ctx = props.getWriterContext?.() ?? { selection: '', document: '', blockText: '', hasSelection: false };
    return { ctx, text: ctx.hasSelection && ctx.selection.trim() ? ctx.selection : ctx.document, fromSelection: ctx.hasSelection && Boolean(ctx.selection.trim()) };
  };
  const writerAcceptActions = (text: string, fromSelection: boolean): Suggestion['actions'] => {
    const actions: Suggestion['actions'] = [];
    if (fromSelection) actions.push({ label: t('Accept — replace selection', 'قبول — استبدال التحديد'), onAccept: () => props.onWriterAccept?.(text, 'replace-selection') });
    actions.push({ label: t('Accept — insert as new paragraph', 'قبول — إدراج كفقرة جديدة'), onAccept: () => props.onWriterAccept?.(text, 'insert') });
    return actions;
  };

  const writerSummarise = () => {
    const { text, fromSelection } = writerSource();
    if (!text.trim()) { setError(t('Select text or write something first.', 'حدّد نصًا أو اكتب شيئًا أولًا.')); return; }
    const summary = summariseText(text, { maxSentences: 3, lang: ar ? 'ar' : 'en' });
    propose({
      title: t('Extractive summary (local)', 'ملخص استخلاصي (محلي)'),
      before: fromSelection ? text : undefined,
      after: summary.summary,
      note: t(
        `Local extractive summary: ${summary.sentences.length} of ${summary.sourceSentenceCount} sentences kept verbatim — nothing was rewritten.`,
        `ملخص محلي استخلاصي: أُبقي على ${summary.sentences.length} من ${summary.sourceSentenceCount} جمل حرفيًا — لم يُعاد صياغة شيء.`,
      ),
      actions: writerAcceptActions(summary.summary, fromSelection),
    });
  };

  const writerReadability = () => {
    const { text } = writerSource();
    const r = readability(text, ar ? 'ar' : 'en');
    showInfo(t('Readability (local metrics)', 'قابلية القراءة (مقاييس محلية)'), (
      <div className="ai-metrics">
        <div><strong>{r.score}/100</strong> — {ar ? r.gradeAr : r.gradeEn}</div>
        <div>{t('Words', 'الكلمات')}: {r.words} · {t('Sentences', 'الجمل')}: {r.sentences}</div>
        <div>{t('Avg sentence length', 'متوسط طول الجملة')}: {r.avgSentenceLength} {t('words', 'كلمة')}</div>
        <div>{t('Avg word length', 'متوسط طول الكلمة')}: {r.avgWordLength} · {t('Long words', 'الكلمات الطويلة')}: {r.longWordPercent}%</div>
      </div>
    ));
  };

  const writerKeywords = () => {
    const { text } = writerSource();
    const keywords = extractKeywords(text, 24);
    showInfo(t('Keywords (local)', 'الكلمات المفتاحية (محلي)'), keywords.length ? (
      <div className="ai-cloud" aria-label={t('Keyword cloud', 'سحابة الكلمات المفتاحية')}>
        {keywords.map((k) => (
          <span key={k.word} style={{ fontSize: k.size }} title={`${k.word}: ${k.count}`}>{k.word}</span>
        ))}
      </div>
    ) : <p>{t('No keywords found yet.', 'لا توجد كلمات مفتاحية بعد.')}</p>);
  };

  const writerGrammar = () => {
    const ctx = props.getWriterContext?.() ?? { selection: '', document: '', blockText: '', hasSelection: false };
    const scope = ctx.hasSelection && ctx.selection.trim() ? 'selection' : 'block';
    const source = scope === 'selection' ? ctx.selection : ctx.blockText;
    if (!source.trim()) { setError(t('Select text or place the cursor in a paragraph first.', 'حدّد نصًا أو ضع المؤشر في فقرة أولًا.')); return; }
    setGrammar({ scope, source, issues: grammarStyleSuggestions(source) });
    setSuggestion(null);
    setInfo(null);
    setError('');
  };

  const acceptGrammarFix = (issue: StyleSuggestion) => {
    if (!grammar || issue.replacement === null) return;
    const fixed = applyStyleSuggestion(grammar.source, issue);
    props.onWriterStyleFix?.(fixed, grammar.scope);
    // Recompute against the fixed text so remaining offsets stay valid.
    setGrammar({ ...grammar, source: fixed, issues: grammarStyleSuggestions(fixed) });
  };

  // ------------------------------------------------------------- sheet
  const sheetContext = () => props.getSheetContext?.() ?? { rangeLabel: 'A1', values: [], targetCellLabel: 'A2' };

  const sheetInsights = () => {
    const ctx = sheetContext();
    const stats = analyzeRange(ctx.values);
    const dir = { up: t('trending up', 'في اتجاه صاعد'), down: t('trending down', 'في اتجاه هابط'), flat: t('roughly flat', 'مستقرة تقريبًا'), none: t('not enough numeric data', 'بيانات رقمية غير كافية') }[stats.trend.direction];
    const lines = [
      `${t('Range', 'النطاق')} ${ctx.rangeLabel}: ${stats.count} ${t('non-empty cells', 'خلية غير فارغة')} (${stats.numericCount} ${t('numeric', 'رقمية')}, ${stats.textCount} ${t('text', 'نصية')})`,
      `${t('Sum', 'المجموع')} ${stats.sum} · ${t('Average', 'المتوسط')} ${stats.average ?? '—'} · ${t('Median', 'الوسيط')} ${stats.median ?? '—'}`,
      `${t('Min', 'الأصغر')} ${stats.min?.value ?? '—'} · ${t('Max', 'الأكبر')} ${stats.max?.value ?? '—'} · ${t('Std dev', 'الانحراف المعياري')} ${stats.stdev ?? '—'}`,
      `${t('Trend', 'الاتجاه')}: ${dir}${stats.trend.changePercent !== null ? ` (${stats.trend.changePercent}%)` : ''}`,
      stats.anomalies.length
        ? `${t('Anomalies', 'القيم الشاذة')}: ${stats.anomalies.map((a) => `${a.value} (z=${a.zScore})`).join(', ')}`
        : t('No anomalies (|z| ≥ 2).', 'لا قيم شاذة (|z| ≥ 2).'),
      stats.topValues.length ? `${t('Top values', 'أعلى القيم')}: ${stats.topValues.map((v) => v.value).join(', ')}` : '',
      stats.topText.length ? `${t('Most frequent text', 'النص الأكثر تكرارًا')}: ${stats.topText.map((v) => `${v.value} ×${v.count}`).join(', ')}` : '',
    ].filter(Boolean);
    const noteText = `${t('Local insights', 'رؤى محلية')} (${ctx.rangeLabel}): ${lines.join(' | ')}`;
    propose({
      title: t('Data insights (local)', 'رؤى البيانات (محلي)'),
      after: lines.join('\n'),
      note: t(
        `Computed locally from the selection. Accept inserts this as a note cell at ${ctx.targetCellLabel} (first empty cell below the range) — your data is not overwritten.`,
        `حُسبت محليًا من التحديد. القبول يدرجها كخلية ملاحظة في ${ctx.targetCellLabel} (أول خلية فارغة أسفل النطاق) — لا تُستبدل بياناتك.`,
      ),
      actions: [{ label: `${t('Accept — insert note at', 'قبول — إدراج ملاحظة في')} ${ctx.targetCellLabel}`, onAccept: () => props.onSheetInsertNote?.(noteText) }],
    });
  };

  const sheetAsk = () => {
    const ctx = sheetContext();
    const question = askInput.trim();
    if (!question) return;
    const answer = askData(question, ctx.values);
    const formulaByIntent: Partial<Record<typeof answer.intent, string>> = {
      total: `=SUM(${ctx.rangeLabel})`,
      average: `=AVERAGE(${ctx.rangeLabel})`,
      max: `=MAX(${ctx.rangeLabel})`,
      min: `=MIN(${ctx.rangeLabel})`,
      count: `=COUNT(${ctx.rangeLabel})`,
      median: `=MEDIAN(${ctx.rangeLabel})`,
    };
    const formula = formulaByIntent[answer.intent];
    const actions: Suggestion['actions'] = [];
    if (formula) actions.push({ label: `${t('Accept — insert formula at', 'قبول — إدراج الصيغة في')} ${ctx.targetCellLabel}`, onAccept: () => props.onSheetInsertFormula?.(formula) });
    actions.push({ label: `${t('Accept — insert answer note at', 'قبول — إدراج ملاحظة بالإجابة في')} ${ctx.targetCellLabel}`, onAccept: () => props.onSheetInsertNote?.(ar ? answer.answerAr : answer.answerEn) });
    propose({
      title: t('Ask your data (local)', 'اسأل بياناتك (محلي)'),
      after: `${ar ? answer.answerAr : answer.answerEn}${formula ? `\n${formula}` : ''}`,
      note: t('Answered locally from the selected range — no model was used.', 'أُجيب محليًا من النطاق المحدد — لم يُستخدم أي نموذج.'),
      actions,
    });
  };

  const sheetFormula = () => {
    const ctx = sheetContext();
    const description = formulaInput.trim();
    if (!description) return;
    const suggestionFormula = suggestFormula(description, ctx.rangeLabel);
    propose({
      title: t('Formula suggestion (local pattern)', 'اقتراح صيغة (نمط محلي)'),
      after: suggestionFormula.formula,
      note: `${ar ? suggestionFormula.explanationAr : suggestionFormula.explanationEn} ${t(
        `Accept inserts it at ${ctx.targetCellLabel} (first empty cell below the range).`,
        `القبول يدرجها في ${ctx.targetCellLabel} (أول خلية فارغة أسفل النطاق).`,
      )}`,
      actions: [{ label: `${t('Accept — insert at', 'قبول — إدراج في')} ${ctx.targetCellLabel}`, onAccept: () => props.onSheetInsertFormula?.(suggestionFormula.formula) }],
    });
  };

  const sheetChart = () => {
    const ctx = sheetContext();
    const stats = analyzeRange(ctx.values);
    const type: 'column' | 'line' | 'pie' = stats.trend.direction === 'up' || stats.trend.direction === 'down'
      ? 'line'
      : stats.textCount > 0 && stats.numericCount > 0 && stats.rows <= 8 ? 'pie' : 'column';
    const reason = type === 'line'
      ? t('The values show a trend, so a line chart fits.', 'تُظهر القيم اتجاهًا، لذا يناسبها مخطط خطي.')
      : type === 'pie'
        ? t('Few categories with values — a pie chart fits.', 'فئات قليلة مع قيم — يناسبها مخطط دائري.')
        : t('A column chart compares the values clearly.', 'المخطط العمودي يقارن القيم بوضوح.');
    propose({
      title: t('Chart suggestion (local)', 'اقتراح مخطط (محلي)'),
      after: `${t('Chart type', 'نوع المخطط')}: ${type} · ${t('Range', 'النطاق')}: ${ctx.rangeLabel}`,
      note: reason,
      actions: [{ label: t('Accept — insert chart', 'قبول — إدراج المخطط'), onAccept: () => props.onSheetInsertChart?.(type) }],
    });
  };

  // -------------------------------------------------------------- show
  const showContext = () => props.getShowContext?.() ?? { slide: {}, deck: [], deckTitle: '' };

  const showLayout = () => {
    const ctx = showContext();
    const layout = suggestSlideLayout(ctx.slide);
    propose({
      title: t('Layout suggestion (local)', 'اقتراح تخطيط (محلي)'),
      before: ctx.slide.layout ? `${t('Current layout', 'التخطيط الحالي')}: ${ctx.slide.layout}` : undefined,
      after: `${t('Suggested layout', 'التخطيط المقترح')}: ${layout.layoutId}`,
      note: `${ar ? layout.reasonAr : layout.reasonEn} ${t(
        'Accept changes only the layout type — existing elements are preserved.',
        'القبول يغيّر نوع التخطيط فقط — تبقى العناصر الحالية كما هي.',
      )}`,
      actions: [{ label: t('Accept — apply layout', 'قبول — تطبيق التخطيط'), onAccept: () => props.onShowApplyLayout?.(layout.layoutId) }],
    });
  };

  const showNotes = () => {
    const ctx = showContext();
    const draft = suggestSpeakerNotes(ctx.slide, ar ? 'ar' : 'en');
    if (!draft) { setError(t('Add slide text first.', 'أضف نصًا إلى الشريحة أولًا.')); return; }
    const existing = (ctx.slide.notes ?? '').trim();
    const merged = existing ? `${existing}\n${draft}` : draft;
    propose({
      title: t('Speaker notes draft (local, extractive)', 'مسودة ملاحظات المقدم (محلية، استخلاصية)'),
      before: existing || undefined,
      after: merged,
      note: t(
        'Built from the slide’s own sentences. Accept appends it to the current notes — nothing is replaced.',
        'بُنيت من جمل الشريحة نفسها. القبول يضيفها إلى الملاحظات الحالية — لا يُستبدل شيء.',
      ),
      actions: [{ label: t('Accept — append to notes', 'قبول — إضافة إلى الملاحظات'), onAccept: () => props.onShowApplyNotes?.(merged) }],
    });
  };

  const showDeckSummary = () => {
    const ctx = showContext();
    const deck = summariseDeck(ctx.deck, ar ? 'ar' : 'en');
    const existing = (ctx.slide.notes ?? '').trim();
    const merged = existing ? `${existing}\n${deck.summary}` : deck.summary;
    propose({
      title: t('Deck summary (local, extractive)', 'ملخص العرض (محلي، استخلاصي)'),
      after: [
        deck.summary,
        '',
        ...deck.perSlide.map((s) => `${s.index + 1}. ${s.title || t('Slide', 'شريحة')}${s.keyLine ? ` — ${s.keyLine}` : ''}`),
        deck.keywords.length ? `\n${t('Keywords', 'الكلمات المفتاحية')}: ${deck.keywords.map((k) => k.word).join(', ')}` : '',
      ].join('\n'),
      note: t(
        `${deck.slideCount} slides summarised locally from their own text. Accept appends the summary to this slide’s notes.`,
        `لُخّصت ${deck.slideCount} شريحة محليًا من نصها. القبول يضيف الملخص إلى ملاحظات هذه الشريحة.`,
      ),
      actions: [{ label: t('Accept — append summary to notes', 'قبول — إضافة الملخص إلى الملاحظات'), onAccept: () => props.onShowApplyNotes?.(merged) }],
    });
  };

  const showOutline = () => {
    const ctx = showContext();
    const title = outlineTitle.trim() || ctx.deckTitle;
    const outline = outlineFromTitle(title, ar ? 'ar' : 'en');
    propose({
      title: t('Outline skeleton (local template)', 'هيكل مخطط (قالب محلي)'),
      after: outline.slides.map((s, i) => `${i + 1}. ${s.title}\n${s.bullets.map((b) => `   • ${b}`).join('\n')}`).join('\n'),
      note: t(
        'Local structure template with placeholders — not generated content. Edit the bullets after inserting.',
        'قالب هيكل محلي مع عناصر نائبة — ليس محتوى مولّدًا. حرّر النقاط بعد الإدراج.',
      ),
      actions: [{ label: `${t('Accept — add', 'قبول — إضافة')} ${outline.slides.length} ${t('slides', 'شرائح')}`, onAccept: () => props.onShowAddSlides?.(outline.slides) }],
    });
  };

  // -------------------------------------------------------- generative
  const generativeDisabled = mode !== 'provider';
  const generativeReason = mode === 'checking'
    ? t('Checking AI provider status…', 'جارٍ التحقق من حالة مزوّد الذكاء الاصطناعي…')
    : t(
      'Needs a configured AI provider. An admin must set AI_PROVIDER, AI_API_KEY and AI_MODEL on the backend. Local tools above work without it.',
      'يتطلب مزوّد ذكاء اصطناعي مُهيّأ. يجب على المسؤول ضبط AI_PROVIDER وAI_API_KEY وAI_MODEL في الخادم. الأدوات المحلية أعلاه تعمل بدونه.',
    );

  const generativeButtons: Array<{ action: string; label: string; run: () => void }> = app === 'writer'
    ? [
      {
        action: 'writer.rewrite', label: t('Rewrite / improve (AI)', 'إعادة صياغة / تحسين (ذكاء اصطناعي)'),
        run: () => void runProvider('writer.rewrite', async () => {
          const { text, fromSelection } = writerSource();
          const out = await callProvider('writer.rewrite', { input: text });
          return { title: t('AI rewrite', 'إعادة صياغة بالذكاء الاصطناعي'), before: fromSelection ? text : undefined, after: out, actions: writerAcceptActions(out, fromSelection) };
        }),
      },
      {
        action: 'writer.expand', label: t('Continue writing (AI)', 'متابعة الكتابة (ذكاء اصطناعي)'),
        run: () => void runProvider('writer.expand', async () => {
          const { text } = writerSource();
          const out = await callProvider('writer.expand', { input: text });
          return { title: t('AI continuation', 'متابعة بالذكاء الاصطناعي'), after: out, actions: writerAcceptActions(out, false) };
        }),
      },
      {
        action: 'writer.translate', label: ar ? 'ترجمة إلى الإنجليزية (ذكاء اصطناعي)' : 'Translate to Arabic (AI)',
        run: () => void runProvider('writer.translate', async () => {
          const { text, fromSelection } = writerSource();
          const out = await callProvider('writer.translate', { input: text, targetLanguage: ar ? 'en' : 'ar' });
          return { title: t('AI translation', 'ترجمة بالذكاء الاصطناعي'), before: fromSelection ? text : undefined, after: out, actions: writerAcceptActions(out, fromSelection) };
        }),
      },
    ]
    : app === 'sheet'
      ? [{
        action: 'sheet.insights', label: t('Explain this data (AI)', 'شرح هذه البيانات (ذكاء اصطناعي)'),
        run: () => void runProvider('sheet.insights', async () => {
          const ctx = sheetContext();
          const out = await callProvider('sheet.insights', { prompt: `Explain the data in range ${ctx.rangeLabel}`, context: JSON.stringify(ctx.values.slice(0, 50)) });
          return {
            title: t('AI explanation', 'شرح بالذكاء الاصطناعي'), after: out,
            note: t(`Accept inserts it as a note cell at ${ctx.targetCellLabel}.`, `القبول يدرجه كخلية ملاحظة في ${ctx.targetCellLabel}.`),
            actions: [{ label: `${t('Accept — insert note at', 'قبول — إدراج ملاحظة في')} ${ctx.targetCellLabel}`, onAccept: () => props.onSheetInsertNote?.(out) }],
          };
        }),
      }]
      : [
        {
          action: 'show.outline', label: t('Generate outline (AI)', 'توليد مخطط (ذكاء اصطناعي)'),
          run: () => void runProvider('show.outline', async () => {
            const ctx = showContext();
            const out = await callProvider('show.outline', { prompt: outlineTitle.trim() || ctx.deckTitle });
            const slides = parseProviderOutline(out);
            return {
              title: t('AI outline', 'مخطط بالذكاء الاصطناعي'), after: out,
              actions: slides.length ? [{ label: `${t('Accept — add', 'قبول — إضافة')} ${slides.length} ${t('slides', 'شرائح')}`, onAccept: () => props.onShowAddSlides?.(slides) }] : [],
            };
          }),
        },
        {
          action: 'show.notes', label: t('Improve speaker notes (AI)', 'تحسين ملاحظات المقدم (ذكاء اصطناعي)'),
          run: () => void runProvider('show.notes', async () => {
            const ctx = showContext();
            const out = await callProvider('show.notes', { input: ctx.slide.notes ?? '', context: [ctx.slide.title ?? '', ctx.slide.text ?? ''].filter(Boolean).join('\n') });
            return {
              title: t('AI speaker notes', 'ملاحظات مقدم بالذكاء الاصطناعي'),
              before: (ctx.slide.notes ?? '').trim() || undefined, after: out,
              actions: [{ label: t('Accept — replace notes', 'قبول — استبدال الملاحظات'), onAccept: () => props.onShowApplyNotes?.(out) }],
            };
          }),
        },
      ];

  const localButtons: Array<{ label: string; run: () => void }> = app === 'writer'
    ? [
      { label: t('Summarise (local)', 'تلخيص (محلي)'), run: writerSummarise },
      { label: t('Readability (local)', 'قابلية القراءة (محلي)'), run: writerReadability },
      { label: t('Keywords (local)', 'الكلمات المفتاحية (محلي)'), run: writerKeywords },
      { label: t('Grammar & style (local)', 'النحو والأسلوب (محلي)'), run: writerGrammar },
    ]
    : app === 'sheet'
      ? [
        { label: t('Data insights (local)', 'رؤى البيانات (محلي)'), run: sheetInsights },
        { label: t('Suggest chart (local)', 'اقتراح مخطط (محلي)'), run: sheetChart },
      ]
      : [
        { label: t('Suggest layout (local)', 'اقتراح تخطيط (محلي)'), run: showLayout },
        { label: t('Speaker notes draft (local)', 'مسودة ملاحظات المقدم (محلي)'), run: showNotes },
        { label: t('Summarise deck (local)', 'تلخيص العرض (محلي)'), run: showDeckSummary },
      ];

  return (
    <aside className="ai-panel" dir={ar ? 'rtl' : 'ltr'} aria-label={t('AI assistant', 'مساعد الذكاء الاصطناعي')} data-ai-assistant={app}>
      <style>{AI_PANEL_CSS}</style>
      <div className="ai-head">
        <span className="ai-title">{t('AI assistant', 'مساعد الذكاء الاصطناعي')}</span>
        <span className={`ai-badge ai-badge-${mode}`} data-ai-mode={mode}>
          {mode === 'provider'
            ? `${t('AI provider', 'مزوّد ذكاء اصطناعي')}${providerLabel ? ` · ${providerLabel}` : ''}`
            : mode === 'checking'
              ? t('Checking…', 'جارٍ التحقق…')
              : t('Local mode — no AI provider', 'الوضع المحلي — لا مزوّد ذكاء اصطناعي')}
        </span>
        <button type="button" className="ai-close" onClick={onClose} aria-label={t('Close AI assistant', 'إغلاق مساعد الذكاء الاصطناعي')}>×</button>
      </div>
      {statusNote ? <p className="ai-note">{statusNote}</p> : null}
      <p className="ai-note">
        {mode === 'provider'
          ? t('Local tools run on this device; AI actions use the configured provider. Every suggestion needs your Accept.', 'الأدوات المحلية تعمل على هذا الجهاز؛ إجراءات الذكاء الاصطناعي تستخدم المزوّد المُهيّأ. كل اقتراح يحتاج قبولك.')
          : t('Local tools run on this device and are labelled “local” — they do not generate new text. Every suggestion needs your Accept.', 'الأدوات المحلية تعمل على هذا الجهاز وموسومة «محلي» — لا تولّد نصًا جديدًا. كل اقتراح يحتاج قبولك.')}
      </p>

      <div className="ai-actions">
        {localButtons.map((b) => (
          <button key={b.label} type="button" className="ai-btn" onClick={b.run}>{b.label}</button>
        ))}
      </div>

      {app === 'sheet' ? (
        <div className="ai-form">
          <label>
            {t('Ask your data (local)', 'اسأل بياناتك (محلي)')}
            <span className="ai-row">
              <input value={askInput} onChange={(e) => setAskInput(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') sheetAsk(); }}
                placeholder={t('e.g. What is the total? / trend / anomalies', 'مثال: ما المجموع؟ / الاتجاه / القيم الشاذة')} />
              <button type="button" className="ai-btn" onClick={sheetAsk}>{t('Ask', 'اسأل')}</button>
            </span>
          </label>
          <label>
            {t('Describe a formula (local)', 'صف صيغة (محلي)')}
            <span className="ai-row">
              <input value={formulaInput} onChange={(e) => setFormulaInput(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') sheetFormula(); }}
                placeholder={t('e.g. count if greater than 100', 'مثال: عدد القيم الأكبر من 100')} />
              <button type="button" className="ai-btn" onClick={sheetFormula}>{t('Suggest', 'اقترح')}</button>
            </span>
          </label>
        </div>
      ) : null}

      {app === 'show' ? (
        <div className="ai-form">
          <label>
            {t('Outline from title (local skeleton)', 'مخطط من العنوان (هيكل محلي)')}
            <span className="ai-row">
              <input value={outlineTitle} onChange={(e) => setOutlineTitle(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') showOutline(); }}
                placeholder={t('Presentation title…', 'عنوان العرض…')} />
              <button type="button" className="ai-btn" onClick={showOutline}>{t('Outline', 'مخطط')}</button>
            </span>
          </label>
        </div>
      ) : null}

      <div className="ai-actions ai-generative">
        {generativeButtons.map((b) => (
          <button key={b.action} type="button" className="ai-btn ai-btn-ai" disabled={generativeDisabled || busy === b.action}
            title={generativeDisabled ? generativeReason : undefined} onClick={b.run}>
            {busy === b.action ? t('Working…', 'جارٍ العمل…') : b.label}
          </button>
        ))}
      </div>
      {generativeDisabled ? <p className="ai-note ai-admin-note">{generativeReason}</p> : null}

      {error ? <p className="ai-error" role="alert">{error}</p> : null}

      {grammar ? (
        <section className="ai-card" aria-label={t('Grammar and style suggestions', 'اقتراحات النحو والأسلوب')}>
          <h3>{t('Grammar & style (local)', 'النحو والأسلوب (محلي)')} — {grammar.scope === 'selection' ? t('selection', 'التحديد') : t('current paragraph', 'الفقرة الحالية')}</h3>
          {grammar.issues.length === 0
            ? <p>{t('No local grammar/style issues found.', 'لا توجد مشكلات نحو/أسلوب محلية.')}</p>
            : grammar.issues.map((issue) => (
              <div key={issue.id} className="ai-issue">
                <div className="ai-issue-head">{ar ? issue.messageAr : issue.messageEn}</div>
                <div className="ai-diff" dir="auto">
                  <del>{issue.original}</del>{issue.replacement !== null ? <> → <ins>{issue.replacement || '∅'}</ins></> : null}
                </div>
                {issue.replacement !== null ? (
                  <span className="ai-row">
                    <button type="button" className="ai-btn ai-btn-accept" onClick={() => acceptGrammarFix(issue)}>{t('Accept fix', 'قبول الإصلاح')}</button>
                    <button type="button" className="ai-btn" onClick={() => setGrammar({ ...grammar, issues: grammar.issues.filter((i) => i.id !== issue.id) })}>{t('Reject', 'رفض')}</button>
                  </span>
                ) : <p className="ai-note">{t('Needs a manual rewrite — no automatic fix.', 'يحتاج إعادة صياغة يدوية — لا إصلاح تلقائي.')}</p>}
              </div>
            ))}
          <button type="button" className="ai-btn" onClick={() => setGrammar(null)}>{t('Close suggestions', 'إغلاق الاقتراحات')}</button>
        </section>
      ) : null}

      {info ? (
        <section className="ai-card">
          <h3>{info.title}</h3>
          {info.body}
          <button type="button" className="ai-btn" onClick={() => setInfo(null)}>{t('Dismiss', 'إخفاء')}</button>
        </section>
      ) : null}

      {suggestion ? (
        <section className="ai-card ai-suggestion" aria-label={t('Suggestion preview', 'معاينة الاقتراح')}>
          <h3>{suggestion.title}</h3>
          {suggestion.before ? (
            <div className="ai-diff" dir="auto" aria-label={t('Preview diff', 'معاينة الفروق')}>
              {diffWords(suggestion.before, suggestion.after).map((part, i) => (
                part.type === 'same' ? <span key={i}>{part.text}</span>
                  : part.type === 'remove' ? <del key={i}>{part.text}</del>
                    : <ins key={i}>{part.text}</ins>
              ))}
            </div>
          ) : (
            <pre className="ai-preview" dir="auto">{suggestion.after}</pre>
          )}
          {suggestion.note ? <p className="ai-note">{suggestion.note}</p> : null}
          <div className="ai-row ai-accept-row">
            {suggestion.actions.map((action) => (
              <button key={action.label} type="button" className="ai-btn ai-btn-accept"
                onClick={() => { action.onAccept(); setSuggestion(null); }}>
                {action.label}
              </button>
            ))}
            <button type="button" className="ai-btn" onClick={() => setSuggestion(null)}>{t('Reject', 'رفض')}</button>
          </div>
        </section>
      ) : null}
    </aside>
  );
}

const AI_PANEL_CSS = `
.ai-panel{--ai-surface:var(--wz-surface,#fff);--ai-text:var(--wz-text,#212121);--ai-muted:var(--wz-muted,#5f6b7a);--ai-line:var(--wz-line,#e3e6ea);--ai-hover:var(--wz-hover,#f3f5f7);--ai-accent:var(--wz-accent,#2c66dd);
 display:flex;flex-direction:column;gap:10px;padding:12px;min-height:0;overflow-y:auto;background:var(--ai-surface);color:var(--ai-text);font-size:13px;line-height:1.5}
.ai-head{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.ai-title{font-weight:700;font-size:14px}
.ai-badge{font-size:11px;padding:2px 8px;border-radius:999px;border:1px solid var(--ai-line);color:var(--ai-muted)}
.ai-badge-provider{border-color:var(--ai-accent);color:var(--ai-accent)}
.ai-close{margin-inline-start:auto;border:0;background:transparent;font-size:18px;line-height:1;cursor:pointer;color:var(--ai-muted);min-width:32px;min-height:32px}
.ai-note{color:var(--ai-muted);font-size:12px;margin:0}
.ai-admin-note{border:1px dashed var(--ai-line);border-radius:6px;padding:6px 8px}
.ai-actions{display:flex;flex-wrap:wrap;gap:6px}
.ai-btn{border:1px solid var(--ai-line);background:var(--ai-surface);color:var(--ai-text);border-radius:6px;padding:6px 10px;cursor:pointer;font:inherit;font-size:12px;min-height:36px}
.ai-btn:hover:not(:disabled){background:var(--ai-hover)}
.ai-btn:disabled{opacity:.45;cursor:not-allowed}
.ai-btn-accept{background:var(--ai-accent);border-color:var(--ai-accent);color:#fff}
.ai-btn-accept:hover:not(:disabled){background:var(--ai-accent);filter:brightness(1.08)}
.ai-form{display:flex;flex-direction:column;gap:8px}
.ai-form label{display:flex;flex-direction:column;gap:4px;font-size:12px;font-weight:600}
.ai-row{display:flex;gap:6px;align-items:center;flex-wrap:wrap}
.ai-row input{flex:1 1 140px;min-width:0;border:1px solid var(--ai-line);border-radius:6px;padding:7px 9px;background:var(--ai-surface);color:var(--ai-text);font:inherit;font-size:13px;min-height:36px}
.ai-card{border:1px solid var(--ai-line);border-radius:8px;padding:10px;display:flex;flex-direction:column;gap:8px}
.ai-card h3{margin:0;font-size:13px}
.ai-preview{white-space:pre-wrap;word-break:break-word;margin:0;font:inherit;font-size:13px;background:var(--ai-hover);border-radius:6px;padding:8px;max-height:300px;overflow:auto}
.ai-diff{white-space:pre-wrap;word-break:break-word;background:var(--ai-hover);border-radius:6px;padding:8px;max-height:300px;overflow:auto}
.ai-diff del{background:rgba(220,38,38,.18);text-decoration:line-through}
.ai-diff ins{background:rgba(22,163,74,.2);text-decoration:none}
.ai-issue{border-top:1px solid var(--ai-line);padding-top:8px;display:flex;flex-direction:column;gap:6px}
.ai-issue-head{font-weight:600;font-size:12px}
.ai-metrics{display:flex;flex-direction:column;gap:4px}
.ai-cloud{display:flex;flex-wrap:wrap;gap:4px 10px;align-items:baseline;line-height:1.25}
.ai-error{color:#b91c1c;margin:0;font-size:12px}
html[data-theme="dark"] .ai-error{color:#fca5a5}
.ai-accept-row{margin-top:2px}
@media (max-width:767px){.ai-panel{max-height:62dvh;padding-bottom:calc(12px + env(safe-area-inset-bottom,0px))}.ai-btn{min-height:44px}.ai-row input{min-height:44px}}
`;

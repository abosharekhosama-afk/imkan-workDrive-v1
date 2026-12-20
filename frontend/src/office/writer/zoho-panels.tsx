'use client';

/**
 * Writer toolbar + right-rail inspector panels for the Zoho Office shell
 * (OfficeZohoShell). Pure presentation: every control calls a handler the
 * Writer page already owns (existing engine/state), nothing here invents
 * document operations. Arabic/English via the `ar` flag; the toolbar is a
 * single dense row that scrolls internally so the page never overflows
 * horizontally on a phone.
 */
import type { ReactNode } from 'react';
import type { WriterParagraphStyle } from './commands';
import type { WriterBlockType } from './model';

export type { WriterParagraphStyle };

function t(ar: boolean, en: string, arText: string) {
  return ar ? arText : en;
}

export const WRITER_PARAGRAPH_STYLES: Array<{
  id: WriterParagraphStyle;
  en: string;
  ar: string;
  previewClass: string;
}> = [
  { id: 'paragraph', en: 'Normal', ar: 'عادي', previewClass: 'text-sm' },
  { id: 'title', en: 'Title', ar: 'العنوان الرئيسي', previewClass: 'text-2xl font-bold leading-tight' },
  { id: 'subtitle', en: 'Subtitle', ar: 'عنوان فرعي', previewClass: 'text-lg text-slate-600 leading-tight' },
  { id: 'heading1', en: 'Heading 1', ar: 'عنوان 1', previewClass: 'text-xl font-bold leading-tight' },
  { id: 'heading2', en: 'Heading 2', ar: 'عنوان 2', previewClass: 'text-lg font-bold leading-tight' },
  { id: 'heading3', en: 'Heading 3', ar: 'عنوان 3', previewClass: 'text-base font-semibold leading-tight' },
  { id: 'quote', en: 'Quote', ar: 'اقتباس', previewClass: 'border-s-4 border-slate-300 ps-3 text-base italic text-slate-600' },
  { id: 'code', en: 'Code', ar: 'شيفرة', previewClass: 'rounded bg-slate-100 px-2 py-1 font-mono text-[13px] text-slate-800' },
];

export type WriterSelectionState = {
  fontFamily: string;
  fontSize: number;
  color: string;
  highlight: string;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
  superscript: boolean;
  subscript: boolean;
};

type ToolbarProps = {
  ar: boolean;
  activeType?: WriterBlockType | null;
  selectionState: WriterSelectionState;
  canUndo: boolean;
  canRedo: boolean;
  presence?: ReactNode;
  onUndo: () => void;
  onRedo: () => void;
  onStyle: (style: WriterParagraphStyle) => void;
  onFontFamily: (value: string) => void;
  onFontSize: (value: number) => void;
  onBold: () => void;
  onItalic: () => void;
  onUnderline: () => void;
  onStrike: () => void;
  onColor: (value: string) => void;
  onHighlight: (value: string) => void;
  onSuperscript: () => void;
  onSubscript: () => void;
  onClearFormatting: () => void;
  onAlign: (align: 'start' | 'center' | 'end' | 'justify') => void;
  onList: (ordered: boolean) => void;
  onIndent: () => void;
  onOutdent: () => void;
  onLink: () => void;
  onImage: () => void;
  onTable: () => void;
  onComment: () => void;
  onFind: () => void;
};

const FONTS = ['Arial', 'Tahoma', 'Roboto', 'Times New Roman', 'Georgia', 'Courier New'];
const SIZES = [9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 32, 36, 48];

export function WriterZohoToolbar(props: ToolbarProps) {
  const { ar, selectionState } = props;
  const styleValue = WRITER_PARAGRAPH_STYLES.some((s) => s.id === props.activeType)
    ? (props.activeType as WriterParagraphStyle)
    : 'paragraph';
  const btn =
    'flex h-8 min-w-8 shrink-0 items-center justify-center rounded px-1.5 text-[13px] text-slate-700 hover:bg-slate-100 disabled:opacity-35 disabled:hover:bg-transparent';
  const activeBtn = 'bg-blue-50 text-blue-700';
  const sep = <span aria-hidden className="mx-1 h-6 w-px shrink-0 bg-slate-200" />;
  // Keep the editor selection alive while clicking toolbar controls.
  const keep = (fn: () => void) => ({
    onMouseDown: (e: React.MouseEvent) => e.preventDefault(),
    onClick: fn,
  });

  return (
    <div
      data-writer-zoho-toolbar
      className="flex min-w-0 max-w-full flex-1 items-center gap-0.5 overflow-x-auto px-2 py-1 print:hidden"
      role="toolbar"
      aria-label={t(ar, 'Writer toolbar', 'شريط أدوات Writer')}
    >
      <button type="button" className={btn} disabled={!props.canUndo} title={t(ar, 'Undo (Ctrl+Z)', 'تراجع (Ctrl+Z)')} {...keep(props.onUndo)}>↩</button>
      <button type="button" className={btn} disabled={!props.canRedo} title={t(ar, 'Redo (Ctrl+Y)', 'إعادة (Ctrl+Y)')} {...keep(props.onRedo)}>↪</button>
      {sep}
      <select
        aria-label={t(ar, 'Paragraph style', 'نمط الفقرة')}
        disabled={props.activeType === 'table' || props.activeType === 'image' || props.activeType === 'page-break'}
        title={props.activeType === 'table' || props.activeType === 'image' || props.activeType === 'page-break' ? t(ar, 'Select a text paragraph to apply a style', 'حدّد فقرة نصية لتطبيق نمط') : undefined}
        value={styleValue}
        onChange={(e) => props.onStyle(e.target.value as WriterParagraphStyle)}
        className="h-8 w-28 shrink-0 rounded border border-slate-200 bg-white px-1.5 text-xs"
      >
        {WRITER_PARAGRAPH_STYLES.map((s) => (
          <option key={s.id} value={s.id}>{t(ar, s.en, s.ar)}</option>
        ))}
      </select>
      <select
        aria-label={t(ar, 'Font', 'الخط')}
        value={FONTS.includes(selectionState.fontFamily) ? selectionState.fontFamily : 'Arial'}
        onChange={(e) => props.onFontFamily(e.target.value)}
        className="h-8 w-28 shrink-0 rounded border border-slate-200 bg-white px-1.5 text-xs"
      >
        {FONTS.map((f) => <option key={f} value={f}>{f}</option>)}
      </select>
      <select
        aria-label={t(ar, 'Font size', 'حجم الخط')}
        value={SIZES.includes(selectionState.fontSize) ? selectionState.fontSize : 12}
        onChange={(e) => props.onFontSize(Number(e.target.value))}
        className="h-8 w-16 shrink-0 rounded border border-slate-200 bg-white px-1.5 text-xs"
      >
        {SIZES.map((n) => <option key={n} value={n}>{n}</option>)}
      </select>
      {sep}
      <button type="button" className={`${btn} font-bold ${selectionState.bold ? activeBtn : ''}`} title={t(ar, 'Bold (Ctrl+B)', 'عريض (Ctrl+B)')} {...keep(props.onBold)}>B</button>
      <button type="button" className={`${btn} italic ${selectionState.italic ? activeBtn : ''}`} title={t(ar, 'Italic (Ctrl+I)', 'مائل (Ctrl+I)')} {...keep(props.onItalic)}>I</button>
      <button type="button" className={`${btn} underline ${selectionState.underline ? activeBtn : ''}`} title={t(ar, 'Underline (Ctrl+U)', 'تسطير (Ctrl+U)')} {...keep(props.onUnderline)}>U</button>
      <button type="button" className={`${btn} line-through ${selectionState.strike ? activeBtn : ''}`} title={t(ar, 'Strikethrough', 'يتوسطه خط')} {...keep(props.onStrike)}>S</button>
      <label className="flex shrink-0 items-center" title={t(ar, 'Text colour', 'لون النص')}>
        <span aria-hidden className="px-0.5 text-[13px] font-semibold text-slate-700">A</span>
        <input type="color" aria-label={t(ar, 'Text colour', 'لون النص')} value={/^#[0-9a-f]{6}$/i.test(selectionState.color) ? selectionState.color : '#222222'} onChange={(e) => props.onColor(e.target.value)} className="h-6 w-6 cursor-pointer border-0 bg-transparent p-0" />
      </label>
      <label className="flex shrink-0 items-center" title={t(ar, 'Highlight', 'تمييز')}>
        <span aria-hidden className="rounded-sm bg-yellow-200 px-0.5 text-[13px] text-slate-700">A</span>
        <input type="color" aria-label={t(ar, 'Highlight', 'تمييز')} value={/^#[0-9a-f]{6}$/i.test(selectionState.highlight) ? selectionState.highlight : '#ffe86a'} onChange={(e) => props.onHighlight(e.target.value)} className="h-6 w-6 cursor-pointer border-0 bg-transparent p-0" />
      </label>
      <button type="button" className={`${btn} ${selectionState.superscript ? activeBtn : ''}`} title={t(ar, 'Superscript', 'مرتفع')} {...keep(props.onSuperscript)}>x²</button>
      <button type="button" className={`${btn} ${selectionState.subscript ? activeBtn : ''}`} title={t(ar, 'Subscript', 'منخفض')} {...keep(props.onSubscript)}>x₂</button>
      <button type="button" className={btn} title={t(ar, 'Clear formatting', 'مسح التنسيق')} {...keep(props.onClearFormatting)}>⌫</button>
      {sep}
      <button type="button" className={btn} title={t(ar, 'Align start', 'محاذاة للبداية')} {...keep(() => props.onAlign('start'))}>☰</button>
      <button type="button" className={btn} title={t(ar, 'Align centre', 'توسيط')} {...keep(() => props.onAlign('center'))}>≡</button>
      <button type="button" className={btn} title={t(ar, 'Align end', 'محاذاة للنهاية')} {...keep(() => props.onAlign('end'))}>☰</button>
      <button type="button" className={btn} title={t(ar, 'Justify', 'ضبط')} {...keep(() => props.onAlign('justify'))}>▤</button>
      <button type="button" className={btn} title={t(ar, 'Bulleted list', 'قائمة نقطية')} {...keep(() => props.onList(false))}>•☰</button>
      <button type="button" className={btn} title={t(ar, 'Numbered list', 'قائمة مرقمة')} {...keep(() => props.onList(true))}>1☰</button>
      <button type="button" className={btn} title={t(ar, 'Decrease indent', 'تقليل المسافة البادئة')} {...keep(props.onOutdent)}>⇤</button>
      <button type="button" className={btn} title={t(ar, 'Increase indent', 'زيادة المسافة البادئة')} {...keep(props.onIndent)}>⇥</button>
      {sep}
      <button type="button" className={btn} title={t(ar, 'Insert link', 'إدراج رابط')} {...keep(props.onLink)}>⛓</button>
      <button type="button" className={btn} title={t(ar, 'Insert image', 'إدراج صورة')} {...keep(props.onImage)}>▦</button>
      <button type="button" className={btn} title={t(ar, 'Insert table', 'إدراج جدول')} {...keep(props.onTable)}>⊞</button>
      <button type="button" className={btn} title={t(ar, 'Comments', 'التعليقات')} {...keep(props.onComment)}>✎</button>
      <button type="button" className={btn} title={t(ar, 'Find & replace (Ctrl+F)', 'بحث واستبدال (Ctrl+F)')} {...keep(props.onFind)}>⌕</button>
      {props.presence ? <span className="ms-auto hidden shrink-0 items-center ps-3 lg:flex">{props.presence}</span> : null}
    </div>
  );
}

export function WriterStylesPanel(props: {
  ar: boolean;
  activeType?: WriterBlockType | null;
  onStyle: (style: WriterParagraphStyle) => void;
  title: string;
  words: number;
  chars: number;
  pages: number;
  revision: number;
  pageSize: string;
  orientation: string;
  trackChanges: boolean;
  onPageSetup: () => void;
  onHeaderFooter: () => void;
  onProperties: () => void;
}) {
  const { ar } = props;
  const row = 'flex items-center justify-between gap-3 py-1 text-xs';
  return (
    <section data-writer-styles-panel className="w-full min-w-0 space-y-4 p-3 print:hidden" aria-label={t(ar, 'Properties and styles', 'الخصائص والأنماط')}>
      <div>
        <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{t(ar, 'Paragraph styles', 'أنماط الفقرات')}</h2>
        <div className="space-y-1">
          {WRITER_PARAGRAPH_STYLES.map((s) => (
            <button
              key={s.id}
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => props.onStyle(s.id)}
              aria-pressed={props.activeType === s.id}
              className={`block w-full rounded-md border px-3 py-2 text-start hover:bg-slate-50 ${props.activeType === s.id ? 'border-blue-300 bg-blue-50' : 'border-slate-200 bg-white'}`}
            >
              <span className={s.previewClass}>{t(ar, s.en, s.ar)}</span>
            </button>
          ))}
        </div>
      </div>
      <div>
        <h2 className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">{t(ar, 'Document', 'المستند')}</h2>
        <div className="rounded-md border border-slate-200 bg-white px-3 py-2">
          <div className={row}><span className="text-slate-500">{t(ar, 'Title', 'العنوان')}</span><span className="min-w-0 truncate font-medium">{props.title}</span></div>
          <div className={row}><span className="text-slate-500">{t(ar, 'Words / characters', 'الكلمات / الأحرف')}</span><span>{props.words} / {props.chars}</span></div>
          <div className={row}><span className="text-slate-500">{t(ar, 'Pages', 'الصفحات')}</span><span>{props.pages}</span></div>
          <div className={row}><span className="text-slate-500">{t(ar, 'Revision', 'المراجعة')}</span><span>{props.revision}</span></div>
          <div className={row}><span className="text-slate-500">{t(ar, 'Page', 'الصفحة')}</span><span>{props.pageSize} · {props.orientation}</span></div>
          <div className={row}><span className="text-slate-500">{t(ar, 'Track changes', 'تتبع التغييرات')}</span><span>{props.trackChanges ? t(ar, 'On', 'مفعّل') : t(ar, 'Off', 'متوقف')}</span></div>
        </div>
        <div className="mt-2 flex flex-wrap gap-2">
          <button type="button" onClick={props.onProperties} className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs hover:bg-slate-50">{t(ar, 'Properties…', 'الخصائص…')}</button>
          <button type="button" onClick={props.onPageSetup} className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs hover:bg-slate-50">{t(ar, 'Page setup…', 'إعداد الصفحة…')}</button>
          <button type="button" onClick={props.onHeaderFooter} className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs hover:bg-slate-50">{t(ar, 'Header / footer…', 'الرأس / التذييل…')}</button>
        </div>
      </div>
    </section>
  );
}

export type WriterVersionItem = { id: string; versionNumber: number; label?: string | null; createdAt: string };
export type WriterSnapshotItem = { id: string; revision: number; title: string; createdAt: string };

export function WriterHistoryPanel(props: {
  ar: boolean;
  versions: WriterVersionItem[];
  snapshots: WriterSnapshotItem[];
  loading: boolean;
  onReload: () => void;
  onRestore: (versionId: string) => void;
  onSnapshot: () => void;
  onCompare: (snapshotId: string) => void;
}) {
  const { ar } = props;
  return (
    <section data-writer-history-panel className="w-full min-w-0 space-y-4 p-3 print:hidden" aria-label={t(ar, 'History and versions', 'السجل والإصدارات')}>
      <div>
        <div className="mb-2 flex items-center justify-between gap-2">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500">{t(ar, 'Saved versions', 'الإصدارات المحفوظة')}</h2>
          <button type="button" onClick={props.onReload} disabled={props.loading} className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] hover:bg-slate-50 disabled:opacity-40">
            {props.loading ? t(ar, 'Loading…', 'جارٍ التحميل…') : t(ar, 'Refresh', 'تحديث')}
          </button>
        </div>
        {props.versions.length === 0 ? (
          <p className="text-xs text-slate-400">{props.loading ? t(ar, 'Loading versions…', 'جارٍ تحميل الإصدارات…') : t(ar, 'No saved versions yet.', 'لا توجد إصدارات محفوظة بعد.')}</p>
        ) : (
          <div className="space-y-2">
            {props.versions.map((version) => (
              <div key={version.id} className="flex items-center justify-between gap-3 rounded-md border border-slate-200 bg-white px-3 py-2">
                <div className="min-w-0">
                  <div className="truncate text-xs font-medium">v{version.versionNumber}{version.label ? ` · ${version.label}` : ''}</div>
                  <div className="text-[11px] text-slate-500">{new Date(version.createdAt).toLocaleString()}</div>
                </div>
                <button type="button" onClick={() => props.onRestore(version.id)} className="shrink-0 rounded-md bg-blue-600 px-3 py-1.5 text-xs text-white hover:bg-blue-700">{t(ar, 'Restore', 'استعادة')}</button>
              </div>
            ))}
          </div>
        )}
      </div>
      <div>
        <div className="mb-2 flex items-center justify-between gap-2">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500">{t(ar, 'Review snapshots', 'لقطات المراجعة')}</h2>
          <button type="button" onClick={props.onSnapshot} className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] hover:bg-slate-50">{t(ar, 'Take snapshot', 'أخذ لقطة')}</button>
        </div>
        {props.snapshots.length === 0 ? (
          <p className="text-xs text-slate-400">{t(ar, 'No snapshots yet. Take one to compare later edits against it.', 'لا توجد لقطات بعد. خذ لقطة لمقارنة التعديلات اللاحقة بها.')}</p>
        ) : (
          <div className="space-y-2">
            {props.snapshots.slice().reverse().map((snapshot) => (
              <div key={snapshot.id} className="flex items-center justify-between gap-3 rounded-md border border-slate-200 bg-white px-3 py-2">
                <div className="min-w-0">
                  <div className="truncate text-xs font-medium">{t(ar, 'Revision', 'المراجعة')} {snapshot.revision}</div>
                  <div className="text-[11px] text-slate-500">{new Date(snapshot.createdAt).toLocaleString()}</div>
                </div>
                <button type="button" onClick={() => props.onCompare(snapshot.id)} className="shrink-0 rounded-md border border-slate-200 px-3 py-1.5 text-xs hover:bg-slate-50">{t(ar, 'Compare', 'مقارنة')}</button>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

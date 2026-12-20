'use client';

/**
 * Mobile editor pattern for IMKAN Office (phone widths only):
 * a fixed bottom toolbar with the key operations per app, bottom-sheet
 * panels (format / slide navigation / speaker notes), and for Show a
 * horizontal slide thumbnail strip above the toolbar. The inspector itself
 * becomes a bottom sheet via office-zoho.css. Touch targets are >= 40px.
 * Colours follow the shell tokens so light/dark both work.
 */
import { useState, type ReactNode } from 'react';

type OfficeType = 'WRITER' | 'SHEET' | 'SHOW';

export type OfficeMobileSlideThumb = { id: string; title: string; background?: string };

export type OfficeMobileProps = {
  type: OfficeType;
  ar?: boolean;
  undo?: () => void;
  redo?: () => void;
  save?: () => void;
  find?: () => void;
  bold?: () => void;
  italic?: () => void;
  underline?: () => void;
  navigation?: () => void;
  /** Opens the inspector (bottom sheet on phone) — the "Tools" button. */
  onPanel?: () => void;
  selectedCell?: string;
  formulaValue?: string;
  editingCell?: boolean;
  onFormulaChange?: (v: string) => void;
  onFormulaCommit?: (move?: 'enter' | 'tab' | 'shift-tab' | 'cancel') => void;
  onBeginCellEdit?: () => void;
  showIndex?: number;
  showCount?: number;
  onPrevSlide?: () => void;
  onNextSlide?: () => void;
  onPresent?: () => void;
  onEdit?: () => void;
  note?: string;
  onNoteChange?: (v: string) => void;
  slides?: OfficeMobileSlideThumb[];
  activeSlideId?: string;
  onSelectSlide?: (id: string) => void;
  extra?: ReactNode;
};

const surface = 'bg-[var(--wz-surface,#ffffff)] text-[var(--wz-text,#212121)] border-[var(--wz-line,#e3e6ea)]';

export function OfficeMobile({
  type, ar = false, undo, redo, save, find, bold, italic, underline, navigation, onPanel,
  selectedCell, formulaValue = '', onFormulaChange, onFormulaCommit, onBeginCellEdit,
  showIndex = 0, showCount = 0, onPrevSlide, onNextSlide, onPresent, onEdit,
  note = '', onNoteChange, slides, activeSlideId, onSelectSlide, extra,
}: OfficeMobileProps) {
  const [panel, setPanel] = useState<'main' | 'format' | 'nav' | 'notes'>('main');
  const isSheet = type === 'SHEET';
  const isShow = type === 'SHOW';
  const text = (en: string, arText: string) => (ar ? arText : en);
  const sheetBottom = isShow && slides?.length
    ? 'calc(118px + env(safe-area-inset-bottom, 0px))'
    : 'calc(62px + env(safe-area-inset-bottom, 0px))';
  const closeOnEscape = (event: React.KeyboardEvent) => {
    if (event.key === 'Escape') setPanel('main');
  };
  const panelHead = (label: string) => (
    <div className="mb-2 flex items-center justify-between text-xs font-semibold">
      <span>{label}</span>
      <button
        type="button"
        aria-label={text('Close panel', 'إغلاق اللوحة')}
        className="grid min-h-[40px] min-w-[40px] place-items-center rounded border border-[var(--wz-line,#e3e6ea)]"
        onClick={() => setPanel('main')}
      >
        ×
      </button>
    </div>
  );

  return (
    <>
      {isSheet ? (
        <div className={`sticky top-0 z-30 border-b px-2 py-1.5 shadow-sm md:hidden ${surface}`} dir={ar ? 'rtl' : 'ltr'}>
          <div className="flex items-center gap-1">
            <span className="flex min-h-[40px] w-14 shrink-0 items-center justify-center rounded border border-[var(--wz-line,#e3e6ea)] bg-[var(--wz-hover,#f3f5f7)] px-2 text-center font-mono text-[11px]">
              {selectedCell || 'A1'}
            </span>
            <input
              aria-label={text('Formula bar', 'شريط الصيغة')}
              className="min-h-[40px] min-w-0 flex-1 rounded border border-[var(--wz-line,#e3e6ea)] bg-transparent px-2 text-xs outline-none focus:ring-1"
              value={formulaValue}
              onFocus={onBeginCellEdit}
              onChange={(e) => onFormulaChange?.(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  onFormulaCommit?.();
                }
              }}
            />
            <button type="button" className="min-h-[40px] min-w-[40px] rounded border border-[var(--wz-line,#e3e6ea)] px-2 text-xs" onClick={() => onFormulaCommit?.()}>
              {text('Done', 'تم')}
            </button>
          </div>
        </div>
      ) : null}

      {isShow && panel === 'notes' ? (
        <div
          role="dialog"
          aria-label={text('Speaker notes', 'ملاحظات المقدم')}
          className={`fixed inset-x-0 z-40 max-h-[45dvh] rounded-t-2xl border-t p-3 shadow-2xl md:hidden ${surface}`}
          style={{ bottom: sheetBottom }}
          dir={ar ? 'rtl' : 'ltr'}
          onKeyDown={closeOnEscape}
        >
          {panelHead(text('Speaker notes', 'ملاحظات المقدم'))}
          <textarea
            aria-label={text('Speaker notes', 'ملاحظات المقدم')}
            className="h-28 w-full rounded border border-[var(--wz-line,#e3e6ea)] bg-transparent p-2 text-xs"
            value={note}
            onChange={(e) => onNoteChange?.(e.target.value)}
            placeholder={text('Add notes…', 'أضف ملاحظات…')}
          />
        </div>
      ) : null}

      {isShow && panel === 'nav' ? (
        <div
          role="dialog"
          aria-label={text('Slide navigation', 'تنقل الشرائح')}
          className={`fixed inset-x-0 z-40 max-h-[42dvh] overflow-auto rounded-t-2xl border-t p-3 shadow-2xl md:hidden ${surface}`}
          style={{ bottom: sheetBottom }}
          dir={ar ? 'rtl' : 'ltr'}
          onKeyDown={closeOnEscape}
        >
          {panelHead(text('Slide navigation', 'تنقل الشرائح'))}
          <div className="mb-2 grid grid-cols-2 gap-2">
            <button type="button" className="min-h-[44px] rounded border border-[var(--wz-line,#e3e6ea)] px-3 text-xs" onClick={onPrevSlide}>
              ← {text('Previous', 'السابق')}
            </button>
            <button type="button" className="min-h-[44px] rounded border border-[var(--wz-line,#e3e6ea)] px-3 text-xs" onClick={onNextSlide}>
              {text('Next', 'التالي')} →
            </button>
          </div>
          <div className="text-center text-[11px] text-[var(--wz-muted,#5f6b7a)]">
            {showIndex + 1} / {showCount}
          </div>
        </div>
      ) : null}

      {isSheet && panel === 'format' ? (
        <div
          role="dialog"
          aria-label={text('Format', 'تنسيق')}
          className={`fixed inset-x-0 z-40 rounded-t-2xl border-t p-2 shadow-2xl md:hidden ${surface}`}
          style={{ bottom: sheetBottom }}
          dir={ar ? 'rtl' : 'ltr'}
          onKeyDown={closeOnEscape}
        >
          <div className="grid grid-cols-3 gap-1">
            <button type="button" aria-label={text('Bold', 'عريض')} className="min-h-[44px] rounded border border-[var(--wz-line,#e3e6ea)] px-2 text-xs font-bold" onClick={bold}>B</button>
            <button type="button" aria-label={text('Italic', 'مائل')} className="min-h-[44px] rounded border border-[var(--wz-line,#e3e6ea)] px-2 text-xs italic" onClick={italic}>I</button>
            <button type="button" aria-label={text('Underline', 'تحته خط')} className="min-h-[44px] rounded border border-[var(--wz-line,#e3e6ea)] px-2 text-xs underline" onClick={underline}>U</button>
          </div>
        </div>
      ) : null}

      <div
        className={`fixed inset-x-0 bottom-0 z-50 border-t px-1 pb-[max(4px,env(safe-area-inset-bottom))] pt-1 shadow-[0_-4px_16px_rgba(15,23,42,.08)] md:hidden ${surface}`}
        dir={ar ? 'rtl' : 'ltr'}
      >
        {isShow && slides?.length ? (
          <div
            className="flex gap-1.5 overflow-x-auto px-1 pb-1.5"
            role="listbox"
            aria-label={text('Slides', 'الشرائح')}
            aria-orientation="horizontal"
          >
            {slides.map((slide, index) => (
              <button
                key={slide.id}
                type="button"
                role="option"
                aria-selected={slide.id === activeSlideId}
                aria-current={slide.id === activeSlideId ? 'true' : undefined}
                aria-label={`${index + 1} ${slide.title}`}
                className="relative h-11 w-[72px] shrink-0 overflow-hidden rounded border text-start"
                style={{
                  background: slide.background || '#ffffff',
                  borderColor: slide.id === activeSlideId ? 'var(--wz-accent,#c2410c)' : 'var(--wz-line,#e3e6ea)',
                  borderWidth: slide.id === activeSlideId ? 2 : 1,
                }}
                onClick={() => onSelectSlide?.(slide.id)}
              >
                <span className="absolute start-1 top-0.5 rounded bg-black/55 px-1 text-[9px] font-semibold text-white">
                  {index + 1}
                </span>{' '}
                <span className="absolute inset-x-1 bottom-0.5 truncate text-[9px] text-slate-700">
                  {slide.title}
                </span>
              </button>
            ))}
          </div>
        ) : null}
        <div className="flex items-center gap-1 overflow-x-auto" role="toolbar" aria-label={text('Editor actions', 'إجراءات المحرر')}>
          <button type="button" aria-label={text('Undo', 'تراجع')} className="mobile-office-btn" onClick={undo}>↶<span>{text('Undo', 'تراجع')}</span></button>
          <button type="button" aria-label={text('Redo', 'إعادة')} className="mobile-office-btn" onClick={redo}>↷<span>{text('Redo', 'إعادة')}</span></button>
          {type === 'WRITER' ? (
            <>
              <button type="button" aria-label={text('Bold', 'عريض')} className="mobile-office-btn" onClick={bold}>B<span>{text('Bold', 'عريض')}</span></button>
              <button type="button" aria-label={text('Italic', 'مائل')} className="mobile-office-btn" onClick={italic}><i>I</i><span>{text('Italic', 'مائل')}</span></button>
              <button type="button" aria-label={text('Underline', 'تحته خط')} className="mobile-office-btn" onClick={underline}><u>U</u><span>{text('Underline', 'تحته خط')}</span></button>
              <button type="button" aria-label={text('Find', 'بحث')} className="mobile-office-btn" onClick={find}>⌕<span>{text('Find', 'بحث')}</span></button>
              <button type="button" aria-label={text('Outline', 'المخطط')} className="mobile-office-btn" onClick={navigation}>☰<span>{text('Outline', 'المخطط')}</span></button>
            </>
          ) : null}
          {type === 'SHEET' ? (
            <>
              <button
                type="button"
                aria-label={text('Format', 'تنسيق')}
                aria-pressed={panel === 'format'}
                className={`mobile-office-btn ${panel === 'format' ? 'bg-[var(--wz-hover,#f3f5f7)]' : ''}`}
                onClick={() => setPanel(panel === 'format' ? 'main' : 'format')}
              >
                Aa<span>{text('Format', 'تنسيق')}</span>
              </button>
              <button type="button" aria-label={text('Edit cell', 'تحرير الخلية')} className="mobile-office-btn" onClick={onBeginCellEdit}>✎<span>{text('Edit cell', 'تحرير')}</span></button>
              <button type="button" aria-label={text('Find', 'بحث')} className="mobile-office-btn" onClick={find}>⌕<span>{text('Find', 'بحث')}</span></button>
            </>
          ) : null}
          {isShow ? (
            <>
              <button type="button" aria-label={text('Slides', 'شرائح')} aria-pressed={panel === 'nav'} className="mobile-office-btn" onClick={() => setPanel(panel === 'nav' ? 'main' : 'nav')}>☰<span>{text('Slides', 'شرائح')}</span></button>
              <button type="button" aria-label={text('Notes', 'ملاحظات')} aria-pressed={panel === 'notes'} className="mobile-office-btn" onClick={() => setPanel(panel === 'notes' ? 'main' : 'notes')}>▤<span>{text('Notes', 'ملاحظات')}</span></button>
              <button type="button" aria-label={text('Edit', 'تحرير')} className="mobile-office-btn" onClick={onEdit}>✎<span>{text('Edit', 'تحرير')}</span></button>
              <button type="button" aria-label={text('Present', 'عرض')} className="mobile-office-btn" onClick={onPresent}>▶<span>{text('Present', 'عرض')}</span></button>
            </>
          ) : null}
          {onPanel ? (
            <button type="button" aria-label={text('Tools', 'أدوات')} className="mobile-office-btn" onClick={onPanel}>◧<span>{text('Tools', 'أدوات')}</span></button>
          ) : null}
          <span className="flex-1" />
          {extra}
          <button type="button" aria-label={text('Save', 'حفظ')} className="mobile-office-btn" onClick={save}>▣<span>{text('Save', 'حفظ')}</span></button>
        </div>
      </div>
      <style jsx>{`
        .mobile-office-btn {
          display: flex;
          min-width: 52px;
          min-height: 48px;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 2px;
          border-radius: 7px;
          padding: 5px 6px;
          font-size: 15px;
          line-height: 1;
          color: var(--wz-muted, #5f6b7a);
          background: transparent;
          border: 0;
          cursor: pointer;
        }
        .mobile-office-btn span { font-size: 9px; white-space: nowrap; }
      `}</style>
    </>
  );
}

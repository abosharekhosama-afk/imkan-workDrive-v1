'use client';

import { useRef, useState } from 'react';
import type { ShowChartType, ShowElementType, ShowLayout, ShowShape } from './model';
import { SHOW_SHAPES, SHOW_SHAPE_LABELS, shapeClipPath, shapeBorderRadius } from './shapes';
import type { ShowDiagramKind } from './model';
import { ShowIcons } from './show-icons';

type Props = {
  ar: boolean;
  layout: ShowLayout;
  onLayout: (layout: ShowLayout) => void;
  onNewSlide: () => void;
  onDuplicateSlide: () => void;
  onAdd: (type: ShowElementType) => void;
  onAddShape: (shape: ShowShape) => void;
  onAddChart: (type: ShowChartType) => void;
  onAddDiagram: (kind: ShowDiagramKind) => void;
  onPresent: () => void;
};

const LAYOUTS: Array<{ id: ShowLayout; en: string; ar: string }> = [
  { id: 'blank', en: 'Blank', ar: 'فارغة' },
  { id: 'title', en: 'Title', ar: 'عنوان' },
  { id: 'title-content', en: 'Title + content', ar: 'عنوان ومحتوى' },
  { id: 'two-column', en: 'Two columns', ar: 'عمودان' },
  { id: 'image-text', en: 'Image + text', ar: 'صورة ونص' },
  { id: 'section-header', en: 'Section header', ar: 'عنوان قسم' },
  { id: 'quote', en: 'Quote', ar: 'اقتباس' },
];

function Btn({ label, icon, onClick }: { label: string; icon: React.ReactNode; onClick: () => void }) {
  return (
    <button type="button" className="show-insert-btn" title={label} aria-label={label} onClick={onClick}>
      <span className="show-insert-btn-icon">{icon}</span>
      <span>{label}</span>
    </button>
  );
}

function Drop({ label, icon, children }: { label: string; icon: React.ReactNode; children: React.ReactNode }) {
  // Fixed positioning: the shell toolbar scrolls horizontally and would clip
  // an absolutely positioned dropdown.
  const summaryRef = useRef<HTMLElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  return (
    <details
      className="show-insert-drop"
      onToggle={(e) => {
        if ((e.currentTarget as HTMLDetailsElement).open && summaryRef.current) {
          const rect = summaryRef.current.getBoundingClientRect();
          const rtl = document.documentElement.dir === 'rtl' || summaryRef.current.closest('[dir="rtl"]');
          setPos({ top: rect.bottom + 4, left: Math.max(8, Math.min(rtl ? rect.right - 190 : rect.left, window.innerWidth - 198)) });
        }
      }}
    >
      <summary ref={summaryRef as any} className="show-insert-btn" title={label} aria-label={label}>
        <span className="show-insert-btn-icon">{icon}</span>
        <span>{label}</span>
        <ShowIcons.chevronDown size={10} />
      </summary>
      <div className="show-insert-menu" role="menu" style={{ position: 'fixed', top: pos.top, left: pos.left }}>{children}</div>
    </details>
  );
}

function closeDrop(e: React.MouseEvent) {
  const d = (e.currentTarget as HTMLElement).closest('details');
  if (d) d.removeAttribute('open');
}

/** Zoho-style insert toolbar: Slide / Text / Media / Shape / Chart / Diagram / Table / Line. */
export function ShowInsertToolbar(p: Props) {
  const t = (en: string, arText: string) => (p.ar ? arText : en);
  return (
    <div className="show-insert-toolbar" dir={p.ar ? 'rtl' : 'ltr'} role="toolbar" aria-label={t('Insert', 'إدراج')}>
      <div className="show-insert-group">
        <Btn label={t('Slide', 'شريحة')} icon={<ShowIcons.newSlide size={16} />} onClick={p.onNewSlide} />
        <Btn label={t('Duplicate', 'تكرار')} icon={<ShowIcons.duplicate size={16} />} onClick={p.onDuplicateSlide} />
        <label className="show-insert-layout">
          <span>{t('Layout', 'التخطيط')}</span>
          <select value={p.layout} aria-label={t('Slide layout', 'تخطيط الشريحة')} onChange={(e) => p.onLayout(e.target.value as ShowLayout)}>
            {LAYOUTS.map((l) => (
              <option key={l.id} value={l.id}>{p.ar ? l.ar : l.en}</option>
            ))}
          </select>
        </label>
      </div>
      <span className="show-insert-sep" aria-hidden="true" />
      <div className="show-insert-group">
        <Btn label={t('Text', 'نص')} icon={<ShowIcons.textBox size={16} />} onClick={() => p.onAdd('text')} />
        <Drop label={t('Media', 'وسائط')} icon={<ShowIcons.image size={16} />}>
          <button type="button" role="menuitem" onClick={(e) => { closeDrop(e); p.onAdd('image'); }}>{t('Image', 'صورة')}</button>
          <button type="button" role="menuitem" onClick={(e) => { closeDrop(e); p.onAdd('video'); }}>{t('Video', 'فيديو')}</button>
          <button type="button" role="menuitem" onClick={(e) => { closeDrop(e); p.onAdd('audio'); }}>{t('Audio', 'صوت')}</button>
        </Drop>
        <Drop label={t('Shape', 'شكل')} icon={<ShowIcons.shape size={16} />}>
          <div className="show-shape-grid">
            {SHOW_SHAPES.map((shape) => (
              <button
                key={shape}
                type="button"
                role="menuitem"
                className="show-shape-cell"
                title={p.ar ? SHOW_SHAPE_LABELS[shape].ar : SHOW_SHAPE_LABELS[shape].en}
                aria-label={p.ar ? SHOW_SHAPE_LABELS[shape].ar : SHOW_SHAPE_LABELS[shape].en}
                onClick={(e) => { closeDrop(e); p.onAddShape(shape); }}
              >
                <span
                  className="show-shape-glyph"
                  style={{ clipPath: shapeClipPath(shape), borderRadius: shapeBorderRadius(shape) }}
                />
              </button>
            ))}
          </div>
        </Drop>
        <Drop label={t('Chart', 'رسم بياني')} icon={<ShowIcons.table size={16} />}>
          {(['column', 'bar', 'line', 'pie'] as ShowChartType[]).map((type) => (
            <button key={type} type="button" role="menuitem" onClick={(e) => { closeDrop(e); p.onAddChart(type); }}>
              {t(type[0].toUpperCase() + type.slice(1), { column: 'أعمدة', bar: 'أشرطة', line: 'خطي', pie: 'دائري' }[type])}
            </button>
          ))}
        </Drop>
        <Drop label={t('Diagram', 'مخطط')} icon={<ShowIcons.group size={16} />}>
          <button type="button" role="menuitem" onClick={(e) => { closeDrop(e); p.onAddDiagram('process'); }}>{t('Process', 'عملية')}</button>
          <button type="button" role="menuitem" onClick={(e) => { closeDrop(e); p.onAddDiagram('cycle'); }}>{t('Cycle', 'دورة')}</button>
          <button type="button" role="menuitem" onClick={(e) => { closeDrop(e); p.onAddDiagram('hierarchy'); }}>{t('Hierarchy / org', 'هيكل تنظيمي')}</button>
          <button type="button" role="menuitem" onClick={(e) => { closeDrop(e); p.onAddDiagram('pyramid'); }}>{t('Pyramid', 'هرم')}</button>
          <button type="button" role="menuitem" onClick={(e) => { closeDrop(e); p.onAddDiagram('relationship'); }}>{t('Relationship', 'علاقات')}</button>
        </Drop>
        <Btn label={t('Table', 'جدول')} icon={<ShowIcons.table size={16} />} onClick={() => p.onAdd('table')} />
        <Btn label={t('Line', 'خط')} icon={<ShowIcons.line size={16} />} onClick={() => p.onAdd('line')} />
      </div>
      <span className="show-insert-spacer" />
      <button type="button" className="show-insert-present" onClick={p.onPresent}>
        <ShowIcons.present size={14} />
        <span>{t('Present', 'عرض')}</span>
      </button>
    </div>
  );
}

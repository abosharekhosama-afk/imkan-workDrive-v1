'use client';

import type { ShowDocument, ShowAnimation } from './model';
import { activeSlide } from './model';
import { scheduleAnimations } from './animation-logic';

export type TimelineItem = {
  elementId: string;
  elementLabel: string;
  index: number;
  animation: ShowAnimation;
  step: number;
  startOffset: number;
};

export function buildTimeline(doc: ShowDocument): TimelineItem[] {
  return scheduleAnimations(activeSlide(doc)).items;
}

type Props = {
  doc: ShowDocument;
  selectedIds: string[];
  ar?: boolean;
  onSelect: (id: string) => void;
  onUpdate: (elementId: string, animIndex: number, patch: Partial<ShowAnimation>) => void;
  onRemove: (elementId: string, animIndex: number) => void;
  onAdd: (elementId: string) => void;
  onReorder: (elementId: string, animIndex: number, direction: -1 | 1) => void;
  onPreview?: () => void;
};

const EFFECTS: Array<[string, string, string]> = [
  ['fade', 'Fade', 'تلاشي'], ['zoom', 'Zoom', 'تكبير'], ['slide-in', 'Slide in', 'انزلاق'],
  ['float', 'Float', 'طفو'], ['pulse', 'Pulse', 'نبض'], ['spin', 'Spin', 'دوران'],
  ['bounce', 'Bounce', 'ارتداد'], ['swivel', 'Swivel', 'التفاف'],
];

export function AnimationTimelinePanel({ doc, selectedIds, ar = false, onSelect, onUpdate, onRemove, onAdd, onReorder, onPreview }: Props) {
  const t = (en: string, arText: string) => (ar ? arText : en);
  const schedule = scheduleAnimations(activeSlide(doc));
  const items = schedule.items;
  const primary = selectedIds[0];

  return (
    <div className="show-anim-timeline" dir={ar ? 'rtl' : 'ltr'} aria-label={t('Animation panel', 'لوحة الحركات')}>
      <div className="show-anim-title">{t('Animation panel', 'لوحة الحركات')}</div>
      <div className="show-anim-hint">
        {t('Order · step · effect · timing · trigger', 'الترتيب · الخطوة · التأثير · التوقيت · المشغّل')}
        {items.length ? ` · ${schedule.clickSteps} ${t('click step(s)', 'خطوة نقر')}${schedule.autoStart ? ` + ${t('auto start', 'بداية تلقائية')}` : ''}` : ''}
      </div>
      <div className="show-anim-actions">
        {primary ? (
          <button type="button" className="show-anim-add" onClick={() => onAdd(primary)}>
            {t('+ Add effect to selection', '+ إضافة تأثير للمحدد')}
          </button>
        ) : (
          <p className="show-anim-empty">{t('Select an object to add an effect.', 'اختر عنصراً لإضافة تأثير.')}</p>
        )}
        {onPreview && items.length ? (
          <button type="button" className="show-anim-add" onClick={onPreview}>{t('▶ Preview', '▶ معاينة')}</button>
        ) : null}
      </div>
      <ul className="show-anim-list">
        {items.length === 0 && <li className="show-anim-empty">{t('No animations on this slide.', 'لا حركات في هذه الشريحة.')}</li>}
        {items.map((it) => (
          <li
            key={`${it.elementId}-${it.index}`}
            className={`show-anim-item ${selectedIds.includes(it.elementId) ? 'active' : ''}`}
            onClick={() => onSelect(it.elementId)}
          >
            <div className="show-anim-row">
              <span className="show-anim-order">#{it.animation.order}</span>
              <span className="show-anim-step" title={t('Click step', 'خطوة النقر')}>
                {it.animation.trigger === 'on-click' || it.step === 0 && !schedule.autoStart ? '🖱' : it.animation.trigger === 'with-previous' ? '⧉' : '⏭'} {it.step + 1}
              </span>
              <span className="show-anim-label" title={it.elementLabel}>{it.elementLabel}</span>
              <button type="button" className="show-anim-mini" aria-label={t('Move earlier', 'تقديم')} onClick={(e) => { e.stopPropagation(); onReorder(it.elementId, it.index, -1); }}>↑</button>
              <button type="button" className="show-anim-mini" aria-label={t('Move later', 'تأخير')} onClick={(e) => { e.stopPropagation(); onReorder(it.elementId, it.index, 1); }}>↓</button>
              <button type="button" className="show-anim-mini danger" aria-label={t('Remove animation', 'حذف الحركة')} onClick={(e) => { e.stopPropagation(); onRemove(it.elementId, it.index); }}>×</button>
            </div>
            <div className="show-anim-controls" onClick={(e) => e.stopPropagation()}>
              <select aria-label={t('Effect', 'التأثير')} value={it.animation.type} onChange={(e) => onUpdate(it.elementId, it.index, { type: e.target.value as any })}>
                {EFFECTS.map(([v, en, arText]) => <option key={v} value={v}>{ar ? arText : en}</option>)}
              </select>
              <select aria-label={t('Phase', 'المرحلة')} value={it.animation.phase || 'entrance'} onChange={(e) => onUpdate(it.elementId, it.index, { phase: e.target.value as any })}>
                <option value="entrance">{t('Entrance', 'دخول')}</option>
                <option value="emphasis">{t('Emphasis', 'تأكيد')}</option>
                <option value="exit">{t('Exit', 'خروج')}</option>
              </select>
              <select aria-label={t('Trigger', 'المشغّل')} value={it.animation.trigger || 'on-click'} onChange={(e) => onUpdate(it.elementId, it.index, { trigger: e.target.value as any })}>
                <option value="on-click">{t('On click', 'عند النقر')}</option>
                <option value="with-previous">{t('With previous', 'مع السابق')}</option>
                <option value="after-previous">{t('After previous', 'بعد السابق')}</option>
              </select>
              <label>
                {t('duration ms', 'المدة مللي')}
                <input type="number" min={50} max={10000} step={50} value={it.animation.duration} onChange={(e) => onUpdate(it.elementId, it.index, { duration: Number(e.target.value) })} />
              </label>
              <label>
                {t('delay ms', 'التأخير مللي')}
                <input type="number" min={0} max={10000} step={50} value={it.animation.delay} onChange={(e) => onUpdate(it.elementId, it.index, { delay: Number(e.target.value) })} />
              </label>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

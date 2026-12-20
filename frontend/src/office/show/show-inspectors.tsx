'use client';

import { useEffect, useState } from 'react';
import type { ShowDocument, ShowLayout, ShowMaster, ShowSlide, ShowThemePreset, ShowTransition } from './model';
import { defaultMasterStyles } from './model';
import { SHOW_TRANSITION_TYPES } from './model';
import { listOfficeDocumentVersions, restoreOfficeDocumentVersion, type OfficeDocumentVersion } from '@/lib/api/office';

const t = (ar: boolean, en: string, arText: string) => (ar ? arText : en);

export type ShowInspectorTab = 'properties' | 'slide' | 'comments' | 'history' | 'motion' | 'automate';

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="show-insp-section">
      <div className="show-insp-section-title">{title}</div>
      {children}
    </div>
  );
}

/* ---------------------------------- Slide --------------------------------- */

type SlideProps = {
  ar: boolean;
  doc: ShowDocument;
  slide: ShowSlide;
  sectionDraft: string;
  onSectionDraft: (v: string) => void;
  onLayout: (layout: ShowLayout) => void;
  onBackground: (color: string) => void;
  onAspect: (v: '16:9' | '4:3') => void;
  onTheme: (preset: ShowThemePreset) => void;
  onAssignMaster: (id: string) => void;
  onAddMaster: () => void;
  onDuplicateMaster: () => void;
  onRenameMaster: (name: string) => void;
  onMasterBackground: (color: string) => void;
  onAddMasterElement: (kind: 'text' | 'shape') => void;
  onClearMasterElements: () => void;
  onMasterStyle: (role: 'title' | 'body', patch: Partial<NonNullable<ShowMaster['titleStyle']>>) => void;
  onMasterPlaceholder: (role: 'title' | 'body', patch: Partial<NonNullable<ShowMaster['titlePlaceholder']>>) => void;
  onMasterFooter: (patch: Partial<Pick<ShowMaster, 'footerText' | 'logoSrc' | 'showFooter' | 'showSlideNumber'>>) => void;
  onApplyMaster: (scope: 'using' | 'all') => void;
  onAddSection: () => void;
  onAssignSection: (id: string | undefined) => void;
  onRenameSection: () => void;
  onDeleteSection: () => void;
  onHidden: (hidden: boolean) => void;
  onFooter: (footer: string) => void;
  onSlideNumber: (visible: boolean) => void;
  onDuplicateSlide: () => void;
  onDeleteSlide: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
};

const THEMES: Array<{ id: ShowThemePreset; en: string; ar: string }> = [
  { id: 'office', en: 'Office', ar: 'أوفيس' },
  { id: 'midnight', en: 'Midnight', ar: 'منتصف الليل' },
  { id: 'ocean', en: 'Ocean', ar: 'محيط' },
  { id: 'forest', en: 'Forest', ar: 'غابة' },
  { id: 'sunset', en: 'Sunset', ar: 'غروب' },
  { id: 'slate', en: 'Slate', ar: 'رمادي' },
  { id: 'rose', en: 'Rose', ar: 'وردي' },
  { id: 'royal', en: 'Royal', ar: 'ملكي' },
];

export function ShowSlideInspector(p: SlideProps) {
  const { ar, doc, slide } = p;
  return (
    <div className="show-insp" dir={ar ? 'rtl' : 'ltr'}>
      <Section title={t(ar, 'Layout', 'التخطيط')}>
        <select className="show-insp-input" value={slide.layout} aria-label={t(ar, 'Slide layout', 'تخطيط الشريحة')} onChange={(e) => p.onLayout(e.target.value as ShowLayout)}>
          <option value="blank">{t(ar, 'Blank', 'فارغة')}</option>
          <option value="title">{t(ar, 'Title', 'عنوان')}</option>
          <option value="title-content">{t(ar, 'Title + content', 'عنوان ومحتوى')}</option>
          <option value="two-column">{t(ar, 'Two columns', 'عمودان')}</option>
          <option value="image-text">{t(ar, 'Image + text', 'صورة ونص')}</option>
          <option value="section-header">{t(ar, 'Section header', 'عنوان قسم')}</option>
          <option value="quote">{t(ar, 'Quote', 'اقتباس')}</option>
        </select>
        <p className="show-insp-hint">{t(ar, 'Changing layout replaces the slide placeholders.', 'تغيير التخطيط يستبدل عناصر الشريحة.')}</p>
      </Section>
      <Section title={t(ar, 'Background', 'الخلفية')}>
        <label className="show-insp-row">
          <span>{t(ar, 'Slide background', 'خلفية الشريحة')}</span>
          <input type="color" value={/^#[0-9a-f]{6}$/i.test(slide.background) ? slide.background : '#ffffff'} onChange={(e) => p.onBackground(e.target.value)} />
        </label>
        <label className="show-insp-row">
          <span>{t(ar, 'Slide size', 'حجم الشريحة')}</span>
          <select className="show-insp-input show-insp-input--inline" value={doc.aspectRatio} onChange={(e) => p.onAspect(e.target.value as '16:9' | '4:3')}>
            <option value="16:9">16:9</option>
            <option value="4:3">4:3</option>
          </select>
        </label>
      </Section>
      <Section title={t(ar, 'Theme', 'السمة')}>
        <div className="show-insp-chips">
          {THEMES.map((theme) => (
            <button key={theme.id} type="button" className="show-insp-chip" onClick={() => p.onTheme(theme.id)}>
              {ar ? theme.ar : theme.en}
            </button>
          ))}
        </div>
      </Section>
      <Section title={t(ar, 'Master', 'الشريحة الرئيسية')}>
        <div className="show-insp-inline">
          <select className="show-insp-input" value={slide.master || ''} aria-label={t(ar, 'Master', 'الشريحة الرئيسية')} onChange={(e) => p.onAssignMaster(e.target.value)}>
            {doc.masters.map((m) => (
              <option key={m.id} value={m.id}>{m.name}</option>
            ))}
          </select>
          <button type="button" className="show-insp-btn" title={t(ar, 'Add master', 'إضافة رئيسية')} onClick={p.onAddMaster}>+</button>
          <button type="button" className="show-insp-btn" onClick={p.onDuplicateMaster}>{t(ar, 'Duplicate', 'تكرار')}</button>
        </div>
        {(() => {
          const master = doc.masters.find((m) => m.id === slide.master) || doc.masters[0];
          if (!master) return null;
          return (
            <>
              <input
                className="show-insp-input"
                defaultValue={master.name}
                key={master.id + master.name}
                aria-label={t(ar, 'Master name', 'اسم الرئيسية')}
                placeholder={t(ar, 'Master name', 'اسم الرئيسية')}
                onBlur={(e) => p.onRenameMaster(e.target.value)}
              />
              <label className="show-insp-row">
                <span>{t(ar, 'Master background (applies to its slides)', 'خلفية الرئيسية (تُطبق على شرائحها)')}</span>
                <input type="color" value={/^#[0-9a-f]{6}$/i.test(master.background) ? master.background : '#ffffff'} onChange={(e) => p.onMasterBackground(e.target.value)} />
              </label>
              <div className="show-insp-chips">
                <button type="button" className="show-insp-chip" onClick={() => p.onAddMasterElement('text')}>{t(ar, '+ Master text', '+ نص رئيسي')}</button>
                <button type="button" className="show-insp-chip" onClick={() => p.onAddMasterElement('shape')}>{t(ar, '+ Master bar', '+ شريط رئيسي')}</button>
                <button type="button" className="show-insp-chip show-insp-chip--danger" disabled={!master.elements.length} onClick={p.onClearMasterElements}>
                  {t(ar, `Clear master items (${master.elements.length})`, `مسح عناصر الرئيسية (${master.elements.length})`)}
                </button>
              </div>
              <p className="show-insp-hint">{t(ar, 'Master items render behind content on every slide using this master.', 'عناصر الرئيسية تظهر خلف المحتوى في كل شريحة تستخدمها.')}</p>
              {(['title', 'body'] as const).map((role) => {
                const style = (role === 'title' ? master.titleStyle : master.bodyStyle) || defaultMasterStyles()[role === 'title' ? 'titleStyle' : 'bodyStyle'];
                const ph = (role === 'title' ? master.titlePlaceholder : master.bodyPlaceholder) || defaultMasterStyles()[role === 'title' ? 'titlePlaceholder' : 'bodyPlaceholder'];
                return (
                  <div key={role} className="show-master-role">
                    <div className="show-insp-hint"><strong>{role === 'title' ? t(ar, 'Title style & placeholder', 'نمط العنوان وموضعه') : t(ar, 'Body style & placeholder', 'نمط المحتوى وموضعه')}</strong></div>
                    <div className="show-insp-grid">
                      <label>{t(ar, 'Size', 'الحجم')}<input className="show-insp-input" type="number" min={8} max={96} value={style.fontSize} onChange={(e) => p.onMasterStyle(role, { fontSize: Number(e.target.value) || style.fontSize })} /></label>
                      <label>{t(ar, 'Colour', 'اللون')}<input type="color" value={/^#[0-9a-f]{6}$/i.test(style.color) ? style.color : '#111827'} onChange={(e) => p.onMasterStyle(role, { color: e.target.value })} /></label>
                      <label>{t(ar, 'Font', 'الخط')}
                        <select className="show-insp-input" value={style.fontFamily} onChange={(e) => p.onMasterStyle(role, { fontFamily: e.target.value })}>
                          {['Arial', 'Calibri', 'Georgia', 'Times New Roman', 'Verdana', 'Tahoma'].map((f) => <option key={f} value={f}>{f}</option>)}
                        </select>
                      </label>
                      <label className="show-insp-check"><input type="checkbox" checked={style.bold} onChange={(e) => p.onMasterStyle(role, { bold: e.target.checked })} /><span>{t(ar, 'Bold', 'عريض')}</span></label>
                      {(['x', 'y', 'width', 'height'] as const).map((k) => (
                        <label key={k}>{k} %<input className="show-insp-input" type="number" min={0} max={100} step={1} value={Math.round(ph[k])} onChange={(e) => p.onMasterPlaceholder(role, { [k]: Number(e.target.value) })} /></label>
                      ))}
                    </div>
                  </div>
                );
              })}
              <label className="show-insp-check">
                <input type="checkbox" checked={Boolean(master.showFooter)} onChange={(e) => p.onMasterFooter({ showFooter: e.target.checked })} />
                <span>{t(ar, 'Master footer on its slides', 'تذييل الرئيسية على شرائحها')}</span>
              </label>
              <input className="show-insp-input" value={master.footerText || ''} placeholder={t(ar, 'Master footer text…', 'نص تذييل الرئيسية…')} aria-label={t(ar, 'Master footer text', 'نص تذييل الرئيسية')} onChange={(e) => p.onMasterFooter({ footerText: e.target.value })} />
              <label className="show-insp-check">
                <input type="checkbox" checked={Boolean(master.showSlideNumber)} onChange={(e) => p.onMasterFooter({ showSlideNumber: e.target.checked })} />
                <span>{t(ar, 'Slide numbers from master', 'أرقام الشرائح من الرئيسية')}</span>
              </label>
              <div className="show-insp-inline">
                <input className="show-insp-input" dir="ltr" defaultValue={master.logoSrc && !master.logoSrc.startsWith('data:') ? master.logoSrc : ''} key={master.id + 'logo'} placeholder={t(ar, 'Logo https URL…', 'رابط الشعار https…')} aria-label={t(ar, 'Master logo URL', 'رابط شعار الرئيسية')} onBlur={(e) => { const v = e.target.value.trim(); if (v && /^https:\/\//i.test(v)) p.onMasterFooter({ logoSrc: v }); }} />
                <label className="show-insp-btn">
                  {t(ar, 'Logo file', 'ملف الشعار')}
                  <input type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (!f || f.size > 700000) return; const r = new FileReader(); r.onload = () => p.onMasterFooter({ logoSrc: String(r.result || '') }); r.readAsDataURL(f); }} />
                </label>
                {master.logoSrc ? <button type="button" className="show-insp-btn" onClick={() => p.onMasterFooter({ logoSrc: undefined })}>{t(ar, 'Remove logo', 'حذف الشعار')}</button> : null}
              </div>
              {master.logoSrc ? <img src={master.logoSrc} alt={t(ar, 'Master logo', 'شعار الرئيسية')} className="show-media-poster-preview" /> : null}
              <div className="show-insp-chips">
                <button type="button" className="show-insp-chip" onClick={() => p.onApplyMaster('using')}>{t(ar, 'Apply master to its slides', 'تطبيق الرئيسية على شرائحها')}</button>
                <button type="button" className="show-insp-chip" onClick={() => p.onApplyMaster('all')}>{t(ar, 'Apply to all slides', 'تطبيق على كل الشرائح')}</button>
              </div>
              <p className="show-insp-hint">{t(ar, `${doc.slides.filter((s) => s.master === master.id).length} of ${doc.slides.length} slides use this master. Applying updates background, footer, numbers and title/body placeholders.`, `${doc.slides.filter((s) => s.master === master.id).length} من ${doc.slides.length} شريحة تستخدم هذه الرئيسية. التطبيق يحدّث الخلفية والتذييل والأرقام ومواضع العنوان/المحتوى.`)}</p>
            </>
          );
        })()}
      </Section>
      <Section title={t(ar, 'Section', 'القسم')}>
        <div className="show-insp-inline">
          <select className="show-insp-input" value={slide.section || ''} aria-label={t(ar, 'Section', 'القسم')} onChange={(e) => p.onAssignSection(e.target.value || undefined)}>
            <option value="">{t(ar, 'No section', 'بدون قسم')}</option>
            {(doc.sections || []).map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
          <button type="button" className="show-insp-btn" title={t(ar, 'Add section', 'إضافة قسم')} onClick={p.onAddSection}>+</button>
        </div>
        {slide.section ? (
          <div className="show-insp-inline">
            <input className="show-insp-input" value={p.sectionDraft} placeholder={t(ar, 'Section name', 'اسم القسم')} aria-label={t(ar, 'Section name', 'اسم القسم')} onChange={(e) => p.onSectionDraft(e.target.value)} />
            <button type="button" className="show-insp-btn" onClick={p.onRenameSection}>{t(ar, 'Rename', 'إعادة تسمية')}</button>
            <button type="button" className="show-insp-btn" onClick={p.onDeleteSection}>{t(ar, 'Delete', 'حذف')}</button>
          </div>
        ) : null}
      </Section>
      <Section title={t(ar, 'Footer & visibility', 'التذييل والظهور')}>
        <label className="show-insp-check">
          <input type="checkbox" checked={Boolean(slide.hidden)} onChange={(e) => p.onHidden(e.target.checked)} />
          <span>{t(ar, 'Hide slide (skipped when presenting)', 'إخفاء الشريحة (تُتخطى عند العرض)')}</span>
        </label>
        <label className="show-insp-check">
          <input type="checkbox" checked={Boolean(slide.showSlideNumber)} onChange={(e) => p.onSlideNumber(e.target.checked)} />
          <span>{t(ar, 'Show slide number', 'إظهار رقم الشريحة')}</span>
        </label>
        <input
          className="show-insp-input"
          value={slide.footer || ''}
          placeholder={t(ar, 'Footer text…', 'نص التذييل…')}
          aria-label={t(ar, 'Footer text', 'نص التذييل')}
          onChange={(e) => p.onFooter(e.target.value)}
        />
      </Section>
      <Section title={t(ar, 'Slide actions', 'إجراءات الشريحة')}>
        <div className="show-insp-chips">
          <button type="button" className="show-insp-chip" onClick={p.onDuplicateSlide}>{t(ar, 'Duplicate', 'تكرار')}</button>
          <button type="button" className="show-insp-chip" onClick={p.onMoveUp}>{t(ar, 'Move up', 'نقل لأعلى')}</button>
          <button type="button" className="show-insp-chip" onClick={p.onMoveDown}>{t(ar, 'Move down', 'نقل لأسفل')}</button>
          <button type="button" className="show-insp-chip show-insp-chip--danger" disabled={doc.slides.length <= 1} onClick={p.onDeleteSlide}>{t(ar, 'Delete', 'حذف')}</button>
        </div>
      </Section>
    </div>
  );
}

/* --------------------------------- Comments -------------------------------- */

type CommentsProps = {
  ar: boolean;
  doc: ShowDocument;
  slide: ShowSlide;
  commentText: string;
  onCommentText: (v: string) => void;
  onAddComment: () => void;
  replies: Record<string, string>;
  onReplyText: (id: string, v: string) => void;
  onReply: (id: string) => void;
  onResolve: (id: string, resolved: boolean) => void;
  onDelete: (id: string) => void;
};

export function ShowCommentsInspector(p: CommentsProps) {
  const { ar, doc, slide } = p;
  const open = (doc.comments || []).filter((c) => !c.resolved).length;
  const list = (doc.comments || []).filter((c) => c.slideId === slide.id);
  return (
    <div className="show-insp" dir={ar ? 'rtl' : 'ltr'}>
      <Section title={`${t(ar, 'Comments', 'التعليقات')} · ${open} ${t(ar, 'open', 'مفتوح')}`}>
        <div className="show-insp-inline">
          <input
            className="show-insp-input"
            value={p.commentText}
            placeholder={t(ar, 'Add comment…', 'أضف تعليقاً…')}
            aria-label={t(ar, 'Add comment', 'أضف تعليقاً')}
            onChange={(e) => p.onCommentText(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); p.onAddComment(); } }}
          />
          <button type="button" className="show-insp-btn" onClick={p.onAddComment}>+</button>
        </div>
        {list.length === 0 ? <p className="show-insp-hint">{t(ar, 'No comments on this slide yet.', 'لا تعليقات على هذه الشريحة بعد.')}</p> : null}
        {list.map((c) => (
          <div key={c.id} className={`show-comment${c.resolved ? ' is-resolved' : ''}`}>
            <div className="show-comment-head">
              <span>{c.authorId || t(ar, 'You', 'أنت')}</span>
              <span className="show-comment-time">{new Date(c.createdAt).toLocaleString(ar ? 'ar' : 'en')}</span>
            </div>
            {c.elementId ? <div className="show-insp-hint">{t(ar, 'Attached to object', 'مرفق بعنصر')}</div> : null}
            <div className="show-comment-text">{c.text}</div>
            {(c.replies || []).map((r) => (
              <div key={r.id} className="show-comment-reply"><strong>{r.authorId || t(ar, 'You', 'أنت')}:</strong> {r.text}</div>
            ))}
            <div className="show-insp-inline">
              <input
                className="show-insp-input"
                value={p.replies[c.id] || ''}
                placeholder={t(ar, 'Reply…', 'رد…')}
                aria-label={t(ar, 'Reply', 'رد')}
                onChange={(e) => p.onReplyText(c.id, e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') p.onReply(c.id); }}
              />
              <button type="button" className="show-insp-btn" onClick={() => p.onReply(c.id)}>{t(ar, 'Reply', 'رد')}</button>
            </div>
            <div className="show-insp-chips">
              <button type="button" className="show-insp-chip" onClick={() => p.onResolve(c.id, !c.resolved)}>
                {c.resolved ? t(ar, 'Reopen', 'إعادة فتح') : t(ar, 'Resolve', 'حلّ')}
              </button>
              <button type="button" className="show-insp-chip show-insp-chip--danger" onClick={() => p.onDelete(c.id)}>{t(ar, 'Delete', 'حذف')}</button>
            </div>
          </div>
        ))}
      </Section>
    </div>
  );
}

/* ---------------------------------- Motion --------------------------------- */

type MotionProps = {
  ar: boolean;
  slide: ShowSlide;
  hasSelection: boolean;
  onTransition: (value: ShowTransition) => void;
  onTransitionDuration: (ms: number) => void;
  onAutoAdvance: (ms: number | undefined) => void;
  onAnimation: (type: 'fade' | 'zoom' | 'slide-in' | 'float' | 'pulse' | 'spin' | 'bounce' | 'swivel' | 'none') => void;
  onPreview: () => void;
  children?: React.ReactNode;
};

const TRANSITION_LABELS: Record<ShowTransition, { en: string; ar: string }> = {
  none: { en: 'None', ar: 'بدون' },
  fade: { en: 'Fade', ar: 'تلاشي' },
  slide: { en: 'Push', ar: 'دفع' },
  zoom: { en: 'Zoom', ar: 'تكبير' },
  wipe: { en: 'Wipe', ar: 'مسح' },
  flip: { en: 'Flip', ar: 'قلب' },
  morph: { en: 'Morph', ar: 'تحوّل Morph' },
};

export function ShowMotionInspector(p: MotionProps) {
  const { ar, slide } = p;
  return (
    <div className="show-insp" dir={ar ? 'rtl' : 'ltr'}>
      <Section title={t(ar, 'Transition to this slide', 'الانتقال إلى هذه الشريحة')}>
        <div className="show-insp-chips">
          {SHOW_TRANSITION_TYPES.map((value) => (
            <button
              key={value}
              type="button"
              className={`show-insp-chip${(slide.transition || 'none') === value ? ' is-active' : ''}`}
              aria-pressed={(slide.transition || 'none') === value}
              onClick={() => p.onTransition(value)}
            >
              {ar ? TRANSITION_LABELS[value].ar : TRANSITION_LABELS[value].en}
            </button>
          ))}
        </div>
        <label className="show-insp-row">
          <span>{t(ar, 'Duration (ms)', 'المدة (مللي ثانية)')}</span>
          <input className="show-insp-input show-insp-input--inline" type="number" min={0} max={5000} step={50} value={slide.transitionDuration || 300} onChange={(e) => p.onTransitionDuration(Number(e.target.value))} />
        </label>
        <label className="show-insp-row">
          <span>{t(ar, 'Auto advance (ms, 0 = off)', 'تقدّم تلقائي (0 = إيقاف)')}</span>
          <input className="show-insp-input show-insp-input--inline" type="number" min={0} step={500} value={slide.autoAdvanceMs || 0} onChange={(e) => p.onAutoAdvance(Number(e.target.value) || undefined)} />
        </label>
        {(slide.transition || 'none') === 'morph' ? <p className="show-insp-hint">{t(ar, 'Morph matches objects with the same name (or id) on the previous slide and animates position, size and opacity. Unmatched objects fade. Duplicate a slide, move/rename objects, then set Morph here.', 'يطابق Morph العناصر بنفس الاسم (أو المعرّف) في الشريحة السابقة ويحرّك الموضع والحجم والشفافية. العناصر غير المطابقة تتلاشى. كرّر شريحة وحرّك/سمِّ العناصر ثم اختر Morph هنا.')}</p> : null}
        <button type="button" className="show-insp-btn" onClick={p.onPreview}>{t(ar, 'Preview presentation', 'معاينة العرض')}</button>
      </Section>
      <Section title={t(ar, 'Object animation', 'حركة العنصر')}>
        <div className="show-insp-chips">
          {(['none', 'fade', 'zoom', 'slide-in', 'float', 'pulse', 'spin', 'bounce', 'swivel'] as const).map((type) => (
            <button key={type} type="button" className="show-insp-chip" disabled={!p.hasSelection && type !== 'none'} onClick={() => p.onAnimation(type)}>
              {type === 'none' ? t(ar, 'None', 'بدون') : type}
            </button>
          ))}
        </div>
        {!p.hasSelection ? <p className="show-insp-hint">{t(ar, 'Select an object to animate it.', 'اختر عنصراً لتحريكه.')}</p> : null}
      </Section>
      {p.children}
    </div>
  );
}

/* ---------------------------------- History -------------------------------- */

type HistoryProps = {
  ar: boolean;
  fileId: string;
  revision: number;
  onRestored: () => void;
};

export function ShowHistoryInspector(p: HistoryProps) {
  const { ar } = p;
  const [items, setItems] = useState<OfficeDocumentVersion[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const load = async () => {
    setBusy(true); setError('');
    try { setItems(await listOfficeDocumentVersions(p.fileId)); }
    catch (e: any) { setError(e?.message || t(ar, 'Unable to load version history', 'تعذر تحميل سجل الإصدارات')); }
    finally { setBusy(false); }
  };
  useEffect(() => { void load(); }, [p.fileId, p.revision]);
  const restore = async (v: OfficeDocumentVersion) => {
    if (!window.confirm(t(ar, `Restore version ${v.versionNumber}? A new version will be created.`, `استعادة الإصدار ${v.versionNumber}؟ سيتم إنشاء إصدار جديد.`))) return;
    setBusy(true); setError('');
    try { await restoreOfficeDocumentVersion(p.fileId, v.id, p.revision); p.onRestored(); await load(); }
    catch (e: any) { setError(e?.message || t(ar, 'Restore failed', 'فشلت الاستعادة')); }
    finally { setBusy(false); }
  };
  return (
    <div className="show-insp" dir={ar ? 'rtl' : 'ltr'}>
      <Section title={t(ar, 'Version history', 'سجل الإصدارات')}>
        <p className="show-insp-hint">{t(ar, 'Every successful save creates a restorable snapshot.', 'كل حفظ ناجح ينتج لقطة قابلة للاستعادة.')}</p>
        <button type="button" className="show-insp-btn" disabled={busy} onClick={() => void load()}>{t(ar, 'Refresh', 'تحديث')}</button>
        {error ? <p className="show-insp-error">{error}</p> : null}
        {busy && items.length === 0 ? <p className="show-insp-hint">{t(ar, 'Loading…', 'جارٍ التحميل…')}</p> : null}
        {!busy && items.length === 0 && !error ? <p className="show-insp-hint">{t(ar, 'No saved versions yet.', 'لا توجد إصدارات محفوظة بعد.')}</p> : null}
        {items.map((v) => (
          <div key={v.id} className="show-history-item">
            <div className="show-history-main">
              <div className="show-history-title">v{v.versionNumber}{v.label ? ` · ${v.label}` : ''}</div>
              <div className="show-insp-hint">
                {(v.createdBy?.name || v.createdBy?.email || '')} · {new Date(v.createdAt).toLocaleString(ar ? 'ar' : 'en')}
              </div>
            </div>
            <button type="button" className="show-insp-btn" disabled={busy || v.revision === p.revision} onClick={() => void restore(v)}>
              {v.revision === p.revision ? t(ar, 'Current', 'الحالي') : t(ar, 'Restore', 'استعادة')}
            </button>
          </div>
        ))}
      </Section>
    </div>
  );
}

'use client';

import type { ShowElement } from './model';
import { TEXT_QUICK_STYLES, SHAPE_QUICK_STYLES } from './quick-styles';
import { SHOW_SHAPES, SHOW_SHAPE_LABELS } from './shapes';
import { sanitizeChart } from './chart-logic';
import { useState } from 'react';
import { SHOW_DIAGRAM_KINDS } from './model';
import { addDiagramNode, removeDiagramNode, sanitizeDiagram, setDiagramKind, updateDiagramNode } from './diagram-logic';
import { MEDIA_UPLOAD_MAX_BYTES, POSTER_UPLOAD_MAX_BYTES, mediaKindLabel, validateMediaFile, validateMediaUrl, validatePosterUrl } from './media-logic';

type Props = {
  element: ShowElement | null;
  selectionCount: number;
  onChange: (patch: Partial<ShowElement>) => void;
  onApplyStyle: (patch: Partial<ShowElement>) => void;
  onClose?: () => void;
  ar?: boolean;
};

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="show-prop-field">
      <span className="show-prop-label">{label}</span>
      {children}
    </label>
  );
}

export function ShowPropertiesPanel({ element, selectionCount, onChange, onApplyStyle, onClose, ar = false }: Props) {
  const [mediaError, setMediaError] = useState('');
  const t = (en: string, arText: string) => (ar ? arText : en);
  if (!element) {
    return (
      <aside className="show-props-panel" aria-label="Properties" onPointerDown={(e) => e.stopPropagation()}>
        <div className="show-props-title">{t('Properties', 'الخصائص')}</div>
        <p className="show-props-empty">{t('Select an object to edit its properties.', 'اختر عنصراً لتحرير خصائصه.')}</p>
        <p className="show-props-hint">Shift-click for multi-select · Ctrl+C / Ctrl+V copy-paste</p>
      </aside>
    );
  }

  const multi = selectionCount > 1;
  const styles = element.type === 'text' ? TEXT_QUICK_STYLES : SHAPE_QUICK_STYLES;

  return (
    <aside className="show-props-panel" aria-label="Properties" onPointerDown={(e) => e.stopPropagation()}>
      <div className="show-props-title">
        <span>{t('Properties', 'الخصائص')} {multi ? `(${selectionCount})` : ''}</span>
        {onClose ? <button type="button" className="show-props-close" aria-label="Close" onClick={onClose}>×</button> : null}
      </div>
      <div className="show-props-section">Position & Size</div>
      <div className="show-props-grid">
        <Field label="X %">
          <input type="number" min={0} max={100} step={0.5} value={Number(element.x?.toFixed?.(1) ?? element.x)}
            onChange={(e) => onChange({ x: Number(e.target.value) })} />
        </Field>
        <Field label="Y %">
          <input type="number" min={0} max={100} step={0.5} value={Number(element.y?.toFixed?.(1) ?? element.y)}
            onChange={(e) => onChange({ y: Number(e.target.value) })} />
        </Field>
        <Field label="W %">
          <input type="number" min={1} max={100} step={0.5} value={Number(element.width?.toFixed?.(1) ?? element.width)}
            onChange={(e) => onChange({ width: Number(e.target.value) })} />
        </Field>
        <Field label="H %">
          <input type="number" min={1} max={100} step={0.5} value={Number(element.height?.toFixed?.(1) ?? element.height)}
            onChange={(e) => onChange({ height: Number(e.target.value) })} />
        </Field>
        <Field label="Rotate">
          <input type="number" min={-360} max={360} step={1} value={element.rotation || 0}
            onChange={(e) => onChange({ rotation: Number(e.target.value) })} />
        </Field>
      </div>

      {(element.type === 'text' || element.type === 'shape' || element.type === 'image') && (
        <>
          <div className="show-props-section">Appearance</div>
          <div className="show-props-grid">
            {element.type === 'text' && (
              <>
                <Field label="Text color">
                  <input type="color" value={element.color || '#111827'} onChange={(e) => onChange({ color: e.target.value })} />
                </Field>
                <Field label="Size">
                  <input type="number" min={8} max={96} value={element.fontSize || 18}
                    onChange={(e) => onChange({ fontSize: Number(e.target.value) })} />
                </Field>
                <Field label="Font">
                  <select value={element.fontFamily || 'Arial'} onChange={(e) => onChange({ fontFamily: e.target.value })}>
                    {['Arial', 'Calibri', 'Georgia', 'Times New Roman', 'Verdana', 'Tahoma', 'Courier New'].map((f) => (
                      <option key={f} value={f}>{f}</option>
                    ))}
                  </select>
                </Field>
              </>
            )}
            {element.type === 'image' && (
            <>
              <Field label="Crop X">
                <input type="number" min={0} max={100} value={element.cropX ?? 0}
                  onChange={(e) => onChange({ cropX: Number(e.target.value) })} />
              </Field>
              <Field label="Crop Y">
                <input type="number" min={0} max={100} value={element.cropY ?? 0}
                  onChange={(e) => onChange({ cropY: Number(e.target.value) })} />
              </Field>
              <Field label="Crop W">
                <input type="number" min={5} max={100} value={element.cropW ?? 100}
                  onChange={(e) => onChange({ cropW: Number(e.target.value) })} />
              </Field>
              <Field label="Crop H">
                <input type="number" min={5} max={100} value={element.cropH ?? 100}
                  onChange={(e) => onChange({ cropH: Number(e.target.value) })} />
              </Field>
            </>
          )}
          {(element.type === 'shape' || element.fill) && (
              <Field label="Fill">
                <input type="color" value={element.fill && element.fill !== 'transparent' ? element.fill : '#dbeafe'}
                  onChange={(e) => onChange({ fill: e.target.value })} />
              </Field>
            )}
            {element.type === 'shape' && (
              <Field label="Shape">
                <select value={element.shape || 'rect'} onChange={(e) => onChange({ shape: e.target.value as any })}>
                  {SHOW_SHAPES.map((shape) => (
                    <option key={shape} value={shape}>{ar ? SHOW_SHAPE_LABELS[shape].ar : SHOW_SHAPE_LABELS[shape].en}</option>
                  ))}
                </select>
              </Field>
            )}
          </div>
          <div className="show-props-toggles">
            <button type="button" className={element.bold ? 'on' : ''} onClick={() => onChange({ bold: !element.bold })}>B</button>
            <button type="button" className={element.italic ? 'on' : ''} onClick={() => onChange({ italic: !element.italic })}>I</button>
            <button type="button" className={element.underline ? 'on' : ''} onClick={() => onChange({ underline: !element.underline })}>U</button>
          </div>
        </>
      )}

      {element.type === 'chart' && (() => {
        const chart = sanitizeChart(element.chart);
        const setChart = (patch: Partial<typeof chart>) => onChange({ chart: sanitizeChart({ ...chart, ...patch }) });
        return (
          <>
            <div className="show-props-section">{t('Chart data', 'بيانات الرسم')}</div>
            <div className="show-props-grid">
              <Field label={t('Type', 'النوع')}>
                <select value={chart.type} onChange={(e) => setChart({ type: e.target.value as typeof chart.type })}>
                  <option value="column">{t('Column', 'أعمدة')}</option>
                  <option value="bar">{t('Bar', 'أشرطة')}</option>
                  <option value="line">{t('Line', 'خطي')}</option>
                  <option value="pie">{t('Pie', 'دائري')}</option>
                </select>
              </Field>
              <Field label={t('Title', 'العنوان')}>
                <input value={chart.title || ''} onChange={(e) => setChart({ title: e.target.value })} />
              </Field>
              <Field label={t('Categories (comma)', 'الفئات (بفواصل)')}>
                <input
                  defaultValue={chart.categories.join(', ')}
                  key={chart.categories.join('|')}
                  onBlur={(e) => setChart({ categories: e.target.value.split(',').map((v) => v.trim()).filter(Boolean) })}
                />
              </Field>
              <Field label={t('Values (comma)', 'القيم (بفواصل)')}>
                <input
                  defaultValue={(chart.series[0]?.values || []).join(', ')}
                  key={(chart.series[0]?.values || []).join('|')}
                  onBlur={(e) => setChart({ series: [{ name: chart.series[0]?.name || 'Series 1', values: e.target.value.split(',').map((v) => Number(v.trim()) || 0) }, ...chart.series.slice(1)] })}
                />
              </Field>
            </div>
            <div className="show-props-toggles">
              <button type="button" className={chart.dataLabels ? 'on' : ''} style={{ width: 'auto', padding: '0 8px' }} onClick={() => setChart({ dataLabels: !chart.dataLabels })}>
                {t('Data labels', 'تسميات البيانات')}
              </button>
            </div>
            {chart.source ? <p className="show-props-hint">{chart.source.sheet} · {chart.source.range}</p> : null}
          </>
        );
      })()}


      <div className="show-props-section">{t('Object name & opacity (Morph matching)', 'اسم العنصر وشفافيته (مطابقة Morph)')}</div>
      <div className="show-props-grid">
        <Field label={t('Name', 'الاسم')}>
          <input value={element.name || ''} placeholder={t('Same name on next slide = Morph', 'نفس الاسم في الشريحة التالية = Morph')} onChange={(e) => onChange({ name: e.target.value })} />
        </Field>
        <Field label={t('Opacity %', 'الشفافية %')}>
          <input type="number" min={0} max={100} value={Math.round((element.opacity ?? 1) * 100)} onChange={(e) => onChange({ opacity: Math.max(0, Math.min(1, Number(e.target.value) / 100)) })} />
        </Field>
      </div>

      {element.type === 'diagram' && (() => {
        const diagram = sanitizeDiagram(element.diagram);
        const kindLabels: Record<string, [string, string]> = { process: ['Process', 'عملية'], cycle: ['Cycle', 'دورة'], hierarchy: ['Hierarchy / org', 'هيكل تنظيمي'], pyramid: ['Pyramid', 'هرم'], relationship: ['Relationship', 'علاقات'] };
        return (
          <>
            <div className="show-props-section">{t('Diagram', 'المخطط')}</div>
            <div className="show-props-grid">
              <Field label={t('Type', 'النوع')}>
                <select value={diagram.kind} onChange={(e) => onChange({ diagram: setDiagramKind(diagram, e.target.value as any) })}>
                  {SHOW_DIAGRAM_KINDS.map((k) => <option key={k} value={k}>{ar ? kindLabels[k][1] : kindLabels[k][0]}</option>)}
                </select>
              </Field>
            </div>
            {diagram.nodes.map((node, i) => (
              <div key={node.id} className="show-props-inline">
                <input aria-label={`${t('Node', 'عقدة')} ${i + 1}`} value={node.text} onChange={(e) => onChange({ diagram: updateDiagramNode(diagram, node.id, e.target.value) })} />
                <button type="button" className="show-props-mini" aria-label={t('Remove node', 'حذف العقدة')} disabled={diagram.nodes.length <= 1} onClick={() => onChange({ diagram: removeDiagramNode(diagram, node.id) })}>×</button>
              </div>
            ))}
            <div className="show-props-toggles">
              <button type="button" style={{ width: 'auto', padding: '0 8px' }} disabled={diagram.nodes.length >= 12} onClick={() => onChange({ diagram: addDiagramNode(diagram) })}>
                {t('+ Add node', '+ إضافة عقدة')}
              </button>
            </div>
            <p className="show-props-hint">{t('Layout and colours update automatically from the theme.', 'يتحدث التخطيط والألوان تلقائياً من السمة.')}</p>
          </>
        );
      })()}

      {(element.type === 'video' || element.type === 'audio') && (() => {
        const kind = element.type;
        const readFile = (file: File | undefined, target: 'media' | 'poster') => {
          if (!file) return;
          setMediaError('');
          if (target === 'media') {
            const check = validateMediaFile(file, kind);
            if (!check.ok) {
              setMediaError(check.reason === 'too-large'
                ? t(`File too large: uploaded media is stored in the document, max ${(MEDIA_UPLOAD_MAX_BYTES / 1048576).toFixed(1)} MB. Use an https URL for larger files.`, `الملف كبير: الوسائط المرفوعة تُحفظ داخل المستند، الحد ${(MEDIA_UPLOAD_MAX_BYTES / 1048576).toFixed(1)}MB. استخدم رابط https للملفات الأكبر.`)
                : t('File type does not match this element.', 'نوع الملف لا يطابق هذا العنصر.'));
              return;
            }
          } else if (!file.type.startsWith('image/') || file.size > POSTER_UPLOAD_MAX_BYTES) {
            setMediaError(t('Poster must be an image up to 0.7 MB.', 'الملصق يجب أن يكون صورة حتى 0.7MB.'));
            return;
          }
          const reader = new FileReader();
          reader.onload = () => onChange(target === 'media' ? { src: String(reader.result || ''), mediaName: file.name } : { poster: String(reader.result || '') });
          reader.readAsDataURL(file);
        };
        const capturePoster = () => {
          const video = document.querySelector<HTMLVideoElement>(`[data-el-id="${element.id}"] video`);
          if (!video || !video.videoWidth) { setMediaError(t('Play/load the video first, then capture a frame.', 'شغّل/حمّل الفيديو أولاً ثم التقط إطاراً.')); return; }
          try {
            const canvas = document.createElement('canvas');
            canvas.width = Math.min(640, video.videoWidth);
            canvas.height = Math.round(canvas.width * (video.videoHeight / video.videoWidth));
            canvas.getContext('2d')?.drawImage(video, 0, 0, canvas.width, canvas.height);
            onChange({ poster: canvas.toDataURL('image/jpeg', 0.8) });
            setMediaError('');
          } catch { setMediaError(t('Frame capture blocked for this source (CORS). Upload a poster image instead.', 'التقاط الإطار محظور لهذا المصدر (CORS). ارفع صورة ملصق بدلاً من ذلك.')); }
        };
        return (
          <>
            <div className="show-props-section">{kind === 'video' ? t('Video', 'فيديو') : t('Audio', 'صوت')}</div>
            <p className="show-props-hint">
              {mediaKindLabel(element.src, kind) === 'upload' ? `${t('Uploaded file', 'ملف مرفوع')}: ${element.mediaName || ''}` : mediaKindLabel(element.src, kind) === 'url' ? t('Linked by URL', 'مرتبط برابط') : t('No media yet — add an https URL or upload a file.', 'لا وسائط بعد — أضف رابط https أو ارفع ملفاً.')}
            </p>
            <div className="show-props-grid">
              <Field label={t('https URL', 'رابط https')}>
                <input dir="ltr" defaultValue={element.src && !element.src.startsWith('data:') ? element.src : ''} key={element.id + (element.src?.startsWith('data:') ? 'upload' : element.src || '')} placeholder="https://…" onBlur={(e) => {
                  const v = e.target.value.trim();
                  if (!v) return;
                  const check = validateMediaUrl(v, kind);
                  if (!check.ok) { setMediaError(t('Only https:// media URLs are accepted.', 'تُقبل روابط وسائط https:// فقط.')); return; }
                  setMediaError(''); onChange({ src: check.url, mediaName: undefined });
                }} />
              </Field>
              <Field label={t('Upload file', 'رفع ملف')}>
                <input type="file" accept={`${kind}/*`} onChange={(e) => readFile(e.target.files?.[0], 'media')} />
              </Field>
              {kind === 'video' && (
                <>
                  <Field label={t('Poster URL', 'رابط الملصق')}>
                    <input dir="ltr" defaultValue={element.poster && !element.poster.startsWith('data:') ? element.poster : ''} key={element.id + 'poster'} placeholder="https://…" onBlur={(e) => {
                      const v = e.target.value.trim();
                      if (!v) return;
                      if (!validatePosterUrl(v)) { setMediaError(t('Poster must be an https image URL.', 'الملصق يجب أن يكون رابط صورة https.')); return; }
                      setMediaError(''); onChange({ poster: v });
                    }} />
                  </Field>
                  <Field label={t('Poster image', 'صورة الملصق')}>
                    <input type="file" accept="image/*" onChange={(e) => readFile(e.target.files?.[0], 'poster')} />
                  </Field>
                </>
              )}
            </div>
            {kind === 'video' && (
              <div className="show-props-toggles">
                <button type="button" style={{ width: 'auto', padding: '0 8px' }} onClick={capturePoster}>{t('Capture poster from frame', 'التقاط الملصق من إطار')}</button>
                {element.poster ? <button type="button" style={{ width: 'auto', padding: '0 8px' }} onClick={() => onChange({ poster: undefined })}>{t('Remove poster', 'حذف الملصق')}</button> : null}
              </div>
            )}
            {element.poster && kind === 'video' ? <img src={element.poster} alt={t('Poster preview', 'معاينة الملصق')} className="show-media-poster-preview" /> : null}
            <div className="show-props-toggles">
              <button type="button" className={element.mediaAutoplay ? 'on' : ''} style={{ width: 'auto', padding: '0 8px' }} onClick={() => onChange({ mediaAutoplay: !element.mediaAutoplay })}>{t('Autoplay', 'تشغيل تلقائي')}</button>
              <button type="button" className={element.mediaLoop ? 'on' : ''} style={{ width: 'auto', padding: '0 8px' }} onClick={() => onChange({ mediaLoop: !element.mediaLoop })}>{t('Loop', 'تكرار')}</button>
              <button type="button" className={element.mediaMuted ? 'on' : ''} style={{ width: 'auto', padding: '0 8px' }} onClick={() => onChange({ mediaMuted: !element.mediaMuted })}>{t('Mute', 'كتم')}</button>
            </div>
            <div className="show-props-grid">
              <Field label={t('Volume %', 'الصوت %')}>
                <input type="number" min={0} max={100} value={Math.round((element.mediaVolume ?? 1) * 100)} onChange={(e) => onChange({ mediaVolume: Math.max(0, Math.min(1, Number(e.target.value) / 100)) })} />
              </Field>
              <Field label={t('Trim start (s)', 'بداية القص (ث)')}>
                <input type="number" min={0} step={0.1} value={element.mediaTrimStart || 0} onChange={(e) => onChange({ mediaTrimStart: Math.max(0, Number(e.target.value) || 0) })} />
              </Field>
              <Field label={t('Trim end (s, 0=off)', 'نهاية القص (ث، 0=إيقاف)')}>
                <input type="number" min={0} step={0.1} value={element.mediaTrimEnd || 0} onChange={(e) => onChange({ mediaTrimEnd: Math.max(0, Number(e.target.value) || 0) })} />
              </Field>
            </div>
            {mediaError ? <p className="show-props-error" role="alert">{mediaError}</p> : null}
          </>
        );
      })()}

      <div className="show-props-section">{t('Quick Styles', 'أنماط سريعة')}</div>
      <div className="show-props-styles">
        {styles.map((s) => (
          <button key={s.id} type="button" className="show-style-chip" onClick={() => onApplyStyle(s.apply)}>
            {s.label}
          </button>
        ))}
      </div>
    </aside>
  );
}

/**
 * Real-file certification corpus (2026-12-20, IMKAN Office phase 3).
 *
 * One rich native document per app exercising the features the matrix
 * certifies: Arabic RTL text, complex tables, charts, shapes, styles,
 * numbering, headers/footers, formulas, conditional formatting and
 * transitions. The corpus is exported through the real IMKAN conversion
 * service, converted both directions with LibreOffice headless (when
 * available), re-imported, and probed feature by feature.
 *
 * Probes read the *imported native content* (what a user would actually
 * get back), never the exported XML alone.
 */
export type CertApp = 'WRITER' | 'SHEET' | 'SHOW';
export type CertFormat = 'docx' | 'xlsx' | 'pptx' | 'odt' | 'ods' | 'odp';
export const CERT_FORMATS: Record<CertApp, CertFormat[]> = {
  WRITER: ['docx', 'odt'],
  SHEET: ['xlsx', 'ods'],
  SHOW: ['pptx', 'odp'],
};

const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=';

export function certWriterDoc(): any {
  return {
    schema: 7, type: 'WRITER', title: 'تقرير الاعتماد', language: 'mixed',
    page: {
      size: 'A4', widthMm: 210, heightMm: 297, marginTopMm: 20, marginRightMm: 18, marginBottomMm: 20, marginLeftMm: 18,
      orientation: 'portrait', header: 'رأس الصفحة — IMKAN', footer: 'تذييل الصفحة', showPageNumbers: true,
      differentFirstPage: true, firstHeader: 'رأس الصفحة الأولى', firstFooter: 'تذييل أول',
    },
    blocks: [
      { id: 'b1', type: 'title', align: 'center', direction: 'rtl', runs: [{ text: 'تقرير الاعتماد السنوي', bold: true, fontSize: 26, color: '#184091' }] },
      { id: 'b2', type: 'heading1', align: 'start', direction: 'rtl', runs: [{ text: 'المقدمة' }] },
      { id: 'b3', type: 'paragraph', align: 'justify', direction: 'rtl', runs: [
        { text: 'هذا نص عربي من اليمين إلى اليسار مع ' },
        { text: 'كلمة عريضة', bold: true },
        { text: ' و' },
        { text: 'مائلة', italic: true },
        { text: ' و' },
        { text: 'رابط', href: 'https://example.com/cert' },
        { text: ' وEnglish mixed 123.' },
      ] },
      { id: 'b4', type: 'heading2', align: 'start', direction: 'ltr', runs: [{ text: 'Numbered steps' }] },
      { id: 'b5', type: 'list-item', align: 'start', direction: 'rtl', ordered: true, listLevel: 0, runs: [{ text: 'الخطوة الأولى' }] },
      { id: 'b6', type: 'list-item', align: 'start', direction: 'rtl', ordered: true, listLevel: 1, runs: [{ text: 'خطوة فرعية' }] },
      { id: 'b7', type: 'list-item', align: 'start', direction: 'rtl', ordered: true, listLevel: 0, runs: [{ text: 'الخطوة الثانية' }] },
      { id: 'b8', type: 'list-item', align: 'start', direction: 'ltr', ordered: false, listLevel: 0, runs: [{ text: 'Bullet point' }] },
      { id: 'b9', type: 'quote', align: 'start', direction: 'rtl', runs: [{ text: 'اقتباس مهم للاعتماد' }] },
      { id: 'b10', type: 'table', align: 'start', runs: [{ text: '' }], table: { bordered: true, headerRows: 1, repeatHeaderRow: true, rows: [
        [{ id: 'c1', runs: [{ text: 'البند', bold: true }], align: 'center' }, { id: 'c2', runs: [{ text: 'القيمة', bold: true }], align: 'center' }, { id: 'c3', runs: [{ text: 'ملاحظة', bold: true }], align: 'center' }],
        [{ id: 'c4', runs: [{ text: 'مبيعات' }], colSpan: 2 }, { id: 'c5', runs: [{ text: '' }], hidden: true }, { id: 'c6', runs: [{ text: 'مدمجة' }] }],
        [{ id: 'c7', runs: [{ text: 'أرباح' }] }, { id: 'c8', runs: [{ text: '42000' }] }, { id: 'c9', runs: [{ text: 'جيدة' }] }],
      ] } },
      { id: 'b11', type: 'image', align: 'center', runs: [{ text: '' }], image: { src: png, alt: 'cert-dot', width: 120, wrap: 'inline', anchor: 'paragraph' } },
      { id: 'b12', type: 'paragraph', align: 'start', direction: 'ltr', runs: [{ text: 'Closing paragraph with ' }, { text: 'highlight', highlight: '#fef08a' }, { text: ' and ' }, { text: 'strike', strike: true }, { text: '.' }] },
    ],
    review: { trackChanges: false, comments: [], changes: [], snapshots: [] },
    bookmarks: [], footnotes: [{ id: 'fn1', marker: '1', text: 'حاشية سفلية للاعتماد', blockId: 'b3' }], endnotes: [],
    sections: [], citations: [], citationSources: [], citationStyle: 'numeric', captions: [], crossReferences: [], indexEntries: [], customDictionary: [],
  };
}

export function certSheetDoc(): any {
  return {
    schema: 7, type: 'SHEET', title: 'ميزانية الاعتماد', activeSheet: 's1',
    namedRanges: [{ name: 'SalesTotal', reference: 'البيانات!$B$5' }],
    sheets: [
      {
        id: 's1', name: 'البيانات', rightToLeft: true, frozenRows: 1, frozenColumns: 1,
        cells: {
          A1: { value: 'البند', format: { bold: true, background: '#dbeafe', align: 'center' } },
          B1: { value: 'المبلغ', format: { bold: true, background: '#dbeafe', align: 'center' } },
          C1: { value: 'النسبة', format: { bold: true, background: '#dbeafe', align: 'center' } },
          A2: { value: 'مبيعات' }, B2: { value: 12000, format: { numberFormat: 'currency', decimals: 2 } },
          A3: { value: 'خدمات' }, B3: { value: 8000, format: { numberFormat: 'currency', decimals: 2 } },
          A4: { value: 'أخرى' }, B4: { value: 2000, format: { numberFormat: 'currency', decimals: 2 } },
          A5: { value: 'المجموع', format: { bold: true } },
          B5: { value: 22000, formula: '=SUM(B2:B4)', format: { bold: true, numberFormat: 'currency', decimals: 2 } },
          C2: { value: 0.545, formula: '=IF(B5=0,0,B2/B5)', format: { numberFormat: 'percent', decimals: 1 } },
          C3: { value: 0.364, formula: '=B3/B5', format: { numberFormat: 'percent', decimals: 1 } },
          D1: { value: 'الحالة' }, D2: { value: 'معتمد', validation: { type: 'list', values: ['معتمد', 'قيد المراجعة', 'مرفوض'] } },
          A7: { value: 'عنوان مدمج للاعتماد', format: { bold: true, align: 'center' } },
        },
        merges: [{ start: 'A7', end: 'C7' }],
        columnWidths: { A: 180, B: 140, C: 110, D: 130 }, rowHeights: { 1: 28 },
        charts: [{ id: 'ch1', type: 'column', title: 'الإيرادات', rangeStart: 'A1', rangeEnd: 'B4', position: { row: 9, col: 1 }, width: 520, height: 300, legend: true, showLabels: false }],
        conditionalFormats: [{ id: 'cf1', range: 'B2:B4', type: 'cellIs', operator: '>', value: '5000', format: { background: '#dcfce7', bold: true } }],
        conditionalFormatting: [{ id: 'cf1', range: 'B2:B4', type: 'cellIs', operator: '>', value: '5000', format: { background: '#dcfce7', bold: true } }],
        tables: [], validations: [], filters: null, sort: null,
        printSettings: { orientation: 'landscape', paperSize: 'A4', header: 'رأس الطباعة', footer: 'تذييل الطباعة', printArea: 'A1:D7', repeatRows: 1 },
      },
      { id: 's2', name: 'ملخص', cells: { A1: { value: 'ملخص الاعتماد' }, A2: { value: 22000, formula: "='البيانات'!B5" } }, merges: [], columnWidths: {}, rowHeights: {}, charts: [], conditionalFormats: [], conditionalFormatting: [], tables: [], validations: [] },
    ],
  };
}

export function certShowDoc(): any {
  return {
    schema: 6, type: 'SHOW', title: 'عرض الاعتماد', aspectRatio: '16:9', activeSlide: 's1', comments: [],
    theme: { fontFamily: 'Arial', headingFont: 'Arial', accent: '#2c66dd', secondary: '#64748b', background: '#ffffff' },
    masters: [{ id: 'm1', name: 'Default', background: '#ffffff', elements: [{ id: 'me1', type: 'text', x: 4, y: 92, width: 40, height: 5, text: 'IMKAN Office', fontSize: 12, color: '#64748b' }] }],
    slides: [
      { id: 's1', layout: 'title-content', background: '#ffffff', transition: 'fade', transitionDuration: 900, notes: 'ملاحظات المتحدث للشريحة الأولى', footer: 'سري', showSlideNumber: true, elements: [
        { id: 'e1', type: 'text', x: 10, y: 8, width: 80, height: 16, text: 'عرض الاعتماد السنوي', fontSize: 36, bold: true, align: 'center', color: '#184091', direction: 'rtl', textDirection: 'rtl' },
        { id: 'e2', type: 'shape', shape: 'circle', x: 12, y: 34, width: 16, height: 26, text: 'هدف', fill: '#2c66dd', color: '#ffffff', fontSize: 16, align: 'center' },
        { id: 'e3', type: 'shape', shape: 'triangle', x: 34, y: 34, width: 16, height: 26, rotation: 30, text: 'نمو', fill: '#16a085', color: '#ffffff', fontSize: 16, align: 'center' },
        { id: 'e4', type: 'table', x: 56, y: 34, width: 36, height: 26, rows: [['البند', 'القيمة'], ['مبيعات', '12000'], ['خدمات', '8000']] },
      ] },
      { id: 's2', layout: 'title-content', background: '#f8fafc', transition: 'wipe', transitionDuration: 900, notes: 'Chart slide notes', elements: [
        { id: 'e5', type: 'text', x: 10, y: 8, width: 80, height: 14, text: 'الإيرادات حسب البند', fontSize: 28, bold: true, align: 'center', direction: 'rtl', textDirection: 'rtl' },
        { id: 'e6', type: 'chart', x: 18, y: 28, width: 64, height: 56, chart: { type: 'column', title: 'الإيرادات', categories: ['مبيعات', 'خدمات', 'أخرى'], series: [{ name: 'المبلغ', values: [12000, 8000, 2000] }] } },
      ] },
      { id: 's3', layout: 'blank', background: '#ffffff', transition: 'zoom', transitionDuration: 900, hidden: false, elements: [
        { id: 'e7', type: 'text', x: 15, y: 40, width: 70, height: 16, text: 'شكرًا لكم', fontSize: 32, bold: true, align: 'center', direction: 'rtl', textDirection: 'rtl' },
        { id: 'e8', type: 'image', x: 44, y: 62, width: 12, height: 18, src: png, alt: 'cert-dot' },
      ] },
      { id: 's4', layout: 'blank', background: '#ffffff', hidden: true, notes: 'ملاحظات الشريحة المخفية', elements: [
        { id: 'e9', type: 'text', x: 10, y: 40, width: 80, height: 16, text: 'شريحة مخفية للاعتماد', fontSize: 28, bold: true, align: 'center', direction: 'rtl', textDirection: 'rtl' },
      ] },
    ],
    sections: [],
  };
}

export const CERT_DOCS: Record<CertApp, () => any> = { WRITER: certWriterDoc, SHEET: certSheetDoc, SHOW: certShowDoc };

/** Feature probes over imported native content. Return true = preserved. */
export type CertProbe = { feature: string; ar: string; check: (content: any) => boolean };
const writerText = (c: any) => (c?.blocks || []).map((b: any) => (b.runs || []).map((r: any) => r.text).join('')).join('\n');
const writerRuns = (c: any) => (c?.blocks || []).flatMap((b: any) => b.runs || []);
const sheetCells = (c: any): Record<string, any> => Object.fromEntries((c?.sheets || []).flatMap((s: any, si: number) => Object.entries(s.cells || {}).map(([k, v]) => [`${si}!${k}`, v])));
const showText = (c: any) => (c?.slides || []).flatMap((s: any) => (s.elements || []).map((e: any) => e.text || '')).join('\n');

export const CERT_PROBES: Record<CertApp, CertProbe[]> = {
  WRITER: [
    { feature: 'Arabic RTL text', ar: 'نص عربي RTL', check: (c) => writerText(c).includes('تقرير الاعتماد') && (c.blocks || []).some((b: any) => b.direction === 'rtl') },
    { feature: 'Heading/title styles', ar: 'أنماط العناوين', check: (c) => (c.blocks || []).some((b: any) => ['title', 'heading1'].includes(b.type)) && (c.blocks || []).some((b: any) => b.type === 'heading2') },
    { feature: 'Bold/italic runs', ar: 'عريض/مائل', check: (c) => writerRuns(c).some((r: any) => r.bold) && writerRuns(c).some((r: any) => r.italic) },
    { feature: 'Hyperlink', ar: 'رابط تشعبي', check: (c) => writerRuns(c).some((r: any) => String(r.href || '').includes('example.com/cert')) },
    { feature: 'Numbering (ordered, multi-level)', ar: 'ترقيم متعدد المستويات', check: (c) => { const items = (c.blocks || []).filter((b: any) => b.type === 'list-item' && b.ordered); return items.length >= 3 && items.some((b: any) => (b.listLevel || 0) >= 1); } },
    { feature: 'Bullets', ar: 'نقاط', check: (c) => (c.blocks || []).some((b: any) => b.type === 'list-item' && !b.ordered) },
    { feature: 'Complex table (header + merged cell)', ar: 'جدول معقّد (رأس + دمج)', check: (c) => { const t = (c.blocks || []).find((b: any) => b.type === 'table'); const flat = JSON.stringify(t || {}); return !!t && flat.includes('البند') && flat.includes('مدمجة') && (t.table.rows || []).flat().some((cell: any) => (cell.colSpan || 1) > 1); } },
    { feature: 'Image', ar: 'صورة', check: (c) => (c.blocks || []).some((b: any) => b.type === 'image' && String(b.image?.src || '').startsWith('data:image/')) },
    { feature: 'Header/footer', ar: 'رأس/تذييل الصفحة', check: (c) => String(c.page?.header || '').includes('رأس الصفحة') && String(c.page?.footer || '').includes('تذييل') },
    { feature: 'Footnote', ar: 'حاشية سفلية', check: (c) => (c.footnotes || []).some((f: any) => String(f.text || '').includes('حاشية')) },
    { feature: 'Highlight/strike', ar: 'تمييز/شطب', check: (c) => writerRuns(c).some((r: any) => r.highlight) && writerRuns(c).some((r: any) => r.strike) },
  ],
  SHEET: [
    { feature: 'Arabic sheet name + RTL', ar: 'اسم ورقة عربي + RTL', check: (c) => (c.sheets || []).some((s: any) => s.name === 'البيانات') && (c.sheets || []).some((s: any) => s.rightToLeft) },
    { feature: 'Values (text/number)', ar: 'قيم نص/رقم', check: (c) => { const cells = sheetCells(c); return Object.values(cells).some((v: any) => v?.value === 'مبيعات') && Object.values(cells).some((v: any) => Number(v?.value) === 12000); } },
    { feature: 'Formulas (SUM/IF/cross-sheet)', ar: 'صيغ SUM/IF/بين الأوراق', check: (c) => { const f = (c.sheets || []).flatMap((s: any) => Object.values(s.cells || {}).map((v: any) => String(v?.formula || ''))); return f.some((x: string) => /SUM\(B2:B4\)/.test(x)) && f.some((x: string) => x.includes('IF(')) && f.some((x: string) => x.includes('البيانات')); } },
    { feature: 'Number formats (currency/percent)', ar: 'تنسيق أرقام (عملة/نسبة)', check: (c) => { const fmts = Object.values(sheetCells(c)).map((v: any) => v?.format?.numberFormat); return fmts.includes('currency') && fmts.includes('percent'); } },
    { feature: 'Cell styles (bold/background)', ar: 'أنماط خلايا', check: (c) => Object.values(sheetCells(c)).some((v: any) => v?.format?.bold && v?.format?.background) },
    { feature: 'Merged cells', ar: 'خلايا مدمجة', check: (c) => (c.sheets || []).some((s: any) => (s.merges || []).length >= 1) },
    { feature: 'Freeze panes', ar: 'تجميد الأجزاء', check: (c) => (c.sheets || []).some((s: any) => (s.frozenRows || 0) >= 1) },
    { feature: 'Chart', ar: 'مخطط', check: (c) => (c.sheets || []).some((s: any) => (s.charts || []).length >= 1) },
    { feature: 'Conditional formatting', ar: 'تنسيق شرطي', check: (c) => (c.sheets || []).some((s: any) => ((s.conditionalFormats || s.conditionalFormatting || []).length >= 1)) },
    { feature: 'Data validation (list)', ar: 'تحقق بيانات (قائمة)', check: (c) => Object.values(sheetCells(c)).some((v: any) => v?.validation?.type === 'list') || (c.sheets || []).some((s: any) => (s.validations || []).length >= 1) },
    { feature: 'Named range', ar: 'نطاق مسمّى', check: (c) => (c.namedRanges || []).some((n: any) => n.name === 'SalesTotal') },
    { feature: 'Second sheet', ar: 'ورقة ثانية', check: (c) => (c.sheets || []).length >= 2 },
  ],
  SHOW: [
    { feature: 'Slides + Arabic RTL text', ar: 'شرائح + نص عربي RTL', check: (c) => (c.slides || []).length >= 3 && showText(c).includes('عرض الاعتماد') },
    { feature: 'Shapes (circle/triangle + fill)', ar: 'أشكال + تعبئة', check: (c) => { const els = (c.slides || []).flatMap((s: any) => s.elements || []); return els.some((e: any) => e.type === 'shape' && e.shape === 'circle' && String(e.fill || '').toLowerCase() === '#2c66dd') && els.some((e: any) => e.type === 'shape' && e.shape === 'triangle' && Math.abs((e.rotation || 0) - 30) <= 2); } },
    { feature: 'Table element', ar: 'جدول', check: (c) => (c.slides || []).flatMap((s: any) => s.elements || []).some((e: any) => e.type === 'table' && JSON.stringify(e.rows || []).includes('مبيعات')) },
    { feature: 'Chart element', ar: 'مخطط', check: (c) => (c.slides || []).flatMap((s: any) => s.elements || []).some((e: any) => e.type === 'chart') },
    { feature: 'Image', ar: 'صورة', check: (c) => (c.slides || []).flatMap((s: any) => s.elements || []).some((e: any) => e.type === 'image' && String(e.src || '').startsWith('data:image/')) },
    { feature: 'Speaker notes', ar: 'ملاحظات المتحدث', check: (c) => (c.slides || []).some((s: any) => String(s.notes || '').includes('ملاحظات المتحدث')) },
    { feature: 'Transitions (fade/wipe/zoom)', ar: 'انتقالات', check: (c) => { const t = (c.slides || []).map((s: any) => typeof s.transition === 'string' ? s.transition : s.transition?.type); return t.includes('fade') && t.includes('wipe') && t.includes('zoom'); } },
    { feature: 'Slide background', ar: 'خلفية الشريحة', check: (c) => (c.slides || []).some((s: any) => String(s.background || '').toLowerCase() === '#f8fafc') },
    { feature: 'Footer + slide number', ar: 'تذييل + رقم شريحة', check: (c) => (c.slides || []).some((s: any) => String(s.footer || '').includes('سري') || s.showSlideNumber) },
    { feature: 'Hidden slide', ar: 'شريحة مخفية', check: (c) => (c.slides || []).some((s: any) => s.hidden) },
    { feature: 'Master element', ar: 'عنصر الشريحة الرئيسية', check: (c) => (c.masters || []).some((m: any) => (m.elements || []).some((e: any) => String(e.text || '').includes('IMKAN Office'))) },
    { feature: 'Theme accent', ar: 'لون السمة', check: (c) => String(c.theme?.accent || '').toLowerCase() === '#2c66dd' },
  ],
};

export function probeContent(app: CertApp, content: any): Array<{ feature: string; ar: string; pass: boolean }> {
  return CERT_PROBES[app].map((p) => {
    let pass = false;
    try { pass = !!p.check(content); } catch { pass = false; }
    return { feature: p.feature, ar: p.ar, pass };
  });
}

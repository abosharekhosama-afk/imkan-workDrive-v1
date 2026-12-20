/**
 * IMKAN Office starter templates (2026-12-20).
 *
 * Gallery catalog by job category for Writer/Sheet/Show with real starter
 * content in Arabic (RTL) and English. Every template builds a native
 * IMKAN document; creating one goes through the real files layer
 * (createOfficeDocument + saveOfficeDocument) in the gallery page.
 * Dynamic templates carry real Writer form fields or Sheet data
 * validation/formulas the user fills in inside the editor.
 */
export type TemplateApp = 'WRITER' | 'SHEET' | 'SHOW';
export type TemplateCategoryId = 'business' | 'hr' | 'finance' | 'education' | 'legal' | 'marketing';
export type TemplateLocale = 'ar' | 'en';

export const TEMPLATE_CATEGORIES: Array<{ id: TemplateCategoryId; ar: string; en: string }> = [
  { id: 'business', ar: 'أعمال', en: 'Business' },
  { id: 'hr', ar: 'موارد بشرية', en: 'HR' },
  { id: 'finance', ar: 'مالية', en: 'Finance' },
  { id: 'education', ar: 'تعليم', en: 'Education' },
  { id: 'legal', ar: 'قانوني', en: 'Legal' },
  { id: 'marketing', ar: 'تسويق', en: 'Marketing' },
];

export type StarterTemplate = {
  id: string;
  app: TemplateApp;
  category: TemplateCategoryId;
  /** Dynamic form (Writer form fields) or data template (Sheet validation/formulas). */
  dynamic?: 'form' | 'data';
  title: Record<TemplateLocale, string>;
  description: Record<TemplateLocale, string>;
  build: (locale: TemplateLocale) => any;
};

/* ------------------------------ builders ------------------------------ */
let seq = 0;
const id = (p: string) => `${p}-${++seq}`;
const pick = (locale: TemplateLocale, ar: string, en: string) => (locale === 'ar' ? ar : en);

function writerDoc(locale: TemplateLocale, title: string, blocks: any[]): any {
  return {
    schema: 7, type: 'WRITER', title, language: locale,
    page: { size: 'A4', widthMm: 210, heightMm: 297, marginTopMm: 20, marginRightMm: 20, marginBottomMm: 20, marginLeftMm: 20, orientation: 'portrait', header: '', footer: '', showPageNumbers: true },
    blocks: blocks.map((b) => ({ id: id('b'), align: 'start', direction: locale === 'ar' ? 'rtl' : 'ltr', runs: [{ text: '' }], ...b })),
    review: { trackChanges: false, comments: [], changes: [], snapshots: [] },
    bookmarks: [], footnotes: [], endnotes: [], sections: [], citations: [], citationSources: [], citationStyle: 'numeric', captions: [], crossReferences: [], indexEntries: [], customDictionary: [],
  };
}
const h1 = (text: string) => ({ type: 'heading1', runs: [{ text, bold: true }] });
const h2 = (text: string) => ({ type: 'heading2', runs: [{ text, bold: true }] });
const p = (text: string) => ({ type: 'paragraph', runs: [{ text }] });
const li = (text: string, ordered = false, listLevel = 0) => ({ type: 'list-item', ordered, listLevel, runs: [{ text }] });
const table = (rows: string[][]) => ({
  type: 'table', runs: [{ text: '' }],
  table: { bordered: true, headerRows: 1, repeatHeaderRow: true, rows: rows.map((row, ri) => row.map((cell) => ({ id: id('c'), runs: [{ text: cell, bold: ri === 0 }], align: ri === 0 ? 'center' : 'start' }))) },
});
const field = (kind: string, label: string, value: string | boolean = '', options?: string[], required = false) => ({
  type: 'form-field', runs: [{ text: '' }],
  formField: { id: id('f'), kind, label, value, options, required },
});

function sheetDoc(locale: TemplateLocale, title: string, sheets: any[]): any {
  return {
    schema: 7, type: 'SHEET', title, activeSheet: sheets[0]?.id || 's1', namedRanges: [],
    sheets: sheets.map((s, i) => ({
      id: s.id || `s${i + 1}`, name: s.name, cells: s.cells || {}, merges: s.merges || [],
      columnWidths: s.columnWidths || {}, rowHeights: {}, frozenRows: s.frozenRows ?? 1, frozenColumns: 0,
      rightToLeft: locale === 'ar', charts: s.charts || [], conditionalFormats: s.conditionalFormats || [],
      conditionalFormatting: s.conditionalFormats || [], tables: [], validations: [],
    })),
  };
}
const cell = (value: any, extra: any = {}) => ({ value, ...extra });
const head = (value: string) => cell(value, { format: { bold: true, background: '#dbeafe', align: 'center' } });
const money = (value: number, formula?: string) => cell(value, { ...(formula ? { formula } : {}), format: { numberFormat: 'currency', decimals: 2 } });
const pct = (value: number, formula: string) => cell(value, { formula, format: { numberFormat: 'percent', decimals: 1 } });

function showDoc(locale: TemplateLocale, title: string, slides: Array<{ title: string; bullets?: string[]; notes?: string; background?: string }>): any {
  const rtl = locale === 'ar';
  return {
    schema: 6, type: 'SHOW', title, aspectRatio: '16:9', activeSlide: 's1', comments: [], sections: [],
    theme: { fontFamily: 'Arial', headingFont: 'Arial', accent: '#2c66dd', secondary: '#64748b', background: '#ffffff' },
    masters: [{ id: 'm1', name: 'Default', background: '#ffffff', elements: [] }],
    slides: slides.map((slide, i) => ({
      id: `s${i + 1}`, layout: i === 0 ? 'title-content' : 'title-content', background: slide.background || '#ffffff',
      transition: 'fade', transitionDuration: 600, notes: slide.notes || '', showSlideNumber: true,
      elements: [
        { id: id('e'), type: 'text', x: 10, y: i === 0 ? 30 : 8, width: 80, height: 16, text: slide.title, fontSize: i === 0 ? 40 : 30, bold: true, align: 'center', color: '#184091', direction: rtl ? 'rtl' : 'ltr', textDirection: rtl ? 'rtl' : 'ltr' },
        ...(slide.bullets?.length ? [{ id: id('e'), type: 'text', x: 14, y: 32, width: 72, height: 52, text: slide.bullets.map((b) => `• ${b}`).join('\n'), fontSize: 20, align: 'start', color: '#1d2733', direction: rtl ? 'rtl' : 'ltr', textDirection: rtl ? 'rtl' : 'ltr' }] : []),
        { id: id('e'), type: 'shape', shape: 'rect', x: 0, y: 96, width: 100, height: 4, fill: '#2c66dd', text: '' },
      ],
    })),
  };
}

/* ------------------------------ catalog ------------------------------ */
export const STARTER_TEMPLATES: StarterTemplate[] = [
  /* Business */
  {
    id: 'biz-meeting-minutes', app: 'WRITER', category: 'business',
    title: { ar: 'محضر اجتماع', en: 'Meeting minutes' },
    description: { ar: 'محضر جاهز: الحضور، جدول الأعمال، القرارات، والمهام بمسؤولياتها.', en: 'Ready minutes: attendees, agenda, decisions and owned action items.' },
    build: (l) => writerDoc(l, pick(l, 'محضر اجتماع', 'Meeting minutes'), [
      h1(pick(l, 'محضر اجتماع', 'Meeting minutes')),
      p(pick(l, 'التاريخ: ____  |  الوقت: ____  |  المكان: ____  |  رئيس الاجتماع: ____', 'Date: ____  |  Time: ____  |  Place: ____  |  Chair: ____')),
      h2(pick(l, 'الحضور', 'Attendees')), li(pick(l, 'الاسم — الدور', 'Name — role')), li(pick(l, 'الاسم — الدور', 'Name — role')),
      h2(pick(l, 'جدول الأعمال', 'Agenda')), li(pick(l, 'مراجعة تقدم العمل', 'Progress review'), true), li(pick(l, 'مناقشة الأولويات', 'Priorities'), true),
      h2(pick(l, 'القرارات', 'Decisions')), li(pick(l, 'قرار ١: …', 'Decision 1: …')),
      h2(pick(l, 'المهام', 'Action items')),
      table([[pick(l, 'المهمة', 'Task'), pick(l, 'المسؤول', 'Owner'), pick(l, 'الموعد', 'Due')], [pick(l, 'مثال: إرسال التقرير', 'Example: send the report'), '', '']]),
    ]),
  },
  {
    id: 'biz-project-plan', app: 'SHEET', category: 'business',
    title: { ar: 'خطة مشروع', en: 'Project plan' },
    description: { ar: 'مهام ومسؤولون ومواعيد وحالة من قائمة، مع نسبة إنجاز محسوبة.', en: 'Tasks, owners, dates and status list with a computed completion rate.' },
    build: (l) => sheetDoc(l, pick(l, 'خطة مشروع', 'Project plan'), [{
      name: pick(l, 'المهام', 'Tasks'), columnWidths: { A: 260, B: 150, C: 130, D: 140 },
      cells: {
        A1: head(pick(l, 'المهمة', 'Task')), B1: head(pick(l, 'المسؤول', 'Owner')), C1: head(pick(l, 'الموعد', 'Due')), D1: head(pick(l, 'الحالة', 'Status')),
        A2: cell(pick(l, 'تحديد النطاق', 'Define scope')), B2: cell(''), C2: cell(''), D2: cell(pick(l, 'منجزة', 'Done'), { validation: { type: 'list', values: [pick(l, 'لم تبدأ', 'Not started'), pick(l, 'جارية', 'In progress'), pick(l, 'منجزة', 'Done')] } }),
        A3: cell(pick(l, 'التنفيذ', 'Delivery')), D3: cell(pick(l, 'جارية', 'In progress'), { validation: { type: 'list', values: [pick(l, 'لم تبدأ', 'Not started'), pick(l, 'جارية', 'In progress'), pick(l, 'منجزة', 'Done')] } }),
        A4: cell(pick(l, 'الإطلاق', 'Launch')), D4: cell(pick(l, 'لم تبدأ', 'Not started'), { validation: { type: 'list', values: [pick(l, 'لم تبدأ', 'Not started'), pick(l, 'جارية', 'In progress'), pick(l, 'منجزة', 'Done')] } }),
        A6: cell(pick(l, 'نسبة الإنجاز', 'Completion'), { format: { bold: true } }),
        B6: pct(0.333, `=IF(COUNTA(D2:D4)=0,0,COUNTIF(D2:D4,"${pick(l, 'منجزة', 'Done')}")/COUNTA(D2:D4))`),
      },
    }]),
  },
  {
    id: 'biz-company-profile', app: 'SHOW', category: 'business',
    title: { ar: 'ملف تعريف الشركة', en: 'Company profile' },
    description: { ar: 'عرض تعريفي: من نحن، الخدمات، لماذا نحن، والتواصل.', en: 'Intro deck: who we are, services, why us, contact.' },
    build: (l) => showDoc(l, pick(l, 'ملف تعريف الشركة', 'Company profile'), [
      { title: pick(l, 'اسم الشركة', 'Company name'), bullets: [pick(l, 'شعار أو وصف قصير', 'Tagline or short description')] },
      { title: pick(l, 'من نحن', 'Who we are'), bullets: [pick(l, 'سنة التأسيس والفريق', 'Founded and team'), pick(l, 'الأسواق التي نخدمها', 'Markets we serve')] },
      { title: pick(l, 'خدماتنا', 'Our services'), bullets: [pick(l, 'خدمة ١', 'Service 1'), pick(l, 'خدمة ٢', 'Service 2'), pick(l, 'خدمة ٣', 'Service 3')] },
      { title: pick(l, 'لماذا نحن', 'Why us'), bullets: [pick(l, 'ميزة تنافسية', 'Competitive edge'), pick(l, 'أرقام ونتائج', 'Numbers and results')] },
      { title: pick(l, 'تواصل معنا', 'Contact us'), bullets: ['info@example.com', pick(l, 'الموقع الإلكتروني', 'Website')] },
    ]),
  },
  /* HR */
  {
    id: 'hr-leave-form', app: 'WRITER', category: 'hr', dynamic: 'form',
    title: { ar: 'نموذج طلب إجازة', en: 'Leave request form' },
    description: { ar: 'نموذج تفاعلي بحقول تعبئة: الاسم، نوع الإجازة، التواريخ، والموافقة.', en: 'Interactive form fields: name, leave type, dates and approval.' },
    build: (l) => writerDoc(l, pick(l, 'نموذج طلب إجازة', 'Leave request form'), [
      h1(pick(l, 'طلب إجازة', 'Leave request')),
      field('text', pick(l, 'اسم الموظف', 'Employee name'), '', undefined, true),
      field('text', pick(l, 'القسم / المسمى الوظيفي', 'Department / job title')),
      field('dropdown', pick(l, 'نوع الإجازة', 'Leave type'), pick(l, 'سنوية', 'Annual'), [pick(l, 'سنوية', 'Annual'), pick(l, 'مرضية', 'Sick'), pick(l, 'طارئة', 'Emergency'), pick(l, 'بدون راتب', 'Unpaid')], true),
      field('date', pick(l, 'من تاريخ', 'From date'), '', undefined, true),
      field('date', pick(l, 'إلى تاريخ', 'To date'), '', undefined, true),
      field('text', pick(l, 'سبب الإجازة', 'Reason')),
      field('checkbox', pick(l, 'تم تسليم المهام للزميل البديل', 'Handover completed'), false),
      h2(pick(l, 'الموافقة', 'Approval')),
      field('dropdown', pick(l, 'قرار المدير', 'Manager decision'), pick(l, 'قيد المراجعة', 'Pending'), [pick(l, 'قيد المراجعة', 'Pending'), pick(l, 'موافق', 'Approved'), pick(l, 'مرفوض', 'Rejected')]),
    ]),
  },
  {
    id: 'hr-attendance', app: 'SHEET', category: 'hr', dynamic: 'data',
    title: { ar: 'سجل حضور الموظفين', en: 'Employee attendance' },
    description: { ar: 'قالب بيانات: حالة يومية من قائمة، وعدّ تلقائي لأيام الحضور والغياب.', en: 'Data template: daily status list with automatic present/absent counts.' },
    build: (l) => {
      const present = pick(l, 'حاضر', 'Present'); const absent = pick(l, 'غائب', 'Absent'); const leave = pick(l, 'إجازة', 'Leave');
      const status = (v: string) => cell(v, { validation: { type: 'list', values: [present, absent, leave] } });
      return sheetDoc(l, pick(l, 'سجل الحضور', 'Attendance'), [{
        name: pick(l, 'الحضور', 'Attendance'), columnWidths: { A: 200, B: 120, C: 120, D: 120, E: 120, F: 130, G: 130 },
        cells: {
          A1: head(pick(l, 'الموظف', 'Employee')), B1: head(pick(l, 'الأحد', 'Sun')), C1: head(pick(l, 'الاثنين', 'Mon')), D1: head(pick(l, 'الثلاثاء', 'Tue')), E1: head(pick(l, 'الأربعاء', 'Wed')), F1: head(pick(l, 'أيام الحضور', 'Present days')), G1: head(pick(l, 'أيام الغياب', 'Absent days')),
          A2: cell(pick(l, 'موظف ١', 'Employee 1')), B2: status(present), C2: status(present), D2: status(absent), E2: status(present),
          F2: cell(3, { formula: `=COUNTIF(B2:E2,"${present}")` }), G2: cell(1, { formula: `=COUNTIF(B2:E2,"${absent}")` }),
          A3: cell(pick(l, 'موظف ٢', 'Employee 2')), B3: status(present), C3: status(leave), D3: status(present), E3: status(present),
          F3: cell(3, { formula: `=COUNTIF(B3:E3,"${present}")` }), G3: cell(0, { formula: `=COUNTIF(B3:E3,"${absent}")` }),
        },
      }]);
    },
  },
  {
    id: 'hr-onboarding', app: 'SHOW', category: 'hr',
    title: { ar: 'تهيئة موظف جديد', en: 'New hire onboarding' },
    description: { ar: 'ترحيب، الفريق، أدوات العمل، وخطة أول أسبوع.', en: 'Welcome, team, tools and first-week plan.' },
    build: (l) => showDoc(l, pick(l, 'أهلًا بك في الفريق', 'Welcome to the team'), [
      { title: pick(l, 'أهلًا بك!', 'Welcome!'), bullets: [pick(l, 'سعداء بانضمامك', 'Glad to have you')] },
      { title: pick(l, 'فريقك', 'Your team'), bullets: [pick(l, 'مديرك المباشر', 'Your manager'), pick(l, 'زملاؤك الأساسيون', 'Key teammates')] },
      { title: pick(l, 'أدوات العمل', 'Your tools'), bullets: [pick(l, 'البريد والملفات', 'Mail and files'), pick(l, 'قنوات التواصل', 'Communication channels')] },
      { title: pick(l, 'أول أسبوع', 'First week'), bullets: [pick(l, 'اليوم ١: التعريف والإعداد', 'Day 1: intro and setup'), pick(l, 'اليوم ٣: أول مهمة', 'Day 3: first task'), pick(l, 'اليوم ٥: مراجعة مع المدير', 'Day 5: manager review')] },
    ]),
  },
  /* Finance */
  {
    id: 'fin-invoice', app: 'SHEET', category: 'finance', dynamic: 'data',
    title: { ar: 'فاتورة مبيعات', en: 'Sales invoice' },
    description: { ar: 'قالب بيانات: بنود وكميات وأسعار، مجموع وضريبة وإجمالي بصيغ جاهزة.', en: 'Data template: items, quantities, prices, subtotal, tax and total formulas.' },
    build: (l) => sheetDoc(l, pick(l, 'فاتورة مبيعات', 'Sales invoice'), [{
      name: pick(l, 'الفاتورة', 'Invoice'), columnWidths: { A: 280, B: 110, C: 140, D: 150 },
      cells: {
        A1: cell(pick(l, 'فاتورة رقم: 1001', 'Invoice #: 1001'), { format: { bold: true, fontSize: 16 } }),
        A2: cell(pick(l, 'العميل: ____', 'Customer: ____')),
        A4: head(pick(l, 'البند', 'Item')), B4: head(pick(l, 'الكمية', 'Qty')), C4: head(pick(l, 'سعر الوحدة', 'Unit price')), D4: head(pick(l, 'المبلغ', 'Amount')),
        A5: cell(pick(l, 'خدمة استشارية', 'Consulting service')), B5: cell(2), C5: money(500), D5: money(1000, '=B5*C5'),
        A6: cell(pick(l, 'منتج', 'Product')), B6: cell(3), C6: money(120), D6: money(360, '=B6*C6'),
        A7: cell(''), B7: cell(0), C7: money(0), D7: money(0, '=B7*C7'),
        C9: cell(pick(l, 'المجموع الفرعي', 'Subtotal'), { format: { bold: true } }), D9: money(1360, '=SUM(D5:D7)'),
        C10: cell(pick(l, 'الضريبة 15%', 'Tax 15%')), D10: money(204, '=D9*0.15'),
        C11: cell(pick(l, 'الإجمالي المستحق', 'Total due'), { format: { bold: true, background: '#dcfce7' } }), D11: money(1564, '=D9+D10'),
      },
    }]),
  },
  {
    id: 'fin-budget-report', app: 'WRITER', category: 'finance',
    title: { ar: 'تقرير ميزانية', en: 'Budget report' },
    description: { ar: 'ملخص تنفيذي وجدول بنود وانحرافات وتوصيات.', en: 'Executive summary, line-item table, variances and recommendations.' },
    build: (l) => writerDoc(l, pick(l, 'تقرير الميزانية', 'Budget report'), [
      h1(pick(l, 'تقرير الميزانية', 'Budget report')),
      p(pick(l, 'الفترة: ____  |  القسم: ____  |  أُعدّ بواسطة: ____', 'Period: ____  |  Department: ____  |  Prepared by: ____')),
      h2(pick(l, 'ملخص تنفيذي', 'Executive summary')), p(pick(l, 'اكتب أبرز النتائج في سطرين أو ثلاثة.', 'Summarise the headline results in two or three lines.')),
      h2(pick(l, 'البنود', 'Line items')),
      table([[pick(l, 'البند', 'Item'), pick(l, 'المخطط', 'Planned'), pick(l, 'الفعلي', 'Actual'), pick(l, 'الانحراف', 'Variance')],
        [pick(l, 'رواتب', 'Salaries'), '', '', ''], [pick(l, 'تشغيل', 'Operations'), '', '', ''], [pick(l, 'تسويق', 'Marketing'), '', '', '']]),
      h2(pick(l, 'التوصيات', 'Recommendations')), li(pick(l, 'توصية ١', 'Recommendation 1')), li(pick(l, 'توصية ٢', 'Recommendation 2')),
    ]),
  },
  {
    id: 'fin-quarterly-results', app: 'SHOW', category: 'finance',
    title: { ar: 'نتائج ربع سنوية', en: 'Quarterly results' },
    description: { ar: 'أبرز الأرقام، الإيرادات، المصروفات، والتوقعات.', en: 'Headlines, revenue, expenses and outlook.' },
    build: (l) => showDoc(l, pick(l, 'النتائج الربع سنوية', 'Quarterly results'), [
      { title: pick(l, 'النتائج الربع سنوية', 'Quarterly results'), bullets: [pick(l, 'الربع: ____', 'Quarter: ____')] },
      { title: pick(l, 'أبرز الأرقام', 'Headlines'), bullets: [pick(l, 'الإيرادات: ____', 'Revenue: ____'), pick(l, 'النمو: ____%', 'Growth: ____%'), pick(l, 'هامش الربح: ____%', 'Margin: ____%')] },
      { title: pick(l, 'الإيرادات والمصروفات', 'Revenue and expenses'), bullets: [pick(l, 'أكبر مصدر إيراد', 'Top revenue source'), pick(l, 'أكبر بند مصروف', 'Largest expense')] },
      { title: pick(l, 'التوقعات', 'Outlook'), bullets: [pick(l, 'هدف الربع القادم', 'Next-quarter target'), pick(l, 'المخاطر والفرص', 'Risks and opportunities')] },
    ]),
  },
  /* Education */
  {
    id: 'edu-lesson-plan', app: 'WRITER', category: 'education',
    title: { ar: 'خطة درس', en: 'Lesson plan' },
    description: { ar: 'أهداف تعلم وأنشطة وتقييم وواجب منزلي.', en: 'Learning goals, activities, assessment and homework.' },
    build: (l) => writerDoc(l, pick(l, 'خطة درس', 'Lesson plan'), [
      h1(pick(l, 'خطة درس: ____', 'Lesson plan: ____')),
      p(pick(l, 'المادة: ____  |  الصف: ____  |  المدة: ____ دقيقة', 'Subject: ____  |  Class: ____  |  Duration: ____ min')),
      h2(pick(l, 'أهداف التعلم', 'Learning goals')), li(pick(l, 'أن يتمكن الطالب من …', 'Students will be able to …')),
      h2(pick(l, 'الأنشطة', 'Activities')), li(pick(l, 'تمهيد (٥ دقائق)', 'Warm-up (5 min)'), true), li(pick(l, 'شرح وتطبيق', 'Teach and practise'), true), li(pick(l, 'نشاط جماعي', 'Group activity'), true),
      h2(pick(l, 'التقييم', 'Assessment')), p(pick(l, 'أسئلة ختامية قصيرة لقياس الفهم.', 'Short exit questions to check understanding.')),
      h2(pick(l, 'الواجب المنزلي', 'Homework')), p(pick(l, 'تمرين صفحة ____', 'Exercise page ____')),
    ]),
  },
  {
    id: 'edu-gradebook', app: 'SHEET', category: 'education', dynamic: 'data',
    title: { ar: 'سجل درجات الطلاب', en: 'Student gradebook' },
    description: { ar: 'قالب بيانات: درجات ومعدل محسوب وتنسيق شرطي للدرجات المنخفضة.', en: 'Data template: scores, computed average, conditional formatting for low scores.' },
    build: (l) => sheetDoc(l, pick(l, 'سجل الدرجات', 'Gradebook'), [{
      name: pick(l, 'الدرجات', 'Grades'), columnWidths: { A: 200, B: 110, C: 110, D: 110, E: 120 },
      conditionalFormats: [{ id: 'cf-low', range: 'E2:E4', type: 'cellIs', operator: '<', value: '60', format: { background: '#fee2e2', bold: true } }],
      cells: {
        A1: head(pick(l, 'الطالب', 'Student')), B1: head(pick(l, 'اختبار ١', 'Quiz 1')), C1: head(pick(l, 'اختبار ٢', 'Quiz 2')), D1: head(pick(l, 'المشروع', 'Project')), E1: head(pick(l, 'المعدل', 'Average')),
        A2: cell(pick(l, 'طالب ١', 'Student 1')), B2: cell(80), C2: cell(90), D2: cell(85), E2: cell(85, { formula: '=AVERAGE(B2:D2)', format: { bold: true } }),
        A3: cell(pick(l, 'طالب ٢', 'Student 2')), B3: cell(55), C3: cell(60), D3: cell(50), E3: cell(55, { formula: '=AVERAGE(B3:D3)', format: { bold: true } }),
        A4: cell(pick(l, 'طالب ٣', 'Student 3')), B4: cell(95), C4: cell(92), D4: cell(98), E4: cell(95, { formula: '=AVERAGE(B4:D4)', format: { bold: true } }),
        A6: cell(pick(l, 'معدل الصف', 'Class average'), { format: { bold: true } }), E6: cell(78.3, { formula: '=AVERAGE(E2:E4)', format: { bold: true, background: '#dbeafe' } }),
      },
    }]),
  },
  {
    id: 'edu-lecture', app: 'SHOW', category: 'education',
    title: { ar: 'محاضرة تعليمية', en: 'Lecture deck' },
    description: { ar: 'أهداف، مفاهيم أساسية، مثال تطبيقي، وأسئلة نقاش.', en: 'Goals, key concepts, worked example and discussion questions.' },
    build: (l) => showDoc(l, pick(l, 'عنوان المحاضرة', 'Lecture title'), [
      { title: pick(l, 'عنوان المحاضرة', 'Lecture title'), bullets: [pick(l, 'المادة والمحاضر', 'Course and lecturer')] },
      { title: pick(l, 'أهداف اليوم', "Today's goals"), bullets: [pick(l, 'هدف ١', 'Goal 1'), pick(l, 'هدف ٢', 'Goal 2')] },
      { title: pick(l, 'المفاهيم الأساسية', 'Key concepts'), bullets: [pick(l, 'مفهوم ١: تعريف', 'Concept 1: definition'), pick(l, 'مفهوم ٢: تعريف', 'Concept 2: definition')] },
      { title: pick(l, 'مثال تطبيقي', 'Worked example'), bullets: [pick(l, 'خطوات الحل', 'Solution steps')] },
      { title: pick(l, 'أسئلة للنقاش', 'Discussion'), bullets: [pick(l, 'سؤال ١', 'Question 1'), pick(l, 'سؤال ٢', 'Question 2')] },
    ]),
  },
  /* Legal */
  {
    id: 'legal-service-agreement', app: 'WRITER', category: 'legal', dynamic: 'form',
    title: { ar: 'اتفاقية تقديم خدمة', en: 'Service agreement' },
    description: { ar: 'نموذج تفاعلي: الأطراف، نطاق الخدمة، المقابل، المدة، والتوقيع.', en: 'Interactive form: parties, scope, fees, term and signature.' },
    build: (l) => writerDoc(l, pick(l, 'اتفاقية تقديم خدمة', 'Service agreement'), [
      h1(pick(l, 'اتفاقية تقديم خدمة', 'Service agreement')),
      p(pick(l, 'أُبرمت هذه الاتفاقية بين الطرفين التاليين:', 'This agreement is made between:')),
      field('text', pick(l, 'الطرف الأول (مقدم الخدمة)', 'First party (provider)'), '', undefined, true),
      field('text', pick(l, 'الطرف الثاني (العميل)', 'Second party (client)'), '', undefined, true),
      h2(pick(l, '١. نطاق الخدمة', '1. Scope of services')),
      p(pick(l, 'يلتزم مقدم الخدمة بتقديم: ____', 'The provider shall deliver: ____')),
      h2(pick(l, '٢. المقابل والدفع', '2. Fees and payment')),
      field('text', pick(l, 'قيمة المقابل', 'Fee amount'), '', undefined, true),
      field('dropdown', pick(l, 'طريقة الدفع', 'Payment method'), pick(l, 'تحويل بنكي', 'Bank transfer'), [pick(l, 'تحويل بنكي', 'Bank transfer'), pick(l, 'نقدًا', 'Cash'), pick(l, 'شيك', 'Cheque')]),
      h2(pick(l, '٣. المدة والإنهاء', '3. Term and termination')),
      field('date', pick(l, 'تاريخ البدء', 'Start date')), field('date', pick(l, 'تاريخ الانتهاء', 'End date')),
      p(pick(l, 'يجوز لأي طرف الإنهاء بإشعار كتابي قبل ٣٠ يومًا.', 'Either party may terminate with 30 days written notice.')),
      h2(pick(l, 'التوقيع', 'Signatures')),
      table([[pick(l, 'الطرف الأول', 'First party'), pick(l, 'الطرف الثاني', 'Second party')], [pick(l, 'الاسم والتوقيع والتاريخ', 'Name, signature, date'), pick(l, 'الاسم والتوقيع والتاريخ', 'Name, signature, date')]]),
    ]),
  },
  {
    id: 'legal-case-tracker', app: 'SHEET', category: 'legal', dynamic: 'data',
    title: { ar: 'متابعة القضايا', en: 'Case tracker' },
    description: { ar: 'قالب بيانات: قضايا وجلسات وحالة من قائمة وعدّ للقضايا المفتوحة.', en: 'Data template: cases, hearings, status list and open-case count.' },
    build: (l) => {
      const open = pick(l, 'مفتوحة', 'Open'); const closed = pick(l, 'مغلقة', 'Closed'); const pending = pick(l, 'بانتظار جلسة', 'Awaiting hearing');
      const status = (v: string) => cell(v, { validation: { type: 'list', values: [open, pending, closed] } });
      return sheetDoc(l, pick(l, 'متابعة القضايا', 'Case tracker'), [{
        name: pick(l, 'القضايا', 'Cases'), columnWidths: { A: 140, B: 220, C: 160, D: 140, E: 150 },
        cells: {
          A1: head(pick(l, 'رقم القضية', 'Case #')), B1: head(pick(l, 'الموكل', 'Client')), C1: head(pick(l, 'المحكمة', 'Court')), D1: head(pick(l, 'الجلسة القادمة', 'Next hearing')), E1: head(pick(l, 'الحالة', 'Status')),
          A2: cell('2026-101'), B2: cell(pick(l, 'موكل ١', 'Client 1')), C2: cell(''), D2: cell(''), E2: status(open),
          A3: cell('2026-102'), B3: cell(pick(l, 'موكل ٢', 'Client 2')), E3: status(pending),
          A4: cell('2026-103'), B4: cell(pick(l, 'موكل ٣', 'Client 3')), E4: status(closed),
          A6: cell(pick(l, 'قضايا مفتوحة', 'Open cases'), { format: { bold: true } }), B6: cell(1, { formula: `=COUNTIF(E2:E4,"${open}")`, format: { bold: true } }),
        },
      }]);
    },
  },
  {
    id: 'legal-compliance-brief', app: 'SHOW', category: 'legal',
    title: { ar: 'إحاطة امتثال', en: 'Compliance briefing' },
    description: { ar: 'المتطلبات، المخاطر، الإجراءات، والمسؤوليات.', en: 'Requirements, risks, actions and responsibilities.' },
    build: (l) => showDoc(l, pick(l, 'إحاطة الامتثال', 'Compliance briefing'), [
      { title: pick(l, 'إحاطة الامتثال', 'Compliance briefing'), bullets: [pick(l, 'النطاق والفترة', 'Scope and period')] },
      { title: pick(l, 'المتطلبات', 'Requirements'), bullets: [pick(l, 'متطلب ١', 'Requirement 1'), pick(l, 'متطلب ٢', 'Requirement 2')] },
      { title: pick(l, 'المخاطر', 'Risks'), bullets: [pick(l, 'خطر ١ وأثره', 'Risk 1 and impact')] },
      { title: pick(l, 'الإجراءات والمسؤوليات', 'Actions and owners'), bullets: [pick(l, 'إجراء — مسؤول — موعد', 'Action — owner — due')] },
    ]),
  },
  /* Marketing */
  {
    id: 'mkt-campaign-brief', app: 'WRITER', category: 'marketing',
    title: { ar: 'موجز حملة تسويقية', en: 'Campaign brief' },
    description: { ar: 'الهدف والجمهور والرسالة والقنوات ومؤشرات النجاح.', en: 'Goal, audience, message, channels and success metrics.' },
    build: (l) => writerDoc(l, pick(l, 'موجز حملة تسويقية', 'Campaign brief'), [
      h1(pick(l, 'موجز حملة: ____', 'Campaign brief: ____')),
      h2(pick(l, 'الهدف', 'Goal')), p(pick(l, 'ما النتيجة المطلوبة؟ (وعي / مبيعات / تسجيلات)', 'What outcome? (awareness / sales / sign-ups)')),
      h2(pick(l, 'الجمهور المستهدف', 'Target audience')), li(pick(l, 'العمر والموقع والاهتمامات', 'Age, location, interests')),
      h2(pick(l, 'الرسالة الأساسية', 'Core message')), p(pick(l, 'جملة واحدة تلخص العرض.', 'One sentence that sums up the offer.')),
      h2(pick(l, 'القنوات والميزانية', 'Channels and budget')),
      table([[pick(l, 'القناة', 'Channel'), pick(l, 'الميزانية', 'Budget'), pick(l, 'المحتوى', 'Content')], [pick(l, 'وسائل التواصل', 'Social media'), '', ''], [pick(l, 'البريد الإلكتروني', 'Email'), '', '']]),
      h2(pick(l, 'مؤشرات النجاح', 'Success metrics')), li(pick(l, 'مؤشر ١: هدف رقمي', 'Metric 1: numeric target')),
    ]),
  },
  {
    id: 'mkt-content-calendar', app: 'SHEET', category: 'marketing', dynamic: 'data',
    title: { ar: 'تقويم محتوى', en: 'Content calendar' },
    description: { ar: 'قالب بيانات: منشورات وقنوات وحالة نشر من قائمة وعدّ للمنشور.', en: 'Data template: posts, channels, publish status list and published count.' },
    build: (l) => {
      const draft = pick(l, 'مسودة', 'Draft'); const ready = pick(l, 'جاهز', 'Ready'); const published = pick(l, 'منشور', 'Published');
      const status = (v: string) => cell(v, { validation: { type: 'list', values: [draft, ready, published] } });
      return sheetDoc(l, pick(l, 'تقويم المحتوى', 'Content calendar'), [{
        name: pick(l, 'المحتوى', 'Content'), columnWidths: { A: 130, B: 260, C: 150, D: 130, E: 150 },
        cells: {
          A1: head(pick(l, 'التاريخ', 'Date')), B1: head(pick(l, 'العنوان', 'Title')), C1: head(pick(l, 'القناة', 'Channel')), D1: head(pick(l, 'النوع', 'Type')), E1: head(pick(l, 'الحالة', 'Status')),
          A2: cell(''), B2: cell(pick(l, 'منشور تعريفي بالمنتج', 'Product intro post')), C2: cell(pick(l, 'إنستغرام', 'Instagram')), D2: cell(pick(l, 'صورة', 'Image')), E2: status(published),
          A3: cell(''), B3: cell(pick(l, 'نصائح الاستخدام', 'Usage tips')), C3: cell(pick(l, 'تيك توك', 'TikTok')), D3: cell(pick(l, 'فيديو', 'Video')), E3: status(ready),
          A4: cell(''), B4: cell(pick(l, 'قصة عميل', 'Customer story')), C4: cell(pick(l, 'المدونة', 'Blog')), D4: cell(pick(l, 'مقال', 'Article')), E4: status(draft),
          A6: cell(pick(l, 'منشورات منشورة', 'Published posts'), { format: { bold: true } }), B6: cell(1, { formula: `=COUNTIF(E2:E4,"${published}")`, format: { bold: true } }),
        },
      }]);
    },
  },
  {
    id: 'mkt-pitch', app: 'SHOW', category: 'marketing',
    title: { ar: 'عرض تسويقي', en: 'Marketing pitch' },
    description: { ar: 'المشكلة والحل والسوق والعرض والدعوة لاتخاذ إجراء.', en: 'Problem, solution, market, offer and call to action.' },
    build: (l) => showDoc(l, pick(l, 'عرضنا التسويقي', 'Our pitch'), [
      { title: pick(l, 'عرضنا التسويقي', 'Our pitch'), bullets: [pick(l, 'اسم المنتج أو الخدمة', 'Product or service name')] },
      { title: pick(l, 'المشكلة', 'The problem'), bullets: [pick(l, 'ما يعاني منه العميل اليوم', 'What customers struggle with today')] },
      { title: pick(l, 'الحل', 'The solution'), bullets: [pick(l, 'كيف نحلها ببساطة', 'How we solve it simply'), pick(l, 'أهم ثلاث مزايا', 'Top three benefits')] },
      { title: pick(l, 'السوق والفرصة', 'Market and opportunity'), bullets: [pick(l, 'حجم السوق ونموه', 'Market size and growth')] },
      { title: pick(l, 'العرض والخطوة التالية', 'Offer and next step'), bullets: [pick(l, 'السعر أو الباقة', 'Price or package'), pick(l, 'ابدأ اليوم: ____', 'Start today: ____')] },
    ]),
  },
];

export function filterTemplates(
  templates: StarterTemplate[],
  input: { app?: TemplateApp | 'ALL'; category?: TemplateCategoryId | 'ALL'; query?: string; locale: TemplateLocale },
): StarterTemplate[] {
  const q = (input.query || '').trim().toLowerCase();
  return templates.filter((t) =>
    (input.app === undefined || input.app === 'ALL' || t.app === input.app) &&
    (input.category === undefined || input.category === 'ALL' || t.category === input.category) &&
    (!q || t.title[input.locale].toLowerCase().includes(q) || t.description[input.locale].toLowerCase().includes(q) || t.title.ar.includes(q) || t.title.en.toLowerCase().includes(q)));
}

/** Plain-text preview lines extracted from the built native document. */
export function templatePreviewLines(template: StarterTemplate, locale: TemplateLocale, max = 5): string[] {
  const doc = template.build(locale);
  const lines: string[] = [];
  if (template.app === 'WRITER') {
    for (const b of doc.blocks || []) {
      const text = b.type === 'form-field' ? `${b.formField?.label || ''} …` : (b.runs || []).map((r: any) => r.text).join('');
      if (text.trim()) lines.push(text.trim());
      if (lines.length >= max) break;
    }
  } else if (template.app === 'SHEET') {
    const cells = doc.sheets?.[0]?.cells || {};
    const row1 = Object.entries(cells).filter(([ref]) => /1$/.test(ref)).map(([, c]: any) => String(c.value ?? '')).filter(Boolean);
    if (row1.length) lines.push(row1.join(' · '));
    const formulas = Object.values(cells).filter((c: any) => c.formula).length;
    if (formulas) lines.push(locale === 'ar' ? `${formulas} صيغة جاهزة` : `${formulas} ready formulas`);
    lines.push(locale === 'ar' ? `ورقة: ${doc.sheets?.[0]?.name || ''}` : `Sheet: ${doc.sheets?.[0]?.name || ''}`);
  } else {
    for (const slide of doc.slides || []) {
      const title = (slide.elements || []).find((e: any) => e.type === 'text')?.text;
      if (title) lines.push(title);
      if (lines.length >= max) break;
    }
  }
  return lines.slice(0, max);
}

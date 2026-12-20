/**
 * In-editor help center content for IMKAN Office (Writer/Sheet/Show).
 * Real operations only — every topic describes a feature that exists in
 * the editor. Searchable in Arabic and English; shortcuts panel lists the
 * standard shortcuts audited across the three apps.
 */
export type OfficeHelpApp = 'writer' | 'sheet' | 'show';
export type OfficeHelpTopic = {
  id: string;
  app: OfficeHelpApp | 'all';
  titleEn: string;
  titleAr: string;
  bodyEn: string;
  bodyAr: string;
  keywords: string;
};

const T = (id: string, app: OfficeHelpTopic['app'], titleEn: string, titleAr: string, bodyEn: string, bodyAr: string, keywords = ''): OfficeHelpTopic =>
  ({ id, app, titleEn, titleAr, bodyEn, bodyAr, keywords });

export const OFFICE_HELP_TOPICS: OfficeHelpTopic[] = [
  // ---- all apps ----
  T('save-versions', 'all', 'Saving and version history', 'الحفظ وسجل الإصدارات',
    'Documents autosave to WorkDrive. Every save creates a version; open Version history from the rail/menu to compare with the current document or restore an older version (restoring first backs up the current content).',
    'تُحفظ المستندات تلقائيًا في WorkDrive، وكل حفظ ينشئ إصدارًا. افتح سجل الإصدارات من الشريط الجانبي أو القائمة للمقارنة مع المستند الحالي أو استعادة إصدار أقدم (الاستعادة تحفظ نسخة احتياطية من المحتوى الحالي أولًا).', 'autosave restore compare حفظ استعادة'),
  T('share', 'all', 'Sharing', 'المشاركة',
    'Use Share in the title bar to share the file with people or a link, with view or edit permission. Sharing follows WorkDrive permissions; people without access cannot open the document.',
    'استخدم «مشاركة» في شريط العنوان لمشاركة الملف مع أشخاص أو عبر رابط، بصلاحية عرض أو تحرير. تخضع المشاركة لصلاحيات WorkDrive، ومن لا يملك صلاحية لا يستطيع فتح المستند.', 'permissions link صلاحيات رابط'),
  T('approval', 'all', 'Approval workflow', 'سير عمل الموافقة',
    'Approval in the title bar submits the document to an existing WorkDrive approval workflow and shows its status. If you are a participant, you can approve or reject with a comment directly in the editor; the decision is recorded in the workflow task.',
    'زر «الموافقة» في شريط العنوان يرسل المستند إلى سير عمل موافقة موجود في WorkDrive ويعرض حالته. إذا كنت مشاركًا يمكنك الموافقة أو الرفض مع تعليق مباشرة داخل المحرر، ويُسجَّل القرار في مهمة سير العمل.', 'approve reject workflow موافقة رفض'),
  T('signature', 'all', 'Internal e-signature (Writer/Show)', 'التوقيع الإلكتروني الداخلي (Writer/Show)',
    'In Writer and Show, Signatures lets you request signatures from organization members in a set order. Each signer draws or types a signature and confirms consent; the signature block is filled in the document, a new version is saved, and an audit trail records who signed, when, and the document SHA-256 hash before/after. This is an internal e-signature, not a certified-CA or qualified signature.',
    'في Writer وShow يتيح «التوقيعات» طلب توقيعات أعضاء المؤسسة بترتيب محدد. يرسم كل موقّع توقيعه أو يكتبه ويؤكد الموافقة، فيُملأ مربع التوقيع في المستند ويُحفظ إصدار جديد، ويسجّل سجل التدقيق من وقّع ومتى وبصمة SHA-256 للمستند قبل/بعد. هذا توقيع إلكتروني داخلي، وليس توقيعًا معتمدًا من جهة تصديق أو توقيعًا مؤهلًا.', 'sign signers audit hash توقيع موقّعين تدقيق'),
  T('templates', 'all', 'Templates', 'القوالب',
    'Create documents from the templates gallery (by job: business, HR, finance, education, legal, marketing) or save the current document as a team/personal template from the editor menu.',
    'أنشئ مستندات من معرض القوالب (حسب العمل: أعمال، موارد بشرية، مالية، تعليم، قانوني، تسويق) أو احفظ المستند الحالي كقالب فريق/شخصي من قائمة المحرر.', 'gallery قالب معرض'),
  T('presence-comments', 'all', 'Presence, comments and mentions', 'الحضور والتعليقات والإشارات',
    'Colleagues editing the same document appear in the title bar with live cursors. Add comments and @mention members by name or email; mentioned members receive a WorkDrive notification.',
    'يظهر الزملاء الذين يحررون المستند نفسه في شريط العنوان مع مؤشرات حية. أضف تعليقات وأشر إلى الأعضاء بـ @الاسم أو البريد؛ يصل المذكورين إشعار في WorkDrive.', 'mention notification تعليق إشعار'),
  T('export', 'all', 'Export and print', 'التصدير والطباعة',
    'Export to DOCX/XLSX/PPTX, ODF (ODT/ODS/ODP) or PDF from the File menu, subject to document/org export policy. Print uses the print layout (Writer pages, Sheet print area/settings, Show slides or notes).',
    'صدّر إلى DOCX/XLSX/PPTX أو ODF (ODT/ODS/ODP) أو PDF من قائمة ملف، وفق سياسة التصدير للمستند/المؤسسة. تستخدم الطباعة تخطيط الطباعة (صفحات Writer، منطقة/إعدادات طباعة Sheet، شرائح أو ملاحظات Show).', 'docx pdf odt تصدير طباعة'),
  T('ai-assistant', 'all', 'AI assistant (local + provider)', 'مساعد الذكاء الاصطناعي (محلي + مزوّد)',
    'The ✦ rail button opens the AI assistant. Local tools (labelled “local”) run on your device: extractive summary, readability, keywords and grammar/style in Writer; insights, ask-your-data, formula and chart suggestions in Sheet; layout, speaker-notes draft, deck summary and outline skeleton in Show. Generative actions (rewrite, continue, translate, explain, generate) need an admin-configured AI provider (AI_PROVIDER / AI_API_KEY / AI_MODEL); without one they stay disabled with the reason shown. Every suggestion is previewed first and applied only when you click Accept — nothing is overwritten silently.',
    'زر ✦ في الشريط الجانبي يفتح مساعد الذكاء الاصطناعي. الأدوات المحلية (الموسومة «محلي») تعمل على جهازك: ملخص استخلاصي وقابلية قراءة وكلمات مفتاحية ونحو/أسلوب في Writer؛ رؤى وسؤال البيانات واقتراح صيغ ومخططات في Sheet؛ تخطيط ومسودة ملاحظات مقدم وملخص عرض وهيكل مخطط في Show. الإجراءات التوليدية (إعادة صياغة، متابعة، ترجمة، شرح، توليد) تحتاج مزوّد ذكاء اصطناعي يهيّئه المسؤول (AI_PROVIDER / AI_API_KEY / AI_MODEL)؛ وبدونه تبقى معطّلة مع إظهار السبب. كل اقتراح يُعاين أولًا ولا يُطبّق إلا عند النقر على قبول — لا يُستبدل شيء بصمت.', 'zia summary ask formula outline ملخص اسأل صيغة مخطط'),
  // ---- Writer ----
  T('writer-format', 'writer', 'Formatting text and styles', 'تنسيق النص والأنماط',
    'Select text and use the toolbar or Ctrl+B/I/U. Headings, title and quote styles are in the style picker (Ctrl+1/2/3 for headings); alignment is Ctrl+L/E/R/J. Clear formatting with Ctrl+Space.',
    'حدد النص واستخدم شريط الأدوات أو Ctrl+B/I/U. أنماط العناوين والعنوان الرئيسي والاقتباس في منتقي الأنماط (Ctrl+1/2/3 للعناوين)، والمحاذاة Ctrl+L/E/R/J. امسح التنسيق بـ Ctrl+Space.', 'bold heading style عريض عنوان'),
  T('writer-lists-tables', 'writer', 'Lists, tables and images', 'القوائم والجداول والصور',
    'Insert bulleted/numbered lists (Tab/Shift+Tab changes level), tables with merge/split and header rows, and images with wrap/crop/rotation from the Insert menu. Ctrl+Enter inserts a page break.',
    'أدرج قوائم نقطية/مرقمة (Tab/Shift+Tab لتغيير المستوى)، وجداول مع دمج/تقسيم وصفوف ترويسة، وصورًا مع التفاف/قص/تدوير من قائمة إدراج. Ctrl+Enter يدرج فاصل صفحة.', 'table image list جدول صورة قائمة'),
  T('writer-find', 'writer', 'Find and replace', 'البحث والاستبدال',
    'Ctrl+F opens find, Ctrl+H replace. Options include case sensitivity, whole word and regular expressions; F3 / Shift+F3 move between matches.',
    'Ctrl+F يفتح البحث وCtrl+H الاستبدال. تشمل الخيارات حساسية حالة الأحرف والكلمة الكاملة والتعبيرات النمطية؛ F3 / Shift+F3 للتنقل بين النتائج.', 'search regex بحث'),
  T('writer-review', 'writer', 'Track changes and comments', 'تتبع التغييرات والتعليقات',
    'Turn on track changes (Ctrl+Shift+E) to record insertions/deletions/formatting; accept or reject each change or all at once in the Review panel. Comments support replies, resolve and @mentions.',
    'فعّل تتبع التغييرات (Ctrl+Shift+E) لتسجيل الإدراج/الحذف/التنسيق؛ اقبل أو ارفض كل تغيير أو الكل من لوحة المراجعة. تدعم التعليقات الردود والحل والإشارات بـ @.', 'review accept reject مراجعة قبول رفض'),
  T('writer-structure', 'writer', 'Outline, TOC, sections and columns', 'المخطط والفهرس والأقسام والأعمدة',
    'The outline panel navigates by heading and can promote/demote/move sections. Insert a table of contents, footnotes/endnotes, citations and bibliography, headers/footers with page numbers, and multi-column sections from the Insert/Layout menus.',
    'تتنقل لوحة المخطط حسب العناوين ويمكنها ترقية/خفض/نقل الأقسام. أدرج فهرس محتويات وحواشي سفلية/خاتمة واستشهادات ومراجع وترويسات/تذييلات مع أرقام صفحات وأقسامًا متعددة الأعمدة من قائمتي إدراج/تخطيط.', 'toc footnote header فهرس حاشية ترويسة'),
  T('writer-spell-merge', 'writer', 'Spellcheck, grammar and mail merge', 'التدقيق الإملائي والنحوي ودمج المراسلات',
    'Spellcheck (Arabic + English) and grammar checks run from the Review/tools panels with suggestions you can accept or add to your dictionary. Mail merge fills {{fields}} from recipient records and previews each copy before export.',
    'يعمل التدقيق الإملائي (عربي + إنجليزي) والنحوي من لوحات المراجعة/الأدوات مع اقتراحات تقبلها أو تضيفها لقاموسك. يملأ دمج المراسلات {{الحقول}} من سجلات المستلمين ويعاين كل نسخة قبل التصدير.', 'spelling dictionary إملاء قاموس'),
  T('writer-forms-compare', 'writer', 'Form fields and compare', 'حقول النماذج والمقارنة',
    'Insert text/checkbox/date/dropdown form fields and switch to fill mode to complete them; responses can be exported as CSV. Compare shows differences against another version or document.',
    'أدرج حقول نموذج نص/مربع اختيار/تاريخ/قائمة وانتقل لوضع التعبئة لإكمالها؛ يمكن تصدير الردود CSV. تعرض المقارنة الفروق مقابل إصدار أو مستند آخر.', 'form fill compare نموذج مقارنة'),
  // ---- Sheet ----
  T('sheet-formulas', 'sheet', 'Formulas and functions', 'الصيغ والدوال',
    'Type = to start a formula; autocomplete suggests functions and the fx inspector lists the full catalog with Arabic descriptions. Ranges, cross-sheet references, named ranges, array/spill formulas (FILTER, SORT, UNIQUE…) and CSE array entry (Ctrl+Shift+Enter) are supported.',
    'اكتب = لبدء صيغة؛ يقترح الإكمال التلقائي الدوال ويعرض مفتش fx الفهرس الكامل مع وصف عربي. تُدعم النطاقات والمراجع بين الأوراق والنطاقات المسماة وصيغ المصفوفات/الانسكاب (FILTER وSORT وUNIQUE…) وإدخال المصفوفة CSE بـ Ctrl+Shift+Enter.', 'sum function spill دالة صيغة'),
  T('sheet-custom-functions', 'sheet', 'Custom functions', 'الدوال المخصصة',
    'Tools → Macros & custom functions lets you define a function as a formula with parameters, e.g. TAX(price, rate) with body price*rate. It is stored in the workbook, appears in the function picker and autocomplete, and runs in the same safe formula engine — no JavaScript is executed.',
    'أدوات ← الماكرو والدوال المخصصة يتيح تعريف دالة كصيغة بمعاملات، مثل TAX(price, rate) بجسم price*rate. تُحفظ في المصنف وتظهر في منتقي الدوال والإكمال التلقائي وتعمل في محرك الصيغ الآمن نفسه — لا يُنفَّذ أي JavaScript.', 'macro define parameter دالة مخصصة'),
  T('sheet-macros', 'sheet', 'Macros (record and replay)', 'الماكرو (تسجيل وإعادة تشغيل)',
    'Record common operations — entering values/formulas, formatting, sort, filter, insert/delete rows — then replay them on demand. Macros can declare parameters substituted as {{name}} in value/formula steps. Macros are step lists, not scripts: nothing arbitrary runs.',
    'سجّل العمليات الشائعة — إدخال قيم/صيغ، تنسيق، فرز، تصفية، إدراج/حذف صفوف — ثم أعد تشغيلها عند الطلب. يمكن للماكرو تعريف معاملات تُستبدل كـ {{name}} في خطوات القيمة/الصيغة. الماكرو قائمة خطوات وليس نصًا برمجيًا: لا يعمل شيء عشوائي.', 'record replay automation تسجيل تشغيل'),
  T('sheet-data', 'sheet', 'Sort, filter, tables and pivot', 'الفرز والتصفية والجداول والمحوري',
    'Sort and filter by column, remove duplicates, split text to columns, clean data (trim/case/dedupe), create tables with total rows and filters, and build pivot tables from a source range.',
    'افرز وصَفِّ حسب العمود، أزل التكرارات، قسّم النص إلى أعمدة، نظّف البيانات (قص/حالة أحرف/إزالة تكرار)، أنشئ جداول مع صفوف إجمالي ومرشحات، وابنِ جداول محورية من نطاق مصدر.', 'pivot duplicates محوري تكرار'),
  T('sheet-format', 'sheet', 'Formatting, conditional formatting, validation', 'التنسيق والتنسيق الشرطي والتحقق',
    'Number formats (currency, percent, date…), conditional formatting rules, data validation (list/number/date), freeze panes, merge cells, images and sparklines are in the toolbar and Data/Insert menus. Ctrl+B/I/U format the selection; Ctrl+; inserts today’s date.',
    'تنسيقات الأرقام (عملة، نسبة، تاريخ…) وقواعد التنسيق الشرطي والتحقق من البيانات (قائمة/رقم/تاريخ) وتجميد الأجزاء ودمج الخلايا والصور والرسوم المصغرة في شريط الأدوات وقائمتي بيانات/إدراج. Ctrl+B/I/U لتنسيق التحديد؛ Ctrl+; لإدراج تاريخ اليوم.', 'currency freeze validation عملة تجميد'),
  T('sheet-charts-print', 'sheet', 'Charts, protection and print', 'المخططات والحماية والطباعة',
    'Insert column/bar/line/area/pie/scatter/combo charts with axes, trendlines and data labels. Protect a sheet or range with a password, and set print area, orientation, fit-to-page and headers/footers in print preview (Ctrl+P).',
    'أدرج مخططات أعمدة/أشرطة/خط/مساحة/دائري/مبعثر/مركّب مع محاور وخطوط اتجاه وتسميات بيانات. احمِ ورقة أو نطاقًا بكلمة مرور، واضبط منطقة الطباعة والاتجاه والملاءمة للصفحة والترويسات/التذييلات في معاينة الطباعة (Ctrl+P).', 'chart protect print مخطط حماية طباعة'),
  T('sheet-whatif', 'sheet', 'What-if: goal seek, scenarios, external CSV', 'تحليل ماذا لو: البحث عن هدف والسيناريوهات وCSV خارجي',
    'Goal seek finds the input that reaches a target result; scenarios store named value sets you can switch between; external CSV import maps columns into the sheet and can be refreshed.',
    'يجد البحث عن هدف المدخل الذي يحقق نتيجة مستهدفة؛ تحفظ السيناريوهات مجموعات قيم مسماة تتنقل بينها؛ يستورد CSV الخارجي الأعمدة إلى الورقة مع إمكانية التحديث.', 'goal seek scenario هدف سيناريو'),
  // ---- Show ----
  T('show-slides', 'show', 'Slides, layouts and sections', 'الشرائح والتخطيطات والأقسام',
    'Add/duplicate/delete slides (Ctrl+M new slide), choose layouts, group slides into sections, hide slides, and set backgrounds, footers and slide numbers. PageUp/PageDown move between slides in the editor.',
    'أضف/انسخ/احذف الشرائح (Ctrl+M شريحة جديدة)، اختر التخطيطات، جمّع الشرائح في أقسام، أخفِ شرائح، واضبط الخلفيات والتذييلات وأرقام الشرائح. PageUp/PageDown للتنقل بين الشرائح في المحرر.', 'layout section تخطيط قسم'),
  T('show-elements', 'show', 'Text, shapes, images, tables, charts, diagrams', 'النص والأشكال والصور والجداول والمخططات والرسوم',
    'Insert text boxes, shapes, images, tables, charts and SmartArt-style diagrams (process/cycle/hierarchy/pyramid/relationship). Select multiple elements with Shift, group them (Ctrl+G), align/distribute, and use smart guides while dragging.',
    'أدرج مربعات نص وأشكالًا وصورًا وجداول ومخططات ورسومًا بأسلوب SmartArt (عملية/دورة/تسلسل/هرم/علاقة). حدد عناصر متعددة بـ Shift وجمّعها (Ctrl+G) وحاذِ/وزّع واستخدم الأدلة الذكية أثناء السحب.', 'shape diagram group شكل رسم تجميع'),
  T('show-animation', 'show', 'Animation, transitions and Morph', 'الحركة والانتقالات وMorph',
    'Add entrance/emphasis/exit animations with order, trigger and timing; set slide transitions including Morph between similar slides; preview steps before presenting.',
    'أضف حركات دخول/تأكيد/خروج مع الترتيب والمشغّل والتوقيت؛ اضبط انتقالات الشرائح بما فيها Morph بين الشرائح المتشابهة؛ عاين الخطوات قبل العرض.', 'transition morph انتقال حركة'),
  T('show-present', 'show', 'Presenting and presenter view', 'العرض وعرض المقدم',
    'F5 presents from the current slide. Presenter view shows notes, next slide and a timer, and can sync a remote/audience window. Export slides with notes to PDF or the deck as ZIP.',
    'F5 يعرض من الشريحة الحالية. يعرض عرض المقدم الملاحظات والشريحة التالية ومؤقّتًا، ويمكنه مزامنة نافذة تحكم/جمهور. صدّر الشرائح مع الملاحظات إلى PDF أو العرض كـ ZIP.', 'presenter notes مقدم ملاحظات'),
  T('show-media-master', 'show', 'Media, masters and themes', 'الوسائط والقوالب الرئيسية والسمات',
    'Embed video/audio with poster, trim, loop and volume controls. Masters control background, title/body styles, placeholders, footer and logo; themes restyle the whole deck at once.',
    'ضمّن فيديو/صوتًا مع صورة غلاف وقص وتكرار وتحكم بالصوت. تتحكم القوالب الرئيسية بالخلفية وأنماط العنوان/النص والعناصر النائبة والتذييل والشعار؛ تعيد السمات تنسيق العرض كاملًا دفعة واحدة.', 'video theme master فيديو سمة قالب'),
];

export function searchHelpTopics(app: OfficeHelpApp, query: string): OfficeHelpTopic[] {
  const q = query.trim().toLowerCase();
  const scoped = OFFICE_HELP_TOPICS.filter((t) => t.app === app || t.app === 'all');
  if (!q) return scoped;
  return scoped.filter((t) =>
    [t.titleEn, t.titleAr, t.bodyEn, t.bodyAr, t.keywords].join(' ').toLowerCase().includes(q),
  );
}

export type OfficeShortcut = { keys: string; en: string; ar: string; apps: Array<OfficeHelpApp | 'all'> };
const S = (keys: string, en: string, ar: string, apps: OfficeShortcut['apps'] = ['all']): OfficeShortcut => ({ keys, en, ar, apps });

export const OFFICE_SHORTCUTS: OfficeShortcut[] = [
  S('Ctrl+S', 'Save now', 'حفظ الآن'),
  S('Ctrl+Z / Ctrl+Y', 'Undo / redo', 'تراجع / إعادة'),
  S('Ctrl+X / Ctrl+C / Ctrl+V', 'Cut / copy / paste', 'قص / نسخ / لصق'),
  S('Ctrl+A', 'Select all', 'تحديد الكل'),
  S('Ctrl+B / Ctrl+I / Ctrl+U', 'Bold / italic / underline', 'عريض / مائل / تسطير'),
  S('Ctrl+F / Ctrl+H', 'Find / replace', 'بحث / استبدال', ['writer', 'sheet']),
  S('Ctrl+P', 'Print / print preview', 'طباعة / معاينة الطباعة'),
  S('F1 or Ctrl+/', 'Open help center', 'فتح مركز المساعدة'),
  S('Esc', 'Close panel / clear selection', 'إغلاق اللوحة / مسح التحديد'),
  // Writer
  S('Ctrl+1 / Ctrl+2 / Ctrl+3', 'Heading 1 / 2 / 3', 'عنوان 1 / 2 / 3', ['writer']),
  S('Ctrl+L / Ctrl+E / Ctrl+R / Ctrl+J', 'Align start / center / end / justify', 'محاذاة بداية / وسط / نهاية / ضبط', ['writer']),
  S('Ctrl+K', 'Insert link', 'إدراج رابط', ['writer']),
  S('Ctrl+Enter', 'Page break', 'فاصل صفحة', ['writer']),
  S('Ctrl+Shift+L', 'Bulleted list', 'قائمة نقطية', ['writer']),
  S('Ctrl+Space', 'Clear formatting', 'مسح التنسيق', ['writer']),
  S('Ctrl+Shift+E', 'Track changes on/off', 'تشغيل/إيقاف تتبع التغييرات', ['writer']),
  S('F3 / Shift+F3', 'Find next / previous', 'البحث عن التالي / السابق', ['writer']),
  S('Alt+Shift+↑ / ↓', 'Move paragraph up / down', 'نقل الفقرة لأعلى / لأسفل', ['writer']),
  // Sheet
  S('F2', 'Edit cell', 'تحرير الخلية', ['sheet']),
  S('Ctrl+D / Ctrl+R', 'Fill down / fill right', 'تعبئة لأسفل / لليمين', ['sheet']),
  S('Alt+=', 'AutoSum', 'جمع تلقائي', ['sheet']),
  S('Ctrl+;', 'Insert today’s date', 'إدراج تاريخ اليوم', ['sheet']),
  S('Ctrl+Shift+L', 'Toggle filter', 'تشغيل/إيقاف التصفية', ['sheet']),
  S('Ctrl+PageUp / Ctrl+PageDown', 'Previous / next sheet', 'الورقة السابقة / التالية', ['sheet']),
  S('Ctrl+Home / Ctrl+End', 'First / last used cell', 'أول / آخر خلية مستخدمة', ['sheet']),
  S('Ctrl+Shift+Enter', 'Array (CSE) formula', 'صيغة مصفوفة (CSE)', ['sheet']),
  // Show
  S('Ctrl+M', 'New slide', 'شريحة جديدة', ['show']),
  S('Ctrl+Shift+D', 'Duplicate slide', 'نسخ الشريحة', ['show']),
  S('Ctrl+D', 'Duplicate element', 'نسخ العنصر', ['show']),
  S('Ctrl+G / Ctrl+Shift+G', 'Group / ungroup', 'تجميع / فك التجميع', ['show']),
  S('Ctrl+] / Ctrl+[', 'Bring forward / send backward', 'تقديم / تأخير', ['show']),
  S('Arrow keys (Shift = ×5)', 'Nudge element', 'تحريك العنصر', ['show']),
  S('PageUp / PageDown', 'Previous / next slide', 'الشريحة السابقة / التالية', ['show']),
  S('F5', 'Present from current slide', 'العرض من الشريحة الحالية', ['show']),
];

export function shortcutsForApp(app: OfficeHelpApp): OfficeShortcut[] {
  return OFFICE_SHORTCUTS.filter((s) => s.apps.includes('all') || s.apps.includes(app));
}

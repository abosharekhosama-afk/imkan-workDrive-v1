import type { IllustrationKind } from "./illustrations";

export type Lang = "ar" | "en";
export type Block = { title: string; body: string; bullets: string[]; art: IllustrationKind };
export type PublicPage = {
  title: string;
  sub: string;
  art: IllustrationKind;
  blocks: Block[];
};

type PageSet = Record<string, PublicPage>;

const en: PageSet = {
  files: {
    title: "Files and folders, organised the way your team works",
    sub: "Personal folders, team folders, search, preview and version history in one workspace.",
    art: "files",
    blocks: [
      { title: "Team folders with real permissions", body: "Give each team its own folder and decide who owns, manages, edits or only views. Access follows the folder, not a pile of shared links.", bullets: ["Owner, manager, editor and viewer roles", "Shared with me and shared by me in one place", "Favourites, starred items and recent activity"], art: "teams" },
      { title: "Preview before you download", body: "Open documents, PDFs, images and text files in the browser, then act on them without saving copies everywhere.", bullets: ["Multi-format preview", "Comments on the file itself", "Labels to organise beyond folders"], art: "office" },
      { title: "Every version, recoverable", body: "When a file changes, the previous version stays in its history. Restore the one you need instead of asking who has the old copy.", bullets: ["Version history per file", "Restore an earlier version", "Trash with recovery"], art: "collect" },
    ],
  },
  office: {
    title: "Write, calculate and present without leaving your files",
    sub: "Writer, Sheet and Show live beside the folders they belong to, with comments and review in context.",
    art: "office",
    blocks: [
      { title: "Writer for documents that need review", body: "Draft in the workspace, collect comments on the document, and export to PDF when it is ready to send.", bullets: ["Comments and review in the document", "Document templates", "Convert to PDF"], art: "office" },
      { title: "Sheet for numbers the team shares", body: "Spreadsheets stay in the team folder with the same permissions as everything else, so the latest numbers have one home.", bullets: ["Shared spreadsheet editing", "Data templates for repeated entry", "Same folder permissions"], art: "operations" },
      { title: "Show for presentations", body: "Build slides where the source files already live, and share the deck with the same roles you use everywhere else.", bullets: ["Presentations in the workspace", "Role-based sharing", "Version history included"], art: "teams" },
    ],
  },
  workflows: {
    title: "Approvals and routine steps, handled in order",
    sub: "Build a workflow once, then let tasks, approvals and notifications move the work forward.",
    art: "workflows",
    blocks: [
      { title: "A builder for your process", body: "Start from a template or draw the steps your team already follows, including who approves what.", bullets: ["Workflow builder and templates", "Tasks and approvals", "A queue you can follow"], art: "workflows" },
      { title: "Runs you can inspect", body: "Each run keeps its history, so a stuck approval is something you can see and fix, not guess about.", bullets: ["Run history and diagnostics", "Audit trail", "Custom functions for special steps"], art: "operations" },
      { title: "Connected to the rest of your tools", body: "Workflows can call external connections and react to events, with the same audit trail as everything else.", bullets: ["External connections", "Dynamic values between steps", "Audited throughout"], art: "integrations" },
    ],
  },
  admin: {
    title: "Administration that stays in control",
    sub: "Members, groups, external users, devices and data policies from one console.",
    art: "admin",
    blocks: [
      { title: "People and access", body: "Invite members, organise groups, and give external users exactly the folders they need and nothing more.", bullets: ["Members and groups", "External client users", "Device overview"], art: "teams" },
      { title: "Data administration and DLP", body: "Set data policies, watch external sharing, and reduce the chance of sensitive files leaving quietly.", bullets: ["Data administration", "Data loss prevention", "External sharing oversight"], art: "security" },
      { title: "An audit trail for decisions", body: "Who shared, changed or downloaded what is recorded, so questions have answers instead of assumptions.", bullets: ["Audit log", "Session and security settings", "Google sign-in supported"], art: "admin" },
    ],
  },
  teams: {
    title: "One folder for the team, one truth for the work",
    sub: "Stop passing copies around. The team folder holds the current file, its history and its discussion.",
    art: "teams",
    blocks: [
      { title: "Roles instead of forwarded links", body: "Owners, managers, editors and viewers are set per folder, so new joiners get access once and leavers lose it once.", bullets: ["Four clear roles", "Access follows the folder", "Shared items easy to find"], art: "teams" },
      { title: "Discussion on the file", body: "Comments and follows keep decisions next to the document they belong to, not buried in chat threads.", bullets: ["File comments", "Follow updates", "Notifications when it matters"], art: "office" },
      { title: "Versions end the copy problem", body: "The current version is the one in the folder. Older versions are one restore away when you need them.", bullets: ["Version history", "Restore in place", "Trash recovery"], art: "files" },
    ],
  },
  operations: {
    title: "Operations that run on documents, not reminders",
    sub: "Collect, approve and file the paperwork of daily operations in one audited flow.",
    art: "operations",
    blocks: [
      { title: "Collect what you need", body: "Ask a team or an outside party to upload into a collection, with or without an account, and watch it arrive organised.", bullets: ["Internal and external collections", "No account needed for outside uploads", "Files land in the right folder"], art: "collect" },
      { title: "Approve in sequence", body: "Workflows route documents to the right approver and keep the queue visible to everyone involved.", bullets: ["Approval steps", "Visible queue", "Run history"], art: "workflows" },
      { title: "Report from the same data", body: "Sheets and data templates turn collected files into numbers you can act on, without re-typing.", bullets: ["Shared sheets", "Data templates", "Labels for sorting"], art: "operations" },
    ],
  },
  "external-sharing": {
    title: "Share with people outside, keep control inside",
    sub: "Public links, external users and file collection, each with the limits you set.",
    art: "external",
    blocks: [
      { title: "Links with intent", body: "Share a file or folder by link when that is the right tool, and see every link you have created in one place.", bullets: ["Public share links", "All links listed together", "Revoke when done"], art: "external" },
      { title: "External users, bounded", body: "Give a client or supplier an account that sees only their folders, managed from the admin console.", bullets: ["Client users", "Folder-level access", "Admin oversight"], art: "admin" },
      { title: "Collect without accounts", body: "Need files from someone outside? Send a collection link and receive uploads straight into your workspace.", bullets: ["No sign-up for uploaders", "Organised on arrival", "Internal collections too"], art: "collect" },
    ],
  },
  developers: {
    title: "An API key that can only reach what you allow",
    sub: "Scoped integration keys, root-folder confinement and signed webhooks for systems that need your files.",
    art: "developers",
    blocks: [
      { title: "Scoped keys, confined folders", body: "Each key carries only the scopes you grant and can be confined to one root folder, so an integration cannot wander the workspace.", bullets: ["Per-key scopes", "Root-folder confinement", "Instant revocation"], art: "developers" },
      { title: "Signed webhooks", body: "Your systems hear about file events through signed webhook deliveries they can verify.", bullets: ["Signed deliveries", "Event notifications", "Paginated list APIs"], art: "integrations" },
      { title: "Audited like a person", body: "Key usage is recorded in the audit trail, so automated access is as accountable as a signed-in user.", bullets: ["Usage audit", "Admin-managed keys", "Quota visibility"], art: "security" },
    ],
  },
  services: {
    title: "Services around your workspace",
    sub: "Backup, external storage, cloud import and integrations that keep WorkDrive connected to how you already work.",
    art: "services",
    blocks: [
      { title: "Backup you control", body: "Back up workspace data from the console or the workspace itself, on your schedule.", bullets: ["Console and workspace backup", "Restore paths", "Admin oversight"], art: "services" },
      { title: "Bring your existing storage", body: "Connect Google Drive, Microsoft or Dropbox, and import from the cloud instead of starting empty.", bullets: ["Google Drive, Microsoft, Dropbox", "Cloud import", "OAuth connections with health checks"], art: "integrations" },
      { title: "Integration as a service", body: "Scoped API keys and signed webhooks let your other systems read and react, within limits you set.", bullets: ["Scoped wdk_ keys", "Signed webhooks", "Audited usage"], art: "developers" },
    ],
  },
  security: {
    title: "Security with honest limits",
    sub: "Permissions, data policies and audit trails that protect the workspace, described as they are.",
    art: "security",
    blocks: [
      { title: "Access is granted, not assumed", body: "Folder roles, external-user boundaries and scoped API keys decide who and what can reach a file.", bullets: ["Role-based folder access", "Bounded external users", "Scoped, confined API keys"], art: "security" },
      { title: "Watch the exits", body: "Data administration and DLP help you see and limit sensitive files leaving the workspace.", bullets: ["Data loss prevention", "External sharing oversight", "Device overview"], art: "admin" },
      { title: "Sessions and sign-in", body: "Email and password or Google sign-in, with session controls in security settings.", bullets: ["Google sign-in", "Session settings", "Audit trail for access"], art: "teams" },
    ],
  },
};

const ar: PageSet = {
  files: {
    title: "ملفات ومجلدات منظمة على طريقة عمل فريقك",
    sub: "مجلدات شخصية ومجلدات فريق وبحث ومعاينة وسجل إصدارات في مساحة عمل واحدة.",
    art: "files",
    blocks: [
      { title: "مجلدات فريق بصلاحيات حقيقية", body: "لكل فريق مجلده، وتقرر من المالك والمشرف والمحرر والعارض. الصلاحية تتبع المجلد، لا كومة روابط متناثرة.", bullets: ["أدوار مالك ومشرف ومحرر وعارض", "شاركت معي وشاركتها في مكان واحد", "مفضلة ونجوم ونشاط حديث"], art: "teams" },
      { title: "عاين قبل أن تنزّل", body: "افتح المستندات وPDF والصور والملفات النصية في المتصفح، وتصرّف عليها دون نسخ مبعثرة.", bullets: ["معاينة متعددة الصيغ", "تعليقات على الملف نفسه", "وسوم تنظيم فوق المجلدات"], art: "office" },
      { title: "كل إصدار قابل للاستعادة", body: "عندما يتغير الملف يبقى إصداره السابق في سجله. استعد ما تحتاجه بدل سؤال من يحتفظ بالنسخة القديمة.", bullets: ["سجل إصدارات لكل ملف", "استعادة إصدار سابق", "مهملات مع استرداد"], art: "collect" },
    ],
  },
  office: {
    title: "اكتب واحسب واعرض دون مغادرة ملفاتك",
    sub: "Writer وSheet وShow بجانب المجلدات التي تنتمي إليها، مع تعليقات ومراجعة في سياقها.",
    art: "office",
    blocks: [
      { title: "Writer لمستندات تحتاج مراجعة", body: "اكتب داخل مساحة العمل، واجمع التعليقات على المستند، وصدّر PDF عندما يجهز للإرسال.", bullets: ["تعليقات ومراجعة داخل المستند", "قوالب مستندات", "تحويل إلى PDF"], art: "office" },
      { title: "Sheet لأرقام يشاركها الفريق", body: "تبقى الجداول في مجلد الفريق بنفس صلاحيات كل شيء، فتكون الأرقام الأحدث في بيت واحد.", bullets: ["تحرير جداول مشترك", "قوالب بيانات للإدخال المتكرر", "نفس صلاحيات المجلد"], art: "operations" },
      { title: "Show للعروض التقديمية", body: "ابنِ الشرائح حيث تعيش الملفات المصدر أصلاً، وشارك العرض بنفس الأدوار التي تستخدمها في كل مكان.", bullets: ["عروض داخل مساحة العمل", "مشاركة بالأدوار", "سجل إصدارات مشمول"], art: "teams" },
    ],
  },
  workflows: {
    title: "موافقات وخطوات روتينية تسير بالترتيب",
    sub: "ابنِ سير العمل مرة واحدة، ودع المهام والموافقات والإشعارات تدفع العمل إلى الأمام.",
    art: "workflows",
    blocks: [
      { title: "منشئ يناسب طريقتك", body: "ابدأ من قالب أو ارسم الخطوات التي يتبعها فريقك فعلاً، بما فيها من يوافق على ماذا.", bullets: ["منشئ وقوالب سير عمل", "مهام وموافقات", "قائمة انتظار تتابعها"], art: "workflows" },
      { title: "تشغيلات يمكنك فحصها", body: "كل تشغيل يحتفظ بسجله، فتكون الموافقة العالقة شيئاً تراه وتصلحه لا شيئاً تخمنه.", bullets: ["سجل تشغيل وتشخيص", "سجل تدقيق", "دوال مخصصة للخطوات الخاصة"], art: "operations" },
      { title: "متصل ببقية أدواتك", body: "يستطيع سير العمل مناداة اتصالات خارجية والتفاعل مع الأحداث، بنفس سجل التدقيق.", bullets: ["اتصالات خارجية", "قيم ديناميكية بين الخطوات", "تدقيق شامل"], art: "integrations" },
    ],
  },
  admin: {
    title: "إدارة تبقى مسيطرة",
    sub: "أعضاء ومجموعات ومستخدمون خارجيون وأجهزة وسياسات بيانات من وحدة تحكم واحدة.",
    art: "admin",
    blocks: [
      { title: "الأشخاص والوصول", body: "ادعُ الأعضاء ونظّم المجموعات، وامنح المستخدمين الخارجيين المجلدات التي يحتاجونها فقط.", bullets: ["أعضاء ومجموعات", "مستخدمون خارجيون", "نظرة على الأجهزة"], art: "teams" },
      { title: "إدارة بيانات وحماية من التسرب", body: "ضع سياسات البيانات وراقب المشاركة الخارجية وقلّل احتمال خروج ملفات حساسة بهدوء.", bullets: ["إدارة بيانات", "حماية من تسرب البيانات", "إشراف على المشاركة الخارجية"], art: "security" },
      { title: "سجل تدقيق للقرارات", body: "من شارك أو غيّر أو نزّل ماذا مسجل، فتكون للأسئلة إجابات لا افتراضات.", bullets: ["سجل تدقيق", "إعدادات جلسات وأمان", "دخول Google مدعوم"], art: "admin" },
    ],
  },
  teams: {
    title: "مجلد واحد للفريق وحقيقة واحدة للعمل",
    sub: "توقف عن تمرير النسخ. مجلد الفريق يحتفظ بالملف الحالي وسجله ونقاشه.",
    art: "teams",
    blocks: [
      { title: "أدوار بدل روابط مُمررة", body: "المالك والمشرف والمحرر والعارض يُضبطون لكل مجلد، فيحصل المنضم على الوصول مرة ويفقده المغادر مرة.", bullets: ["أربعة أدوار واضحة", "الوصول يتبع المجلد", "المشاركات سهلة الإيجاد"], art: "teams" },
      { title: "النقاش على الملف", body: "التعليقات والمتابعة تبقي القرارات بجانب المستند الذي تخصه، لا مدفونة في محادثات.", bullets: ["تعليقات على الملفات", "متابعة التحديثات", "إشعارات عند الحاجة"], art: "office" },
      { title: "الإصدارات تنهي مشكلة النسخ", body: "الإصدار الحالي هو ما في المجلد، والأقدم على بعد استعادة واحدة عندما تحتاجه.", bullets: ["سجل إصدارات", "استعادة في المكان", "استرداد من المهملات"], art: "files" },
    ],
  },
  operations: {
    title: "عمليات تسير على المستندات لا التذكيرات",
    sub: "اجمع ووافق وأرشف أوراق العمليات اليومية في تدفق واحد مدقق.",
    art: "operations",
    blocks: [
      { title: "اجمع ما تحتاجه", body: "اطلب من فريق أو جهة خارجية الرفع إلى مجموعة، بحساب أو دونه، وشاهد الملفات تصل منظمة.", bullets: ["مجموعات داخلية وخارجية", "لا حساب للرفع الخارجي", "الملفات تهبط في مجلدها"], art: "collect" },
      { title: "وافق بالتسلسل", body: "يوجّه سير العمل المستندات إلى الموافق الصحيح ويبقي القائمة ظاهرة لكل المعنيين.", bullets: ["خطوات موافقة", "قائمة ظاهرة", "سجل تشغيل"], art: "workflows" },
      { title: "تقارير من نفس البيانات", body: "الجداول وقوالب البيانات تحوّل الملفات المجمعة إلى أرقام تتصرف بناء عليها دون إعادة كتابة.", bullets: ["جداول مشتركة", "قوالب بيانات", "وسوم للفرز"], art: "operations" },
    ],
  },
  "external-sharing": {
    title: "شارك مع الخارج وأبقِ السيطرة بالداخل",
    sub: "روابط عامة ومستخدمون خارجيون وتجميع ملفات، كلٌّ بالحدود التي تضبطها.",
    art: "external",
    blocks: [
      { title: "روابط بقصد", body: "شارك ملفاً أو مجلداً برابط عندما تكون تلك الأداة الصحيحة، وشاهد كل روابطك في مكان واحد.", bullets: ["روابط مشاركة عامة", "كل الروابط مجمعة", "إلغاء عند الانتهاء"], art: "external" },
      { title: "مستخدمون خارجيون بحدود", body: "امنح عميلاً أو مورداً حساباً يرى مجلداته فقط، يُدار من وحدة التحكم.", bullets: ["مستخدمون خارجيون", "وصول على مستوى المجلد", "إشراف إداري"], art: "admin" },
      { title: "تجميع دون حسابات", body: "تحتاج ملفات من الخارج؟ أرسل رابط مجموعة واستقبل الرفع مباشرة في مساحة عملك.", bullets: ["لا تسجيل للرافعين", "تنظيم عند الوصول", "مجموعات داخلية أيضاً"], art: "collect" },
    ],
  },
  developers: {
    title: "مفتاح API لا يصل إلا لما تسمح به",
    sub: "مفاتيح تكامل بنطاقات وحصر بمجلد جذري وWebhooks موقعة للأنظمة التي تحتاج ملفاتك.",
    art: "developers",
    blocks: [
      { title: "مفاتيح مقيدة ومجلدات محصورة", body: "كل مفتاح يحمل النطاقات التي تمنحها فقط ويمكن حصره بمجلد جذري واحد، فلا يتجول التكامل في مساحة العمل.", bullets: ["نطاقات لكل مفتاح", "حصر بمجلد جذري", "إلغاء فوري"], art: "developers" },
      { title: "Webhooks موقعة", body: "تسمع أنظمتك عن أحداث الملفات عبر تسليمات موقعة تستطيع التحقق منها.", bullets: ["تسليمات موقعة", "إشعارات أحداث", "قوائم مرقمة الصفحات"], art: "integrations" },
      { title: "مدقق كشخص", body: "استخدام المفاتيح مسجل في سجل التدقيق، فالوصول الآلي مسؤول كالمستخدم المسجل.", bullets: ["تدقيق الاستخدام", "مفاتيح بإدارة المشرف", "رؤية الحصة"], art: "security" },
    ],
  },
  services: {
    title: "خدمات حول مساحة عملك",
    sub: "نسخ احتياطي وتخزين خارجي واستيراد سحابي وتكاملات تبقي WorkDrive متصلاً بطريقة عملك الحالية.",
    art: "services",
    blocks: [
      { title: "نسخ احتياطي تتحكم به", body: "انسخ بيانات مساحة العمل من وحدة التحكم أو مساحة العمل نفسها، على جدولك.", bullets: ["نسخ من التحكم ومساحة العمل", "مسارات استعادة", "إشراف إداري"], art: "services" },
      { title: "أحضر تخزينك الحالي", body: "صِل Google Drive أو Microsoft أو Dropbox واستورد من السحابة بدل البدء من فراغ.", bullets: ["Google Drive وMicrosoft وDropbox", "استيراد سحابي", "اتصالات OAuth بفحص صحة"], art: "integrations" },
      { title: "التكامل كخدمة", body: "مفاتيح API مقيدة وWebhooks موقعة تتيح لأنظمتك الأخرى القراءة والتفاعل ضمن حدودك.", bullets: ["مفاتيح wdk_ مقيدة", "Webhooks موقعة", "استخدام مدقق"], art: "developers" },
    ],
  },
  security: {
    title: "أمان بحدود صادقة",
    sub: "صلاحيات وسياسات بيانات وسجلات تدقيق تحمي مساحة العمل، موصوفة كما هي.",
    art: "security",
    blocks: [
      { title: "الوصول يُمنح لا يُفترض", body: "أدوار المجلدات وحدود المستخدمين الخارجيين ومفاتيح API المقيدة تقرر من وماذا يصل إلى ملف.", bullets: ["وصول مجلدات بالأدوار", "مستخدمون خارجيون محدودون", "مفاتيح مقيدة ومحصورة"], art: "security" },
      { title: "راقب المخارج", body: "إدارة البيانات والحماية من التسرب تساعدك على رؤية الملفات الحساسة المغادرة والحد منها.", bullets: ["حماية من تسرب البيانات", "إشراف على المشاركة الخارجية", "نظرة على الأجهزة"], art: "admin" },
      { title: "الجلسات وتسجيل الدخول", body: "دخول بالبريد وكلمة المرور أو Google مع ضوابط جلسات في إعدادات الأمان.", bullets: ["دخول Google", "إعدادات جلسات", "سجل تدقيق للوصول"], art: "teams" },
    ],
  },
};

export const PAGES: Record<Lang, PageSet> = { en, ar };

export const UI = {
  en: {
    products: "Products", solutions: "Solutions", services: "Services", pricing: "Pricing", security: "Security", help: "Help",
    signIn: "Sign in", create: "Create account", menu: "Menu", close: "Close",
    files: "Files", office: "Office", workflows: "Workflows", admin: "Admin",
    teams: "For teams", operations: "Operations", external: "External sharing", developers: "Developers",
    privacy: "Privacy", terms: "Terms", rights: "IMKAN WorkDrive. All rights reserved.",
    closingTitle: "Put your team's files in one place",
    closingSub: "Set up your workspace in under a minute. No credit card, no installation.",
    tagline: "Your files, your team, one workspace.",
  },
  ar: {
    products: "المنتجات", solutions: "الحلول", services: "الخدمات", pricing: "الأسعار", security: "الأمان", help: "المساعدة",
    signIn: "تسجيل الدخول", create: "إنشاء حساب", menu: "القائمة", close: "إغلاق",
    files: "الملفات", office: "المكتب", workflows: "سير العمل", admin: "الإدارة",
    teams: "للفرق", operations: "العمليات", external: "المشاركة الخارجية", developers: "للمطورين",
    privacy: "الخصوصية", terms: "الشروط", rights: "IMKAN WorkDrive. جميع الحقوق محفوظة.",
    closingTitle: "ضع ملفات فريقك في مكان واحد",
    closingSub: "جهّز مساحة عملك في أقل من دقيقة. دون بطاقة ائتمان ودون تثبيت.",
    tagline: "ملفاتك وفريقك في مساحة عمل واحدة.",
  },
} as const;

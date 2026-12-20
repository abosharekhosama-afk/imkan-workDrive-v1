// Compact bundled wordlists for the local Writer spellchecker.
//
// Honest coverage note: no system/hunspell dictionary exists in the build
// environment and third-party lexicons carry their own licences, so these
// are curated common-word lists (not a full lexicon), expanded in phase 3c
// with authored business/academic vocabulary and in phase 3d with a larger
// authored general-vocabulary expansion (EN/AR_EXTRA_WORDS below, deduped;
// generic technical terms curated from the LibreOffice technical wordbook)
// plus generated repo vocabulary (wordlists-repo.ts, harvested from all
// frontend/backend string literals, i18n, templates, help text and docs).
// The engine expands them morphologically (English suffixes; Arabic
// prefixes/suffixes) and also learns frequent document vocabulary plus the
// user's custom dictionary. Rare/technical words will be flagged until the
// user adds them — the UI says so plainly.

export const EN_BASE_WORDS = `
the of and a an to in is you that it he she we they i me him her us them my your his its our their mine yours
this that these those am are was were be been being have has had do does did will would shall should can could may might must
not no yes if then else when while where which who whom whose what why how all any both each few more most other some such only own same so than too very
about above after again against below between into through during before under over out off up down on at by for with without within upon per via
one two three four five six seven eight nine ten first second third new last long great little own right old big high different small large next early young important public private same able
time year people way day man woman child world life hand part place case week company system program question work government number night point home water room mother area money story fact month lot study book eye job word business issue side kind head house service friend father power hour game line end member law car city community name team minute idea body information back parent face others level office door health person art war history party result change morning reason research girl boy moment air teacher force education
document documents file files page pages text write writer writing read reading edit editing save saved open close create created delete update change changed add added remove removed insert table tables image images list lists heading headings paragraph paragraphs title subtitle chapter section sections column columns row rows cell cells header footer margin margins print printed export import download upload share shared user users account accounts password email message messages comment comments review reviews version versions history outline navigator bookmark bookmarks footnote footnotes endnote endnotes citation citations bibliography source sources reference references index contents form forms field fields value values option options date dates name names address phone number numbers total amount price cost
good bad best better worst happy sad easy hard difficult simple strong weak fast slow early late young old hot cold warm cool light dark heavy full empty free busy ready sure true false correct wrong clear quiet loud soft hard bright clean dirty safe dangerous important careful quick slow ready open closed
go goes went gone come comes came get gets got make makes made take takes took see sees saw know knows knew think thinks thought want wants look looks use uses used find finds give gives tell tells work works call calls try tries ask asks need needs feel feels become becomes leave leaves put puts mean means keep keeps let lets begin begins help helps talk talks turn turns start starts show shows hear hears play plays run runs move moves live lives bring brings write writes sit sits stand stands lose loses pay pays meet meets continue continues learn learns change changes lead leads understand understands watch watches follow follows stop stops speak speaks allow allows add adds spend spends grow grows walk walks win wins teach teaches offer offers remember remembers consider considers appear appears buy buys wait waits serve serves die dies send sends build builds stay stays fall falls cut cuts reach reaches kill kills remain remains suggest suggests raise raises pass passes sell sells require requires report reports decide decides pull pulls return returns explain explains hope hopes develop develops carry carries break breaks receive receives agree agrees support supports hit hits produce produces eat eats cover covers catch catches draw draws choose chooses cause causes listen listens realize realizes place places close closes check checks sign signs letter letters note notes report reports meeting meetings project projects plan plans result results problem problems question questions answer answers idea ideas example examples kind kinds group groups area areas point points fact facts hand hands part parts place places week weeks case cases point points
monday tuesday wednesday thursday friday saturday sunday january february march april may june july august september october november december today tomorrow yesterday morning evening night week month year
school student students teacher teachers class classes lesson lessons exam exams grade grades university college library science history language languages english arabic mathematics book books paper papers pen pencil computer computers phone phones internet website websites application applications program programs software hardware data information system systems network networks security privacy policy policies terms conditions agreement agreements contract contracts customer customers client clients employee employees manager managers department departments organization organizations organisation organisations company companies business businesses market markets product products service services price prices sale sales order orders delivery deliveries payment payments invoice invoices
always never often sometimes usually rarely already still yet just also only even back well now then here there where when why how very much many more most less least enough almost quite rather really actually finally recently currently previously generally specifically especially probably possibly certainly clearly simply exactly nearly mainly mostly together alone apart instead otherwise however therefore although because since unless until whereas despite besides meanwhile furthermore moreover nevertheless nonetheless instead meanwhile
imkan workdrive writer sheet show office drive cloud storage folder folders document documents presentation presentations spreadsheet spreadsheets slide slides chart charts formula formulas function functions data database databases server servers client clients browser browsers mobile desktop laptop screen screens keyboard mouse window windows button buttons menu menus toolbar toolbars panel panels dialog dialogs settings setting profile profiles notification notifications search searches filter filters sort sorts view views mode modes theme themes light dark color colors colour colours font fonts size sizes style styles format formats alignment alignments direction directions language languages translation translations dictionary dictionaries grammar spelling spellcheck suggestion suggestions merge merges record records template templates signature signatures approval approvals workflow workflows task tasks calendar calendars event events meeting meetings invite invites permission permissions role roles admin admins owner owners guest guests member members team teams group groups share shares link links copy copies paste pastes undo redo cut cuts select selects replace replaces find finds
welcome hello thanks content contents show shows mixed direction directions rendering render inside outside column columns second first continues continue here there where which while detail details submit submits submitted carefully application applications programme programmes program programs check checks checking please fill fills filled complete completes completed attach attached attachment attachments note notes additional extra section sections column columns render renders rendering direction directions natural naturally inside outside within across through please kindly regards thank please sorry yes please regards sincerely dear sir madam mister miss doctor professor engineer manager director president chairman committee board council ministry department authority agency institute institution university hospital clinic center centre office bureau
city village town country countries region regions north south east west central capital street streets road roads building buildings floor floors room rooms door doors window windows wall walls roof roofs garden gardens park parks market markets shop shops store stores restaurant restaurants hotel hotels airport airports station stations port ports bridge bridges river rivers sea seas mountain mountains desert deserts island islands
family father mother brother sister son daughter husband wife children parents friend friends neighbor neighbors neighbour neighbours people person persons man men woman women boy boys girl girls baby babies
food bread rice meat chicken fish fruit fruits vegetable vegetables water milk tea coffee sugar salt oil cheese egg eggs breakfast lunch dinner meal meals
health doctor doctors patient patients hospital hospitals medicine medicines disease diseases pain pains treatment treatments blood heart hearts body bodies head heads eye eyes ear ears nose noses mouth mouths hand hands foot feet leg legs arm arms
money dollar dollars euro euros pound pounds dinar dinars riyal riyals price prices cost costs bank banks account accounts cash card cards credit credits loan loans tax taxes salary salaries wage wages budget budgets income incomes expense expenses profit profits loss losses
law laws court courts judge judges lawyer lawyers police officer officers rights right duties duty duties justice justices crime crimes prison prisons
education school schools student students teacher teachers lesson lessons class classes exam exams degree degrees diploma diplomas certificate certificates course courses training trainings skill skills knowledge experience experiences research researches study studies science sciences art arts music musics sport sports game games player players team teams match matches goal goals
work works job jobs worker workers employee employees employer employers office offices factory factories farm farms farmer farmers engineer engineers doctor doctors nurse nurses driver drivers writer writers artist artists singer singers actor actors
`.trim().split(/\s+/);

export const AR_BASE_WORDS = `
في من إلى على عن أن إن ما لا لم لن هو هي نحن أنت أنتم هم هن أنا هذا هذه ذلك تلك هؤلاء أولئك الذي التي الذين اللواتي ما من أي كل بعض غير عند لدى بين تحت فوق أمام خلف بعد قبل منذ حتى إذا لو لولا كي لكي لأن لكن بل أو ثم فقد قد لقد سوف سين كان كانت يكون تكون ليس ليست أصبح أصبحت ما زال ظل بات صار
يوم أيام أسبوع شهر سنة عام وقت ساعة دقيقة ثانية صباح مساء ليل نهار اليوم أمس غدا الآن هنا هناك أين متى كيف لماذا ماذا من كم أي
رجل امرأة طفل أطفال ولد بنت أب أم أخ أخت ابن ابنة زوج زوجة عائلة أسرة صديق أصدقاء ناس شخص أشخاص إنسان بشر مجتمع دولة بلد مدينة قرية منطقة حي شارع طريق بيت منزل مكتب مدرسة جامعة مستشفى سوق محل متجر مطعم فندق مطار محطة ميناء جسر نهر بحر جبل صحراء جزيرة حديقة
كتاب كتب قلم ورقة أوراق دفتر درس دروس طالب طلاب طالبة معلم معلمة أستاذ أستاذة مدير مديرة موظف موظفة عامل عمال مهندس مهندسة طبيب طبيبة ممرض ممرضة سائق كاتب كاتبة فنان فنانة لاعب لاعبة فريق فرق مباراة مباريات هدف أهداف رياضة كرة
عمل أعمال وظيفة وظائف شركة شركات مؤسسة مؤسسات إدارة إدارات قسم أقسام مشروع مشاريع خطة خطط برنامج برامج نظام أنظمة خدمة خدمات منتج منتجات سعر أسعار تكلفة تكاليف مبلغ مبالغ مال أموال حساب حسابات بنك بنوك دفع مدفوعات فاتورة فواتير طلب طلبات عميل عملاء زبون زبائن موظفين مديرين اجتماع اجتماعات تقرير تقارير رسالة رسائل بريد إلكتروني هاتف هواتف حاسوب حواسيب كمبيوتر إنترنت موقع مواقع تطبيق تطبيقات ملف ملفات مستند مستندات صفحة صفحات نص نصوص عنوان عناوين فقرة فقرات جدول جداول صورة صور قائمة قوائم عمود أعمدة صف صفوف خلية خلايا رأس تذييل هامش هوامش طباعة تصدير استيراد تنزيل تحميل مشاركة مستخدم مستخدمون حساب كلمة مرور تعليق تعليقات مراجعة مراجعات نسخة نسخ إصدار إصدارات تاريخ مخطط إشارة مرجعية حاشية حواشي استشهاد استشهادات مراجع مصدر مصادر مرجع فهرس محتويات نموذج نماذج حقل حقول قيمة قيم خيار خيارات تاريخ تواريخ اسم أسماء عنوان عناوين رقم أرقام مجموع كمية كميات
كبير صغير جديد قديم طويل قصير عال منخفض سريع بطيء سهل صعب بسيط قوي ضعيف جيد سيئ أفضل أسوأ سعيد حزين حار بارد دافئ خفيف ثقيل ممتلئ فارغ حر مشغول جاهز أكيد صحيح خطأ واضح هادئ صاخب ناعم صلب ساطع نظيف متسخ آمن خطير مهم حذر سريع مفتوح مغلق أول ثاني ثالث آخر نفس مختلف عام خاص قادر ممكن ضروري لازم يجب ينبغي
ذهب يذهب ذهبت جاء يأتي أتى قال يقول قالت رأى يرى نظر ينظر عرف يعرف علم يعلم فكر يفكر أراد يريد أحب يحب كره يكره عمل يعمل اشتغل يشتغل درس يدرس تعلم يتعلم علم يعلم قرأ يقرأ كتب يكتب سمع يسمع تكلم يتكلم تحدث يتحدث سأل يسأل أجاب يجيب أخذ يأخذ أعطى يعطي وضع يضع وجد يجد بحث يبحث حاول يحاول بدأ يبدأ انتهى ينتهي استمر يستمر توقف يتوقف ساعد يساعد طلب يطلب احتاج يحتاج استخدم يستخدم صنع يصنع بنى يبني فتح يفتح أغلق يغلق اشترى يشتري باع يبيع دفع يدفع أرسل يرسل استلم يستلم وصل يصل غادر يغادر عاد يعود دخل يدخل خرج يخرج جلس يجلس وقف يقف مشى يمشي ركض يركض لعب يلعب أكل يأكل شرب يشرب نام ينام استيقظ يستيقظ عاش يعيش مات يموت ولد يولد تزوج يتزوج سافر يسافر زار يزور قابل يقابل التقى يلتقي اتصل يتصل انتظر ينتظر تذكر يتذكر نسي ينسى فهم يفهم شرح يشرح قرر يقرر اختار يختار وافق يوافق رفض يرفض قبل يقبل أضاف يضيف حذف يحذف غير يغير نقل ينقل نسخ ينسخ لصق يلصق حفظ يحفظ طبع يطبع شارك يشارك دعا يدعو حضر يحضر شارك يشارك نظم ينظم أدار يدير قاد يقود درب يدرب علم يعلم فحص يفحص اختبر يختبر قاس يقيس حسب يحسب جمع يجمع طرح يطرح ضرب يضرب قسم يقسم
واحد اثنان ثلاثة أربعة خمسة ستة سبعة ثمانية تسعة عشرة عشرون ثلاثون أربعون خمسون ستون سبعون ثمانون تسعون مئة مائتان ألف آلاف مليون ملايين أولى ثانية ثالثة رابعة خامسة
الاثنين الثلاثاء الأربعاء الخميس الجمعة السبت الأحد يناير فبراير مارس أبريل مايو يونيو يوليو أغسطس سبتمبر أكتوبر نوفمبر ديسمبر كانون شباط آذار نيسان أيار حزيران تموز آب أيلول تشرين
شكرا مرحبا أهلا سلام عليكم ورحمة الله وبركاته صباح الخير مساء الخير إلى اللقاء مع السلامة من فضلك لو سمحت آسف عفوا نعم لا طبعا بالتأكيد ربما ممكن مستحيل ضروري مهم جدا أيضا كذلك بالإضافة لذلك على سبيل المثال في الواقع بشكل عام بشكل خاص خاصة عموما أخيرا أولا ثانيا ثالثا ثم بعد ذلك قبل ذلك في النهاية في البداية
طعام خبز أرز لحم دجاج سمك فاكهة فواكه خضار ماء حليب شاي قهوة سكر ملح زيت جبن بيض فطور غداء عشاء وجبة وجبات
صحة طبيب مريض مرضى مستشفى دواء أدوية مرض أمراض ألم آلام علاج علاجات دم قلب جسم أجسام رأس رؤوس عين عيون أذن آذان أنف أنوف فم أفواه يد أيدي قدم أقدام ساق سيقان ذراع أذرع
قانون قوانين محكمة محاكم قاضي قضاة محامي محامون شرطة ضابط ضباط حقوق حق واجب واجبات عدالة جريمة جرائم سجن سجون
تعليم مدرسة مدارس طالب معلم درس صف صفوف امتحان امتحانات درجة درجات دبلوم شهادة شهادات دورة دورات تدريب تدريبات مهارة مهارات معرفة خبرة خبرات بحث أبحاث دراسة دراسات علم علوم فن فنون موسيقى رياضة لعبة ألعاب
إمكان ورك درايف كاتب جدول عرض مكتب سحابة تخزين مجلد مجلدات عرض عروض تقديمية شريحة شرائح رسم رسوم بيانية صيغة صيغ دالة دوال بيانات قاعدة قواعد خادم خوادم عميل عملاء متصفح متصفحات جوال سطح مكتب شاشة شاشات لوحة مفاتيح فأرة نافذة نوافذ زر أزرار قائمة قوائم شريط أشرطة لوحة لوحات حوار حوارات إعدادات ملف شخصي إشعار إشعارات بحث أبحاث تصفية فرز عرض عروض وضع أوضاع مظهر مظاهر فاتح داكن لون ألوان خط خطوط حجم أحجام نمط أنماط تنسيق تنسيقات محاذاة اتجاه اتجاهات لغة لغات ترجمة ترجمات قاموس قواميس قواعد إملاء تدقيق اقتراح اقتراحات دمج سجل سجلات قالب قوالب توقيع توقيعات موافقة موافقات سير عمل مهمة مهام تقويم تقاويم حدث أحداث اجتماع دعوة دعوات إذن أذونات دور أدوار مسؤول مسؤولون مالك ملاك ضيف ضيوف عضو أعضاء فريق فرق مجموعة مجموعات رابط روابط نسخة نسخ لصق تراجع إعادة قص تحديد استبدال بحث
التحاق برنامج برامج مرحبا يرجى تعبئة تالي التالي بدقة دقة ملاحظة ملاحظات إضافي إضافية يعرض عرض عمود عمودين داخل نفس نفسها يحافظ حفاظ اتجاه طبيعي بشكل يملأ أول ثاني يرجى فضلا شكرا جزيلا تحية تحيات طيبة وبعد أما بعد حضرة السيد السيدة الأستاذ الدكتور المهندس المحترم المحترمة طلب طلبات تقديم متقدم متقدمة قبول رفض نتيجة نتائج إعلان إعلانات موعد مواعيد مكان أماكن زمان أزمنة حضور غياب تأخير مبكر متأخر جاهز مستعد قادر راغب مهتم مسؤول مسؤولية واجب حق حقوق شرط شروط بند بنود مادة مواد فقرة فقرات صفحة صفحات نسخة نسخ أصل أصول صورة صور مرفق مرفقات مرفقة توقيع ختم تاريخ تواريخ رقم أرقام هاتف جوال بريد عنوان عناوين سكن إقامة جنسية جواز سفر هوية بطاقة شهادة شهادات مؤهل مؤهلات خبرة خبرات مهارة مهارات لغة لغات مستوى مستويات درجة درجات تقدير تقديرات معدل معدلات نسبة نسب مئوية مجموع مجاميع علامة علامات امتحان امتحانات اختبار اختبارات مقابلة مقابلات لجنة لجان قرار قرارات اعتماد موافقة موافقات رفض اعتراض اعتراضات تظلم تظلمات استئناف طعن طعون
اتفاق اتفاقية اتفاقيات عقد عقود سياسة سياسات شروط أحكام خصوصية أمان سلامة جودة معايير إجراءات عملية عمليات مرحلة مراحل خطوة خطوات نتيجة نتائج هدف أهداف غرض أغراض سبب أسباب مشكلة مشاكل حل حلول سؤال أسئلة جواب أجوبة فكرة أفكار مثال أمثلة نوع أنواع شكل أشكال حجم أحجام طول عرض ارتفاع وزن مسافة مسافات سرعة قوة طاقة كهرباء غاز نفط وقود سيارة سيارات حافلة حافلات قطار قطارات طائرة طائرات سفينة سفن دراجة دراجات
`.trim().split(/\s+/);

// Curated expansion (phase 3c): common business / academic / office
// vocabulary authored for this repo, on top of the base lists above and the
// generated repo vocabulary in wordlists-repo.ts. Still not a full lexicon.
export const EN_EXTRA_WORDS = `
schedule deadline collaboration management weather available necessary possible responsible successful
beautiful interesting solution quality appendix abstract summary conclusion introduction appendices analyses
criteria phenomena curriculum syllabus assessment evaluation feedback assignment lecture seminar workshop
conference scholarship tuition semester faculty laboratory experiment publication journal article author
editor publisher archive catalog inventory warehouse logistics procurement tender proposal quotation estimate
discount revenue asset liability equity audit compliance regulation procedure guideline standard specification
implementation deployment maintenance recruitment interview candidate vacancy benefit insurance pension
holiday absence attendance performance objective strategy analysis dashboard metric indicator target
achievement milestone timeline resource allocation priority risk request revision draft final publish restore
backup access login logout register preference graph diagram average minimum maximum percentage ratio growth
decline trend forecast actual variance budget invoice contract signature approval workflow template
presentation spreadsheet paragraph document notification permission security database software hardware
internet website application development customer employee department organization government education
university hospital restaurant airport morning evening yesterday tomorrow important different experience
knowledge language question answer problem example history science business company product service market
price delivery payment account password message comment version outline bookmark footnote citation
bibliography chapter section ability abroad absolute absorb absurd abuse academic accelerate accident
accompany accomplish accurate achieve acknowledge acquire across action active activity actor adapt addition
additional address adjust administration admission adopt advance advantage adventure advertise advice advise
affair affect afford afraid agency agenda agent agreement agriculture ahead aid aim alarm album alcohol alert
alike alive allocate allow ally almost alone alphabet already alter alternative although always amazing amount
ancestor ancient anger angle animal announce annual another anticipate anxiety apartment apologize apparent
appeal appearance appointment appreciate approach appropriate architect area argue arise armed army arrange
arrest arrival arrive artificial artist artistic ask asleep aspect assess assign assist associate assume
assure athlete atmosphere attach attack attempt attend attention attitude attract audience automatic autumn
avoid awake award aware awful background balance ball ban band bank barrier base basic basket bath battle
beach bean bear beat beauty become bedroom before behave behavior belief belong below belt bend beside best
bet better beyond bible bid bill biology bird birth bit bite blame blank blast bleed bless blind block blood
blow blue board boat body boil bold bomb bond bone bonus book boost border borrow boss bother bottle bottom
bounce bound brain branch brave bread break breath breathe breeze brick bridge brief bright bring broad
broadcast broken brother brown brush bubble build bullet bundle burden burn burst bury bus bush busy butter
button buyer cable cage cake calculate calendar calm camera camp campaign campus cancel cancer candle canvas
capable capital captain capture carbon career careful carpet carry cart case cash cast castle casual catch
cattle cause cease ceiling celebrate cell cent central century ceremony certain chain chair challenge chamber
champion chance channel chaos charge charity chart chase cheap check cheese chemical chest chicken chief child
chip chocolate choice choose church cigarette circle cite citizen civil claim class classic classroom clause
clean clear clerk clever click client climate climb clinic clock close cloth cloud coach coast code coffee
coin cold collapse colleague collect college colony color column combat combine comedy comfort command
commercial commission commit committee common communicate community compare compete complain complete complex
component compose compound comprehensive computer concentrate concept concern concert conclude condition
conduct confidence confirm conflict confuse congratulate connect conscious consensus consent consequence
conservative consider consist constant consult contact contain contemporary content contest context continue
contrary contrast control convenient conversation convert cook cool cooperate cope copy core corn correct cost
cottage cotton couch could council counsel count county couple courage course court cousin cover crack craft
crash crazy create credit crew crime crisis criterion critic crop cross crowd crucial cruel crush cry cultural
culture cup cure curious current curtain curve custom cut cycle daily damage dance danger dare dark date
daughter dawn dead deal dear death debate debt decade decide decision declare decorate decrease deep defeat
defend define definitely degree delay deliver demand democracy demonstrate dense deny departure depend deposit
depression depth deputy derive describe desert design desire desk despite detail detect determine develop
device dialogue diary die diet differ difficult digest digital dimension dinner direct direction director dirt
dirty disappear disaster discipline discover discuss disease dish dismiss display distance distant distinct
distribute district divide doctor dog doll domain donate door dose double doubt download dozen drag drama draw
dream dress drift drill drink drive drop drown drum dry duck due dull dump during dust duty each eager ear
early earn earth ease easily east easy eat economic economy edge edit edition educate effort egg either elbow
elder elect elegant element elephant elevator eliminate elite else email embrace emerge emotion emphasis
empire employ empty enable encounter end enemy energy enforce engage engine enhance enjoy enormous enough
ensure enter entire entry envelope episode equal equation equipment era error escape especially essay
essential establish estate ethics evaluate even event eventually every evidence exact exam exceed exchange
excite excuse executive exercise exhibit exist exit expand expect expense expert explain explode explore
export expose express extend extra extreme fabric face facility factor fade fail fair faith fall false
familiar family famous fancy fantastic farm fashion fat fate father fault favorite fear feather feature
february federal fee feed feel fellow female fence festival fetch fever fiber fiction field fierce figure file
fill film finance find fine finger finish fire firm first fiscal fish fishing fit fitness fix flag flame flash
flat flavor flee flesh flight float flood floor flour flow fluent fluid fly focus fog fold folk follow food
foot force foreign forest forget fork form formal format former fortune forward found frame framework free
freedom freeze frequency frequent fresh friend frog front frost fruit fuel full fun function fundamental funny
furniture furthermore future gain galaxy gallery game gap garage garbage garden garlic gas gate gather gear
gender gene general genius genre gentle genuine gesture ghost giant gift girl give glad glance glass global
glory glove goal goat god gold golden golf good grab grace grade grain grand grant grape grasp grass grateful
grave gray great green greet grief grin grip grocery ground group grow guarantee guard guess guest guide
guilty guitar gun guy habit habitat hair half hall hand handle hang happen happy harbor hard harm harvest hat
hate have hazard head health healthy heart heat heaven heavy heel height helicopter hell hello helmet help
helpful hence herb here hero hesitate hide high highlight highway hill hint hire hit hobby hockey hold hole
hollow holy home honest honey honor hook hope horizon horn horror horse host hotel hour house however huge
human humor hunt hurry hurt husband hypothesis ice icon idea ideal identify identity ignore illegal illness
image imagine immediate immigrant immune impact implement imply import impose improve incentive incident
include income increase indeed index indicate individual industrial industry infant infection inflation
influence inform ingredient initial initiative injury inner input inquiry insect inside insight insist inspire
install instance instead instrument intellectual intelligence intend intense interaction interest internal
international interpret interrupt interval introduce invent invest investigate invite involve iron island
issue item jacket january jazz jealous jeans jet jewel job join joint joke journey judge juice jump junior
jury just keep key kick kid kill kind kingdom kiss knee knife knock know label labor lack ladder lady lake
lamp land landscape lane lap large largely laser last late later laugh launch law lawsuit layer lazy lead leaf
league lean learn leather leave left leg legal legend legislation leisure lemon lend length lens lesson let
letter level liberal library license life lifestyle lifetime lift light like limit line link lion liquid list
listen literature little live load loan local locate lock log lonely long loose lose loss lot loud love lover
low lower luck luggage lunch lung luxury machine mad magazine magic mail main maintain major make male mall
manage manner manufacturer many map margin marine mark marriage married mask mass master match material math
matter maybe meal mean measure meat mechanism media medical medicine medium meet member memory mental mention
menu mere merely mess metal method middle might mild milk mill mind mine minor minute miracle mirror miss
missile mission mistake mix mode model modest mom moment monitor month mood moon moral more moreover mortgage
most mostly mother motion motor mount mouse mouth move movie much multiple murder muscle museum music must
mutual myself mystery myth nail naked name narrative narrow nation native natural near nearby nearly neat neck
need negative negotiate neighbor neither nerve nest net network never nevertheless new news newspaper next
nice night noble nobody nod noise nomination none nonetheless nor normal north nose notable note nothing
notice notion novel now nuclear number numerous nurse nut obligation observation observe obtain obvious
occasion occupation occupy occur ocean odd off offense offer office officer official often oil old olympic on
once one onion online only onto open operate opinion opponent opportunity oppose option or orange order
ordinary organic origin other others ought our ourselves out outcome outside oven over overall overcome owe
own owner pace pack package page pain paint pair palace palm pan panel panic pant paper parade parent park
part participant particular partly partner party pass passage passenger passion past patch path patient
pattern pause pay peace peak peanut peer penalty people pepper perceive perception perfect perform perhaps
period permanent permit person personal perspective persuade pet phase phenomenon philosophy phone photo
phrase physical piano pick picture pie piece pig pile pilot pine pink pipe pitch place plain plan plane planet
planning plant plastic plate platform play please pleasure plenty plot plus pocket poem poet poetry point pole
police policy poll pollution pool poor pop popular population port portion pose position positive possess
possibility post pot potato potential pound pour poverty powder power practical praise pray precisely predict
prefer pregnancy premise preparation presence present president press pressure pretend prevent previous pride
priest primarily prime principal print prior prison privacy private prize probably proceed process produce
profession professor profile profit program progress project promise prompt proof proper property prospect
protect proud prove provide psychology public pull punishment purchase pure purpose pursue push put qualify
quarter queen quick quiet quit quite quote race radical radio rail rain raise range rank rapid rare rate
rather raw reach react read ready real realm rear reason rebel recall receive recent recipe recognition
recommend record recycle reduce reflect reform refrigerator refuse regard region regular regulate reinforce
reject relate release relevant relief rely remain remark remember remind remote remove render rent repair
repeat replace reply report represent republic require rescue research resemble reservation resident resist
resolution resolve resort respect respond response responsibility rest restriction result retain retire return
reveal review reward rice rich rid ride rifle right rigid ring riot rise rival river road rock rocket role
roll roof room root rope rose rough round route routine row rub rude rule run rural rush sad safe sail salad
salary sale salt same sample sanction sand satisfaction sauce save say scale scan scared scenario scene scheme
scholar school scope score scratch screen script sea search season seat second secret sector secure seed seek
seem segment seize select self sell senator send senior sense sensitive sentence separate sequence series
serious serve session set setting settle seven several severe sex shade shake shall shame shape share sharp
sheet shelf shell sheriff shift shine ship shirt shock shoe shoot shop shore short shot should shoulder shout
show shower shut sick side sigh sight sign signal significance significant silence silent silk silly silver
similar simple simply sin since sing single sink sir sister site situation six size ski skill skin slave sleep
slice slide slight slim slip slope slow small smart smell smile smoke smooth snake snap snow so soap soccer
social society sock sodium soft soil solar soldier solid solve some son song soon sophisticated sorry sort
soul sound soup source south space spare speak special species specific speech speed spend sphere spill spin
spirit split spokesman sponsor spoon sport spot spring square squeeze stability stable staff stage stair stake
stand star stare start state statement station status stay steady steal steel steep stem step stick still stir
stock stomach stone stop storage store storm story stove straight strange strategic stream street strength
stress stretch strict strike string strip stroke strong structure struggle student studio study stuff style
subject submit substance succeed such sudden suffer sufficient sugar suggest suit summer super supply support
suppose supreme sure surface surgery surprise surround survey survive suspect sustain swear sweat sweep sweet
swim swing switch symbol symptom system table tackle tail take tale talent talk tank tap tape task taste tax
tea teach team tear technical technique technology teen telephone telescope tell temperature temporary ten
tend tennis tension tent term terrible territory test text than thank theater their theme theory therapy
therefore thick thief thing think third thorough those though thought thousand threat three throat through
throw thus ticket tide tie tight tile till timber time tin tiny tip tire title to tobacco today toe together
tomato tone tongue tonight too tool tooth top topic toss total touch tough tour toward tower town toy trace
track trade tradition traffic trail train transfer transform translate transport travel tray treat treaty tree
trial tribe trick trigger trip troop trouble truck true truly trunk trust truth try tube tune tunnel turkey
turn tutor twice twin two type typical ugly ultimate unable uncle under undergo uniform union unique unit
united universe unknown unless unlike unlikely until unusual up upon upper urban urge us use used useful user
usual utility vacation valley valuable value van various vary vast vegetable vehicle venture versus very
vessel veteran via victim victory video view village violate violence virtual virus visible vision visit
visual vital voice volume volunteer vote voter vulnerable wage waist wait wake walk wall wander want war warm
warn wash waste watch water wave way weak wealth weapon wear web wedding week weekend weigh welcome welfare
well west wet what whatever wheat wheel when where whereas whether which while whisper white who whole whom
whose why wide wife wild will win wind window wine wing winner winter wipe wire wisdom wise wish with withdraw
within without witness wolf woman wonder wood wooden word work worker world worried worry worth would wound
wrap wrist write wrong yard yeah year yell yellow yes yet yield you young your yours yourself youth zone
abandon accordion accuse acoustic actress acute addon adequate admire algorithm algorithms alley amateur
ambition amplifier amuse analogue analyse anatomy angry anthropology antibody anxious apology apple appoint
archaeology ashamed awkward bachelor bacteria baggage balcony ballet bargain bass bay beam bed bee beef beer
bench betray biochip bitcoin bluetooth bolt boot bowl bride brow buffering cabin cardiology cardiovascular
carnival carousel cartoon catalogue caution cave cemetery chalk cheek chlorophyll choir chorus chromosome
cinema circulation circumstance classical clickstream composer conductor conserve continent corridor cream
creature cruise cushion cyber cybercrime cybersecurity dairy decoding decompression decryption dermatology
deserialization desperate destroy digestion digestive dinosaur disturb ditch dive diverse divorce downgrade
drain durability eagle earphone echo ecology electronic electronics embarrass endocrine entertain enthusiasm
enzyme epidemiology ethernet evil examine exhibition exploit facial fame faucet favourite fibre fingerprint
firewall flavour flute folklore fool fossil foster frontier fund funeral fungus fur further garment gaze
genome geriatrics giggle ginger giraffe glare glide glimpse glow goddess gorgeous govern gravity grease guilt
hammer harbour harmony headphone heal heritage hidden hip homepage honour humour hydration idle ill illustrate
immunity impulse inch innocent interact interoperability intranet jelly joy jungle keen kernel kidney kitchen
labour laundry liberty licence lid linguistics lounge loyal lumber lymphatic lyric magnet maid marble mayor
megabyte melody mercy merit metabolism meter mitochondria modem modern monkey monster muscular mythology naive
nasty neglect nephew nervous neurology neutral nonsense noodle noon notebook nutrition oak obey oblige obscure
offence oncology opera ophthalmology optic orbit orchestra organ ounce outdoor outer outlet oxygen oyster
parasite partition pathology pear peasant peculiar pediatrics peel performer pharmacology phishing
photosynthesis physiology picnic pigeon pleasant plugin poison pond porch pore premium prince printer
prognosis protein psychiatry pudding pulp pump pupil puzzle quantum querying rabbit radiobutton rally ramp
ranch receipt refer refrain rehabilitation remedy replication reproductive reserve respiration respiratory
rhythm rib ribosome ripe ritual roast robot rookie rug rum ruthless saint salute satisfy scalability scanner
scare scout scrap scrollbar sculpture sew shadow shallow sharding sheep shelter shy skeletal skirt sky
smartphone sociology soda sofa spam spotlight spouse spread steam supermarket swallow symphony systemd tablet
tabpanel tall taxi temple tempo terrace theatre theology thin thunderbird tidy tissue toilet touchscreen towel
toxicology transmit treasure trumpet tumble twelve twenty twist umbrella unaware uncover undertake
unemployment unexpected unfair unfold unfortunate upset urinary utter vacant vaccine vacuum vague vain vanish
variety verb verse vintage violent violin visa vitamin vocal void volcano voyage vulnerability wagon weave
webcam webpage weed weird whale whip wicked widget wool workplace yoga yoghurt zebra zoo
`.trim().split(/\s+/);

export const AR_EXTRA_WORDS = `
صلاحية تطوير حكومة طقس متاح ناجح جميل معلومات تسليم ملحق ملخص خاتمة مقدمة تحليل منهج تقييم تغذية محاضرة ندوة
ورشة مؤتمر مجلس سلطة معهد منحة كلية مختبر تجربة نشر مجلة مقال مؤلف محرر ناشر أرشيف مخزون مستودع لوجستيات
مشتريات مناقصة خصم إيراد مصروف ربح خسارة التزام امتثال لائحة إجراء دليل معيار متطلب مواصفة تنفيذ صيانة دعم
توظيف مرشح شاغر مزايا تأمين تقاعد إجازة عطلة أداء استراتيجية تخطيط مؤشر غاية إنجاز زمني موارد تخصيص أولوية
مخاطر قضية تغيير مسودة نهائي استعادة احتياطي وصول دخول خروج تسجيل إعداد تفضيل تحرير إنشاء تحديث إزالة إدراج
بياني متوسط أدنى أقصى نمو انخفاض توقع تباين ميزانية فرعي ضريبة إجمالي جدول موعد جدولة تنسيق محاذاة اتجاه ترجمة
قاموس قواعد إملاء تدقيق اقتراح دمج سجل حقل خيار عنوان هاتف بريد إلكتروني كلمة فقرة محتويات مصدر مرجع نموذج
كمية مبلغ تكلفة قدرة غياب مطلق أكاديمي تسريع حادث مرافقة دقيق تحقيق إقرار اكتساب نشاط ممثل فعلي تكييف إضافة
ضبط إدارة قبول اعتماد تبني تقدم ميزة مغامرة إعلان نصيحة شؤون تأثير تحمل وكالة أعمال وكيل زراعة مسبق مساعدة هدف
إنذار ألبوم كحول تنبيه متشابه حي سماح حليف تقريبا وحيد أبجدية بالفعل بديل رغم مذهل سلف قديم غضب زاوية حيوان
سنوي آخر إجابة قلق شقة اعتذار واضح استئناف مظهر تطبيق تقدير نهج مناسب موافقة مهندس منطقة جدال نشوء مسلح جيش
ترتيب اعتقال مقالة اصطناعي فنان طلب نائم جانب أصل تعيين ربط افتراض تأكيد رياضي جو أرفق هجوم محاولة حضور انتباه
جذب جمهور تلقائي خريف تجنب مستيقظ جائزة واع فظيع خلفية توازن كرة حظر فرقة بنك حاجز أساس أساسي سلة حمام معركة
شاطئ حبة دب ضرب جمال أصبح غرفة نوم قبل سلوك معتقد ينتمي أسفل حزام انحناء فائدة بجانب أفضل رهان وراء كتاب عطاء
فاتورة علم أحياء طائر ولادة قليل عضة لوم فراغ انفجار نزيف بركة أعمى كتلة دم ضربة أزرق لوح قارب جسم غليان جريء
قنبلة رابطة عظم مكافأة حجز تعزيز حدود اقتراض رئيس إزعاج زجاجة قاع ارتداد دماغ فرع شجاع خبز كسر نفس تنفس نسيم
طوب جسر موجز ساطع إحضار واسع بث مكسور أخ بني فرشاة فقاعة بناء رصاصة حزمة عبء حرق دفن حافلة شجيرة مشغول زبدة زر
مشتري كابل قفص كعكة حساب تقويم هدوء كاميرا معسكر حملة حرم إلغاء سرطان شمعة قماش قادر رأس مال نقيب أسر كربون
مهنة حذر سجادة حمل عربة حالة نقدي إلقاء قلعة عابر صيد ماشية سبب توقف سقف احتفال خلية سنت مركزي قرن حفل مؤكد
سلسلة كرسي تحدي بطل فرصة قناة فوضى فصل شحنة جمعية خيرية رسم مطاردة رخيص فحص جبن كيميائي صدر دجاج طفل شريحة
شوكولاتة اختيار اختر كنيسة سيجارة دائرة استشهاد مواطن مدني مطالبة صف كلاسيكي دراسي بند نظيف كاتب ذكي نقر عميل
مناخ تسلق عيادة ساعة إغلاق سحابة مدرب ساحل رمز قهوة عملة بارد انهيار زميل جمع مستعمرة لون عمود قتال كوميديا
راحة أمر تعليق تجاري عمولة ارتكاب لجنة شائع تواصل مجتمع شركة مقارنة تنافس شكوى كامل معقد مكون تأليف مركب شامل
حاسوب تركيز مفهوم ختام شرط ثقة نزاع ارتباك تهنئة اتصال إجماع نتيجة محافظ اعتبار يتكون ثابت استشارة احتواء
معاصر محتوى مسابقة سياق استمرار عقد عكس سيطرة مريح محادثة تحويل طبخ تعاون مواجهة نسخ جوهر ذرة صحيح كوخ قطن
أريكة مشورة عدد مقاطعة زوجين شجاعة دورة محكمة ابن عم غطاء شق حرفة تحطم مجنون ائتمان طاقم جريمة أزمة ناقد محصول
عبر حشد حاسم قاس سحق بكاء ثقافي ثقافة كوب علاج فضولي حالي ستارة منحنى عرف قطع يومي ضرر رقص خطر جرأة مظلم قاعدة
بيانات تاريخ ابنة فجر ميت صفقة عزيز موت مناقشة دين قرر قرار تزيين نقص عميق هزيمة دفاع تعريف بالتأكيد درجة
تأخير ديمقراطية إظهار كثيف إنكار قسم مغادرة إيداع اكتئاب عمق نائب اشتقاق وصف صحراء تصميم رغبة مكتب تفصيل كشف
تحديد جهاز حوار مذكرات حمية اختلاف صعب هضم رقمي بعد عشاء مباشر مدير أوساخ قذر اختفاء كارثة انضباط اكتشاف مرض
طبق عرض مسافة بعيد متميز توزيع تقسيم طبيب مستند كلب دمية مجال تبرع باب جرعة مزدوج شك تنزيل دزينة سحب دراما حلم
فستان انجراف تدريب شراب قيادة إسقاط غرق طبل جاف بطة مستحق ممل تفريغ أثناء غبار واجب كل حريص أذن مبكر كسب أرض
سهولة بسهولة شرق سهل أكل اقتصادي اقتصاد حافة طبعة تعليم جهد بيضة إما كوع أكبر انتخاب أنيق عنصر فيل مصعد نخبة
احتضان ظهور عاطفة إمبراطورية فارغ تمكين نهاية عدو طاقة فرض انخراط محرك استمتاع هائل كاف ضمان إدخال مظروف حلقة
مساواة معادلة معدات عصر خطأ هروب خاصة تأسيس عقار أخلاق حتى مساء حدث في النهاية امتحان مثال تجاوز تبادل إثارة
عذر تنفيذي تمرين معرض وجود توسيع خبير شرح استكشاف تصدير تعريض تعبير تمديد إضافي متطرف نسيج وجه منشأة عامل
تلاشي فشل عادل إيمان سقوط كاذب مألوف عائلة مشهور خيال رائع مزرعة أزياء دهن مصير أب مفضل خوف ريشة فبراير اتحادي
رسوم شعور أنثى سياج مهرجان جلب حمى ألياف شرس شكل ملف ملء فيلم مالية بحث جيد إصبع إنهاء نار حازم أول مالي سمك
ملاءمة لياقة إصلاح لهب وميض مسطح نكهة هرب لحم رحلة تعويم فيضان تدفق بطلاقة سائل ذبابة ضباب طية قوم متابعة طعام
قدم قوة أجنبي غابة نسيان شوكة رسمي سابق ثروة إلى الأمام وجد إطار عمل حر حرية تجميد تردد متكرر طازج صديق ضفدع
أمام صقيع فاكهة وقود متعة وظيفة مضحك أثاث علاوة على ذلك مستقبل مجرة لعبة فجوة مرآب قمامة حديقة ثوم غاز بوابة
ترس جنس جين عام عبقري نوع لطيف أصلي إيماءة شبح عملاق هدية فتاة إعطاء سعيد نظرة زجاج عالمي مجد قفاز ماعز إله
ذهب ذهبي غولف إمساك نعمة كبير عنب إدراك عشب ممتن قبر رمادي عظيم أخضر تحية حزن ابتسامة قبضة بقالة مجموعة حارس
تخمين ضيف مذنب غيتار مسدس رجل عادة موطن شعر نصف قاعة يد مقبض حدوث ميناء حصاد قبعة كره صحة صحي قلب حرارة سماء
ثقيل كعب ارتفاع مروحية جحيم مرحبا خوذة مفيد من ثم هنا إخفاء عال تسليط طريق سريع تل تلميح هواية هوكي حفرة أجوف
مقدس منزل صادق عسل شرف خطاف أمل أفق رعب حصان مستشفى مضيف فندق ومع ضخم إنسان فكاهة عجلة أذى زوج فرضية جليد
أيقونة فكرة مثالي هوية تجاهل غير قانوني صورة تخيل فوري مهاجر مناعة ضمني استيراد تحسين حافز حادثة تضمين دخل
زيادة فهرس إشارة فردي صناعي صناعة رضيع عدوى تضخم إعلام أولي مبادرة إصابة داخلي استفسار حشرة داخل بصيرة إصرار
إلهام تثبيت بدلا أداة فكري ذكاء قصد مكثف تفاعل اهتمام دولي إنترنت تفسير فترة مقابلة تقديم اختراع استثمار دعوة
إشراك حديد جزيرة سترة يناير جاز غيور جينز نفاث جوهرة انضمام مشترك مزحة قاض عصير قفز مبتدئ هيئة محلفين فقط
احتفاظ مفتاح ركلة قتل مملكة قبلة ركبة سكين طرق معرفة ملصق سلم سيدة بحيرة مصباح منظر طبيعي حارة لغة حضن حد ليزر
متأخر لاحقا ضحك إطلاق قانون دعوى طبقة كسول ورقة دوري عجاف تعلم جلد يسار ساق أسطورة تشريع ترفيه ليمون إقراض طول
عدسة درس دع رسالة مستوى ليبرالي مكتبة ترخيص حياة نمط عمر رفع ضوء مثل خط رابط أسد قائمة استماع أدب تحميل قرض
محلي قفل طويل فضفاض كثير صاخب حب عاشق منخفض أقل حظ أمتعة غداء رئة فاخر آلة سحر رئيسي حفاظ ذكر مركز طريقة مصنع
خريطة هامش بحري علامة سوق زواج متزوج قناع سيد مباراة مادة رياضيات مسألة ربما وجبة يعني قياس آلية طبي دواء لقاء
عضو ذاكرة عقلي مجرد معدن وسط قد خفيف حليب مطحنة عقل منجم ثانوي دقيقة معجزة مرآة تفويت صاروخ مهمة مزج وضع
متواضع أم لحظة مراقبة شهر مزاج قمر أخلاقي أكثر صباح رهن معظم الغالب حركة تركيب فأرة فم تحرك متعدد عضلة متحف
موسيقى يجب متبادل نفسي غموض مسمار عار اسم سرد ضيق أمة قريب ضروري رقبة حاجة سلبي تفاوض جار لا عصب عش شبكة أبدا
جديد أخبار صحيفة تالي ليل نبيل أحد ضوضاء ترشيح شيء ولا عادي شمال أنف ملحوظ ملاحظة إشعار رواية الآن نووي رقم
عديد ممرضة جوز الحصول مناسبة احتلال محيط إساءة ضابط غالبا نفط أولمبي مرة واحد بصل متصل مفتوح تشغيل رأي معارضة
أو برتقالي عضوي منظمة آخرون ينبغي لدينا أنفسنا خارج فرن فوق تغلب مدين خاص مالك وتيرة صفحة ألم طلاء قصر نخلة
مقلاة لوحة ذعر بنطلون ورق موكب والد جزء مشارك جزئيا شريك حزب مرور ممر راكب شغف ماض رقعة مسار مريض دفع سلام
ذروة فول سوداني نظير عقوبة معاش أشخاص فلفل نسبة دائم تصريح شخص شخصي منظور إقناع أليف مرحلة ظاهرة فلسفة عبارة
جسدي بيانو فطيرة قطعة خنزير كومة طيار صنوبر وردي أنبوب رمية مكان خطة طائرة كوكب نبات بلاستيك منصة لعب فضلك
وفرة مؤامرة زائد جيب قصيدة شاعر نقطة شرطة سياسة استطلاع تلوث فقير فرقعة شعبي سكان موقف إيجابي امتلاك إمكانية
وعاء بطاطس محتمل جنيه صب فقر مسحوق عملي مدح صلاة بدقة تنبؤ تحضير حاضر صحافة ضغط تظاهر منع سعر فخر كاهن المقام
الأول طباعة سجن خصوصية مشكلة عملية إنتاج أستاذ برنامج مشروع وعد موجه ملكية احتمال حماية فخور إثبات توفير شراء
نقي غرض تأهيل جودة ربع ملكة سؤال هادئ تماما اقتباس سباق جذري راديو سكة مطر نطاق رتبة نادر معدل خام رد فعل
قراءة جاهز حقيقي عالم خلفي تمرد استدعاء تلقي حديث وصفة اعتراف توصية إعادة تدوير تقليل انعكاس ثلاجة رفض تنظيم
علاقة إصدار ذو صلة إغاثة بقاء تذكر تذكير إيجار تكرار استبدال تقرير تمثيل جمهورية يتطلب إنقاذ تشابه مقيم مقاومة
حل منتجع مورد احترام استجابة مسؤولية بقية مطعم قيد عودة مراجعة أرز غني تخلص ركوب بندقية يمين صارم خاتم شغب
منافس نهر صخرة دور لف جذر حبل ورد خشن مستدير روتين فرك وقح جري ريفي اندفاع حزين آمن شراع راتب بيع ملح عينة رمل
رضا صلصة حفظ قول مقياس مسح خائف سيناريو مشهد مخطط مدرسة خدش شاشة نص بحر موسم مقعد ثاني سر قطاع بذرة سعي يبدو
ذات شيوخ إرسال حس حساس جملة منفصل تسلسل خطير خدمة جلسة تسوية سبعة عدة شديد ظل اهتزاز مشاركة حاد رف صدفة شريف
تحول تألق سفينة قميص صدمة حذاء متجر قصير كتف صراخ دش تنهد نظر أهمية هام صمت حرير سخيف فضة مشابه بسيط ببساطة
خطيئة منذ غناء مفرد سيدي أخت موقع ستة حجم تزلج مهارة عبد انزلاق طفيف نحيف منحدر بطيء صغير رائحة دخان ناعم
ثعبان لقطة ثلج لذا صابون اجتماعي جورب صوديوم برمجيات تربة شمسي جندي صلب بعض أغنية قريبا متطور آسف فرز روح صوت
حساء جنوب فضاء تحدث محدد خطاب سرعة إنفاق انسكاب دوران متحدث راع ملعقة رياضة بقعة ربيع مربع استقرار مستقر
موظفين درج حصة وقوف نجمة حدق بداية دولة بيان محطة سرقة فولاذ جذع خطوة عصا يزال تحريك معدة حجر إيقاف تخزين
عاصفة قصة موقد مستقيم غريب استراتيجي تيار شارع تمدد إضراب شريط سكتة قوي هيكل نضال طالب استوديو دراسة أشياء
موضوع نجاح مفاجئ معاناة سكر بدلة صيف فائق إمداد أعلى متأكد سطح جراحة مفاجأة مشتبه استدامة حلف عرق اجتياح حلو
سباحة تأرجح نظام معالجة ذيل أخذ حكاية موهبة خزان صنبور ذوق شاي فريق تمزيق تقني تقنية تكنولوجيا مراهق تلسكوب
إخبار مؤقت عشرة ميل تنس توتر خيمة مصطلح إقليم اختبار شكر مسرح لهم نظرية لذلك سميك لص فكر ثالث أولئك ألف تهديد
ثلاثة حلق رمي هكذا تذكرة مد بلاط خشب وقت قصدير طرف متعب تبغ اليوم معا طماطم غدا نغمة لسان الليلة جدا سن قمة
لمس جولة نحو برج بلدة أثر تجارة تقليد درب قطار نقل سفر صينية معاهدة شجرة محاكمة قبيلة خدعة زناد قوات شاحنة حقا
حقيقة لحن نفق تركيا مدرس مرتين توأم اثنان نموذجي قبيح تحت خضوع موحد اتحاد فريد وحدة متحد كون جامعة مجهول ما لم
مرجح علوي حضري حث نحن استخدام مستخدم وادي قيم قيمة متنوع تنوع نباتي مركبة نسخة مقابل محارب ضحية نصر فيديو قرية
انتهاك عنف افتراضي فيروس مرئي رؤية زيارة بصري حيوي متطوع تصويت ناخب ضعيف أجر خصر انتظار استيقاظ مشي جدار تجول
حرب دافئ تحذير غسل نفايات مشاهدة ماء موجة سلاح ارتداء ويب زفاف أسبوع وزن ترحيب رفاه حسن غرب مبلل ماذا مهما قمح
متى أين بينما سواء أي همس أبيض الذي لماذا زوجة بري إرادة فوز رياح نافذة نبيذ جناح فائز شتاء سلك حكمة حكيم
أمنية مع بدون شاهد ذئب امرأة عجب خشبي يستحق سيكون جرح معصم كتابة ساحة نعم سنة أصفر أمس عائد أنت شاب لك نفسك
شباب أبعد أجرة أجندة أحفوري أحمق أخطبوط أديب أربعاء أرضية أرنب أسطوانة أسمنت أسنان أسير أصيل أعط أكسجين ألبان
ألمنيوم أمير أمين أوبرا أوقية أيقونات إبحار إبرة إبهام إجهاد إحراج إحصاء إرباك إرضاء إطفاء إعجاب إعصار إلزام
إلهة إهمال إيصال إيقاع إيماء ابتسم ابتلاع اتهام اثنا احتفل احتكاك احتمالية استبيان استثناء استعمال استقالة
استمرارية استمع استنتاج استيلاء اسمع اعتقاد اقتناء الأبد الأشعة الأضحى الأعراض الألفية الأمن الإسعاف الإعلان
الإفطار الإمداد الإنعاش الإيجار الارتفاق الاستشاري الاعتكاف الانتفاع البث البرنامج البرهة البلاغ البيان
البياني البيع التبرع التخدير التدريبية التراويح التركة التشفير التصريح التصوير التعميم التقديمي التموين التهجد
الجائحة الجراحة الحج الحجة الحقبة الحكر الحوار الحوسبة الحياة الحيازة الخبير الخريطة الخزعة الخلود الدقيقة
الدليل الدم الدواء الدورة الرنين الرهن الزكاة الزمن السحابية السحور السطحية السيبراني الشباب الشحن الشراء
الشرعي الشعبة الشفاء الشيخوخة الشيوع الصحة الصحفي الصحيفة الصدقة الصلاة الصوتية الصوم الصيدلية الضخمة الطفولة
الطوارئ العافية العدل العدوى العصر العطاء العقاري العقد العلاج العمرة العناية الفرع الفطر القاضي القدر القرن
القعدة القيام الكتالوج الكتيب الكفارة اللحظة اللقاح المؤتمر الماضي المبيعات المجلة المحامي المحضر المحطة
المحقق المختبر المختص المدقق المذكرة المراقب المرض المركزة المستودع المشتريات المغناطيسي المقاول المقبل المقر
المقطعي المناعة المناقصة المنصة المنظار الموت الموجات الموزع الميراث الندوة النذر النشرة النقلة الهبة الهرم
الهنية الوباء الورشة الوصية الوقف الوكيل الولادة امتنان امتياز انتزاع انتشار انحدار انحراف انقسام بئر بائع
باحث بارز باطل بحار بخار برتقال برد برق بركان برمجة برميل برودة برونز بريء برياني بساط بستان بصر بطارية بطاطا
بطالة بطانية بطيخ بقدونس بقلاوة بقي بكى بلوط بن بوصة بيرة بيزو بيسة بيطري بيولوجي تأجيل تاجر تبرير تبولة تحد
تحليلات تخويف تدمير تذاكر تراب تربيعي ترويج تسارع تسلية تشفير تصريف تعادل تعامل تعثر تعزية تعهد تفاح تفوق تكيف
تلميذ تلميع تمر تمويل تنورة تهجئة توافر توج توسع توضيح تونة توهج تين ثقب جاذبية جانبا جدارة جراح جرانيت جزر
جغرافي جفاف جمادى جمبري جمرك جنازة جوارب جيولوجي حاج حاجب حبار حبر حداد حريق حسد حصول حفر حفلة حقيبة حكم حلاق
حلاوة حلوى حمار حماس حمامة حمص حوالة حوت خادمة خامل خباز خجل خجول خد خردة خروف خزف خس خسر خضع خل خلط خليج خمر
خميس خندق خوارزميات خوارزمية خوخ خياط خياطة خيانة خيط دائما دافع دبابة درع درهم دستور دعاء دلو دمعة دهان دهشة
دونم دينار ديناصور ديناميكي ذاق ذنب رائد راجعة راقص راية رجب رحالة رحمة رخام رخصة رسام رسوب رسوميات رصاص رطب
رطل رطوبة رعاية رعد رفاهية رقيق رماد رمان رمح رمضان رهيب روائي روبل روبوت روبية روم ريال ريحان زائر زبادي
زخرفة زرافة زعتر زقاق زلة زلزال زلوتي زنجبيل زنك زيتون سائح ساذج سباح سباك سبانخ سبح سحاب سد سدد سردين سروال
سرير سعادة سفير سكرتير سلمون سم سماعات سمن سنتيمتر سند سوار سوط سياسي سيف سينما شاحن شارة شامبو شاورما شبكات
شجع شحم شر شرشف شرفة شروق شرير شعاع شعب شعبان شعير شفاء شفقة شلال شم شمام شمس شهرة شهيد شوال صاج صاعقة صالة
صامت صحفي صحن صخر صد صدأ صدع صدى صرخ صفر صفق صمام صندل صندوق صودا صوف صياد صيدلي صيدلية ضحل ضلع طابعة طار طاعة
طاولة طباخ طباشير طرد طلاق طليق طموح طن طيف ظرف ظلم ظهر ظهرا عازب عازف عبث عتيق عداء عدل عروس عشر عصرا علبة
عمدة عناق عنيف عيد غاضب غامض غد غذائي غرام غرامة غسالة غسيل غنائي غنى غواصة غوص غيرة فأر فئة فارس فاز فتوش
فجرا فدان فراء فرار فرجار فرح فرنك فلاح فلافل فلس فلكي فني فيتامين فيزيائي فيلسوف قائد قارة قبض قبطان قدر قديس
قرد قرش قرط قرفة قسط قشر قشرة قشطة قصب قطايف قطر قنصل قيراط كأس كائن كباب كبسة كتان كثافة كراهية كرم كرون كريم
كشاف كعك كفاح كفتة كلاسيك كمثرى كمون كنافة كنز كهربائي كهف كونا كيلوغرام كيلومتر لاجئ لافتة لب لباس لبن لتر
لحاف لدي لغز لغوي لفة لمحة لمعان لوحي ليرة ليفا ليلا ليلة مأوى مؤرخ مؤسف ماركت ماسة ماسح ماضي مبدأ مبرمج
متتالية متر مترجم متفرج متمرد متنقل مجدرة محار محاسب محايد محبة محرج محرم محلل محمول مخبز مخترع مخرج مخروط
مخلوق مخيم مدار مدفأة مذيع مراقب مربى مرتبة مرحاض مرر مرشد مرعى مروحة مريع مزارع مزايدة مسام مساومة مستأجر
مستاء مسخن مسرحهم مسطرة مسعف مشاوي مشتقة مشجع مشرق مشط مشمش مشوي مصارع مصور مضخة مطاط مطبخ مطرقة مظلة معبد
معتاد معتمر معجون معطف معكرونة معمول معياري مغامر مغرب مغناطيس مغني مفكر مقبرة مقبول مقزز مقص مقصورة مقلوبة
مقهى مكالمة مكتشف مكعب مكنسة مكواة مكيف ملائم ملاكم ملحن ملعب ملك مليمتر ممحاة مميز مناظرة منافسة مناقيش منتزه
مندي منسف منشفة منفذ منفعة منقلة منوال مهذب مواساة موثوقية موز موسيقي موضة مولد ميدالية ميدان ميكروفون ناضج
نجار نجم نحات نحاس نحت نحلة نخب نخيل نزل نزهة نسج نسر نشأة نشيد نطق نظارة نعناع نقد نكتة نهارا نواة نية هاجم
هاو هتف هراء هز هزيل هضبة هكتار هلام هللة واحة وثيقة وحش وحشي وديعة وردة وزير وسادة وسام وقفة وهج يائس ياردة
ياقة يطير يفقد يميل ينبوع يورو يوغا
`.trim().split(/\s+/);

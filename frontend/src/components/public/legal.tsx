"use client";

import { ClosingCta, PublicShell, useLang } from "./public-shell";

const TEXT = {
  en: {
    privacy: {
      title: "Privacy Policy",
      sections: [
        ["What we store", "Your account details, the files and folders you create or upload, sharing settings, and activity records needed to run and audit the workspace."],
        ["How it is used", "Data is used to provide the service: storing files, enforcing permissions, sending notifications you configure, and keeping an audit trail for administrators."],
        ["Sharing", "Files are shared only with the people, links and integrations you authorise. Integration keys act only within the scopes and folders an administrator grants."],
        ["Your controls", "Administrators manage members, external users, sharing policies and data administration from the console. You can delete files and folders, subject to your organisation's retention settings."],
        ["Contact", "Questions about privacy can be raised through your workspace administrator or the help pages."],
      ],
    },
    terms: {
      title: "Terms of Service",
      sections: [
        ["The service", "IMKAN WorkDrive provides file storage, collaboration, office editing, workflows and administration tools for your organisation's workspace."],
        ["Your responsibilities", "You are responsible for the content you upload, the people you invite, and the permissions and links you create. Keep account credentials private."],
        ["Acceptable use", "Do not use the service to store or distribute unlawful content, to attack other systems, or to bypass access controls."],
        ["Availability", "We work to keep the service available and your data recoverable through version history, trash recovery and backup features, but no online service can promise uninterrupted operation."],
        ["Changes", "These terms may be updated as the product evolves. Continued use after an update means you accept the revised terms."],
      ],
    },
  },
  ar: {
    privacy: {
      title: "سياسة الخصوصية",
      sections: [
        ["ما الذي نخزنه", "بيانات حسابك والملفات والمجلدات التي تنشئها أو ترفعها وإعدادات المشاركة وسجلات النشاط اللازمة لتشغيل مساحة العمل وتدقيقها."],
        ["كيف تُستخدم", "تُستخدم البيانات لتقديم الخدمة: تخزين الملفات وفرض الصلاحيات وإرسال الإشعارات التي تضبطها وحفظ سجل تدقيق للمشرفين."],
        ["المشاركة", "لا تُشارك الملفات إلا مع الأشخاص والروابط والتكاملات التي تأذن بها. مفاتيح التكامل تعمل فقط ضمن النطاقات والمجلدات التي يمنحها المشرف."],
        ["ضوابطك", "يدير المشرفون الأعضاء والمستخدمين الخارجيين وسياسات المشاركة وإدارة البيانات من وحدة التحكم. يمكنك حذف الملفات والمجلدات وفق إعدادات الاحتفاظ في مؤسستك."],
        ["التواصل", "أسئلة الخصوصية تُطرح عبر مشرف مساحة عملك أو صفحات المساعدة."],
      ],
    },
    terms: {
      title: "شروط الخدمة",
      sections: [
        ["الخدمة", "يقدم IMKAN WorkDrive تخزين ملفات وتعاوناً وتحريراً مكتبياً وسير عمل وأدوات إدارة لمساحة عمل مؤسستك."],
        ["مسؤولياتك", "أنت مسؤول عن المحتوى الذي ترفعه والأشخاص الذين تدعوهم والصلاحيات والروابط التي تنشئها. حافظ على سرية بيانات حسابك."],
        ["الاستخدام المقبول", "لا تستخدم الخدمة لتخزين محتوى غير قانوني أو توزيعه أو مهاجمة أنظمة أخرى أو تجاوز ضوابط الوصول."],
        ["التوفر", "نعمل على إبقاء الخدمة متاحة وبياناتك قابلة للاسترداد عبر سجل الإصدارات والمهملات والنسخ الاحتياطي، لكن لا خدمة إلكترونية تستطيع وعد تشغيل دون انقطاع."],
        ["التغييرات", "قد تُحدّث هذه الشروط مع تطور المنتج، واستمرار الاستخدام بعد التحديث يعني قبول الشروط المعدلة."],
      ],
    },
  },
} as const;

export function LegalPage({ kind }: { kind: "privacy" | "terms" }) {
  const lang = useLang();
  const doc = TEXT[lang][kind];
  return (
    <PublicShell>
      <section style={{ background: "var(--charcoal)", color: "#fff", paddingBlock: "clamp(56px,8vw,104px)" }}>
        <div className="pub-wrap">
          <p className="pub-label" style={{ color: "var(--blue)", margin: "0 0 22px" }}>IMKAN WorkDrive</p>
          <h1 className="pub-display" style={{ fontSize: "clamp(38px,6.4vw,88px)" }}>{doc.title}</h1>
        </div>
      </section>
      <section style={{ background: "var(--off)", paddingBlock: "clamp(48px,7vw,88px)" }}>
        <div className="pub-wrap" style={{ maxWidth: 980 }}>
          {doc.sections.map(([heading, body], i) => (
            <div key={heading} className="pub-reveal" style={{ display: "grid", gridTemplateColumns: "64px 1fr", gap: 24, paddingBlock: 30, borderTop: "1px solid var(--line)" }}>
              <span aria-hidden className="pub-display" style={{ fontSize: 26, color: "var(--blue)" }}>0{i + 1}</span>
              <div>
                <h2 className="pub-display" style={{ fontSize: "clamp(20px,2.6vw,30px)", marginBottom: 12 }}>{heading}</h2>
                <p className="pub-body" style={{ fontSize: 16.5, margin: 0, maxWidth: 680 }}>{body}</p>
              </div>
            </div>
          ))}
        </div>
      </section>
      <ClosingCta />
    </PublicShell>
  );
}

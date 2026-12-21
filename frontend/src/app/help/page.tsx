"use client";
import Link from "next/link";
import { useState } from "react";
import { useLocale } from "../../components/locale-provider";
import { PublicShell } from "../../components/public/public-shell";

type FaqItem = { q: string; a: string };

export default function HelpPage() {
  const { label } = useLocale();
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  const faqs: FaqItem[] = [
    {
      q: label("help.faq.files.q"),
      a: label("help.faq.files.a"),
    },
    {
      q: label("help.faq.share.q"),
      a: label("help.faq.share.a"),
    },
    {
      q: label("help.faq.workflows.q"),
      a: label("help.faq.workflows.a"),
    },
  ];

  return (
    <PublicShell>
    <main className="pub-wrap" style={{ maxWidth: 900, paddingBlock: "clamp(48px,7vw,88px)" }}>
      <header style={{ marginBottom: 44 }}>
        <p className="pub-eyebrow" style={{ marginBottom: 16 }}>IMKAN WorkDrive</p>
        <h1 className="pub-display" style={{ fontSize: "clamp(34px,4.6vw,56px)" }}>{label("help.title")}</h1>
        <p className="pub-body" style={{ marginTop: 16, fontSize: 16 }}>{label("help.subtitle")}</p>
      </header>

      <section aria-labelledby="help-faq-heading" className="mb-10">
        <h2 id="help-faq-heading" className="pub-display" style={{ fontSize: 24, marginBottom: 18 }}>{label("help.faqTitle")}</h2>
        <div className="space-y-2">
          {faqs.map((item, index) => {
            const open = openIndex === index;
            return (
              <div key={item.q} style={{ overflow: "hidden", borderRadius: 16, border: "1px solid var(--line)", background: "var(--paper)" }}>
                <button
                  type="button"
                  aria-expanded={open}
                  onClick={() => setOpenIndex(open ? null : index)}
                  style={{ display: "flex", width: "100%", alignItems: "center", justifyContent: "space-between", gap: 12, padding: "18px 20px", textAlign: "start", fontSize: 15.5, fontWeight: 600, background: "none", border: 0, cursor: "pointer", color: "inherit", fontFamily: "inherit" }}
                >
                  <span>{item.q}</span>
                  <span aria-hidden="true" style={{ color: "var(--muted)", fontSize: 20 }}>{open ? "−" : "+"}</span>
                </button>
                {open ? <p style={{ borderTop: "1px solid var(--line)", padding: "16px 20px", fontSize: 15, lineHeight: 1.8, color: "var(--muted)", margin: 0 }}>{item.a}</p> : null}
              </div>
            );
          })}
        </div>
      </section>

      <section aria-labelledby="help-support-heading" style={{ borderRadius: 20, background: "var(--card)", color: "var(--ink)", padding: "clamp(28px,4vw,44px)", marginTop: 44 }}>
        <h2 id="help-support-heading" className="pub-display" style={{ fontSize: 24 }}>{label("help.supportTitle")}</h2>
        <p style={{ margin: "12px 0 24px", fontSize: 15, lineHeight: 1.8, color: "var(--muted)" }}>{label("help.supportDescription")}</p>
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/settings" className="pub-btn pub-btn-black">{label("help.contactSupport")}</Link>
          <a href="mailto:support@imkan.workdrive" className="pub-btn pub-btn-outline" style={{ background: "transparent" }}>{label("help.sendFeedback")}</a>
        </div>
      </section>
    </main>
    </PublicShell>
  );
}
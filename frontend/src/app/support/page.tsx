"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useLocale } from "@/components/locale-provider";
import { CATEGORIES, PRIORITIES, ReplyBox, STATUSES, TicketBadges, TicketThread, filesToAttachments } from "@/components/support/support-ui";
import { closeCustomerTicket, createCustomerTicket, getCustomerTicket, listCustomerTickets, rateCustomerTicket, reopenCustomerTicket, replyCustomerTicket, type SupportTicket } from "@/lib/api/platform";
import type { MessageKey } from "@/i18n";
import "../platform/platform.css";

export default function CustomerSupportPage() {
  const { label } = useLocale();
  const [items, setItems] = useState<SupportTicket[] | null>(null);
  const [selected, setSelected] = useState<SupportTicket | null>(null);
  const [search, setSearch] = useState(""); const [status, setStatus] = useState("");
  const [subject, setSubject] = useState(""); const [body, setBody] = useState("");
  const [category, setCategory] = useState("TECHNICAL"); const [priority, setPriority] = useState("NORMAL");
  const [files, setFiles] = useState<FileList | null>(null); const [rating, setRating] = useState(5);
  const [error, setError] = useState<string | null>(null);
  const [signedOut, setSignedOut] = useState(false);
  const reload = useCallback(async () => {
    try {
      const v = await listCustomerTickets({ search, status });
      setItems(v.items); setSignedOut(false); setError(null);
    } catch (e) {
      // Signed-out is a clear state, never a raw UNAUTHENTICATED code
      // over an endless skeleton (live defect 2026-12-21).
      const msg = e instanceof Error ? e.message : "";
      const statusCode = (e as { status?: number } | null)?.status;
      if (statusCode === 401 || /unauthenticated|unauthorized/i.test(msg)) {
        setSignedOut(true); setItems([]); setError(null);
      } else {
        setItems([]); setError(label("support.loadError"));
      }
    }
  }, [search, status, label]);
  useEffect(() => { void reload(); }, [reload]);
  async function open(id: string) { setSelected(await getCustomerTicket(id)); }
  return <div className="wd-platform"><div className="wdp-wrap">
    <h1 className="wdp-title">{label("support.customerTitle")}</h1>
    <p className="wdp-sub">{label("support.customerSubtitle")}</p>
    {error ? <p className="wdp-error">{error} <button className="wdp-btn wdp-btn-ghost" type="button" onClick={() => void reload()}>{label("support.retry")}</button></p> : null}
    {signedOut ? <div className="wdp-form" role="status">
      <strong>{label("support.signInRequired")}</strong>
      <p className="wdp-sub">{label("support.signInToCreate")}</p>
      <div><Link className="wdp-btn" href="/auth/login?next=%2Fsupport">{label("platform.signIn")}</Link></div>
    </div> : null}
    <div className="wdp-form" aria-disabled={signedOut}>
      <strong>{label("support.new")}</strong>
      <input className="wdp-input" disabled={signedOut} value={subject} onChange={(e) => setSubject(e.target.value)} placeholder={label("support.subject")} aria-label={label("support.subject")} />
      <textarea className="wdp-textarea" disabled={signedOut} value={body} onChange={(e) => setBody(e.target.value)} placeholder={label("support.description")} aria-label={label("support.description")} />
      <div className="wdp-form-row">
        <label className="wdp-label">{label("support.category")}<select className="wdp-select" disabled={signedOut} value={category} onChange={(e) => setCategory(e.target.value)}>{CATEGORIES.map((c) => <option key={c} value={c}>{label(`support.category.${c}` as MessageKey)}</option>)}</select></label>
        <label className="wdp-label">{label("support.priority")}<select className="wdp-select" disabled={signedOut} value={priority} onChange={(e) => setPriority(e.target.value)}>{PRIORITIES.map((c) => <option key={c} value={c}>{label(`support.priority.${c}` as MessageKey)}</option>)}</select></label>
        <label className="wdp-label">{label("support.attachments")}<input type="file" multiple disabled={signedOut} onChange={(e) => setFiles(e.target.files)} /></label>
      </div>
      <div><button className="wdp-btn" type="button" disabled={signedOut || !subject.trim() || !body.trim()} title={signedOut ? label("support.signInToCreate") : undefined} onClick={async () => {
        const t = await createCustomerTicket({ subject, body, category, priority, attachments: await filesToAttachments(files) });
        setSubject(""); setBody(""); setFiles(null); await reload(); setSelected(t);
      }}>{label("support.create")}</button></div>
    </div>
    <div className="wdp-form-row" style={{ marginBottom: 12 }}>
      <input className="wdp-search" disabled={signedOut} value={search} onChange={(e) => setSearch(e.target.value)} placeholder={label("support.search")} aria-label={label("support.search")} />
      <select className="wdp-select" disabled={signedOut} value={status} onChange={(e) => setStatus(e.target.value)} aria-label={label("support.status")}>
        <option value="">{label("support.all")}</option>{STATUSES.map((s) => <option key={s} value={s}>{label(`support.status.${s}` as MessageKey)}</option>)}
      </select>
    </div>
    {signedOut ? null : items === null ? <div className="wdp-skel"><i /><i /></div> : items.length === 0 ? <p className="wdp-empty">{label("support.empty")}</p> :
      items.map((t) => <div key={t.id} className="wdp-row">
        <div className="wdp-row-main"><b>#{t.number} — {t.subject}</b><span><TicketBadges ticket={t} /></span></div>
        <button className="wdp-btn wdp-btn-ghost" type="button" onClick={() => void open(t.id)}>{label("support.open")}</button>
      </div>)}
    {selected ? <section className="wdp-section">
      <TicketThread ticket={selected} downloadBase="/support/tickets" />
      {selected.status !== "CLOSED" ? <ReplyBox onSend={async (b, atts) => { setSelected(await replyCustomerTicket(selected.id, { body: b, attachments: atts })); await reload(); }} /> : null}
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 14 }}>
        {selected.status !== "CLOSED" ? <button className="wdp-btn wdp-btn-ghost" type="button" onClick={async () => { setSelected(await closeCustomerTicket(selected.id)); await reload(); }}>{label("support.close")}</button>
          : <button className="wdp-btn" type="button" onClick={async () => { setSelected(await reopenCustomerTicket(selected.id)); await reload(); }}>{label("support.reopen")}</button>}
        {(selected.status === "RESOLVED" || selected.status === "CLOSED") ? <>
          <select className="wdp-select" style={{ width: 90 }} value={rating} onChange={(e) => setRating(Number(e.target.value))} aria-label={label("support.rate")}>{[1,2,3,4,5].map((n) => <option key={n} value={n}>{n}★</option>)}</select>
          <button className="wdp-btn wdp-btn-ghost" type="button" onClick={async () => setSelected(await rateCustomerTicket(selected.id, rating))}>{label("support.rateSend")}</button>
        </> : null}
      </div>
    </section> : null}
  </div></div>;
}

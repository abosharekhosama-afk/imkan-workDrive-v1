"use client";
import { useState } from "react";
import { useLocale } from "@/components/locale-provider";
import type { SupportAttachmentInput, SupportTicket } from "@/lib/api/platform";
import type { MessageKey } from "@/i18n";
import { getApiBaseUrl } from "@/lib/api/client";

export const CATEGORIES = ["TECHNICAL","ACCOUNT","BILLING","LIMITS","OFFICE","SECURITY","OTHER"];
export const PRIORITIES = ["LOW","NORMAL","HIGH","URGENT"];
export const STATUSES = ["NEW","IN_PROGRESS","WAITING_CUSTOMER","RESOLVED","CLOSED"];

export async function filesToAttachments(files: FileList | null): Promise<SupportAttachmentInput[]> {
  if (!files) return [];
  const out: SupportAttachmentInput[] = [];
  for (const file of Array.from(files).slice(0, 3)) {
    const buf = await file.arrayBuffer();
    let bin = ""; const bytes = new Uint8Array(buf);
    for (let i = 0; i < bytes.length; i += 8192) bin += String.fromCharCode(...bytes.subarray(i, i + 8192));
    out.push({ fileName: file.name, mimeType: file.type || "application/octet-stream", contentBase64: btoa(bin) });
  }
  return out;
}

export function TicketBadges({ ticket }: { ticket: SupportTicket }) {
  const { label } = useLocale();
  const breached = ticket.sla?.firstResponseBreached || ticket.sla?.resolutionBreached;
  return <span style={{ display: "inline-flex", gap: 6, flexWrap: "wrap" }}>
    <span className="wdp-badge wdp-badge-dark">{label(`support.status.${ticket.status}` as MessageKey)}</span>
    <span className="wdp-badge">{label(`support.priority.${ticket.priority}` as MessageKey)}</span>
    <span className="wdp-badge">{label(`support.category.${ticket.category}` as MessageKey)}</span>
    {ticket.escalation !== "NONE" ? <span className="wdp-badge">{label(`support.escalation.${ticket.escalation}` as MessageKey)}</span> : null}
    {breached ? <span className="wdp-badge">{label("support.sla")}: {label("support.breached")}</span> : null}
  </span>;
}

export function TicketThread({ ticket, downloadBase }: { ticket: SupportTicket; downloadBase: string }) {
  const { label, locale } = useLocale();
  const date = (v: string) => new Intl.DateTimeFormat(locale === "ar" ? "ar" : "en", { dateStyle: "medium", timeStyle: "short" }).format(new Date(v));
  return <div>
    <h2 style={{ margin: "18px 0 6px", fontSize: 20 }}>#{ticket.number} — {ticket.subject}</h2>
    <TicketBadges ticket={ticket} />
    <p className="wdp-sub" style={{ marginTop: 10 }}>
      {ticket.organization ? `${label("support.organization")}: ${ticket.organization.name} · ` : ""}
      {ticket.requester ? `${label("support.from")}: ${ticket.requester.name || ticket.requester.email} · ` : ""}
      {label("support.sla")}: {date(ticket.resolutionDueAt)}
    </p>
    {(ticket.messages ?? []).map((m) => (
      <div key={m.id} className="wdp-note" style={m.internal ? { background: "var(--card)", borderRadius: 16, padding: 16 } : undefined}>
        <p>{m.body}</p>
        <span>{m.internal ? label("support.internal") : m.authorType === "STAFF" ? label("support.staff") : label("support.customer")} · {date(m.createdAt)}</span>
      </div>
    ))}
    {(ticket.attachments ?? []).length ? <div className="wdp-note"><b>{label("support.attachments")}</b>{ticket.attachments!.map((a) => (
      <div key={a.id}><button type="button" className="wdp-btn wdp-btn-ghost" onClick={async () => {
        const token = window.localStorage.getItem("workdrive_access_token") || "";
        const res = await fetch(`${getApiBaseUrl()}${downloadBase}/${ticket.id}/attachments/${a.id}/download`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
        if (!res.ok) return;
        const url = URL.createObjectURL(await res.blob());
        const link = document.createElement("a"); link.href = url; link.download = a.fileName; link.click(); URL.revokeObjectURL(url);
      }}>{a.fileName}</button> <span>({Math.ceil(a.sizeBytes / 1024)} KB)</span></div>
    ))}</div> : null}
  </div>;
}

export function ReplyBox({ onSend, placeholderKey = "support.reply" }: { onSend: (body: string, attachments: SupportAttachmentInput[]) => Promise<void>; placeholderKey?: MessageKey }) {
  const { label } = useLocale();
  const [body, setBody] = useState(""); const [files, setFiles] = useState<FileList | null>(null); const [busy, setBusy] = useState(false);
  return <div className="wdp-form">
    <textarea className="wdp-textarea" value={body} onChange={(e) => setBody(e.target.value)} placeholder={label(placeholderKey)} aria-label={label(placeholderKey)} />
    <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
      <input type="file" multiple aria-label={label("support.attachments")} onChange={(e) => setFiles(e.target.files)} />
      <button className="wdp-btn" type="button" disabled={!body.trim() || busy} onClick={async () => { setBusy(true); try { await onSend(body.trim(), await filesToAttachments(files)); setBody(""); setFiles(null); } finally { setBusy(false); } }}>{label("support.send")}</button>
    </div>
  </div>;
}

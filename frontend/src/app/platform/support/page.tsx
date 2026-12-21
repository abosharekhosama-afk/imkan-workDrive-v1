"use client";
import { PlatformShimmer } from "@/components/platform/platform-shimmer";
import { useCallback, useEffect, useState } from "react";
import { useLocale } from "@/components/locale-provider";
import { usePlatformMe } from "@/components/platform/platform-shell";
import { CATEGORIES, PRIORITIES, ReplyBox, STATUSES, TicketBadges, TicketThread } from "@/components/support/support-ui";
import { createCanned, createSupportAccount, getPlatformTicket, listCanned, listPlatformStaff, listPlatformTickets, listSupportAccounts, notePlatformTicket, replyPlatformTicket, updatePlatformTicket, updateSupportAccount, type CannedResponse, type SupportAccount, type SupportTicket } from "@/lib/api/platform";
import type { MessageKey } from "@/i18n";

export default function PlatformSupportPage() {
  const { label, locale } = useLocale(); const me = usePlatformMe();
  const canWrite = me.role !== "READ_ONLY";
  const canAccounts = me.role === "PLATFORM_OWNER" || me.role === "PLATFORM_ADMIN";
  const [items, setItems] = useState<SupportTicket[] | null>(null);
  const [stats, setStats] = useState({ open: 0, unassigned: 0, resolutionBreached: 0 });
  const [selected, setSelected] = useState<SupportTicket | null>(null);
  const [search, setSearch] = useState(""); const [status, setStatus] = useState(""); const [priority, setPriority] = useState("");
  const [canned, setCanned] = useState<CannedResponse[]>([]);
  const [accounts, setAccounts] = useState<SupportAccount[]>([]);
  const [staff, setStaff] = useState<{ id: string; role: string; status: string; user: { email: string; name: string | null } }[]>([]);
  const [error, setError] = useState<string | null>(null); const [notice, setNotice] = useState<string | null>(null);
  const [escReason, setEscReason] = useState("");
  const [acc, setAcc] = useState({ email: "", name: "", reason: "" });
  const [can, setCan] = useState({ titleAr: "", titleEn: "", bodyAr: "", bodyEn: "" });
  const reload = useCallback(async () => {
    try {
      const v = await listPlatformTickets({ search, status, priority });
      setItems(v.items); setStats(v.stats);
      setCanned((await listCanned()).items);
      setStaff((await listPlatformStaff()).items);
      if (canAccounts) setAccounts((await listSupportAccounts()).items);
    } catch (e) { setError(e instanceof Error ? e.message : label("platform.error")); }
  }, [search, status, priority, canAccounts, label]);
  useEffect(() => { void reload(); }, [reload]);
  const open = async (id: string) => setSelected(await getPlatformTicket(id));
  const patch = async (input: any) => { if (!selected) return; setSelected(await updatePlatformTicket(selected.id, input)); await reload(); };
  return <main>
    <h1 className="wdp-title">{label("support.title")}</h1>
    <p className="wdp-sub">{label("support.subtitle")}</p>
    {error ? <p className="wdp-error">{error}</p> : null}{notice ? <p>{notice}</p> : null}
    <div className="wdp-kpis" style={{ gridTemplateColumns: "repeat(3,minmax(0,1fr))" }}>
      <div className="wdp-kpi"><span>{label("support.statsOpen")}</span><strong>{stats.open}</strong></div>
      <div className="wdp-kpi"><span>{label("support.statsUnassigned")}</span><strong>{stats.unassigned}</strong></div>
      <div className="wdp-kpi"><span>{label("support.statsBreached")}</span><strong>{stats.resolutionBreached}</strong></div>
    </div>
    <div className="wdp-form-row" style={{ marginTop: 22 }}>
      <input className="wdp-search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder={label("support.search")} aria-label={label("support.search")} />
      <select className="wdp-select" value={status} onChange={(e) => setStatus(e.target.value)} aria-label={label("support.status")}><option value="">{label("support.all")}</option>{STATUSES.map((s) => <option key={s} value={s}>{label(`support.status.${s}` as MessageKey)}</option>)}</select>
      <select className="wdp-select" value={priority} onChange={(e) => setPriority(e.target.value)} aria-label={label("support.priority")}><option value="">{label("support.all")}</option>{PRIORITIES.map((s) => <option key={s} value={s}>{label(`support.priority.${s}` as MessageKey)}</option>)}</select>
    </div>
    {items === null ? <PlatformShimmer variant="rows" rows={4} /> : items.length === 0 ? <p className="wdp-empty">{label("support.empty")}</p> :
      items.map((t) => <div key={t.id} className="wdp-row">
        <div className="wdp-row-main"><b>#{t.number} — {t.subject}</b><span>{t.organization?.name} · {t.requester?.email} · {t.assignee ? t.assignee.user.email : label("support.unassigned")}</span><span><TicketBadges ticket={t} /></span></div>
        <button className="wdp-btn wdp-btn-ghost" type="button" onClick={() => void open(t.id)}>{label("support.open")}</button>
      </div>)}
    {selected ? <section className="wdp-section">
      <TicketThread ticket={selected} downloadBase="/platform/support/tickets" />
      {canWrite ? <>
        <div className="wdp-form-row" style={{ marginTop: 16 }}>
          <label className="wdp-label">{label("support.status")}<select className="wdp-select" value={selected.status} onChange={(e) => void patch({ status: e.target.value })}>{STATUSES.map((s) => <option key={s} value={s}>{label(`support.status.${s}` as MessageKey)}</option>)}</select></label>
          <label className="wdp-label">{label("support.priority")}<select className="wdp-select" value={selected.priority} onChange={(e) => void patch({ priority: e.target.value })}>{PRIORITIES.map((s) => <option key={s} value={s}>{label(`support.priority.${s}` as MessageKey)}</option>)}</select></label>
          <label className="wdp-label">{label("support.assign")}<select className="wdp-select" value={selected.assignee?.id ?? ""} onChange={(e) => void patch({ assigneeStaffId: e.target.value || null })}>
            <option value="">{label("support.unassigned")}</option>
            {staff.filter((s) => s.status === "ACTIVE" && ["SUPPORT","PLATFORM_ADMIN","PLATFORM_OWNER","BILLING"].includes(s.role)).map((s) => <option key={s.id} value={s.id}>{s.user.name || s.user.email}</option>)}
          </select></label>
          <label className="wdp-label">{label("support.escalate")}<select className="wdp-select" value={selected.escalation} onChange={(e) => void patch({ escalation: e.target.value, escalationReason: escReason })}>{["NONE","PLATFORM_ADMIN","BILLING"].map((s) => <option key={s} value={s}>{label(`support.escalation.${s}` as MessageKey)}</option>)}</select></label>
          <label className="wdp-label">{label("support.escalationReason")}<input className="wdp-input" value={escReason} onChange={(e) => setEscReason(e.target.value)} /></label>
        </div>
        {canned.length ? <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 14 }}><b>{label("support.canned")}:</b>{canned.map((c) => (
          <button key={c.id} type="button" className="wdp-btn wdp-btn-ghost" onClick={async () => { setSelected(await replyPlatformTicket(selected.id, { body: locale === "ar" ? c.bodyAr : c.bodyEn })); await reload(); }}>{locale === "ar" ? c.titleAr : c.titleEn}</button>
        ))}</div> : null}
        <ReplyBox onSend={async (b, atts) => { setSelected(await replyPlatformTicket(selected.id, { body: b, attachments: atts })); await reload(); }} />
        <ReplyBox placeholderKey="support.internalNote" onSend={async (b) => { setSelected(await notePlatformTicket(selected.id, b)); }} />
      </> : null}
    </section> : null}

    {canWrite ? <section className="wdp-section" style={{ marginTop: 36 }}>
      <h2>{label("support.cannedCreate")}</h2>
      <div className="wdp-form"><div className="wdp-form-row">
        <input className="wdp-input" placeholder={label("support.cannedTitleAr")} value={can.titleAr} onChange={(e) => setCan({ ...can, titleAr: e.target.value })} />
        <input className="wdp-input" placeholder={label("support.cannedTitleEn")} value={can.titleEn} onChange={(e) => setCan({ ...can, titleEn: e.target.value })} />
        <textarea className="wdp-textarea" placeholder={label("support.cannedBodyAr")} value={can.bodyAr} onChange={(e) => setCan({ ...can, bodyAr: e.target.value })} />
        <textarea className="wdp-textarea" placeholder={label("support.cannedBodyEn")} value={can.bodyEn} onChange={(e) => setCan({ ...can, bodyEn: e.target.value })} />
      </div><div><button className="wdp-btn" type="button" onClick={async () => { await createCanned(can); setCan({ titleAr: "", titleEn: "", bodyAr: "", bodyEn: "" }); await reload(); }}>{label("support.cannedCreate")}</button></div></div>
    </section> : null}

    {canAccounts ? <section className="wdp-section" style={{ marginTop: 36 }}>
      <h2>{label("support.accounts")}</h2>
      <div className="wdp-form"><strong>{label("support.accountCreate")}</strong><div className="wdp-form-row">
        <label className="wdp-label">{label("support.accountEmail")}<input className="wdp-input" type="email" dir="ltr" value={acc.email} onChange={(e) => setAcc({ ...acc, email: e.target.value })} /></label>
        <label className="wdp-label">{label("support.accountName")}<input className="wdp-input" value={acc.name} onChange={(e) => setAcc({ ...acc, name: e.target.value })} /></label>
        <label className="wdp-label">{label("support.accountReason")}<input className="wdp-input" value={acc.reason} onChange={(e) => setAcc({ ...acc, reason: e.target.value })} /></label>
      </div><div><button className="wdp-btn" type="button" disabled={!acc.email.trim() || !acc.reason.trim()} onClick={async () => {
        const out = await createSupportAccount(acc); setNotice(out.invited ? label("support.invited") : label("platform.saved")); setAcc({ email: "", name: "", reason: "" }); await reload();
      }}>{label("support.accountCreate")}</button></div></div>
      {accounts.map((a) => <div key={a.id} className="wdp-row">
        <div className="wdp-row-main"><b>{a.user.name || a.user.email}</b><span>{a.user.email} · {a._count?.assignedSupportTickets ?? 0} {label("support.ticket")}</span></div>
        <span className="wdp-badge">{label(`platform.status.${a.status}` as MessageKey)}</span>
        <button className="wdp-btn wdp-btn-ghost" type="button" onClick={async () => {
          const reason = window.prompt(label("support.accountReason")) ?? ""; if (!reason.trim()) return;
          await updateSupportAccount(a.id, { status: a.status === "ACTIVE" ? "DISABLED" : "ACTIVE", reason }); await reload();
        }}>{a.status === "ACTIVE" ? label("support.disable") : label("support.enable")}</button>
      </div>)}
    </section> : null}
  </main>;
}

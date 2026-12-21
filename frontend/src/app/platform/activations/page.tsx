"use client";
import { PlatformShimmer } from "@/components/platform/platform-shimmer";
import { useCallback, useEffect, useState } from "react";
import { useLocale } from "@/components/locale-provider";
import { StatusBadge } from "@/components/billing/billing-ui";
import {
  getApiBaseUrlSafe, platformActivation, platformActivations, reviewActivation, usd,
  type ActivationRequest,
} from "@/lib/api/billing-activations";

export default function PlatformActivationsPage() {
  const { label, locale } = useLocale();
  const [items, setItems] = useState<ActivationRequest[] | null>(null);
  const [selected, setSelected] = useState<any | null>(null);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(async () => {
    try { setItems((await platformActivations()).items); }
    catch (e) { setError(e instanceof Error ? e.message : label("platform.error")); }
  }, [label]);
  useEffect(() => { void reload(); }, [reload]);
  const open = async (id: string) => {
    try { setSelected(await platformActivation(id)); }
    catch (e) { setError(e instanceof Error ? e.message : label("platform.error")); }
  };
  const review = async (action: string) => {
    if (!selected) return;
    setError(null);
    try {
      await reviewActivation(selected.id, { action, note: note || undefined });
      setNote("");
      await reload();
      await open(selected.id);
    } catch (e) { setError(e instanceof Error ? e.message : label("platform.error")); }
  };
  return (
    <main>
      <h1 className="wdp-title">{label("platform.billing.actTitle")}</h1>
      <p className="wdp-sub">{label("platform.billing.actSub")}</p>
      {error ? <p className="wdp-error">{error}</p> : null}
      {items === null ? <PlatformShimmer variant="rows" rows={4} /> : items.length === 0 ? <p className="wdp-empty">{label("platform.billing.empty")}</p> : items.map((request) => (
        <button key={request.id} type="button" className="wdp-row" style={{ width: "100%", background: "none", border: 0, borderBottom: "1px solid var(--line)", font: "inherit", color: "inherit", textAlign: "start", cursor: "pointer" }}
          onClick={() => void open(request.id)}>
          <span className="wdp-row-main">
            <b>#{request.number} — {request.organization?.name ?? request.orgId}</b>
            <span>{locale === "ar" ? request.plan.nameAr : request.plan.nameEn} · {request.seats} {label("billing.seats")} · {request.kind}</span>
          </span>
          <span className="wdp-row-side"><span className="wdp-bytes">{usd(request.amountMinor)}</span><StatusBadge status={request.status} /></span>
        </button>
      ))}

      {selected ? (
        <section className="wdp-section">
          <h2>#{selected.number} — {selected.organization?.name}</h2>
          <div className="wdp-facts">
            <div className="wdp-fact"><span>{label("billing.amount")}</span><b className="wdp-bytes">{usd(selected.amountMinor)}</b></div>
            <div className="wdp-fact"><span>{label("billing.transferReference")}</span><b className="wdp-bytes">{selected.transferReference ?? "—"}</b></div>
            <div className="wdp-fact"><span>{label("billing.senderName")}</span><b>{selected.senderName ?? "—"}</b></div>
            <div className="wdp-fact"><span>{label("billing.status")}</span><b><StatusBadge status={selected.status} /></b></div>
          </div>
          <div className="wdp-pending">
            <strong>{label("platform.billing.fraud")}</strong>
            <div>{label("platform.billing.duplicateReceipt")}: {selected.fraud?.duplicateReceiptCount ?? 0}</div>
            <div>{label("platform.billing.alreadyPaid")}: {selected.fraud?.blocked ? "⚠" : "—"}</div>
          </div>
          <div className="wdp-actions">
            {(selected.receipts ?? []).map((receipt: any) => (
              <a key={receipt.id} className="wdp-btn wdp-btn-ghost" target="_blank" rel="noreferrer"
                href={`${getApiBaseUrlSafe()}${receipt.signedPath ?? `/platform/billing/receipts/${receipt.id}/download`}`}>
                {label("platform.billing.viewReceipt")}: {receipt.fileName}
              </a>
            ))}
          </div>
          <div className="wdp-thread">
            {(selected.messages ?? []).map((m: any) => (
              <div key={m.id} className="wdp-msg">{m.body}<span>{m.authorType} · {new Date(m.createdAt).toLocaleString(locale)}</span></div>
            ))}
          </div>
          {["PENDING", "NEEDS_INFO"].includes(selected.status) ? (
            <div className="wdp-form">
              <label className="wdp-label">{label("platform.billing.reason")}
                <textarea className="wdp-textarea" value={note} onChange={(e) => setNote(e.target.value)} />
              </label>
              <div className="wdp-actions">
                <button type="button" className="wdp-btn" disabled={selected.fraud?.blocked} onClick={() => void review("approve")}>{label("platform.billing.approve")}</button>
                <button type="button" className="wdp-btn wdp-btn-ghost" onClick={() => void review("needs_info")}>{label("platform.billing.needsInfo")}</button>
                <button type="button" className="wdp-btn wdp-btn-ghost" onClick={() => void review("reject")}>{label("platform.billing.reject")}</button>
              </div>
            </div>
          ) : null}
        </section>
      ) : null}
    </main>
  );
}

"use client";
import { useCallback, useEffect, useState } from "react";
import { useLocale } from "@/components/locale-provider";
import { PlanCards, StatusBadge } from "@/components/billing/billing-ui";
import {
  activationMessage,
  addActivationReceipt,
  cancelSubscription,
  changePlan,
  createActivation,
  fileToReceipt,
  gb,
  getOrgBilling,
  requestLimitRaise,
  startTrial,
  usd,
  type OrgBilling,
  type PlanView,
} from "@/lib/api/billing";
import "../platform/platform.css";

export default function BillingPage() {
  const { label, locale } = useLocale();
  const [data, setData] = useState<OrgBilling | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [selected, setSelected] = useState<PlanView | null>(null);
  const [seats, setSeats] = useState(3);
  const [extraGb, setExtraGb] = useState(0);
  const [transfer, setTransfer] = useState({ transferReference: "", senderName: "", senderBank: "", transferDate: "" });
  const [receipt, setReceipt] = useState<File | null>(null);
  const [raise, setRaise] = useState({ key: "storage_bytes", requestedValue: "", reason: "" });
  const [messages, setMessages] = useState<Record<string, string>>({});

  const reload = useCallback(async () => {
    try {
      setData(await getOrgBilling());
    } catch (e) {
      setError(e instanceof Error ? e.message : label("platform.error"));
    }
  }, [label]);
  useEffect(() => { void reload(); }, [reload]);

  const run = async (fn: () => Promise<unknown>) => {
    setError(null);
    try {
      await fn();
      await reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : label("platform.error"));
    }
  };

  if (!data) {
    return (
      <div className="wd-platform"><div className="wdp-wrap">
        <h1 className="wdp-title">{label("billing.title")}</h1>
        {error ? <p className="wdp-error">{error}</p> : <div className="wdp-skel"><i /><i /></div>}
      </div></div>
    );
  }
  const sub = data.subscription;
  const amount = selected
    ? seats * (selected.price?.amountMinor ?? 0) + extraGb * 6
    : 0;
  const storagePct = data.limits.storageBytes
    ? Math.min(100, (Number(BigInt(data.usage.storageUsedBytes)) / Number(BigInt(data.limits.storageBytes))) * 100)
    : 0;

  return (
    <div className="wd-platform">
      <div className="wdp-wrap">
        <main>
          <h1 className="wdp-title">{label("billing.title")}</h1>
          <p className="wdp-sub">{label("billing.subtitle")} — {data.organization.name}</p>
          {error ? <p className="wdp-error">{error}</p> : null}
          {notice ? <p>{notice}</p> : null}
          {!data.limits.allowsWrite ? <div className="wdp-pending">{label("billing.readOnly")}</div> : null}

          <div className="wdp-facts">
            <div className="wdp-fact">
              <span>{label("billing.currentPlan")}</span>
              <b>{sub?.plan ? (locale === "ar" ? sub.plan.nameAr : sub.plan.nameEn) : label("billing.grandfathered")}</b>
            </div>
            <div className="wdp-fact">
              <span>{label("billing.status")}</span>
              <b>{sub ? <StatusBadge status={sub.status} /> : "—"}</b>
            </div>
            <div className="wdp-fact">
              <span>{label("billing.storage")}</span>
              <b className="wdp-bytes">{gb(data.usage.storageUsedBytes)} {label("billing.of")} {gb(data.limits.storageBytes)}</b>
              <div className="wdp-bar"><i style={{ width: `${storagePct}%` }} /></div>
            </div>
            <div className="wdp-fact">
              <span>{label("billing.seats")}</span>
              <b>{data.usage.seatsUsed} {label("billing.of")} {data.limits.seats ?? "∞"}</b>
              <span>{label("billing.guestsFree")}</span>
            </div>
            {sub?.trialEndsAt ? <div className="wdp-fact"><span>{label("billing.trialEnds")}</span><b>{new Date(sub.trialEndsAt).toLocaleDateString(locale)}</b></div> : null}
            {sub?.currentPeriodEnd ? <div className="wdp-fact"><span>{label("billing.periodEnd")}</span><b>{new Date(sub.currentPeriodEnd).toLocaleDateString(locale)}</b></div> : null}
            {sub?.graceEndsAt && sub.status === "GRACE" ? <div className="wdp-fact"><span>{label("billing.graceEnds")}</span><b>{new Date(sub.graceEndsAt).toLocaleDateString(locale)}</b></div> : null}
          </div>
          {sub?.scheduledPlanId ? <p className="wdp-pending">{label("billing.scheduledDowngrade")}</p> : null}

          <section className="wdp-section">
            <h2>{label("billing.upgrade")}</h2>
            <PlanCards
              plans={data.plans}
              currentCode={sub?.plan?.code}
              onChoose={(plan) => { setSelected(plan); setSeats(Math.max(plan.minSeats, sub?.seats ?? plan.minSeats)); }}
            />
            {selected && data.canWrite ? (
              <div className="wdp-form">
                <strong>{locale === "ar" ? selected.nameAr : selected.nameEn}</strong>
                <div className="wdp-form-row">
                  <label className="wdp-label">{label("billing.seats")}
                    <input className="wdp-input" type="number" min={selected.minSeats} value={seats} onChange={(e) => setSeats(Number(e.target.value))} />
                  </label>
                  <label className="wdp-label">{label("pricing.extraStorage")}
                    <input className="wdp-input" type="number" min={0} value={extraGb} onChange={(e) => setExtraGb(Number(e.target.value))} />
                  </label>
                  <label className="wdp-label">{label("billing.amount")}
                    <input className="wdp-input" readOnly value={usd(amount)} />
                  </label>
                </div>
                <div className="wdp-actions">
                  {!sub && !selected.isDefaultFree ? (
                    <button type="button" className="wdp-btn" onClick={() => run(async () => {
                      setData(await startTrial({ planCode: selected.code, seats, extraStorageGb: extraGb }));
                    })}>{label("pricing.startTrial")}</button>
                  ) : null}
                  <button type="button" className="wdp-btn wdp-btn-ghost" onClick={() => run(async () => {
                    const result = await changePlan({ planCode: selected.code, seats, extraStorageGb: extraGb });
                    if (result.action === "activation_required") {
                      setNotice(`${label("billing.activation")}: ${usd(result.amountMinor ?? amount)}`);
                    }
                  })}>{label("billing.upgrade")}</button>
                  {sub && !sub.cancelAtPeriodEnd ? (
                    <button type="button" className="wdp-btn wdp-btn-ghost" onClick={() => run(async () => {
                      setData(await cancelSubscription({}));
                    })}>{label("billing.cancelAtEnd")}</button>
                  ) : null}
                </div>

                <h3>{label("billing.activation")}</h3>
                {data.manualActivation.configured && data.manualActivation.bankTransfer ? (
                  <div className="wdp-pending">
                    <div>{label("platform.billing.bankName")}: {data.manualActivation.bankTransfer.bankName}</div>
                    <div>{label("platform.billing.accountName")}: {data.manualActivation.bankTransfer.accountName}</div>
                    {data.manualActivation.bankTransfer.accountNumber ? <div>{label("platform.billing.accountNumber")}: <span className="wdp-bytes">{data.manualActivation.bankTransfer.accountNumber}</span></div> : null}
                    {data.manualActivation.bankTransfer.iban ? <div>IBAN: <span className="wdp-bytes">{data.manualActivation.bankTransfer.iban}</span></div> : null}
                    <div>{locale === "ar" ? data.manualActivation.bankTransfer.instructionsAr : data.manualActivation.bankTransfer.instructionsEn}</div>
                  </div>
                ) : (
                  <div className="wdp-pending">{label("billing.bankPending")}</div>
                )}
                <div className="wdp-form-row">
                  <label className="wdp-label">{label("billing.transferReference")}
                    <input className="wdp-input" value={transfer.transferReference} onChange={(e) => setTransfer({ ...transfer, transferReference: e.target.value })} />
                  </label>
                  <label className="wdp-label">{label("billing.senderName")}
                    <input className="wdp-input" value={transfer.senderName} onChange={(e) => setTransfer({ ...transfer, senderName: e.target.value })} />
                  </label>
                  <label className="wdp-label">{label("billing.senderBank")}
                    <input className="wdp-input" value={transfer.senderBank} onChange={(e) => setTransfer({ ...transfer, senderBank: e.target.value })} />
                  </label>
                  <label className="wdp-label">{label("billing.transferDate")}
                    <input className="wdp-input" type="date" value={transfer.transferDate} onChange={(e) => setTransfer({ ...transfer, transferDate: e.target.value })} />
                  </label>
                  <label className="wdp-label">{label("billing.receipt")}
                    <input className="wdp-input" type="file" accept="application/pdf,image/png,image/jpeg,image/webp" onChange={(e) => setReceipt(e.target.files?.[0] ?? null)} />
                  </label>
                </div>
                <button type="button" className="wdp-btn" disabled={!receipt} onClick={() => run(async () => {
                  if (!receipt) return;
                  await createActivation({
                    planCode: selected.code, seats, extraStorageGb: extraGb,
                    ...transfer, receipt: await fileToReceipt(receipt),
                  });
                  setNotice(label("billing.requests"));
                })}>{label("billing.submitRequest")}</button>
              </div>
            ) : null}
          </section>

          <section className="wdp-section">
            <h2>{label("billing.requests")}</h2>
            {data.activationRequests.length === 0 ? <p className="wdp-empty">{label("billing.noRequests")}</p> : data.activationRequests.map((request) => (
              <div key={request.id} className="wdp-note">
                <p><b>#{request.number}</b> — {locale === "ar" ? request.plan.nameAr : request.plan.nameEn} · {request.seats} {label("billing.seats")} · <span className="wdp-bytes">{usd(request.amountMinor)}</span> <StatusBadge status={request.status} /></p>
                {request.reviewNote ? <p>{request.reviewNote}</p> : null}
                <div className="wdp-thread">
                  {request.messages.map((m) => (
                    <div key={m.id} className="wdp-msg">{m.body}<span>{m.authorType} · {new Date(m.createdAt).toLocaleString(locale)}</span></div>
                  ))}
                </div>
                {["PENDING", "NEEDS_INFO"].includes(request.status) && data.canWrite ? (
                  <div className="wdp-form-row">
                    <input className="wdp-input" placeholder={label("billing.message")} value={messages[request.id] ?? ""}
                      onChange={(e) => setMessages({ ...messages, [request.id]: e.target.value })} />
                    <button type="button" className="wdp-btn wdp-btn-ghost" onClick={() => run(async () => {
                      await activationMessage(request.id, { body: messages[request.id] });
                    })}>{label("billing.send")}</button>
                    <label className="wdp-label">{label("billing.addReceipt")}
                      <input className="wdp-input" type="file" accept="application/pdf,image/png,image/jpeg,image/webp"
                        onChange={(e) => { const f = e.target.files?.[0]; if (f) void run(async () => { await addActivationReceipt(request.id, { receipt: await fileToReceipt(f) }); }); }} />
                    </label>
                  </div>
                ) : null}
              </div>
            ))}
          </section>

          <section className="wdp-section">
            <h2>{label("billing.invoices")}</h2>
            {data.invoices.length === 0 ? <p className="wdp-empty">—</p> : data.invoices.map((invoice) => (
              <div key={invoice.id} className="wdp-row">
                <div className="wdp-row-main">
                  <b>{invoice.displayNumber}</b>
                  <span>{locale === "ar" ? invoice.descriptionAr : invoice.descriptionEn}</span>
                </div>
                <div className="wdp-row-side"><span className="wdp-bytes">{usd(invoice.totalMinor)}</span><StatusBadge status={invoice.status} /></div>
              </div>
            ))}
          </section>

          {data.canWrite ? (
            <section className="wdp-section">
              <h2>{label("billing.limitRaise")}</h2>
              <div className="wdp-form">
                <div className="wdp-form-row">
                  <label className="wdp-label">{label("billing.limitKey")}
                    <select className="wdp-select" value={raise.key} onChange={(e) => setRaise({ ...raise, key: e.target.value })}>
                      <option value="storage_bytes">storage_bytes</option>
                      <option value="seats">seats</option>
                      <option value="extra_storage_gb">extra_storage_gb</option>
                    </select>
                  </label>
                  <label className="wdp-label">{label("billing.requestedValue")}
                    <input className="wdp-input" type="number" value={raise.requestedValue} onChange={(e) => setRaise({ ...raise, requestedValue: e.target.value })} />
                  </label>
                  <label className="wdp-label">{label("billing.reason")}
                    <input className="wdp-input" value={raise.reason} onChange={(e) => setRaise({ ...raise, reason: e.target.value })} />
                  </label>
                </div>
                <button type="button" className="wdp-btn" onClick={() => run(async () => {
                  await requestLimitRaise({ key: raise.key, requestedValue: Number(raise.requestedValue), reason: raise.reason });
                })}>{label("billing.submit")}</button>
                {data.limitRaiseRequests.map((r) => (
                  <div key={r.id} className="wdp-row">
                    <div className="wdp-row-main"><b>{r.key}: {r.requestedValue}</b><span>{r.reason}</span></div>
                    <StatusBadge status={r.status} />
                  </div>
                ))}
              </div>
            </section>
          ) : null}
        </main>
      </div>
    </div>
  );
}

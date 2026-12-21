"use client";
import { PlatformShimmer } from "@/components/platform/platform-shimmer";
import { useCallback, useEffect, useState } from "react";
import { useLocale } from "@/components/locale-provider";
import { usePlatformMe } from "@/components/platform/platform-shell";
import { billingSettings, updateBillingSettings } from "@/lib/api/billing";

export default function BillingSettingsPage() {
  const { label } = useLocale();
  const me = usePlatformMe();
  const isOwner = me.role === "PLATFORM_OWNER";
  const [settings, setSettings] = useState<any | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [bank, setBank] = useState<any>({});
  const [tax, setTax] = useState<any>({ rateBp: "", inclusive: false });
  const [annual, setAnnual] = useState("");
  const [reason, setReason] = useState("");
  const reload = useCallback(async () => {
    try {
      const value = await billingSettings();
      setSettings(value);
      setBank(value.bankTransfer ?? {});
      setTax({ rateBp: value.tax?.rateBp ?? "", inclusive: Boolean(value.tax?.inclusive) });
      setAnnual(value.annualDiscount?.percentBp ?? "");
    } catch (e) { setError(e instanceof Error ? e.message : label("platform.error")); }
  }, [label]);
  useEffect(() => { void reload(); }, [reload]);
  const field = (key: string, labelKey: string) => (
    <label className="wdp-label">{label(labelKey as never)}
      <input className="wdp-input" disabled={!isOwner} value={bank[key] ?? ""}
        onChange={(e) => setBank({ ...bank, [key]: e.target.value })} />
    </label>
  );
  return (
    <main>
      <h1 className="wdp-title">{label("platform.billing.settingsTitle")}</h1>
      <p className="wdp-sub">{label("platform.billing.settingsSub")}</p>
      {error ? <p className="wdp-error">{error}</p> : null}
      {notice ? <p>{notice}</p> : null}
      {settings ? (
        <div className="wdp-facts">
          <div className="wdp-fact"><span>{label("billing.activation")}</span><b>{settings.bankTransfer.configured ? label("platform.billing.configured") : label("platform.billing.notConfigured")}</b></div>
          <div className="wdp-fact"><span>{label("platform.billing.taxRateBp")}</span><b>{settings.tax.configured ? settings.tax.rateBp : label("platform.billing.notConfigured")}</b></div>
          <div className="wdp-fact"><span>{label("platform.billing.annualDiscountBp")}</span><b>{settings.annualDiscount.configured ? settings.annualDiscount.percentBp : label("platform.billing.notConfigured")}</b></div>
        </div>
      ) : <PlatformShimmer variant="form" />}
      <div className="wdp-form">
        <div className="wdp-form-row">
          {field("bankName", "platform.billing.bankName")}
          {field("accountName", "platform.billing.accountName")}
          {field("accountNumber", "platform.billing.accountNumber")}
          {field("iban", "platform.billing.iban")}
          {field("swift", "platform.billing.swift")}
        </div>
        <label className="wdp-label">{label("platform.billing.instructionsAr")}
          <textarea className="wdp-textarea" disabled={!isOwner} value={bank.instructionsAr ?? ""} onChange={(e) => setBank({ ...bank, instructionsAr: e.target.value })} /></label>
        <label className="wdp-label">{label("platform.billing.instructionsEn")}
          <textarea className="wdp-textarea" disabled={!isOwner} value={bank.instructionsEn ?? ""} onChange={(e) => setBank({ ...bank, instructionsEn: e.target.value })} /></label>
        <div className="wdp-form-row">
          <label className="wdp-label">{label("platform.billing.taxRateBp")}
            <input className="wdp-input" type="number" disabled={!isOwner} value={tax.rateBp} onChange={(e) => setTax({ ...tax, rateBp: e.target.value })} /></label>
          <label className="wdp-check">
            <input type="checkbox" disabled={!isOwner} checked={tax.inclusive} onChange={(e) => setTax({ ...tax, inclusive: e.target.checked })} />
            {label("platform.billing.taxInclusive")}
          </label>
          <label className="wdp-label">{label("platform.billing.annualDiscountBp")}
            <input className="wdp-input" type="number" disabled={!isOwner} value={annual} onChange={(e) => setAnnual(e.target.value)} /></label>
          <label className="wdp-label">{label("platform.billing.reason")}
            <input className="wdp-input" disabled={!isOwner} value={reason} onChange={(e) => setReason(e.target.value)} /></label>
        </div>
        <button type="button" className="wdp-btn" disabled={!isOwner} onClick={async () => {
          setError(null);
          try {
            await updateBillingSettings({
              bankTransfer: bank,
              tax: tax.rateBp === "" ? { rateBp: null, inclusive: null } : { rateBp: Number(tax.rateBp), inclusive: tax.inclusive },
              annualDiscount: { percentBp: annual === "" ? null : Number(annual) },
              reason,
            });
            setNotice(label("platform.saved"));
            await reload();
          } catch (e) { setError(e instanceof Error ? e.message : label("platform.error")); }
        }}>{label("platform.billing.saveSettings")}</button>
      </div>
    </main>
  );
}

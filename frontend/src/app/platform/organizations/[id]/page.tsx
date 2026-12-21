"use client";
import { PlatformShimmer } from "@/components/platform/platform-shimmer";

import Link from "next/link";
import { use, useEffect, useState } from "react";
import { useLocale } from "@/components/locale-provider";
import { usePlatformMe } from "@/components/platform/platform-shell";
import {
  createPlatformNote,
  getPlatformOrganization,
  type PlatformNote,
  type PlatformOrgSummary,
} from "@/lib/api/platform";
import { canWritePlatformNotes, formatBytes } from "@/lib/platform-logic";
import { platformOrgLimits, setOverride, type OrgStorageQuota } from "@/lib/api/billing";

export default function PlatformOrganizationDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const { label, locale } = useLocale();
  const me = usePlatformMe();
  const [org, setOrg] = useState<
    (PlatformOrgSummary & { notes: PlatformNote[] }) | null
  >(null);
  const [failed, setFailed] = useState(false);
  const [body, setBody] = useState("");
  const [pinned, setPinned] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const [quota, setQuota] = useState<OrgStorageQuota | null>(null);
  const [quotaAmount, setQuotaAmount] = useState("");
  const [quotaUnit, setQuotaUnit] = useState<"GB" | "TB">("GB");
  const [quotaReason, setQuotaReason] = useState("");
  const [quotaExpiry, setQuotaExpiry] = useState("");
  const [quotaMsg, setQuotaMsg] = useState<string | null>(null);
  const canQuota = ["PLATFORM_OWNER", "PLATFORM_ADMIN", "BILLING"].includes(me.role);
  useEffect(() => {
    if (!canQuota) return;
    let live = true;
    platformOrgLimits(id).then((v) => { if (live) setQuota(v); }).catch(() => undefined);
    return () => { live = false; };
  }, [id, canQuota]);
  async function saveQuota() {
    const amount = Number(quotaAmount);
    if (!amount || amount <= 0 || !quotaReason.trim()) return;
    const bytes = Math.round(amount * (quotaUnit === "TB" ? 1024 ** 4 : 1024 ** 3));
    try {
      await setOverride({ orgId: id, key: "storage_bytes", value: bytes, reason: quotaReason.trim(), expiresAt: quotaExpiry || undefined });
      setQuota(await platformOrgLimits(id));
      setQuotaMsg(label("platform.org.quotaSaved"));
      setQuotaAmount(""); setQuotaReason(""); setQuotaExpiry("");
    } catch { setQuotaMsg(label("platform.error")); }
  }

  useEffect(() => {
    let cancelled = false;
    getPlatformOrganization(id)
      .then((value) => {
        if (!cancelled) setOrg(value);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  const num = (value: number) =>
    new Intl.NumberFormat(locale === "ar" ? "ar" : "en").format(value);
  const date = (value: string) =>
    new Intl.DateTimeFormat(locale === "ar" ? "ar" : "en", {
      dateStyle: "medium",
    }).format(new Date(value));

  async function addNote() {
    if (!body.trim() || saving) return;
    setSaving(true);
    setSaveError(false);
    try {
      const note = await createPlatformNote(id, { body: body.trim(), pinned });
      setOrg((current) =>
        current ? { ...current, notes: [note, ...current.notes] } : current,
      );
      setBody("");
      setPinned(false);
    } catch {
      setSaveError(true);
    } finally {
      setSaving(false);
    }
  }

  if (failed) {
    return (
      <main>
        <div className="wdp-state">{label("platform.error")}</div>
      </main>
    );
  }
  if (!org) {
    return (
      <main>
        <PlatformShimmer variant="detail" rows={4} />
      </main>
    );
  }

  return (
    <main>
      <p style={{ marginTop: 28 }}>
        <Link href="/platform/organizations">
          ← {label("platform.backToOrganizations")}
        </Link>
      </p>
      <h1 className="wdp-title" style={{ marginTop: 10 }}>
        {org.name}
      </h1>
      <p className="wdp-sub">
        {label("platform.org.created")}: {date(org.createdAt)}
      </p>

      <section className="wdp-facts">
        <div className="wdp-fact">
          <span>{label("platform.org.owner")}</span>
          <b>{org.owner ? org.owner.name || org.owner.email : "—"}</b>
          {org.owner?.name ? <span>{org.owner.email}</span> : null}
        </div>
        <div className="wdp-fact">
          <span>{label("platform.org.members")}</span>
          <b>{num(org.membersCount)}</b>
        </div>
        <div className="wdp-fact">
          <span>{label("platform.org.files")}</span>
          <b>{num(org.filesCount)}</b>
        </div>
        <div className="wdp-fact">
          <span>{label("platform.org.storage")}</span>
          <b>
            {org.storage
              ? <><span className="wdp-bytes">{formatBytes(org.storage.usedBytes)}</span> {label("platform.kpi.storageOf")} <span className="wdp-bytes">{formatBytes(org.storage.limitBytes)}</span></>
              : label("platform.org.noQuota")}
          </b>
        </div>
      </section>


      {canQuota ? (
        <section className="wdp-section" style={{ marginBottom: 36 }}>
          <h2>{label("platform.org.quotaTitle")}</h2>
          <p className="wdp-sub" style={{ margin: "10px 0 0" }}>{label("platform.org.quotaHint")}</p>
          {quota === null ? <PlatformShimmer variant="rows" rows={2} /> : (
            <>
              <div className="wdp-facts" style={{ marginTop: 16 }}>
                <div className="wdp-fact"><span>{label("platform.org.quotaPlan")}</span><b>{quota.planBytes ? <span className="wdp-bytes">{formatBytes(quota.planBytes)}</span> : label("platform.org.quotaNone")}</b></div>
                <div className="wdp-fact"><span>{label("platform.org.quotaOverride")}</span><b>{quota.overrideBytes ? <span className="wdp-bytes">{formatBytes(quota.overrideBytes)}</span> : label("platform.org.quotaNone")}</b>{quota.overrideExpiresAt ? <span>{date(quota.overrideExpiresAt)}</span> : null}</div>
                <div className="wdp-fact"><span>{label("platform.org.quotaEffective")}</span><b>{quota.effectiveBytes ? <span className="wdp-bytes">{formatBytes(quota.effectiveBytes)}</span> : "—"}</b></div>
                <div className="wdp-fact"><span>{label("platform.org.quotaUsed")}</span><b><span className="wdp-bytes">{formatBytes(quota.usedBytes)}</span></b></div>
              </div>
              <div className="wdp-form">
                <div className="wdp-form-row">
                  <label className="wdp-label">{label("platform.org.quotaAmount")}
                    <input className="wdp-input" type="number" min={0} step="any" value={quotaAmount} onChange={(e) => setQuotaAmount(e.target.value)} />
                  </label>
                  <label className="wdp-label">{label("platform.org.quotaUnit")}
                    <select className="wdp-select" value={quotaUnit} onChange={(e) => setQuotaUnit(e.target.value as "GB" | "TB")}>
                      <option value="GB">GB</option><option value="TB">TB</option>
                    </select>
                  </label>
                  <label className="wdp-label">{label("platform.org.quotaExpiry")}
                    <input className="wdp-input" type="date" value={quotaExpiry} onChange={(e) => setQuotaExpiry(e.target.value)} />
                  </label>
                </div>
                <label className="wdp-label">{label("platform.org.quotaReason")}
                  <input className="wdp-input" value={quotaReason} onChange={(e) => setQuotaReason(e.target.value)} />
                </label>
                <div>
                  <button className="wdp-btn" type="button" disabled={!quotaAmount || !quotaReason.trim()} onClick={saveQuota}>{label("platform.org.quotaSave")}</button>
                  {quotaMsg ? <span style={{ marginInlineStart: 12 }}>{quotaMsg}</span> : null}
                </div>
              </div>
            </>
          )}
        </section>
      ) : null}
      <section className="wdp-section">
        <h2>{label("platform.org.notes")}</h2>
        <p className="wdp-sub" style={{ margin: "10px 0 0" }}>
          {label("platform.org.notesHint")}
        </p>
        {canWritePlatformNotes(me.role) ? (
          <div className="wdp-form">
            <textarea
              className="wdp-textarea"
              value={body}
              placeholder={label("platform.org.notePlaceholder")}
              aria-label={label("platform.org.notes")}
              onChange={(event) => setBody(event.target.value)}
            />
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                gap: 16,
                alignItems: "center",
              }}
            >
              <label className="wdp-check">
                <input
                  type="checkbox"
                  checked={pinned}
                  onChange={(event) => setPinned(event.target.checked)}
                />
                {label("platform.org.pin")}
              </label>
              <button
                className="wdp-btn"
                type="button"
                disabled={!body.trim() || saving}
                onClick={addNote}
              >
                {label("platform.org.addNote")}
              </button>
              {saveError ? (
                <span className="wdp-error">{label("platform.error")}</span>
              ) : null}
            </div>
          </div>
        ) : null}
        {org.notes.length === 0 ? (
          <div className="wdp-empty">{label("platform.org.noNotes")}</div>
        ) : (
          org.notes.map((note) => (
            <article key={note.id} className="wdp-note">
              <p>{note.body}</p>
              <span>
                {note.pinned ? (
                  <>
                    <span className="wdp-badge wdp-badge-dark">
                      {label("platform.org.pinned")}
                    </span>{" "}
                  </>
                ) : null}
                {note.author.name || note.author.email} · {date(note.createdAt)}
              </span>
            </article>
          ))
        )}
      </section>
    </main>
  );
}

"use client";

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
        <div className="wdp-skel" aria-label={label("platform.loading")}>
          <i />
          <i />
          <i />
        </div>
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

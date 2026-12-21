"use client";
import { PlatformShimmer } from "@/components/platform/platform-shimmer";

import { useEffect, useState } from "react";
import { useLocale } from "@/components/locale-provider";
import { usePlatformMe } from "@/components/platform/platform-shell";
import {
  grantPlatformStaff,
  listPlatformStaff,
  updatePlatformStaff,
  type PlatformStaffRow,
} from "@/lib/api/platform";
import {
  PLATFORM_ROLE_NAMES,
  isPlatformOwner,
  type PlatformRoleName,
} from "@/lib/platform-logic";
import type { MessageKey } from "@/i18n";

export default function PlatformStaffPage() {
  const { label, locale } = useLocale();
  const me = usePlatformMe();
  const owner = isPlatformOwner(me.role);
  const [items, setItems] = useState<PlatformStaffRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<PlatformRoleName>("SUPPORT");
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [edits, setEdits] = useState<
    Record<string, { role: PlatformRoleName; status: string; reason: string }>
  >({});

  async function reload() {
    const value = await listPlatformStaff();
    setItems(value.items);
  }

  useEffect(() => {
    let cancelled = false;
    listPlatformStaff()
      .then((value) => {
        if (!cancelled) setItems(value.items);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const date = (value: string | null) =>
    value
      ? new Intl.DateTimeFormat(locale === "ar" ? "ar" : "en", {
          dateStyle: "medium",
        }).format(new Date(value))
      : "—";

  async function grant() {
    if (!email.trim() || !reason.trim() || saving) return;
    setSaving(true);
    setSaveError(null);
    try {
      await grantPlatformStaff({ email: email.trim(), role, reason: reason.trim() });
      setEmail("");
      setReason("");
      await reload();
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : label("platform.error"));
    } finally {
      setSaving(false);
    }
  }

  async function saveEdit(row: PlatformStaffRow) {
    const edit = edits[row.id];
    if (!edit || !edit.reason.trim() || saving) return;
    setSaving(true);
    setSaveError(null);
    try {
      await updatePlatformStaff(row.id, {
        role: edit.role,
        status: edit.status,
        reason: edit.reason.trim(),
      });
      await reload();
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : label("platform.error"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <main>
      <h1 className="wdp-title">{label("platform.nav.staff")}</h1>
      <p className="wdp-sub">{label("platform.staff.hint")}</p>

      {owner ? (
        <div className="wdp-form">
          <strong>{label("platform.staff.grant")}</strong>
          <div className="wdp-form-row">
            <label className="wdp-label">
              {label("platform.staff.email")}
              <input
                className="wdp-input"
                type="email"
                dir="ltr"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </label>
            <label className="wdp-label">
              {label("platform.staff.role")}
              <select
                className="wdp-select"
                value={role}
                onChange={(event) =>
                  setRole(event.target.value as PlatformRoleName)
                }
              >
                {PLATFORM_ROLE_NAMES.map((name) => (
                  <option key={name} value={name}>
                    {label(`platform.role.${name}` as MessageKey)}
                  </option>
                ))}
              </select>
            </label>
            <label className="wdp-label">
              {label("platform.staff.reason")}
              <input
                className="wdp-input"
                value={reason}
                placeholder={label("platform.staff.reasonPlaceholder")}
                onChange={(event) => setReason(event.target.value)}
              />
            </label>
          </div>
          <div>
            <button
              className="wdp-btn"
              type="button"
              disabled={!email.trim() || !reason.trim() || saving}
              onClick={grant}
            >
              {label("platform.staff.grant")}
            </button>
          </div>
        </div>
      ) : (
        <p className="wdp-sub">{label("platform.staff.ownerOnly")}</p>
      )}
      {saveError ? <p className="wdp-error">{saveError}</p> : null}

      {failed ? (
        <div className="wdp-state">{label("platform.error")}</div>
      ) : items === null ? (
        <PlatformShimmer variant="rows" rows={5} />
      ) : (
        <section className="wdp-section">
          {items.map((row) => {
            const edit = edits[row.id] ?? {
              role: row.role,
              status: row.status,
              reason: "",
            };
            const changed = edit.role !== row.role || edit.status !== row.status;
            return (
              <div key={row.id} className="wdp-note">
                <div className="wdp-row" style={{ borderBottom: "none", padding: 0 }}>
                  <div className="wdp-row-main">
                    <b>{row.user.name || row.user.email}</b>
                    <span>{row.user.email}</span>
                  </div>
                  <div className="wdp-row-side">
                    <span className="wdp-badge wdp-badge-dark">
                      {label(`platform.role.${row.role}` as MessageKey)}
                    </span>{" "}
                    <span className="wdp-badge">
                      {label(`platform.status.${row.status}` as MessageKey)}
                    </span>
                    <span>
                      {label("platform.staff.grantedAt")}: {date(row.grantedAt)} ·{" "}
                      {label("platform.staff.lastActive")}: {date(row.lastActiveAt)}
                    </span>
                  </div>
                </div>
                {owner ? (
                  <div className="wdp-form-row" style={{ marginTop: 12 }}>
                    <label className="wdp-label">
                      {label("platform.staff.role")}
                      <select
                        className="wdp-select"
                        value={edit.role}
                        onChange={(event) =>
                          setEdits((current) => ({
                            ...current,
                            [row.id]: {
                              ...edit,
                              role: event.target.value as PlatformRoleName,
                            },
                          }))
                        }
                      >
                        {PLATFORM_ROLE_NAMES.map((name) => (
                          <option key={name} value={name}>
                            {label(`platform.role.${name}` as MessageKey)}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="wdp-label">
                      {label("platform.staff.status")}
                      <select
                        className="wdp-select"
                        value={edit.status}
                        onChange={(event) =>
                          setEdits((current) => ({
                            ...current,
                            [row.id]: { ...edit, status: event.target.value },
                          }))
                        }
                      >
                        <option value="ACTIVE">
                          {label("platform.status.ACTIVE")}
                        </option>
                        <option value="DISABLED">
                          {label("platform.status.DISABLED")}
                        </option>
                      </select>
                    </label>
                    <label className="wdp-label">
                      {label("platform.staff.reason")}
                      <input
                        className="wdp-input"
                        value={edit.reason}
                        placeholder={label("platform.staff.reasonPlaceholder")}
                        onChange={(event) =>
                          setEdits((current) => ({
                            ...current,
                            [row.id]: { ...edit, reason: event.target.value },
                          }))
                        }
                      />
                    </label>
                    <div style={{ alignSelf: "end" }}>
                      <button
                        className="wdp-btn wdp-btn-ghost"
                        type="button"
                        disabled={!changed || !edit.reason.trim() || saving}
                        onClick={() => saveEdit(row)}
                      >
                        {label("platform.staff.save")}
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>
            );
          })}
        </section>
      )}
    </main>
  );
}

import assert from "node:assert/strict";
import test from "node:test";
import {
  canOperateBilling,
  canOperatePlatform,
  canRequestImpersonation,
  chartPercents,
  normalizeBillingSummary,
  normalizeFeatureFlags,
  normalizeGateway,
  normalizeHealth,
  normalizeImpersonation,
  normalizeSecurity,
  normalizeUsage,
} from "./platform-operations-logic.ts";

test("usage normalizer accepts documented shape and variants, invents nothing", () => {
  const u = normalizeUsage({
    totals: { organizationsTotal: 3, usersTotal: "9", storageUsedBytes: "1024" },
    organizations: [{ id: "o1", name: "Acme", membersCount: 4, storage: { usedBytes: "512", limitBytes: "1024" } }],
    series: [{ date: "2026-12-20", storageUsedBytes: 100 }, { date: "bad" }],
    alerts: [{ id: "a1", severity: "HIGH", message: "spike", organization: { name: "Acme" } }],
  });
  assert.equal(u.organizations, 3);
  assert.equal(u.users, 9);
  assert.equal(u.files, null);
  assert.equal(u.perOrganization[0].users, 4);
  assert.equal(u.perOrganization[0].storageUsedBytes, "512");
  assert.equal(u.series.length, 1);
  assert.equal(u.alerts[0].orgName, "Acme");
  assert.equal(u.alerts[0].acknowledged, false);
  assert.deepEqual(normalizeUsage(null).perOrganization, []);
  assert.equal(normalizeUsage(undefined).organizations, null);
});

test("impersonation: explicit active wins, else ACTIVE request, else none", () => {
  assert.equal(normalizeImpersonation({ requests: [] }).active, null);
  const derived = normalizeImpersonation({ items: [{ id: "r1", status: "ACTIVE", orgId: "o1" }] });
  assert.equal(derived.active?.id, "r1");
  const explicit = normalizeImpersonation({
    active: { id: "s1", status: "ACTIVE", targetEmail: "a@b.c" },
    requests: [{ id: "r2", status: "PENDING" }],
  });
  assert.equal(explicit.active?.targetEmail, "a@b.c");
});

test("security, flags, health tolerate bare arrays and object checks", () => {
  const s = normalizeSecurity({ mfa: { enrolled: true }, ipAllowlist: [{ cidr: "10.0.0.0/8" }] });
  assert.equal(s.mfaEnrolled, true);
  assert.equal(s.ipAllowlist[0].cidr, "10.0.0.0/8");
  assert.equal(normalizeSecurity(null).mfaEnrolled, false);
  assert.equal(normalizeFeatureFlags([{ key: "x", enabled: true }])[0].key, "x");
  const h = normalizeHealth({ status: "OK", checks: { db: "OK", queue: { status: "DEGRADED", latencyMs: 12 } } });
  assert.equal(h.checks.length, 2);
  assert.equal(h.maintenance.enabled, false);
  assert.equal(h.backup.lastBackupAt, null);
});

test("gateway is disabled-until-configured by default", () => {
  assert.equal(normalizeGateway({}).configured, false);
  assert.equal(normalizeGateway(null).configured, false);
  assert.equal(normalizeGateway({ configured: false, provider: "stripe" }).configured, false);
  assert.equal(normalizeGateway({ provider: "stripe" }).configured, true);
  assert.equal(normalizeGateway({ configured: true, refunds: [{ id: "r", amountCents: 500 }] }).refunds[0].amountCents, 500);
});

test("billing summary + chart scaling + role hints", () => {
  const b = normalizeBillingSummary({ dunning: { items: [{ id: "d1", attempts: 2 }] }, totals: { overdueCount: 1 } });
  assert.equal(b.dunning[0].attempts, 2);
  assert.equal(b.overdueCount, 1);
  assert.deepEqual(chartPercents([{ label: "a", value: 50 }, { label: "b", value: 100 }]), [50, 100]);
  assert.deepEqual(chartPercents([{ label: "a", value: 0 }]), [2]);
  assert.equal(canOperatePlatform("READ_ONLY"), false);
  assert.equal(canOperateBilling("BILLING"), true);
  assert.equal(canOperateBilling("SUPPORT"), false);
  assert.equal(canRequestImpersonation("SUPPORT"), true);
  assert.equal(canRequestImpersonation("READ_ONLY"), false);
});

import assert from "node:assert/strict";
import test from "node:test";
import {
  canWritePlatformNotes,
  formatBytes,
  isPlatformOwner,
  storagePercent,
} from "./platform-logic.ts";

test("notes write excludes read-only and non-staff", () => {
  assert.equal(canWritePlatformNotes("SUPPORT"), true);
  assert.equal(canWritePlatformNotes("PLATFORM_OWNER"), true);
  assert.equal(canWritePlatformNotes("READ_ONLY"), false);
  assert.equal(canWritePlatformNotes("SUPER_ADMIN"), false);
  assert.equal(canWritePlatformNotes(undefined), false);
});

test("only the platform owner manages staff in the UI", () => {
  assert.equal(isPlatformOwner("PLATFORM_OWNER"), true);
  assert.equal(isPlatformOwner("PLATFORM_ADMIN"), false);
});

test("formatBytes renders human sizes from string byte counts", () => {
  assert.equal(formatBytes("0"), "0 B");
  assert.equal(formatBytes("10737418240"), "10.0 GB");
  assert.equal(formatBytes(null), "—");
});

test("storagePercent clamps and handles missing limits", () => {
  assert.equal(storagePercent("50", "100"), 50);
  assert.equal(storagePercent("200", "100"), 100);
  assert.equal(storagePercent("50", "0"), null);
  assert.equal(storagePercent(null, "100"), null);
});

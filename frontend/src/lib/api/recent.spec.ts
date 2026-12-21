import test from "node:test";
import assert from "node:assert/strict";
import { recentLocationLabel } from "./recent.ts";

test("recent location never shows a raw UUID", () => {
  const root = "My Folders";
  assert.equal(recentLocationLabel(null, root), root);
  assert.equal(recentLocationLabel("", root), root);
  assert.equal(
    recentLocationLabel("550e8400-e29b-41d4-a716-446655440000", root),
    root,
  );
  assert.equal(
    recentLocationLabel("550e8400-e29b-41d4-a716-446655440000/Reports", root),
    "Reports",
  );
  assert.equal(recentLocationLabel("Reports/2026", root), "Reports / 2026");
  assert.equal(recentLocationLabel("Reports", root), "Reports");
});

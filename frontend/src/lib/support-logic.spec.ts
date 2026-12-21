import assert from "node:assert/strict";
import test from "node:test";
import { isOpenTicket, visibleMessages } from "./support-logic.ts";
test("support logic", () => {
  assert.equal(isOpenTicket("NEW"), true);
  assert.equal(isOpenTicket("CLOSED"), false);
  const msgs = [{ internal: false }, { internal: true }];
  assert.equal(visibleMessages(msgs, false).length, 1);
  assert.equal(visibleMessages(msgs, true).length, 2);
});

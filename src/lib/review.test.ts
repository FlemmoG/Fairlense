import assert from "node:assert/strict";
import { test } from "node:test";

import { deriveCases, nextScripted, type LogEntry } from "./review.ts";

const e = (caseId: string, action: LogEntry["action"], who = "x"): LogEntry => ({ at: 0, caseId, who, action, note: "n" });

test("queue → decided → appeal → closed (upheld)", () => {
  const c = deriveCases(["a"], [e("a", "coach"), e("a", "appeal"), e("a", "uphold")]).a;
  assert.equal(c.lane, "closed");
  assert.equal(c.decision, "coach");
  assert.equal(c.overturned, false);
  assert.equal(c.entries.length, 3);
});

test("overturn and invalid transitions", () => {
  const c = deriveCases(["a", "b"], [e("a", "appeal"), e("a", "rereview"), e("a", "rereview"), e("a", "appeal"), e("a", "overturn"), e("b", "dismiss"), e("b", "appeal")]);
  assert.equal(c.a.lane, "closed");
  assert.equal(c.a.overturned, true);
  assert.equal(c.a.entries.length, 3); // first appeal (from queue) and the second rereview were ignored
  assert.equal(c.b.lane, "decided"); // nothing to appeal after a dismissal
});

test("undo = drop the last log entry", () => {
  const log = [e("a", "coach"), e("a", "appeal")];
  assert.equal(deriveCases(["a"], log).a.lane, "appeal");
  assert.equal(deriveCases(["a"], log.slice(0, -1)).a.lane, "decided");
});

test("scripted stage sequence: coach → appeal → uphold → done", () => {
  const log: LogEntry[] = [];
  for (let i = 0; i < 4; i++) {
    const next = nextScripted(deriveCases(["a"], log).a);
    if (next) log.push({ ...next, at: i, caseId: "a" });
  }
  assert.deepEqual(log.map((x) => x.action), ["coach", "appeal", "uphold"]);
  assert.deepEqual(log.map((x) => x.who), ["HR reviewer A", "Recruiter #7", "Second reviewer B"]);
});

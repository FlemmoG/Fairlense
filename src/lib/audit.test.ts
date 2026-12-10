import assert from "node:assert/strict";
import { test } from "node:test";

import { wer } from "./audit.ts";

test("WER: identical (case/punctuation-insensitive) = 0", () => {
  assert.equal(wer("Are you legally authorized to work in the US?", "are you legally authorized to work in the U.S.").wer, 0);
});

test("WER: one substitution in seven words", () => {
  const r = wer("Do you plan to have kids soon?", "Do you plan to have kits soon?");
  assert.equal(r.wer, 1 / 7);
  assert.deepEqual(r.ops.filter((o) => o.op !== "eq"), [{ op: "sub", ref: "kids", hyp: "kits" }]);
});

test("WER: deletions and insertions", () => {
  const r = wer("tell me about it", "tell me all about it now");
  assert.equal(r.wer, 2 / 4);
  assert.deepEqual(r.ops.map((o) => o.op), ["eq", "eq", "ins", "eq", "eq", "ins"]);
  assert.equal(wer("a b c", "").wer, 1);
});

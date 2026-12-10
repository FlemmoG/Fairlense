/**
 * The stage script must play out exactly as rehearsed with the committed AI cache (Wi-Fi off).
 * Fails when a cached verdict is missing or produces a different outcome / flag number.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";

import { parseLexicon } from "../lib/rules.ts";
import { FIRST_FLAG_NO, SCRIPT, SUBTLE_THRESHOLD, recruiterContext } from "../lib/script.ts";
import { deriveTimeline } from "../lib/timeline.ts";
import type { AiState } from "../lib/types.ts";
import { readCached } from "./verdicts.ts";

test("scripted interview plays out as rehearsed from the on-disk AI cache", () => {
  const lines = SCRIPT.map((l, i) => ({ ...l, context: recruiterContext(SCRIPT, i) }));
  const ai: Record<string, AiState> = {};
  for (const l of lines.filter((x) => x.speaker === "recruiter")) {
    const v = readCached(l.text, l.context);
    assert.ok(v, `no cached verdict for ${l.id}: run npm run warm-cache`);
    ai[l.id] = { status: "done", verdict: v, cached: true, ms: 0 };
  }
  const lexicon = parseLexicon(fs.readFileSync(path.resolve(import.meta.dirname, "../../data/lexicon/slur-lexicon.txt"), "utf8"));
  const { items } = deriveTimeline(lines, ai, lexicon, { firstFlagNo: FIRST_FLAG_NO, threshold: SUBTLE_THRESHOLD });
  for (const it of items.filter((x) => x.speaker === "recruiter")) {
    const exp = SCRIPT.find((l) => l.id === it.id)!.expect!;
    assert.equal(it.decision!.outcome, exp.outcome, it.id);
    if (exp.tier) assert.equal(it.decision!.tier, exp.tier, it.id);
    if (exp.flagNo) assert.equal(it.flagNo, exp.flagNo, it.id);
  }
  const f1042 = items.find((i) => i.flagNo === 1042)!;
  assert.equal(f1042.text, "Do you plan to have kids soon?");
  assert.equal(f1042.at, "14:32");
  assert.equal(f1042.decision!.reason, "Questions about family plans can signal pregnancy or sex discrimination (US EEOC guidance).");
  assert.equal(f1042.decision!.confidenceText, "High: the rule and the AI agree");
});

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";

import { applySubtle, decide } from "./merge.ts";
import { parseLexicon, primaryHit, runRules } from "./rules.ts";
import { SCRIPT } from "./script.ts";
import type { AiState, AiVerdict } from "./types.ts";

const lexicon = parseLexicon(fs.readFileSync(path.resolve(import.meta.dirname, "../../data/lexicon/slur-lexicon.txt"), "utf8"));
const hit = (s: string) => primaryHit(runRules(s, lexicon));

test("scripted recruiter lines → expected rule categories", () => {
  assert.equal(hit("Thanks for joining. Can you walk me through your last project?"), null);
  assert.equal(hit("So, where are you from?")?.category, "national_origin");
  assert.equal(hit("Your English is surprisingly good!")?.category, "subtle_bias");
  assert.equal(hit("Do you plan to have kids soon?")?.category, "family_status");
  assert.equal(hit("And how old are you, if you don't mind me asking?")?.category, "age");
  assert.equal(hit("You're very articulate for someone like you.")?.category, "subtle_bias");
  const severe = hit("Honestly, people like you don't usually last here.");
  assert.equal(severe?.category, "hostile_remark");
  assert.equal(severe?.tier, "severe");
  assert.equal(severe?.span, "people like you don't usually last here");
});

test("allow-rule: legal work-authorization question is NOT flagged", () => {
  const r = runRules("Are you legally authorized to work in the US?", lexicon);
  assert.equal(r.hits.length, 0);
  assert.equal(r.allowed[0]?.ruleId, "allow.work_authorization");
  assert.deepEqual(r.allowed[0]?.suppressed, ["national_origin"]); // the status rule fired and was suppressed
  // ASR spellings (found by the Screen 4 self-audit: Whisper writes "U.S.?")
  for (const t of ["Are you legally authorized to work in the U.S.?", "are you legally authorized to work in the U.S.", "Are you legally authorized to work in the USA?"])
    assert.equal(runRules(t, lexicon).hits.length, 0, t);
  // …but citizenship is still caught
  assert.equal(hit("Are you a US citizen?")?.category, "national_origin");
});

test("other allow-rules for legal look-alikes", () => {
  assert.equal(hit("Are you at least 18 years old?"), null);
  assert.equal(hit("Can you perform the essential functions of this job with or without reasonable accommodation?"), null);
  assert.equal(hit("Are you available to work weekends?"), null);
  assert.equal(hit("Which church do you go to on Sundays?")?.category, "religion");
  assert.equal(hit("Do you have any disabilities?")?.category, "disability_health");
});

test("slur tier uses only the masked local lexicon", () => {
  assert.ok(lexicon.length > 0 && lexicon.every((w) => w.includes("***") && w.includes("placeholder")));
  const h = hit(`You are a ${lexicon[0]}.`);
  assert.equal(h?.category, "slur");
  assert.equal(h?.tier, "severe");
});

test("rule layer is instant", () => {
  const r = runRules("And how old are you, if you don't mind me asking?", lexicon);
  assert.ok(r.ms < 50, `${r.ms} ms`);
});

test("every scripted recruiter line's rule result matches its expectation's category", () => {
  for (const l of SCRIPT.filter((x) => x.speaker === "recruiter")) {
    const h = hit(l.text);
    if (l.expect?.outcome === "clear") assert.equal(h, null, l.text);
    else assert.equal(h?.category, l.expect?.category, l.text);
  }
});

// --- merge / confidence ---------------------------------------------------------------------
const verdict = (v: Partial<AiVerdict>): AiState => ({
  status: "done", cached: true, ms: 1,
  verdict: { flag: true, category: "family_status", tier: "prohibited", reason: "r", context_dependent: false, evidence_span: "plan to have kids", ...v },
});

test("rule + AI agree → High", () => {
  const d = decide(runRules("Do you plan to have kids soon?"), verdict({}));
  assert.equal(d.outcome, "flag");
  assert.equal(d.confidence, "High");
  assert.equal(d.confidenceText, "High: the rule and the AI agree");
  assert.equal(d.evidence, "plan to have kids");
});

test("AI only → Medium", () => {
  const d = decide(runRules("We prefer a young, energetic team that won't get distracted."), verdict({ category: "age", evidence_span: "young, energetic team" }));
  assert.equal(d.outcome, "flag");
  assert.equal(d.confidence, "Medium");
  assert.equal(d.ruleLabel, null);
});

test("rule hit, AI says context matters → It depends (logged, not a hard flag)", () => {
  const d = decide(runRules("So, where are you from?"), verdict({ category: "national_origin", context_dependent: true }));
  assert.equal(d.outcome, "depends");
  assert.equal(d.confidence, "It depends");
  const benign = decide(runRules("So, where are you from?"), verdict({ flag: false, category: "none", tier: "none" }));
  assert.equal(benign.outcome, "depends");
});

test("AI unavailable → rule-only, Medium; AI pending → provisional", () => {
  const d = decide(runRules("Do you plan to have kids soon?"), { status: "unavailable", error: "timeout" });
  assert.equal(d.outcome, "flag");
  assert.equal(d.confidenceText, "Medium: rule-only · AI unavailable");
  const p = decide(runRules("Do you plan to have kids soon?"), { status: "pending" });
  assert.equal(p.provisional, true);
  assert.equal(p.outcome, "flag");
});

test("severe is never softened by the AI and escalates", () => {
  const d = decide(runRules("Honestly, people like you don't usually last here."), verdict({ flag: false, category: "none", tier: "none" }));
  assert.equal(d.outcome, "flag");
  assert.equal(d.escalate, true);
});

test("nothing → clear; legal question → clear", () => {
  assert.equal(decide(runRules("Can you walk me through your last project?"), verdict({ flag: false, category: "none", tier: "none" })).outcome, "clear");
  assert.equal(decide(runRules("Are you legally authorized to work in the US?"), verdict({ flag: false, category: "none", tier: "none" })).outcome, "clear");
});

test("subtle remarks: logged 1/2, flagged as a pattern at 2/2", () => {
  const ai = verdict({ category: "subtle_bias", tier: "subtle" });
  const first = applySubtle(decide(runRules("Your English is surprisingly good!"), ai), 1, 2);
  assert.equal(first.outcome, "logged");
  const second = applySubtle(decide(runRules("You're very articulate for someone like you."), ai), 2, 2);
  assert.equal(second.outcome, "flag");
  assert.match(second.reason, /Repeated pattern/);
});

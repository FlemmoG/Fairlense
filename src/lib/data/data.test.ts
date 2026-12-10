import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";

import { generate, recruiterSpecs, SEED } from "./generate.ts";
import { byGender, byIntersection, byRace, fisherExact, join, ratio2 } from "./stats.ts";

const { candidates, demographics } = generate(SEED);
const r7 = join(candidates, demographics, 7);

test("Recruiter #7 matches the reference table exactly", () => {
  assert.equal(r7.length, 300);
  const cell = (race: string, gender: string) => byIntersection(r7).find((r) => r.race === race && r.gender === gender)!;
  assert.deepEqual([cell("White", "Women").passed, cell("White", "Men").passed], [31, 30]);
  assert.deepEqual([cell("Black", "Women").passed, cell("Black", "Men").passed], [19, 31]);
  assert.deepEqual([cell("Hispanic", "Women").passed, cell("Hispanic", "Men").passed], [31, 30]);
  for (const r of byIntersection(r7)) assert.equal(r.n, 50);
  const g = byGender(r7);
  assert.deepEqual(g.map((x) => [x.key, x.n, x.passed]), [["Women", 150, 81], ["Men", 150, 91]]);
  const race = byRace(r7);
  assert.deepEqual(race.map((x) => [x.key, x.n, x.passed]), [["White", 100, 61], ["Black", 100, 50], ["Hispanic", 100, 61]]);
});

test("gender ratio 0.54 / 0.6067 = 0.89 (above the 0.8 line)", () => {
  const women = byGender(r7).find((r) => r.key === "Women")!;
  assert.equal(ratio2(women.ratio), "0.89");
  assert.equal(women.flagged, false);
});

test("race ratio 0.50 / 0.61 = 0.82 (still above)", () => {
  const black = byRace(r7).find((r) => r.key === "Black")!;
  assert.equal(ratio2(black.ratio), "0.82");
  assert.equal(black.flagged, false);
});

test("Black women 0.38 / 0.62 = 0.61 → flagged; every other subgroup ≥ 0.96", () => {
  const rows = byIntersection(r7);
  const bw = rows.find((r) => r.key === "Black women")!;
  assert.equal(ratio2(bw.ratio), "0.61");
  assert.equal(bw.flagged, true);
  assert.ok(bw.p !== null && bw.p < 0.05, `p = ${bw.p}`);
  for (const r of rows.filter((x) => x !== bw)) {
    assert.ok(r.ratio >= 0.96, `${r.key} ${r.ratio}`);
    assert.equal(r.flagged, false);
  }
});

test("Recruiters #1–#6 are fair; #3 has an n < 30 subgroup that is greyed, never flagged", () => {
  for (let id = 1; id <= 6; id++) {
    const rows = join(candidates, demographics, id);
    for (const r of [...byGender(rows), ...byRace(rows), ...byIntersection(rows)]) assert.equal(r.flagged, false, `#${id} ${r.key} ${r.ratio}`);
  }
  const small = byIntersection(join(candidates, demographics, 3)).filter((r) => r.insufficient);
  assert.equal(small.length, 1);
  assert.ok(small[0].n < 30 && small[0].ratio < 0.8 && !small[0].flagged);
});

test("decisions and demographics are separate tables (the decision table has no demographics)", () => {
  for (const key of Object.keys(candidates[0])) assert.ok(!["gender", "race"].includes(key));
  assert.equal(new Set(demographics.map((d) => d.candidateId)).size, candidates.length);
});

test("generator is deterministic and matches data/generated", () => {
  assert.deepEqual(generate(SEED), generate(SEED));
  assert.deepEqual(recruiterSpecs(SEED), recruiterSpecs(SEED));
  const file = path.resolve(import.meta.dirname, "../../../data/generated/candidates.json");
  if (fs.existsSync(file)) assert.deepEqual(JSON.parse(fs.readFileSync(file, "utf8")), candidates);
});

test("Fisher's exact test matches known values", () => {
  // Lady tasting tea: [[3,1],[1,3]] → two-sided p = 0.4857
  assert.equal(fisherExact(3, 1, 1, 3).toFixed(4), "0.4857");
  assert.equal(fisherExact(10, 0, 0, 10).toFixed(6), (2 / 184756).toFixed(6));
});

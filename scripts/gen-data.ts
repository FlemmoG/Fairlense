/** npm run gen:data — writes the deterministic synthetic data set (then the data tests run). */
import fs from "node:fs";
import path from "node:path";

import { generate, SEED } from "../src/lib/data/generate.ts";
import { byGender, byIntersection, byRace, join, pct, ratio2 } from "../src/lib/data/stats.ts";

const out = path.resolve(import.meta.dirname, "..", "data", "generated");
fs.mkdirSync(out, { recursive: true });
const { candidates, demographics } = generate(SEED);
fs.writeFileSync(path.join(out, "candidates.json"), JSON.stringify(candidates));
fs.writeFileSync(path.join(out, "demographics.json"), JSON.stringify(demographics));

console.log(`seed ${SEED}: ${candidates.length} candidates, ${demographics.length} self-ID rows (separate table) → data/generated/`);
for (let id = 1; id <= 7; id++) {
  const rows = join(candidates, demographics, id);
  const fmt = (g: ReturnType<typeof byGender>) =>
    g.map((r) => `${r.key} ${r.passed}/${r.n} ${pct(r.rate)} ×${ratio2(r.ratio)}${r.insufficient ? " (n<30)" : ""}${r.flagged ? " FLAG" : ""}`).join(" · ");
  console.log(`\nRecruiter #${id} (n=${rows.length})\n  gender: ${fmt(byGender(rows))}\n  race:   ${fmt(byRace(rows))}\n  inter:  ${fmt(byIntersection(rows))}`);
}

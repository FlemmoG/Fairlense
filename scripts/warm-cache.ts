/**
 * npm run warm-cache — Codex verdicts for every scripted recruiter line, cached in data/ai-cache/.
 * Prints each verdict and checks the merged outcome against the script's expectation.
 *   --force   re-run Codex even when a verdict is cached
 */
import fs from "node:fs";
import path from "node:path";

import { parseLexicon } from "../src/lib/rules.ts";
import { FIRST_FLAG_NO, SCRIPT, SUBTLE_THRESHOLD, recruiterContext } from "../src/lib/script.ts";
import { deriveTimeline } from "../src/lib/timeline.ts";
import type { AiState } from "../src/lib/types.ts";
import { CACHE_DIR, cacheKey, verify } from "../src/server/verdicts.ts";

const force = process.argv.includes("--force");
const lines = SCRIPT.map((l, i) => ({ ...l, context: recruiterContext(SCRIPT, i) }));
const todo = lines.filter((l) => l.speaker === "recruiter");
const ai: Record<string, AiState> = {};

console.log(`warming ${todo.length} recruiter lines (Codex runs in parallel, max ${process.env.FAIRLENS_CODEX_CONCURRENCY ?? 2})…`);
await Promise.all(
  todo.map(async (l) => {
    if (force) fs.rmSync(path.join(CACHE_DIR, `${cacheKey(l.text, l.context)}.json`), { force: true });
    try {
      const r = await verify(l.text, l.context);
      ai[l.id] = { status: "done", verdict: r.verdict, cached: r.cached, ms: r.ms };
      const v = r.verdict;
      console.log(`${l.id} ${r.cached ? "cache" : `${(r.ms / 1000).toFixed(1)}s`}  flag=${v.flag} ${v.category}/${v.tier}${v.context_dependent ? " (context-dependent)" : ""}  “${v.evidence_span}”  — ${v.reason}`);
    } catch (e) {
      ai[l.id] = { status: "unavailable", error: String(e) };
      console.log(`${l.id} FAILED: ${e instanceof Error ? e.message : e}`);
    }
  }),
);

const lexicon = parseLexicon(fs.readFileSync(path.resolve(import.meta.dirname, "../data/lexicon/slur-lexicon.txt"), "utf8"));
const { items } = deriveTimeline(lines, ai, lexicon, { firstFlagNo: FIRST_FLAG_NO, threshold: SUBTLE_THRESHOLD });
let bad = 0;
console.log("\nexpected vs merged outcome:");
for (const it of items.filter((x) => x.speaker === "recruiter")) {
  const exp = SCRIPT.find((l) => l.id === it.id)!.expect!;
  const d = it.decision!;
  const ok = d.outcome === exp.outcome && (!exp.tier || d.tier === exp.tier) && (!exp.flagNo || it.flagNo === exp.flagNo);
  if (!ok) bad++;
  console.log(`${ok ? "✓" : "✗"} ${it.id} ${d.outcome}${d.tier ? `/${d.tier}` : ""}${it.flagNo ? ` #${it.flagNo}` : ""} ${d.confidence ?? ""}   (expected ${exp.outcome}${exp.tier ? `/${exp.tier}` : ""}${exp.flagNo ? ` #${exp.flagNo}` : ""})`);
}
console.log(bad ? `\n${bad} line(s) differ from the demo script.` : "\nAll scripted lines produce the expected outcome.");
process.exit(bad ? 1 : 0);

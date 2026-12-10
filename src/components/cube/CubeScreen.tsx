"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useMemo, useRef } from "react";

import candidatesJson from "../../../data/generated/candidates.json";
import demographicsJson from "../../../data/generated/demographics.json";
import { columnsFor, particleTargets, PLANE_Y, STEPS, type Column } from "@/lib/cube";
import { byGender, byIntersection, byRace, join, MIN_N, pct, pFmt, ratio2, type CandidateRecord, type DemographicRecord, type GroupRow } from "@/lib/data/stats";

import { CUBE_STEPS, useDemo } from "../store";
import { CubeScene, type Anchor, type Anchors } from "./Scene";

const candidates = candidatesJson as CandidateRecord[];
const demographics = demographicsJson as DemographicRecord[];

function useAnalysis(recruiterId: number) {
  return useMemo(() => {
    const rows = join(candidates, demographics, recruiterId);
    return { rows, gender: byGender(rows), race: byRace(rows), inter: byIntersection(rows) };
  }, [recruiterId]);
}

function caption(step: number, a: ReturnType<typeof useAnalysis>, recruiterId: number) {
  const passed = a.rows.filter((r) => r.passed).length;
  const low = (g: GroupRow[]) => [...g].filter((x) => !x.insufficient).sort((x, y) => x.ratio - y.ratio)[0];
  const top = (g: GroupRow[]) => g.find((x) => x.top)!;
  if (step === 0) return { head: `${a.rows.length} candidates · Recruiter #${recruiterId}`, sub: `${passed} passed, ${a.rows.length - passed} rejected. Does everyone have the same chance?`, tone: "ink" };
  if (step === 1) {
    const l = low(a.gender), t = top(a.gender);
    return { head: l.flagged ? "By gender: below the line." : "By gender: looks fair.", sub: `${l.key} ${pct(l.rate)} vs ${t.key.toLowerCase()} ${pct(t.rate)} → impact ratio ${ratio2(l.ratio)}, ${l.flagged ? "below" : "above"} 0.8`, tone: l.flagged ? "severe" : "ok" };
  }
  if (step === 2) {
    const l = low(a.race), t = top(a.race);
    return { head: l.flagged ? "By race: below the line." : "By race: still looks fair.", sub: `${l.key} ${pct(l.rate)} vs ${t.key} ${pct(t.rate)} → ${ratio2(l.ratio)}, ${l.flagged ? "below" : "still above"} 0.8`, tone: l.flagged ? "severe" : "ok" };
  }
  const f = a.inter.find((x) => x.flagged);
  if (!f) {
    const small = a.inter.find((x) => x.insufficient);
    return { head: "Gender × race: no subgroup below the line.", sub: small ? `${small.key}: n = ${small.n} < ${MIN_N} → greyed out as insufficient data, never flagged.` : "Every subgroup is at or above 0.8.", tone: "ok" };
  }
  const t = top(a.inter);
  return { head: "Averages hide bias.", sub: `${f.key} ${pct(f.rate)} vs ${t.key.toLowerCase()} ${pct(t.rate)} → ${ratio2(f.ratio)}, below 0.8 → flagged for HR review`, tone: "severe" };
}

function DetailPanel({ a }: { a: ReturnType<typeof useAnalysis> }) {
  const rows = a.inter;
  return (
    <motion.div
      initial={{ opacity: 0, x: 60 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: 60 }}
      transition={{ type: "spring", stiffness: 200, damping: 26 }}
      className="absolute top-6 right-8 w-[44rem] rounded-2xl border border-line-2 bg-panel/92 p-6 shadow-2xl backdrop-blur-md"
    >
      <div className="flex items-baseline justify-between">
        <div className="font-display text-[1.3rem] font-semibold">Pass rates by subgroup</div>
        <div className="text-[0.8rem] text-muted">top group = 1.00 · flag below 0.80</div>
      </div>
      <table className="mt-4 w-full text-[0.98rem] tabular">
        <thead>
          <tr className="text-left text-[0.75rem] tracking-wider text-muted uppercase">
            <th className="pb-2 font-semibold">Subgroup</th>
            <th className="pb-2 text-right font-semibold">n</th>
            <th className="pb-2 text-right font-semibold">passed</th>
            <th className="pb-2 text-right font-semibold">rate</th>
            <th className="pb-2 text-right font-semibold">ratio</th>
            <th className="pb-2 text-right font-semibold">p vs top</th>
            <th className="pb-2 pl-4 font-semibold">status</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key} className={`border-t border-line ${r.insufficient ? "text-muted/60" : r.flagged ? "text-severe" : "text-ink-2"}`}>
              <td className={`py-2 ${r.flagged ? "font-semibold" : ""}`}>{r.key}</td>
              <td className="py-2 text-right">{r.n}</td>
              <td className="py-2 text-right">{r.passed}</td>
              <td className="py-2 text-right">{pct(r.rate)}</td>
              <td className={`py-2 text-right font-mono ${r.flagged ? "font-bold" : ""}`}>{ratio2(r.ratio)}</td>
              <td className="py-2 text-right font-mono">{r.top ? "top" : pFmt(r.p)}</td>
              <td className="py-2 pl-4 text-[0.85rem]">
                {r.insufficient ? "insufficient data (n < 30)" : r.flagged ? <span className="rounded bg-severe px-1.5 py-0.5 font-bold text-white">FLAGGED</span> : r.top ? "reference" : "ok"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-4 grid grid-cols-3 gap-3 text-[0.85rem]">
        {[
          { k: "By gender", v: Math.min(...a.gender.filter((x) => !x.insufficient).map((x) => x.ratio)) },
          { k: "By race", v: Math.min(...a.race.filter((x) => !x.insufficient).map((x) => x.ratio)) },
          { k: "Intersection", v: Math.min(...a.inter.filter((x) => !x.insufficient).map((x) => x.ratio)) },
        ].map((x) => (
          <div key={x.k} className={`rounded-xl border px-3 py-2 ${x.v < 0.8 ? "border-severe/50 bg-severe/10" : "border-line bg-panel-2"}`}>
            <div className="text-muted">{x.k} · lowest ratio</div>
            <div className={`font-mono text-[1.3rem] font-semibold ${x.v < 0.8 ? "text-severe" : "text-ink"}`}>{ratio2(x.v)}</div>
          </div>
        ))}
      </div>
      <div className="mt-4 text-[0.8rem] leading-relaxed text-muted">
        Impact ratio = subgroup selection rate ÷ top group&apos;s rate (EEOC four-fifths rule of thumb). p = two-sided Fisher&apos;s exact test vs the top group.
        Subgroups with n &lt; {MIN_N} are shown but never flagged. A flag starts a human review; it is not a verdict.
      </div>
    </motion.div>
  );
}

/** DOM label pinned to a projected 3D anchor. */
function Label({ anchors, id, pos, on, children }: { anchors: Anchors; id: string; pos: [number, number, number]; on: boolean; children: React.ReactNode }) {
  let a = anchors.get(id);
  if (!a) {
    a = { pos, el: null, on } as Anchor;
    anchors.set(id, a);
  }
  a.on = on;
  if (!id.startsWith("col:")) a.pos = pos; // columns animate their own anchor
  const anchor = a;
  return (
    <div
      ref={(el) => {
        anchor.el = el;
      }}
      className="pointer-events-none absolute top-0 left-0 opacity-0 transition-opacity duration-300 select-none"
    >
      {children}
    </div>
  );
}

function ColumnLabel({ c, showFlag, recruiterId }: { c: Column; showFlag: boolean; recruiterId: number }) {
  const flagged = c.flagged && showFlag;
  return (
    <div className={`rounded-xl px-3 py-1.5 text-center whitespace-nowrap backdrop-blur-sm ${flagged ? "bg-severe/20 ring-1 ring-severe/70" : "bg-bg/65"}`}>
      <div className={`font-display text-[1.05rem] font-semibold ${flagged ? "text-white" : c.insufficient ? "text-muted" : "text-ink"}`}>{c.label}</div>
      <div className="font-mono text-[0.85rem] text-ink-2 tabular">{c.insufficient ? `n = ${c.n} · insufficient data` : `${pct(c.rate)} · ratio ${ratio2(c.ratio)}`}</div>
      {flagged && <div className="mt-1 rounded-md bg-severe px-2 py-0.5 text-[0.82rem] font-bold tracking-wide text-white">FLAGGED · Recruiter #{recruiterId}</div>}
    </div>
  );
}

export function CubeScreen() {
  const { s, dispatch } = useDemo();
  const step = s.cubeStep;
  const grouping = STEPS[step].grouping;
  const a = useAnalysis(s.recruiterId);
  const columns = useMemo(() => columnsFor(a.rows, grouping), [a.rows, grouping]);
  const targets = useMemo(() => particleTargets(a.rows, grouping, columns), [a.rows, grouping, columns]);
  const cap = caption(step, a, s.recruiterId);
  const anchors = useRef<Anchors>(new Map()).current;
  const passed = a.rows.filter((r) => r.passed).length;
  const funnel = grouping === "funnel";
  const wide = grouping === "intersection";
  const toneClass = cap.tone === "severe" ? "text-severe" : cap.tone === "ok" ? "text-ok" : "text-ink";

  return (
    <div className="relative h-full">
      <div className="absolute inset-0">
        <CubeScene anchors={anchors} step={step} grouping={grouping} columns={columns} targets={targets} streamKey={`${s.recruiterId}-${s.epoch}`} />
      </div>

      {/* labels projected from 3D */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <Label anchors={anchors} id="funnel" pos={[4.6, 8.4, 0]} on={funnel}>
          <div className="rounded-lg border border-lens/40 bg-bg/70 px-3 py-1.5 font-display text-[1.1rem] font-semibold whitespace-nowrap text-lens">Recruiter #{s.recruiterId} · hiring decisions</div>
        </Label>
        <Label anchors={anchors} id="pile-pass" pos={[-5, 0.6, 0]} on={funnel}>
          <div className="text-center">
            <div className="font-display text-[1.8rem] leading-none font-semibold text-lens tabular">{passed}</div>
            <div className="text-[0.85rem] text-ink-2">passed</div>
          </div>
        </Label>
        <Label anchors={anchors} id="pile-fail" pos={[5, 0.6, 0]} on={funnel}>
          <div className="text-center">
            <div className="font-display text-[1.8rem] leading-none font-semibold text-muted tabular">{a.rows.length - passed}</div>
            <div className="text-[0.85rem] text-muted">rejected</div>
          </div>
        </Label>
        <Label anchors={anchors} id="plane" pos={wide ? [-5.25, PLANE_Y, 3.3] : [-3.75, PLANE_Y, 1.7]} on={!funnel}>
          <div className="-translate-x-1/2 rounded-lg bg-bg/70 px-2.5 py-1 text-right whitespace-nowrap">
            <div className="font-mono text-[1.1rem] leading-tight font-semibold text-[#cfe9ff]">0.8</div>
            <div className="text-[0.75rem] text-ink-2">four-fifths line</div>
          </div>
        </Label>
        {columns.map((c) => (
          <Label key={c.key} anchors={anchors} id={`col:${c.key}`} pos={[c.x, 0.9, c.z]} on>
            <ColumnLabel c={c} showFlag={step >= 3} recruiterId={s.recruiterId} />
          </Label>
        ))}
      </div>

      {/* step indicator + recruiter selector */}
      <div className="pointer-events-none absolute top-5 left-8 flex flex-col gap-3">
        <div className="text-[0.75rem] font-semibold tracking-wider text-muted uppercase">Output moderation · pass-rate check</div>
        <div className="pointer-events-auto flex gap-1.5">
          {STEPS.map((st, i) => (
            <button
              key={st.title}
              onClick={() => dispatch({ type: "cubeStep", step: i })}
              className={`rounded-lg px-3 py-1 text-[0.8rem] transition ${i === step ? "bg-lens/20 text-lens" : i < step ? "bg-line text-ink-2" : "bg-panel text-muted"}`}
            >
              {i + 1} {st.title}
            </button>
          ))}
        </div>
        <div className="pointer-events-auto flex items-center gap-1.5">
          <span className="mr-1 text-[0.8rem] text-muted">Recruiter</span>
          {[1, 2, 3, 4, 5, 6, 7].map((id) => (
            <button
              key={id}
              data-recruiter={id}
              onClick={() => dispatch({ type: "recruiter", id })}
              className={`h-8 w-8 rounded-lg font-mono text-[0.85rem] transition ${id === s.recruiterId ? "bg-ink text-bg" : "bg-panel text-ink-2 hover:bg-line"}`}
            >
              {id}
            </button>
          ))}
        </div>
      </div>

      {/* caption */}
      <AnimatePresence mode="wait">
        <motion.div
          key={`${step}-${s.recruiterId}`}
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.35 }}
          className="pointer-events-none absolute bottom-10 left-10 max-w-[56rem]"
        >
          <div className={`font-display text-[3.2rem] leading-none font-bold tracking-tight ${toneClass}`}>{cap.head}</div>
          <div className="mt-3 text-[1.35rem] text-ink-2 tabular">{cap.sub}</div>
        </motion.div>
      </AnimatePresence>

      <AnimatePresence>{step >= 4 && <DetailPanel key="detail" a={a} />}</AnimatePresence>

      <AnimatePresence>
        {step >= 5 && (
          <motion.div
            key="privacy"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 20 }}
            className="absolute right-8 bottom-10 flex max-w-[44rem] items-start gap-3 rounded-2xl border border-depends/40 bg-panel/92 px-5 py-4 backdrop-blur-md"
          >
            <span className="text-[1.4rem]">🔒</span>
            <div className="text-[1.05rem] leading-snug text-ink">
              Demographics come from <b>voluntary self-ID</b>, stored separately, used only in aggregate —{" "}
              <span className="text-depends">the recruiter never sees them.</span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="pointer-events-none absolute right-8 bottom-3 text-[0.72rem] text-muted/70">
        step {step + 1}/{CUBE_STEPS} · → next · ← back · drag to orbit
      </div>
    </div>
  );
}

"use client";

import { AnimatePresence, LayoutGroup, motion } from "framer-motion";
import { useEffect, useMemo, useRef, useState } from "react";

import candidatesJson from "../../../data/generated/candidates.json";
import demographicsJson from "../../../data/generated/demographics.json";
import { byIntersection, join, pct, pFmt, ratio2, type CandidateRecord, type DemographicRecord } from "@/lib/data/stats";
import { ACTION_LABEL, deriveCases, nextScripted, type CaseStatus, type Lane, type ReviewAction } from "@/lib/review";
import { TIER_TITLE } from "@/lib/types";

import { Evidence, TIER_COLOR } from "../interview/FlagCard";
import { interviewLabel, useDemo } from "../store";

type Case = {
  id: string;
  title: string;
  ref: string;
  color: string;
  quote: string;
  evidence: string;
  why: string;
  where: string;
  rule: string;
  confidence: string;
  escalate: boolean;
};

const passRate = (() => {
  const rows = byIntersection(join(candidatesJson as CandidateRecord[], demographicsJson as DemographicRecord[], 7));
  const f = rows.find((r) => r.flagged)!;
  const top = rows.find((r) => r.top)!;
  return { f, top };
})();

function useCases(): Case[] {
  const { s, timeline } = useDemo();
  return useMemo(() => {
    const cases: Case[] = timeline.flags.map((it) => {
      const d = it.decision!;
      return {
        id: `flag-${it.flagNo}`,
        title: d.tier === "subtle" ? "Subtle bias · repeated pattern" : TIER_TITLE[d.tier!],
        ref: `Flag #${it.flagNo}`,
        color: TIER_COLOR[d.tier!],
        quote: it.text,
        evidence: d.evidence,
        why: d.reason,
        where: `${interviewLabel(s.mode)}, minute ${it.at}`,
        rule: d.ruleLabel ?? "no rule matched · AI only",
        confidence: d.confidenceText,
        escalate: d.escalate,
      };
    });
    if (s.cubeMax >= 3) {
      const { f, top } = passRate;
      cases.push({
        id: "passrate-r7",
        title: "Pass-rate flag",
        ref: "Output check",
        color: "var(--color-severe)",
        quote: `Recruiter #7 · ${f.key}: impact ratio ${ratio2(f.ratio)}`,
        evidence: "",
        why: `${f.key} pass at ${pct(f.rate)} vs ${pct(top.rate)} for the top group, below four-fifths (EEOC rule of thumb). A pattern to review, not proof of discrimination.`,
        where: "Recruiter #7 · all 300 decisions",
        rule: "Intersectional impact ratio < 0.8 (subgroups n ≥ 30)",
        confidence: `Statistical: n = ${f.n} per subgroup, Fisher p = ${pFmt(f.p)}`,
        escalate: false,
      });
    }
    // escalated (severe) cases first
    return cases.sort((a, b) => Number(b.escalate) - Number(a.escalate));
  }, [timeline.flags, s.mode, s.cubeMax]);
}

const LANES: { lane: Lane[]; title: string; hint: string }[] = [
  { lane: ["queue"], title: "Review queue", hint: "every flag is checked by a person" },
  { lane: ["decided", "closed"], title: "Decided", hint: "with a written reason" },
  { lane: ["appeal"], title: "Second reviewer", hint: "recruiter appeals go to someone else" },
];

function NoteForm({ label, who, onSubmit, onCancel }: { label: string; who: string; onSubmit: (note: string) => void; onCancel: () => void }) {
  const [note, setNote] = useState("");
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (note.trim().length >= 3) onSubmit(note.trim());
      }}
      className="mt-3 rounded-xl border border-lens/40 bg-bg/60 p-3"
    >
      <div className="mb-1.5 text-[0.8rem] text-muted">
        {label} · <span className="text-ink-2">{who}</span> · a short note is required
      </div>
      <textarea
        ref={ref}
        rows={2}
        value={note}
        onChange={(e) => setNote(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") onCancel();
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            if (note.trim().length >= 3) onSubmit(note.trim());
          }
        }}
        placeholder="Why?"
        className="w-full resize-none rounded-lg border border-line bg-panel px-3 py-2 text-[0.95rem] text-ink focus:border-lens focus:outline-none"
      />
      <div className="mt-2 flex justify-end gap-2">
        <button type="button" onClick={onCancel} className="rounded-lg px-3 py-1 text-[0.85rem] text-muted hover:text-ink">
          Cancel
        </button>
        <button disabled={note.trim().length < 3} className="rounded-lg bg-lens px-3 py-1 text-[0.85rem] font-semibold text-bg disabled:opacity-40">
          Confirm
        </button>
      </div>
    </form>
  );
}

const btn = "rounded-lg border border-line-2 bg-panel px-3 py-1.5 text-[0.85rem] text-ink-2 transition hover:border-lens hover:text-ink";

function CaseCard({ c, st }: { c: Case; st: CaseStatus }) {
  const { dispatch } = useDemo();
  const [pending, setPending] = useState<{ action: ReviewAction; who: string } | null>(null);
  const act = (action: ReviewAction, who: string) => setPending({ action, who });
  const last = st.entries.at(-1);
  const decision = st.entries.find((e) => e.action === st.decision);

  return (
    <motion.div
      layout
      layoutId={c.id}
      transition={{ type: "spring", stiffness: 260, damping: 30 }}
      className="relative shrink-0 overflow-hidden rounded-2xl border bg-panel-2"
      style={{ borderColor: `color-mix(in srgb, ${c.color} 45%, transparent)` }}
    >
      <div className="absolute inset-y-0 left-0 w-1.5" style={{ background: c.color }} />
      <div className="px-5 py-4 pl-6">
        <div className="flex items-baseline justify-between gap-3">
          <div className="font-display text-[1.05rem] font-semibold" style={{ color: c.color }}>
            {c.title}
          </div>
          <div className="font-mono text-[0.75rem] whitespace-nowrap text-muted">{c.ref}</div>
        </div>
        <div className="mt-1 font-display text-[1.08rem] leading-snug text-ink">
          {c.evidence ? (
            <>
              “<Evidence text={c.quote} span={c.evidence} color={c.color} />”
            </>
          ) : (
            c.quote
          )}
        </div>
        {st.lane === "queue" && (
          <dl className="mt-2 grid grid-cols-[5.5rem_1fr] gap-x-3 gap-y-1 text-[0.85rem] leading-snug">
            <dt className="text-muted">Why</dt>
            <dd className="text-ink-2">{c.why}</dd>
            <dt className="text-muted">Where</dt>
            <dd className="text-ink-2">{c.where}</dd>
            <dt className="text-muted">Confidence</dt>
            <dd className="text-ink-2">{c.confidence}</dd>
          </dl>
        )}
        {c.escalate && st.lane === "queue" && (
          <div className="mt-2 inline-block rounded-md bg-severe/15 px-2 py-0.5 text-[0.75rem] font-semibold tracking-wide text-severe uppercase">Escalated · urgent</div>
        )}
        {st.lane !== "queue" && decision && (
          <div className="mt-2 text-[0.88rem] leading-snug">
            <span className="font-semibold text-ok">{ACTION_LABEL[decision.action]}</span> <span className="text-muted">· {decision.who}</span>
            <div className="text-ink-2">“{decision.note}”</div>
          </div>
        )}
        {(st.lane === "appeal" || st.lane === "closed") && last && last.action !== st.decision && (
          <div className="mt-2 space-y-2 text-[0.88rem] leading-snug">
            {st.entries
              .filter((e) => e.action === "appeal" || e.action === "uphold" || e.action === "overturn")
              .map((e) => (
                <div key={e.at + e.action}>
                  <span className={`font-semibold ${e.action === "appeal" ? "text-depends" : e.action === "overturn" ? "text-prohibited" : "text-ok"}`}>{ACTION_LABEL[e.action]}</span>{" "}
                  <span className="text-muted">· {e.who}</span>
                  <div className="text-ink-2">“{e.note}”</div>
                </div>
              ))}
          </div>
        )}
        {st.lane === "closed" && <div className="mt-2 inline-block rounded-md bg-line px-2 py-0.5 text-[0.75rem] font-semibold tracking-wide text-ink-2 uppercase">Final</div>}

        {!pending && st.lane === "queue" && (
          <div className="mt-3 flex flex-wrap gap-2">
            <button className={btn} onClick={() => act("dismiss", "HR reviewer A")}>Dismiss</button>
            <button className={btn} onClick={() => act("coach", "HR reviewer A")}>Coach recruiter</button>
            <button className={btn} onClick={() => act("rereview", "HR reviewer A")}>Re-review candidate</button>
          </div>
        )}
        {!pending && st.lane === "decided" && st.decision !== "dismiss" && (
          <div className="mt-3">
            <button className={btn} onClick={() => act("appeal", "Recruiter #7")}>Recruiter appeals</button>
          </div>
        )}
        {!pending && st.lane === "appeal" && (
          <div className="mt-3 flex gap-2">
            <button className={btn} onClick={() => act("uphold", "Second reviewer B")}>Uphold</button>
            <button className={btn} onClick={() => act("overturn", "Second reviewer B")}>Overturn</button>
          </div>
        )}
        {pending && (
          <NoteForm
            label={ACTION_LABEL[pending.action]}
            who={pending.who}
            onCancel={() => setPending(null)}
            onSubmit={(note) => {
              dispatch({ type: "review", caseId: c.id, action: pending.action, who: pending.who, note });
              setPending(null);
            }}
          />
        )}
      </div>
    </motion.div>
  );
}

function AuditLog({ cases }: { cases: Case[] }) {
  const { s, timeline } = useDemo();
  const byId = new Map(cases.map((c) => [c.id, c]));
  const t = (ms: number) => new Date(ms).toLocaleTimeString("en-US", { hour12: false });
  return (
    <div className="flex min-h-0 flex-col rounded-2xl border border-line bg-panel/80">
      <div className="border-b border-line px-5 py-3">
        <div className="font-display text-[1.1rem] font-semibold">Audit log</div>
        <div className="text-[0.8rem] text-muted">who · what · when · why — kept for every case</div>
      </div>
      <div className="scroll-thin min-h-0 flex-1 overflow-y-auto px-5 py-3">
        <ol className="relative border-l border-line-2 pl-5">
          {timeline.flags.map((f) => (
            <li key={`sys-${f.id}`} className="mb-3">
              <span className="absolute -left-[5px] mt-1.5 h-2.5 w-2.5 rounded-full bg-muted" />
              <div className="text-[0.75rem] text-muted tabular">
                {interviewLabel(s.mode)} · min {f.at}
              </div>
              <div className="text-[0.88rem] text-ink-2">
                <b className="text-ink">FairLens</b> raised Flag #{f.flagNo} → review queue
              </div>
            </li>
          ))}
          {s.cubeMax >= 3 && (
            <li className="mb-3">
              <span className="absolute -left-[5px] mt-1.5 h-2.5 w-2.5 rounded-full bg-muted" />
              <div className="text-[0.75rem] text-muted">Output check · Recruiter #7</div>
              <div className="text-[0.88rem] text-ink-2">
                <b className="text-ink">FairLens</b> raised a pass-rate flag → review queue
              </div>
            </li>
          )}
          <AnimatePresence initial={false}>
            {s.audit.map((e) => (
              <motion.li key={e.at + e.caseId + e.action} initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} className="mb-3">
                <span className={`absolute -left-[6px] mt-1.5 h-3 w-3 rounded-full ${e.action === "appeal" ? "bg-depends" : "bg-ok"}`} />
                <div className="text-[0.75rem] text-muted tabular">
                  {t(e.at)} · {byId.get(e.caseId)?.ref ?? e.caseId}
                </div>
                <div className="text-[0.9rem] text-ink">
                  <b>{e.who}</b> · {ACTION_LABEL[e.action]}
                </div>
                <div className="text-[0.85rem] text-ink-2">“{e.note}”</div>
              </motion.li>
            ))}
          </AnimatePresence>
        </ol>
      </div>
    </div>
  );
}

export function ReviewScreen() {
  const { s, dispatch, timeline } = useDemo();
  const cases = useCases();
  const status = useMemo(() => deriveCases(cases.map((c) => c.id), s.audit), [cases, s.audit]);
  const logged = timeline.items.filter((i) => i.decision && (i.decision.outcome === "depends" || i.decision.outcome === "logged"));

  // → plays the rehearsed sequence on the first interview flag (#1042): coach → appeal → uphold.
  const lastTick = useRef(s.reviewTick);
  useEffect(() => {
    if (s.reviewTick === lastTick.current) return;
    lastTick.current = s.reviewTick;
    const target = cases.find((c) => c.id === "flag-1042") ?? cases[0];
    const next = target && nextScripted(status[target.id]);
    if (next) dispatch({ type: "review", caseId: target.id, ...next });
  }, [s.reviewTick, cases, status, dispatch]);

  return (
    <div className="flex h-full flex-col gap-4 px-8 pt-4 pb-6">
      <div className="flex items-center justify-between rounded-2xl border border-ok/30 bg-[linear-gradient(90deg,rgba(74,222,128,0.12),rgba(74,222,128,0.02))] px-6 py-3.5">
        <div className="font-display text-[1.6rem] font-semibold tracking-tight">
          An HR reviewer decides. <span className="text-ok">The AI never does.</span>
        </div>
        <div className="text-right text-[0.85rem] text-muted">
          {cases.length} open flag{cases.length === 1 ? "" : "s"} · {logged.length} logged item{logged.length === 1 ? "" : "s"} (It depends / subtle) available for review
        </div>
      </div>
      <LayoutGroup>
        <div className="grid min-h-0 flex-1 grid-cols-[1fr_1fr_1fr_25rem] gap-4">
          {LANES.map((l) => {
            const inLane = cases.filter((c) => l.lane.includes(status[c.id]?.lane ?? "queue"));
            return (
              <div key={l.title} className="flex min-h-0 flex-col rounded-2xl border border-line bg-panel/60">
                <div className="flex items-baseline justify-between border-b border-line px-5 py-3">
                  <div>
                    <div className="font-display text-[1.1rem] font-semibold">{l.title}</div>
                    <div className="text-[0.8rem] text-muted">{l.hint}</div>
                  </div>
                  <span className="rounded-md bg-line px-2 py-0.5 font-mono text-[0.85rem] text-ink-2">{inLane.length}</span>
                </div>
                <div className="scroll-thin flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3">
                  {inLane.map((c) => (
                    <CaseCard key={c.id} c={c} st={status[c.id]} />
                  ))}
                  {inLane.length === 0 && <div className="grid flex-1 place-items-center text-[0.9rem] text-muted/70">{cases.length ? "—" : "No flags yet: play the interview first"}</div>}
                </div>
              </div>
            );
          })}
          <AuditLog cases={cases} />
        </div>
      </LayoutGroup>
    </div>
  );
}

"use client";

import { motion } from "framer-motion";

import { CATEGORY_LABEL, TIER_TITLE, type Tier } from "@/lib/types";
import type { TimelineItem } from "@/lib/timeline";

import { interviewLabel, useDemo } from "../store";

export const TIER_COLOR: Record<Tier, string> = {
  severe: "var(--color-severe)",
  prohibited: "var(--color-prohibited)",
  subtle: "var(--color-subtle)",
};

/** Wraps the evidence span (case-insensitive) in a highlight. */
export function Evidence({ text, span, color }: { text: string; span: string; color: string }) {
  const i = span ? text.toLowerCase().indexOf(span.toLowerCase().replace(/[.?!]+$/, "")) : -1;
  if (i < 0) return <>{text}</>;
  const len = span.replace(/[.?!]+$/, "").length;
  return (
    <>
      {text.slice(0, i)}
      <mark
        className="rounded-[4px] px-1 py-0.5 text-ink"
        style={{ background: `color-mix(in srgb, ${color} 26%, transparent)`, boxShadow: `inset 0 -2px 0 ${color}` }}
      >
        {text.slice(i, i + len)}
      </mark>
      {text.slice(i + len)}
    </>
  );
}

/** Flag card layout: title · FairLens · Flag # / quote / Why Where Rule Confidence / actions. */
export function FlagCard({ item }: { item: TimelineItem }) {
  const { s, dispatch } = useDemo();
  const d = item.decision!;
  const tier = d.tier!;
  const color = TIER_COLOR[tier];
  const title = tier === "subtle" ? "Subtle bias · repeated pattern" : TIER_TITLE[tier];
  const go = () => dispatch({ type: "screen", screen: 3 });

  return (
    <motion.div
      layout
      initial={{ opacity: 0, x: 60, scale: 0.97 }}
      animate={{ opacity: 1, x: 0, scale: 1 }}
      transition={{ type: "spring", stiffness: 260, damping: 26 }}
      className={`relative overflow-hidden rounded-2xl border bg-panel-2/95 ${d.escalate ? "pulse-ring" : ""}`}
      style={{ borderColor: `color-mix(in srgb, ${color} 55%, transparent)`, boxShadow: `0 0 0 1px color-mix(in srgb, ${color} 12%, transparent), 0 18px 50px -20px color-mix(in srgb, ${color} 45%, transparent)` }}
    >
      <div className="absolute inset-y-0 left-0 w-1.5" style={{ background: color }} />
      <div className="px-6 pt-4 pb-4 pl-7">
        <div className="flex items-baseline justify-between gap-4">
          <div className="font-display text-[1.25rem] font-semibold tracking-tight" style={{ color }}>
            {title}
          </div>
          <div className="font-mono text-[0.8rem] text-muted tabular">
            FairLens · {item.flagNo ? `Flag #${item.flagNo}` : <span className="text-lens">checking…</span>}
          </div>
        </div>
        <div className="mt-2 font-display text-[1.3rem] leading-snug text-ink">
          “<Evidence text={item.text} span={d.evidence} color={color} />”
        </div>
        <dl className="mt-3 grid grid-cols-[7.5rem_1fr] gap-x-4 gap-y-1.5 text-[0.95rem] leading-snug">
          <dt className="text-muted">Why</dt>
          <dd className="text-ink-2">{d.reason}</dd>
          <dt className="text-muted">Where</dt>
          <dd className="text-ink-2 tabular">
            {interviewLabel(s.mode)}, minute {item.at}
          </dd>
          <dt className="text-muted">Rule</dt>
          <dd className="text-ink-2">{d.ruleLabel ?? <span className="text-muted">no rule matched · AI only</span>}</dd>
          <dt className="text-muted">Confidence</dt>
          <dd>
            {d.provisional ? (
              <span className="relative inline-flex items-center gap-2 overflow-hidden rounded-md px-2 py-0.5 text-lens">
                <span className="shimmer absolute inset-0" />
                <Spinner /> AI verifying… <span className="text-muted">(Codex, local)</span>
              </span>
            ) : (
              <span className={d.confidence === "High" ? "font-medium text-ok" : "font-medium text-prohibited"}>{d.confidenceText}</span>
            )}
          </dd>
        </dl>
        {!d.provisional && (
          <div className="mt-4 flex gap-2.5">
            {["Dismiss", "Coach recruiter", "Re-review candidate"].map((label) => (
              <button
                key={label}
                onClick={go}
                className="rounded-lg border border-line-2 bg-panel px-3.5 py-1.5 text-[0.9rem] whitespace-nowrap text-ink-2 transition hover:border-lens hover:text-ink"
              >
                {label}
              </button>
            ))}
            {d.escalate && (
              <span className="ml-auto self-center rounded-md bg-severe/15 px-2.5 py-1 text-[0.8rem] font-semibold tracking-wide whitespace-nowrap text-severe uppercase">
                Escalated to HR
              </span>
            )}
          </div>
        )}
      </div>
    </motion.div>
  );
}

/** Compact chips for outcomes that are not hard flags. */
export function OutcomeChip({ item }: { item: TimelineItem }) {
  const d = item.decision;
  const base = "inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-[0.92rem] leading-snug";
  if (!d) return null;
  if (d.outcome === "depends") {
    return (
      <motion.div initial={{ opacity: 0, x: 40 }} animate={{ opacity: 1, x: 0 }} className={`${base} flex-col items-start border-depends/40 bg-depends/8`}>
        <span className="font-semibold text-depends">
          It depends · logged for human review <span className="font-normal text-muted">· {CATEGORY_LABEL[d.category!]}</span>
        </span>
        <span className="text-ink-2">{d.reason}</span>
      </motion.div>
    );
  }
  if (d.outcome === "logged") {
    return (
      <motion.div initial={{ opacity: 0, x: 40 }} animate={{ opacity: 1, x: 0 }} className={`${base} border-line-2 bg-panel text-subtle`}>
        <span className="h-2 w-2 rounded-full bg-subtle" />
        Subtle remark logged · not a flag yet
        <span className="rounded-md bg-line px-2 py-0.5 font-mono text-[0.8rem] text-ink tabular">subtle remarks {item.subtleIndex}/2</span>
        {d.provisional && <Spinner />}
      </motion.div>
    );
  }
  if (d.outcome === "clear") {
    const allowed = item.rules?.allowed[0];
    if (d.provisional)
      return (
        <span className="inline-flex items-center gap-2 text-[0.85rem] text-muted">
          <Spinner /> checking…
        </span>
      );
    return (
      <motion.span initial={{ opacity: 0 }} animate={{ opacity: 1 }} className={`${base} ${allowed ? "border-ok/40 bg-ok/8 text-ok" : "border-transparent px-0 text-muted"}`}>
        <span>✓</span>
        {allowed ? (
          <span>
            Not flagged · legal question <span className="text-ink-2">({allowed.label.replace(/ \(.*\)/, "").toLowerCase()})</span>
          </span>
        ) : (
          <span>checked · no issue</span>
        )}
      </motion.span>
    );
  }
  return null;
}

export function Spinner() {
  return <span className="inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-lens/30 border-t-lens" />;
}

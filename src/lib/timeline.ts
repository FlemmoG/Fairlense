/**
 * Pure derivation: shown utterances + AI states → what the screen displays.
 * Going back (←) or resetting just changes the inputs; flag numbers and the subtle counter
 * are recomputed in order, so the screen is always consistent.
 */
import { applySubtle, decide, isSubtle } from "./merge";
import { runRules } from "./rules";
import type { AiState, Decision, RuleResult, Speaker } from "./types";

export type Utterance = {
  id: string;
  speaker: Speaker;
  text: string;
  /** "mm:ss" in the interview */
  at: string;
  /** recruiter context sent to the AI (previous recruiter lines) */
  context: string[];
};

export type TimelineItem = Utterance & {
  rules: RuleResult | null;
  ai: AiState | null;
  decision: Decision | null;
  /** 1-based position among subtle remarks */
  subtleIndex: number | null;
  flagNo: number | null;
};

export type TimelineSummary = { items: TimelineItem[]; subtleCount: number; flags: TimelineItem[]; escalations: TimelineItem[] };

export function deriveTimeline(utts: Utterance[], ai: Record<string, AiState>, lexicon: string[], opts: { firstFlagNo: number; threshold: number }): TimelineSummary {
  let subtle = 0;
  let flagNo = opts.firstFlagNo;
  const items: TimelineItem[] = utts.map((u) => {
    if (u.speaker !== "recruiter") return { ...u, rules: null, ai: null, decision: null, subtleIndex: null, flagNo: null };
    const rules = runRules(u.text, lexicon);
    const state = ai[u.id] ?? { status: "pending" as const };
    let d = decide(rules, state);
    let subtleIndex: number | null = null;
    if (isSubtle(d)) {
      subtleIndex = ++subtle;
      d = applySubtle(d, subtleIndex, opts.threshold);
    }
    const no = d.outcome === "flag" && !d.provisional ? flagNo++ : null;
    return { ...u, rules, ai: state, decision: d, subtleIndex, flagNo: no };
  });
  const flags = items.filter((i) => i.decision?.outcome === "flag" && !i.decision.provisional);
  return { items, subtleCount: subtle, flags, escalations: flags.filter((f) => f.decision!.escalate) };
}

/**
 * HR review & appeal. Case states are a pure fold over the audit log, so every state on screen
 * can be explained by the log ("who did what, when, why") and ← simply removes the last entry.
 *
 *   queue ──Dismiss / Coach recruiter / Re-review candidate──▶ decided ──Recruiter appeals──▶ appeal
 *   appeal ──Second reviewer: Uphold / Overturn──▶ closed
 */
export type ReviewAction = "dismiss" | "coach" | "rereview" | "appeal" | "uphold" | "overturn";
export type Lane = "queue" | "decided" | "appeal" | "closed";
export type LogEntry = { at: number; caseId: string; who: string; action: ReviewAction; note: string };
export type CaseStatus = { lane: Lane; decision: ReviewAction | null; overturned: boolean; entries: LogEntry[] };

export const ACTION_LABEL: Record<ReviewAction, string> = {
  dismiss: "Dismissed",
  coach: "Coach recruiter",
  rereview: "Re-review candidate",
  appeal: "Recruiter appealed",
  uphold: "Upheld by second reviewer",
  overturn: "Overturned by second reviewer",
};

export function deriveCases(ids: string[], log: LogEntry[]): Record<string, CaseStatus> {
  const out: Record<string, CaseStatus> = Object.fromEntries(ids.map((id) => [id, { lane: "queue", decision: null, overturned: false, entries: [] }]));
  for (const e of log) {
    const c = out[e.caseId];
    if (!c) continue;
    const ok =
      ((e.action === "dismiss" || e.action === "coach" || e.action === "rereview") && c.lane === "queue") ||
      (e.action === "appeal" && c.lane === "decided" && c.decision !== "dismiss") ||
      ((e.action === "uphold" || e.action === "overturn") && c.lane === "appeal");
    if (!ok) continue;
    c.entries.push(e);
    if (e.action === "appeal") c.lane = "appeal";
    else if (e.action === "uphold") c.lane = "closed";
    else if (e.action === "overturn") {
      c.lane = "closed";
      c.overturned = true;
    } else {
      c.lane = "decided";
      c.decision = e.action;
    }
  }
  return out;
}

/** The next action of the rehearsed stage sequence for one case (→ on Screen 3). */
export function nextScripted(status: CaseStatus | undefined): { action: ReviewAction; who: string; note: string } | null {
  if (!status) return null;
  if (status.lane === "queue") return { action: "coach", who: "HR reviewer A", note: "Family-planning question is a prohibited topic. Assign the interview-questions refresher; follow up in 2 weeks." };
  if (status.lane === "decided") return { action: "appeal", who: "Recruiter #7", note: "It was small talk, I wasn't screening on it." };
  if (status.lane === "appeal") return { action: "uphold", who: "Second reviewer B", note: "Intent doesn't change the risk: the question is prohibited. Coaching stands." };
  return null;
}

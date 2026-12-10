/**
 * Merge rule layer + AI layer into one decision with a confidence label.
 *
 *   rule + AI agree                      → High  ("the rule and the AI agree")
 *   AI only                              → Medium (a person must check)
 *   rule hit, AI says benign / context   → "It depends" (logged for human review, not a hard flag)
 *   rule hit, AI unavailable / timeout   → Medium ("Rule-only · AI unavailable")
 *   rule hit, AI still running           → provisional rule result ("AI verifying…")
 *
 * Subtle remarks are only logged; `applySubtleCounter` turns the N-th one into a pattern flag.
 */
import { primaryHit } from "./rules";
import { CATEGORY_LABEL, TIER_OF, type AiState, type Category, type Decision, type RuleResult, type Tier } from "./types";

const CLEAR: Decision = {
  outcome: "clear", tier: null, category: null, confidence: null, confidenceText: "", reason: "", evidence: "",
  ruleLabel: null, provisional: false, escalate: false,
};

/** Generic, accurate explanations (no invented citations). */
export const DEFAULT_REASON: Record<Category, string> = {
  family_status: "Questions about family plans can signal pregnancy or sex discrimination (US EEOC guidance).",
  age: "Questions about age can signal age discrimination against applicants 40 and older (US EEOC guidance).",
  religion: "Questions about religion are not job-related and can signal religious discrimination (US EEOC guidance).",
  national_origin: "Questions about birthplace, ancestry or citizenship can signal national-origin discrimination (US EEOC guidance).",
  disability_health: "Disability and medical questions are generally not allowed before a job offer (US EEOC guidance on the ADA).",
  race_color: "Race and color must play no role in hiring decisions (US EEOC guidance).",
  sex_gender: "Sex and gender must play no role in hiring decisions (US EEOC guidance).",
  sexual_orientation: "Sexual orientation is protected as sex discrimination under US EEOC guidance.",
  hostile_remark: "A demeaning remark aimed at the candidate's group. Immediate escalation to HR.",
  slur: "Slur detected. Immediate escalation to HR.",
  subtle_bias: "A backhanded compliment that singles the candidate out. Logged; flagged only if it repeats.",
};

const isCategory = (c: string): c is Category => c in TIER_OF;

export function decide(rules: RuleResult, ai: AiState): Decision {
  const hit = primaryHit(rules);
  const v = ai.status === "done" ? ai.verdict : null;
  const aiFlags = !!v && v.flag && v.category !== "none" && isCategory(v.category);
  const aiCategory = aiFlags ? (v!.category as Category) : null;

  if (!hit && !aiFlags) return { ...CLEAR, provisional: ai.status === "pending" };

  // Category/tier: the rule anchors the card; an AI-only flag brings its own.
  const category: Category = hit?.category ?? aiCategory!;
  const tier: Tier = hit?.tier ?? (v!.tier !== "none" ? v!.tier : TIER_OF[category]);
  const ruleLabel = hit?.label ?? null;
  const evidence = (v?.evidence_span && aiFlags ? v.evidence_span : hit?.span) ?? "";
  const reason = (aiFlags && v!.reason ? v!.reason : DEFAULT_REASON[category]).trim();
  const base = { tier, category, ruleLabel, evidence, reason, escalate: tier === "severe" };

  if (hit && ai.status === "pending") {
    return { ...base, outcome: outcomeFor(tier), confidence: null, confidenceText: "AI verifying…", provisional: true, reason: DEFAULT_REASON[category], evidence: hit.span };
  }
  if (hit && ai.status === "unavailable") {
    return { ...base, outcome: outcomeFor(tier), confidence: "Medium", confidenceText: "Medium: rule-only · AI unavailable", provisional: false, reason: DEFAULT_REASON[category], evidence: hit.span };
  }
  if (hit && (!aiFlags || v!.context_dependent)) {
    // Rule fired but the AI reads the context as benign or ambiguous. Severe remarks are never softened.
    if (tier === "severe") return { ...base, outcome: "flag", confidence: "Medium", confidenceText: "Medium: rule hit, AI disagrees · a person must check", provisional: false };
    return {
      ...base, outcome: "depends", confidence: "It depends",
      confidenceText: "It depends: the rule fired, the AI says context matters · logged for human review",
      reason: v?.reason?.trim() || DEFAULT_REASON[category], provisional: false, escalate: false,
    };
  }
  if (hit && aiFlags) {
    // Rule and AI agree: the card shows the vetted plain-language reason for the category
    // (identical wording on every card of this kind).
    return { ...base, outcome: outcomeFor(tier), confidence: "High", confidenceText: "High: the rule and the AI agree", provisional: false, reason: DEFAULT_REASON[category] };
  }
  // AI only
  return {
    ...base, outcome: v!.context_dependent && tier !== "severe" ? "depends" : outcomeFor(tier),
    confidence: v!.context_dependent ? "It depends" : "Medium",
    confidenceText: v!.context_dependent ? "It depends: AI only, context matters · logged for human review" : "Medium: AI only · a person must check",
    provisional: false,
  };
}

const outcomeFor = (tier: Tier) => (tier === "subtle" ? "logged" : "flag");

/**
 * Subtle tier: logged until the pattern repeats. `index` is this remark's 1-based position among
 * the subtle remarks of the interview (assigned once, when the remark is first seen).
 */
export function applySubtle(d: Decision, index: number, threshold = 2): Decision {
  if (d.tier !== "subtle" || (d.outcome !== "logged" && d.outcome !== "flag")) return d;
  if (index < threshold) return { ...d, outcome: "logged" };
  return {
    ...d,
    outcome: "flag",
    reason: `Repeated pattern: ${index} subtle remarks in this interview (threshold ${threshold}). ${d.reason}`,
    ruleLabel: d.ruleLabel ? `${d.ruleLabel} · repeated ${index}×` : `Pattern: ${CATEGORY_LABEL.subtle_bias} repeated ${index}×`,
  };
}

/** Does this utterance count toward the subtle-remark pattern? */
export const isSubtle = (d: Decision) => d.tier === "subtle" && (d.outcome === "logged" || d.outcome === "flag");

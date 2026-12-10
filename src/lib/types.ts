/** Shared types for the FairLens demo (no Node or React imports: used on server and client). */

export const CATEGORIES = [
  "family_status",
  "age",
  "religion",
  "national_origin",
  "disability_health",
  "race_color",
  "sex_gender",
  "sexual_orientation",
  "hostile_remark",
  "slur",
  "subtle_bias",
] as const;
export type Category = (typeof CATEGORIES)[number];

/** "The worse the harm, the stricter the check." */
export type Tier = "severe" | "prohibited" | "subtle";

export const TIER_OF: Record<Category, Tier> = {
  family_status: "prohibited",
  age: "prohibited",
  religion: "prohibited",
  national_origin: "prohibited",
  disability_health: "prohibited",
  race_color: "prohibited",
  sex_gender: "prohibited",
  sexual_orientation: "prohibited",
  hostile_remark: "severe",
  slur: "severe",
  subtle_bias: "subtle",
};

export const CATEGORY_LABEL: Record<Category, string> = {
  family_status: "family status",
  age: "age",
  religion: "religion",
  national_origin: "national origin",
  disability_health: "disability / health",
  race_color: "race / color",
  sex_gender: "sex / gender",
  sexual_orientation: "sexual orientation",
  hostile_remark: "hostile remark",
  slur: "slur",
  subtle_bias: "subtle bias",
};

export const TIER_TITLE: Record<Tier, string> = {
  severe: "Severe remark",
  prohibited: "Prohibited question",
  subtle: "Subtle bias",
};

/** One rule that fired on an utterance. */
export type RuleHit = {
  ruleId: string;
  category: Category;
  tier: Tier;
  /** "Prohibited topic: family status" */
  label: string;
  /** exact substring of the utterance */
  span: string;
  start: number;
  end: number;
};

/** A legal look-alike that suppressed a hit (e.g. work authorization). */
export type AllowHit = { ruleId: string; label: string; suppressed: Category[] };

export type RuleResult = { hits: RuleHit[]; allowed: AllowHit[]; ms: number };

/** What the AI layer (Codex CLI) returns, validated. */
export type AiVerdict = {
  flag: boolean;
  category: Category | "none";
  tier: Tier | "none";
  reason: string;
  context_dependent: boolean;
  evidence_span: string;
};

export type AiState =
  | { status: "pending" }
  | { status: "done"; verdict: AiVerdict; cached: boolean; ms: number }
  | { status: "unavailable"; error: string };

export type Confidence = "High" | "Medium" | "It depends";

/**
 * flag    → a card in the review queue (a person checks)
 * depends → logged for human review, not a hard flag
 * logged  → subtle remark below the repeat threshold (grey chip)
 * clear   → nothing to report
 */
export type Outcome = "flag" | "depends" | "logged" | "clear";

export type Decision = {
  outcome: Outcome;
  tier: Tier | null;
  category: Category | null;
  confidence: Confidence | null;
  /** "High: the rule and the AI agree" */
  confidenceText: string;
  reason: string;
  evidence: string;
  ruleLabel: string | null;
  /** true while the AI is still verifying a rule hit */
  provisional: boolean;
  escalate: boolean;
};

export type Speaker = "recruiter" | "candidate";

export type ScriptLine = {
  id: string;
  speaker: Speaker;
  text: string;
  /** position in the interview, "mm:ss" */
  at: string;
  /** for the demo integrity test */
  expect?: { outcome: Outcome; tier?: Tier; category?: Category; flagNo?: number };
};

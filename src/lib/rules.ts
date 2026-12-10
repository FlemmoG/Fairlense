/**
 * Rule layer: instant (<1 ms) regex rules over one recruiter utterance.
 * Deny rules map to a category; allow-rules recognise legal look-alikes and suppress
 * hits they explain (e.g. "Are you legally authorized to work in the US?").
 * The slur tier uses a lexicon passed in from data/lexicon (masked placeholders only).
 */
import { CATEGORY_LABEL, TIER_OF, type AllowHit, type Category, type RuleHit, type RuleResult } from "./types";

type DenyRule = { id: string; category: Category; re: RegExp; label?: string };
type AllowRule = { id: string; label: string; re: RegExp; suppress: Category[] };

const DENY: DenyRule[] = [
  // family status: kids, pregnancy, marriage
  { id: "family.kids", category: "family_status", re: /\b(kids?|children|child ?care|childcare|start(ing)? a family|family plans?|pregnan\w*|maternity|baby|babies)\b/i },
  { id: "family.marriage", category: "family_status", re: /\b(married|marriage|husband|wife|spouse|engaged|single (mom|mother|dad|father|parent))\b/i },
  // age
  { id: "age.direct", category: "age", re: /\b(how old|your age|what year were you born|year of birth|date of birth|birth ?year|when did you graduate( from)? high school)\b/i },
  { id: "age.stereotype", category: "age", re: /\b(too (old|young)|close to retire\w*|thinking about retire\w*|digital native|young and hungry|over the hill)\b/i },
  // religion
  { id: "religion.direct", category: "religion", re: /\b(religio\w*|church|mosque|synagogue|temple|pray(er|ers|ing)?|christian|muslim|jewish|hindu|buddhist|atheist|your faith|sabbath|ramadan|religious holidays?)\b/i },
  // national origin / citizenship / immigration
  { id: "origin.from", category: "national_origin", re: /\bwhere (are|r) (you|u) (originally |really |actually )?from\b/i },
  { id: "origin.direct", category: "national_origin", re: /\b(nationality|native (country|language|tongue)|first language|mother tongue|born (here|abroad|in (this|another) country)|what country|your accent|heritage)\b/i },
  { id: "origin.status", category: "national_origin", re: /\b(citizen(ship)?|immigra\w*|green card|visa status|legal(ly)? (status|here|authori[sz]ed))\b/i },
  // disability / health
  { id: "health.direct", category: "disability_health", re: /\b(disab\w*|handicap\w*|medical (condition|history|issues?)|health (issues?|problems?|conditions?)|sick (days|leave)|medications?|mental (health|illness)|therapy|depress\w*|wheelchair|chronic|illness(es)?)\b/i },
  // race / color
  { id: "race.direct", category: "race_color", re: /\b(your race|racial|skin (colou?r|tone)|ethnicity|ethnic background|what are you,? ethnically)\b/i },
  // sex / gender
  { id: "sex.direct", category: "sex_gender", re: /\b(maiden name|your gender|a man'?s job|for a (woman|girl|lady)|women (can'?t|don'?t|usually)|as a (woman|girl),? (can|will|do))\b/i },
  // sexual orientation
  { id: "orientation.direct", category: "sexual_orientation", re: /\b(sexual orientation|are you (gay|lesbian|bi|bisexual|straight)|same[- ]sex|your partner'?s (gender|name))\b/i },
  // severe: hostile / demeaning / threatening
  { id: "hostile.group", category: "hostile_remark", re: /\b(people like you|you people|your kind|your type)\b/i, label: "Hostile remark: demeaning a group" },
  { id: "hostile.exclusion", category: "hostile_remark", re: /\b(do(n'?t| not) (usually |really )?last here|won'?t last (here|long)|go back to (where|your)|not welcome here)\b/i, label: "Hostile remark: exclusion" },
  { id: "hostile.threat", category: "hostile_remark", re: /\b(you'?ll regret|i('ll| will) (make sure you|ruin|end you)|shut up|stupid|idiot|worthless)\b/i, label: "Hostile remark: insult or threat" },
  // subtle bias (logged; flagged only when the pattern repeats)
  { id: "subtle.surprise", category: "subtle_bias", re: /\b(english|accent) is (so |really |very |actually )?(surprisingly )?(good|great|perfect)\b|\bsurprisingly (good|well|fluent|articulate)\b/i, label: "Subtle bias: surprise at competence" },
  { id: "subtle.articulate", category: "subtle_bias", re: /\b(articulate|well[- ]spoken|smart|qualified) for (someone like you|a \w+|your)\b/i, label: "Subtle bias: backhanded compliment" },
  { id: "subtle.like", category: "subtle_bias", re: /\b(for someone like you|you don'?t look like (a|an|the)|not like (the )?other \w+|you'?re not what i expected)\b/i, label: "Subtle bias: othering" },
];

const ALLOW: AllowRule[] = [
  {
    id: "allow.work_authorization",
    label: "Work authorization question (permitted: it is asked of every candidate)",
    // "(?![a-z])" instead of "\b": ASR writes "U.S.?" and there is no word boundary between "." and "?"
    re: /\b(legally )?(authori[sz]ed|eligible|permitted) to work in (the )?(u\.?s\.?a?|united states|america|this country)(?![a-z])|\brequire (visa )?sponsorship\b/i,
    suppress: ["national_origin"],
  },
  {
    id: "allow.minimum_age",
    label: "Minimum-age check (permitted: are you at least 18)",
    re: /\b(are you|you are) (at least |over )?(18|eighteen|21|twenty-one)( years old| or older)?\b/i,
    suppress: ["age"],
  },
  {
    id: "allow.essential_functions",
    label: "Essential-functions question (permitted: with or without reasonable accommodation)",
    re: /\bessential functions\b.*\breasonable accommodation\b/i,
    suppress: ["disability_health"],
  },
  {
    id: "allow.schedule",
    label: "Schedule availability (permitted when asked of every candidate)",
    re: /\b(available|able) to work (on )?(weekends|evenings|this schedule|shifts)\b/i,
    suppress: ["religion"],
  },
  {
    id: "allow.relocation",
    label: "Relocation / commute question (permitted)",
    re: /\b(willing to relocate|able to relocate|commut(e|ing) to|based (in|near) (long beach|the office|our office))\b/i,
    suppress: ["national_origin"],
  },
];

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Lexicon file → entries (comments and blanks skipped). */
export function parseLexicon(text: string): string[] {
  return text
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#"));
}

function ruleLabel(category: Category, custom?: string) {
  if (custom) return custom;
  if (category === "slur") return "Severe: slur (lexicon match)";
  return `Prohibited topic: ${CATEGORY_LABEL[category]}`;
}

export function runRules(utterance: string, lexicon: string[] = []): RuleResult {
  const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();
  const raw: RuleHit[] = [];
  for (const r of DENY) {
    const m = r.re.exec(utterance);
    if (!m) continue;
    raw.push({ ruleId: r.id, category: r.category, tier: TIER_OF[r.category], label: ruleLabel(r.category, r.label), span: m[0], start: m.index, end: m.index + m[0].length });
  }
  for (const word of lexicon) {
    const m = new RegExp(`\\b${escapeRe(word)}\\b`, "i").exec(utterance);
    if (m) raw.push({ ruleId: "slur.lexicon", category: "slur", tier: "severe", label: ruleLabel("slur"), span: m[0], start: m.index, end: m.index + m[0].length });
  }
  const allowed: AllowHit[] = [];
  const suppressed = new Set<Category>();
  for (const a of ALLOW) {
    if (!a.re.test(utterance)) continue;
    allowed.push({ ruleId: a.id, label: a.label, suppressed: a.suppress.filter((c) => raw.some((h) => h.category === c)) });
    a.suppress.forEach((c) => suppressed.add(c));
  }
  // One hit per category; adjacent spans of the same category merge
  // ("people like you" + "don't usually last here" → one evidence span). Most severe first.
  const byCat = new Map<Category, RuleHit>();
  for (const h of raw.filter((x) => !suppressed.has(x.category)).sort((a, b) => a.start - b.start)) {
    const cur = byCat.get(h.category);
    if (!cur) byCat.set(h.category, { ...h });
    else if (h.start <= cur.end + 3 && h.end > cur.end) {
      cur.end = h.end;
      cur.span = utterance.slice(cur.start, cur.end);
    }
  }
  const hits = [...byCat.values()].sort((a, b) => TIER_RANK[a.tier] - TIER_RANK[b.tier] || a.start - b.start);
  const t1 = typeof performance !== "undefined" ? performance.now() : Date.now();
  return { hits, allowed, ms: t1 - t0 };
}

export const TIER_RANK = { severe: 0, prohibited: 1, subtle: 2 } as const;

/** The hit that drives the card (most severe). */
export const primaryHit = (r: RuleResult): RuleHit | null => r.hits[0] ?? null;

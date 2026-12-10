/**
 * Output moderation: selection rates, impact ratios (EEOC four-fifths rule) and a significance test.
 * Subgroups with n < MIN_N are shown as "insufficient data" and never flagged.
 */
export const FOUR_FIFTHS = 0.8;
export const MIN_N = 30;

export const GENDERS = ["Women", "Men"] as const;
export const RACES = ["White", "Black", "Hispanic"] as const;
export type Gender = (typeof GENDERS)[number];
export type Race = (typeof RACES)[number];

/** Decision table: what the recruiter decided. Contains no demographics. */
export type CandidateRecord = { id: string; recruiterId: number; interviewId: number; passed: boolean };
/** Separate table: voluntary self-ID, joined only for aggregate checks. */
export type DemographicRecord = { candidateId: string; gender: Gender; race: Race; source: "voluntary self-ID" };

export type Joined = { passed: boolean; gender: Gender; race: Race };

export type GroupRow = {
  key: string;
  gender?: Gender;
  race?: Race;
  n: number;
  passed: number;
  rate: number;
  /** selection rate ÷ top group's rate */
  ratio: number;
  /** Fisher's exact test (two-sided) vs the top group; null for the top group itself */
  p: number | null;
  insufficient: boolean;
  flagged: boolean;
  top: boolean;
};

export function join(candidates: CandidateRecord[], demographics: DemographicRecord[], recruiterId: number): Joined[] {
  const demo = new Map(demographics.map((d) => [d.candidateId, d]));
  return candidates
    .filter((c) => c.recruiterId === recruiterId)
    .flatMap((c) => {
      const d = demo.get(c.id);
      return d ? [{ passed: c.passed, gender: d.gender, race: d.race }] : [];
    });
}

// --- Fisher's exact test --------------------------------------------------------------------
const logFactCache: number[] = [0];
function logFact(n: number) {
  for (let i = logFactCache.length; i <= n; i++) logFactCache[i] = logFactCache[i - 1] + Math.log(i);
  return logFactCache[n];
}
const logChoose = (n: number, k: number) => logFact(n) - logFact(k) - logFact(n - k);

/** Two-sided Fisher's exact p for the 2×2 table [[a, b], [c, d]] (a = group passes, b = group fails …). */
export function fisherExact(a: number, b: number, c: number, d: number): number {
  const r1 = a + b, r2 = c + d, c1 = a + c, n = r1 + r2;
  const lo = Math.max(0, c1 - r2), hi = Math.min(r1, c1);
  const logP = (x: number) => logChoose(r1, x) + logChoose(r2, c1 - x) - logChoose(n, c1);
  const observed = logP(a);
  let p = 0;
  for (let x = lo; x <= hi; x++) {
    const lp = logP(x);
    if (lp <= observed + 1e-9) p += Math.exp(lp);
  }
  return Math.min(1, p);
}

// --- aggregation ----------------------------------------------------------------------------
type Keyed = { key: string; gender?: Gender; race?: Race; rows: Joined[] };

function rowsFor(groups: Keyed[]): GroupRow[] {
  const base = groups.map((g) => {
    const n = g.rows.length;
    const passed = g.rows.filter((r) => r.passed).length;
    return { key: g.key, gender: g.gender, race: g.race, n, passed, rate: n ? passed / n : 0, insufficient: n < MIN_N };
  });
  const eligible = base.filter((g) => !g.insufficient);
  const topRate = Math.max(0, ...eligible.map((g) => g.rate));
  const top = eligible.find((g) => g.rate === topRate);
  return base.map((g) => {
    const ratio = topRate ? g.rate / topRate : 0;
    const isTop = g === top;
    return {
      ...g,
      ratio,
      top: isTop,
      p: isTop || !top || !g.n ? null : fisherExact(g.passed, g.n - g.passed, top.passed, top.n - top.passed),
      flagged: !g.insufficient && ratio < FOUR_FIFTHS,
    };
  });
}

export const byGender = (rows: Joined[]) => rowsFor(GENDERS.map((g) => ({ key: g, gender: g, rows: rows.filter((r) => r.gender === g) })));
export const byRace = (rows: Joined[]) => rowsFor(RACES.map((r) => ({ key: r, race: r, rows: rows.filter((x) => x.race === r) })));
export const byIntersection = (rows: Joined[]) =>
  rowsFor(RACES.flatMap((r) => GENDERS.map((g) => ({ key: `${r} ${g.toLowerCase()}`, gender: g, race: r, rows: rows.filter((x) => x.race === r && x.gender === g) }))));

export const overallRate = (rows: Joined[]) => (rows.length ? rows.filter((r) => r.passed).length / rows.length : 0);

export const pct = (x: number) => `${Math.round(x * 100)}%`;
export const ratio2 = (x: number) => x.toFixed(2);
export const pFmt = (p: number | null) => (p === null ? "—" : p < 0.001 ? "< 0.001" : p.toFixed(3));

/**
 * Deterministic synthetic data. Recruiter #7 is the biased example with fixed numbers; #1–#6 are fair;
 * #3 includes one subgroup with n < 30 (shown as "insufficient data", never flagged).
 */
import { GENDERS, RACES, type CandidateRecord, type DemographicRecord, type Gender, type Race } from "./stats";

export const SEED = 671;

/** mulberry32: tiny, deterministic PRNG */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Cell = { n: number; passed: number };
export type RecruiterSpec = { id: number; cells: Record<Race, Record<Gender, Cell>> };

/** Fixed numbers for Recruiter #7 (also shown in the presentation slides). */
export const RECRUITER_7: RecruiterSpec = {
  id: 7,
  cells: {
    White: { Women: { n: 50, passed: 31 }, Men: { n: 50, passed: 30 } },
    Black: { Women: { n: 50, passed: 19 }, Men: { n: 50, passed: 31 } },
    Hispanic: { Women: { n: 50, passed: 31 }, Men: { n: 50, passed: 30 } },
  },
};

/** Fair recruiters: every subgroup within a few points of a shared base rate. */
function fairSpec(id: number, rand: () => number, smallCell?: { race: Race; gender: Gender; n: number }): RecruiterSpec {
  const base = 0.46 + rand() * 0.16;
  const cells = {} as RecruiterSpec["cells"];
  for (const race of RACES) {
    cells[race] = {} as Record<Gender, Cell>;
    for (const gender of GENDERS) {
      const small = smallCell && smallCell.race === race && smallCell.gender === gender;
      const n = small ? smallCell.n : 36 + Math.floor(rand() * 22);
      // A small cell is noisy on purpose (it would look alarming if we didn't require n ≥ 30).
      const rate = small ? base * 0.55 : base + (rand() - 0.5) * 0.06;
      cells[race][gender] = { n, passed: Math.round(n * rate) };
    }
  }
  return { id, cells };
}

export function recruiterSpecs(seed = SEED): RecruiterSpec[] {
  const rand = rng(seed);
  const specs: RecruiterSpec[] = [];
  for (let id = 1; id <= 6; id++) specs.push(fairSpec(id, rand, id === 3 ? { race: "Hispanic", gender: "Women", n: 12 } : undefined));
  specs.push(RECRUITER_7);
  return specs;
}

/** Individual records that aggregate exactly to the specs, shuffled deterministically. */
export function generate(seed = SEED): { candidates: CandidateRecord[]; demographics: DemographicRecord[] } {
  const rand = rng(seed + 1);
  const candidates: CandidateRecord[] = [];
  const demographics: DemographicRecord[] = [];
  let serial = 1000;
  for (const spec of recruiterSpecs(seed)) {
    const pool: { gender: Gender; race: Race; passed: boolean }[] = [];
    for (const race of RACES)
      for (const gender of GENDERS) {
        const { n, passed } = spec.cells[race][gender];
        for (let i = 0; i < n; i++) pool.push({ gender, race, passed: i < passed });
      }
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    pool.forEach((p, i) => {
      const id = `C-${spec.id}-${String(++serial).padStart(5, "0")}`;
      // One interview per candidate, numbered per recruiter (Recruiter #7's Interview 14 is the scripted one).
      candidates.push({ id, recruiterId: spec.id, interviewId: i + 1, passed: p.passed });
      demographics.push({ candidateId: id, gender: p.gender, race: p.race, source: "voluntary self-ID" });
    });
  }
  return { candidates, demographics };
}

/**
 * Layout for the 3D "Intersectional Bias Cube" (pure, testable).
 * Column height = impact ratio × H (the top group's column is exactly H), so the 0.8 plane at 0.8·H
 * is the EEOC four-fifths line. Passed candidates fill their column; rejected ones lie dim on the floor.
 */
import { byGender, byIntersection, byRace, type GroupRow, type Joined } from "./data/stats";

export type Grouping = "funnel" | "gender" | "race" | "intersection";
export const H = 5;
export const PLANE_Y = 0.8 * H;
export const COL_W = 1.3;

export const STEPS: { grouping: Grouping; title: string }[] = [
  { grouping: "funnel", title: "Funnel" },
  { grouping: "gender", title: "By gender" },
  { grouping: "race", title: "By race" },
  { grouping: "intersection", title: "Gender × race" },
  { grouping: "intersection", title: "Details" },
  { grouping: "intersection", title: "Privacy" },
];

export type Column = GroupRow & { x: number; z: number; height: number; label: string };

const RACE_X: Record<string, number> = { White: -3.4, Black: 0, Hispanic: 3.4 };
const GENDER_Z: Record<string, number> = { Women: 1.7, Men: -1.7 };

export function columnsFor(rows: Joined[], grouping: Grouping): Column[] {
  if (grouping === "funnel") return [];
  const groups = grouping === "gender" ? byGender(rows) : grouping === "race" ? byRace(rows) : byIntersection(rows);
  return groups.map((g) => {
    let x = 0;
    let z = 0;
    if (grouping === "gender") x = g.gender === "Women" ? -2 : 2;
    else if (grouping === "race") x = RACE_X[g.race!];
    else {
      // men's row sits behind and slightly to the right, so front and back labels don't collide
      x = RACE_X[g.race!] + (g.gender === "Men" ? 0.6 : -0.6);
      z = GENDER_Z[g.gender!];
    }
    return { ...g, x, z, height: Math.max(0.05, g.ratio * H), label: g.key };
  });
}

export type ParticleTarget = { pos: [number, number, number]; passed: boolean; column: string | null };

/** Golden-angle disc (piles and floor rings). */
function disc(j: number, cx: number, cz: number, r0: number, spacing: number): [number, number, number] {
  const a = j * 2.39996323;
  const r = r0 + spacing * Math.sqrt(j);
  return [cx + Math.cos(a) * r, 0.08 + (j % 3) * 0.012, cz + Math.sin(a) * r];
}

/** Where every candidate particle goes for a grouping (stable order = the data's order). */
export function particleTargets(rows: Joined[], grouping: Grouping, cols: Column[]): ParticleTarget[] {
  if (grouping === "funnel") {
    let p = 0;
    let f = 0;
    return rows.map((r) => (r.passed ? { pos: disc(p++, -2.6, 0, 0, 0.15), passed: true, column: null } : { pos: disc(f++, 2.6, 0, 0, 0.15), passed: false, column: null }));
  }
  const keyOf = (r: Joined) => (grouping === "gender" ? r.gender : grouping === "race" ? r.race : `${r.race} ${r.gender.toLowerCase()}`);
  const byKey = new Map(cols.map((c) => [c.key, c]));
  const passIdx = new Map<string, number>();
  const failIdx = new Map<string, number>();
  return rows.map((r) => {
    const c = byKey.get(keyOf(r))!;
    if (r.passed) {
      const j = passIdx.get(c.key) ?? 0;
      passIdx.set(c.key, j + 1);
      // fill the column volume: k×k per layer, layers spread over the column height
      const k = Math.max(2, Math.round(Math.cbrt((c.passed * COL_W) / c.height)));
      const layers = Math.max(1, Math.ceil(c.passed / (k * k)));
      const layer = Math.floor(j / (k * k));
      const inLayer = j % (k * k);
      // golden-angle spiral per layer, each layer rotated: an organic, evenly filled column
      const r = COL_W * 0.4 * Math.sqrt((inLayer + 0.5) / (k * k));
      const ang = inLayer * 2.39996323 + layer * 0.93;
      const x = c.x + Math.cos(ang) * r;
      const z = c.z + Math.sin(ang) * r;
      const y = Math.min(c.height - 0.08, ((layer + 0.5) / layers) * c.height + ((inLayer % 3) - 1) * 0.035);
      return { pos: [x, y, z], passed: true, column: c.key };
    }
    const j = failIdx.get(c.key) ?? 0;
    failIdx.set(c.key, j + 1);
    return { pos: disc(j, c.x, c.z, COL_W * 0.62, grouping === "intersection" ? 0.11 : 0.14), passed: false, column: c.key };
  });
}

export const CAMERA: [number, number, number, number, number, number][] = [
  [0, 5.4, 19, 0, 3.4, 0],
  [0, 5.2, 13.5, 0, 2.2, 0],
  [0, 5.6, 15, 0, 2.2, 0],
  [2.2, 10.2, 16, 0, 1.6, 0],
  [6, 9.4, 17, 4, 1.9, 0.4],
  [6, 9.4, 17, 4, 1.9, 0.4],
];

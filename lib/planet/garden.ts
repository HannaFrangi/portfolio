import { LAKE, ROAD_LAT, angle, at, cross, height, noise, step, type V3 } from "./ground";
import { TREES, flat, gateOf, greenAt, open, turned } from "./land";
import { PLACES } from "./places";

/** Where everything small stands. Benches, signs and logs are in the way; the rest isn't. */
export type Plant = { d: V3; size: number; turn: number; face?: V3; tint?: number };

let seed = 41;
const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const spots = (n: number, ok: (d: V3) => boolean, most: number) => {
  const out: V3[] = [];
  for (let i = 0; i < n && out.length < most; i++) {
    const y = random() * 2 - 1, a = random() * 6.2832, r = Math.sqrt(1 - y * y), d: V3 = [Math.cos(a) * r, Math.sin(a) * r, y];
    if (ok(d)) out.push(d);
  }
  return out;
};
const clear = (d: V3, r: number) => TREES.every((t) => angle(t.d, d) > r);
const plant = (d: V3, from: number, to: number): Plant => ({ d, size: from + random() * (to - from), turn: random() * 6.2832, tint: random() });

/** Five kinds of tree. Blossom keeps to its own groves, so there's a pink corner here and there. */
export const KINDS = ["tree_oak", "tree_pine", "tree_maple", "tree_blossom", "tree_poplar"] as const;
export const kindOf = (t: (typeof TREES)[number]) => {
  if (t.kind === 1) return 1;
  const grove = noise(t.d[0] * 2.3 + 3, t.d[1] * 2.3 + 8, t.d[2] * 2.3);
  if (grove > 0.22) return 3;
  if (t.kind === 2 || grove < -0.34) return 2;
  return t.turn % 1 < 0.3 ? 4 : 0;
};

export const BUSHES = spots(9000, (d) => open(d, 0.012) && greenAt(d) > 0.55 && height(d) < 0.045 && clear(d, 0.026) && noise(d[0] * 5, d[1] * 5 + 3, d[2] * 5) > 0.02, 190).map((d) => plant(d, 0.045, 0.085));
export const MUSHROOMS = TREES.filter((t) => t.turn % 1 < 0.34).map((t) => plant(step(t.d, flat(t.d, [Math.sin(t.turn), Math.cos(t.turn), 0.3]), 0.02 + (t.turn % 0.5) * 0.02), 0.05, 0.085)).filter((p) => open(p.d, 0.006));
export const ROCKS = spots(2600, (d) => open(d, 0.02) && clear(d, 0.03), 110).map((d) => plant(d, 0.06, 0.2));

/** Little stones along both edges of the road, with gaps where a path leads off to a door. */
export const KERB: Plant[] = [];
for (const side of [-1, 1])
  for (let lon = 0; lon < 360; lon += 1.35) {
    const d = at(lon + random() * 0.9, ROAD_LAT + side * (2.32 + random() * 0.32));
    if (PLACES.every((p) => angle(gateOf(p), d) > 0.05)) KERB.push(plant(d, 0.026, 0.062));
  }

const byTheRoad = (lon: number, off: number) => at(lon, ROAD_LAT + off);
const facing = (d: V3, to: 1 | -1): V3 => flat(d, [0, 0, to]);
const beside = (lons: number[], off: number, size: number): Plant[] =>
  lons.map((lon) => byTheRoad(lon, off)).filter((d) => open(d, 0) && clear(d, 0.03)).map((d) => ({ d, size, turn: 0, face: facing(d, off < 0 ? 1 : -1) }));

export const BENCHES = beside([-19, 41, 78, 139, 161, 219, 281, 319], -3.9, 0.082);
export const SIGNS = beside([-31, 33, 92, 152, 212, 272], -3.3, 0.078);
export const FENCES = beside([-24, -21.8, 71, 73.2, 131, 133.2, 191, 193.2, 252, 254.2, 312, 314.2].concat([10, 12.2, 14.4, 100, 102.2, 104.4, 232, 234.2, 236.4]), 3.6, 0.075).map((p) => ({ ...p, face: facing(p.d, -1) }));
export const LOGS = spots(4000, (d) => open(d, 0.03) && greenAt(d) > 0.6 && clear(d, 0.034) && !clear(d, 0.06), 16).map((d) => plant(d, 0.07, 0.095));

const shore = (from: number, to: number, n: number, ok: (h: number) => boolean) =>
  Array.from({ length: n }, () => {
    const a = random() * 6.2832, side = flat(LAKE.d, [Math.cos(a), Math.sin(a), 0.2]);
    return step(LAKE.d, side, LAKE.r * (from + random() * (to - from)));
  }).filter((d) => ok(height(d)));
export const REEDS = shore(0.82, 1.12, 420, (h) => h > -0.02 && h < -0.01).slice(0, 34).map((d) => plant(d, 0.045, 0.075));
export const LILIES = shore(0.35, 0.86, 60, (h) => h < -0.026).slice(0, 15).map((d) => plant(d, 0.09, 0.15));

/** Wild flowers, in drifts of one colour. */
export const wild = (n: number) =>
  spots(n * 16, (d) => open(d, 0.004) && greenAt(d) > 0.6 && height(d) < 0.045 && noise(d[0] * 6 + 5, d[1] * 6, d[2] * 6 + 2) > 0.06, n).map((d) => ({ ...plant(d, 0.006, 0.0105), tint: Math.min(0.999, Math.max(0, noise(d[0] * 3.3, d[1] * 3.3 + 6, d[2] * 3.3) * 0.9 + 0.5 + (random() - 0.5) * 0.12)) }));

/** Street lamps, halfway between the buildings and either side of them. */
export const LAMPS = Array.from({ length: 12 }, (_, i) => at(i * 30 + 15, 12));

/** Big ones by the road, to bounce on. */
export const BOUNCERS: Plant[] = [-13, 31, 52, 86, 119, 164, 219, 271, 297, 337]
  .map((lon, i) => ({ d: byTheRoad(lon, i % 2 ? -4.6 : 3.9), size: 0.14, turn: i * 2.4 }))
  .filter(({ d }) => open(d, 0.004) && clear(d, 0.032) && [...BENCHES, ...SIGNS, ...FENCES, ...LOGS].every((p) => angle(p.d, d) > 0.056) && [...LAMPS.map((l) => ({ d: l, size: 0 })), ...ROCKS].every((p) => angle(p.d, d) > 0.03 + p.size * 0.13));

/**
 * The things that are in the way: how wide, how tall, and for a long thin one which way it runs and how far
 * from its middle. `top` is how high someone stands on it, if they can, and `edge` how high it still is at
 * its edge. `i` is its place in its own list; the big mushrooms come after the small ones.
 */
export type Solid = { kind: "bench" | "sign" | "log" | "rock" | "fence" | "lamp" | "mushroom"; i: number; d: V3; r: number; high: number; run: V3 | null; half: number; top: number | null; edge: number };
type Shape = { r: number; high: number; half?: number; run?: V3; top?: number; edge?: number };
const solid = <P extends { d: V3 }>(kind: Solid["kind"], all: P[], shape: (p: P) => Shape, from = 0): Solid[] =>
  all.map((p, i) => {
    const { r, high, half = 0, run = null, top = null, edge = top ?? 0 } = shape(p);
    return { kind, i: from + i, d: p.d, r, high, half, run, top, edge };
  });
const across = (p: Plant) => flat(p.d, cross(p.d, p.face!));
export const SOLID: Solid[] = [
  ...solid("bench", BENCHES, (p) => ({ r: 0.0065, half: 0.0145, run: across(p), high: 0.024, top: 0.0118 })),
  ...solid("sign", SIGNS, () => ({ r: 0.003, high: 0.04 })),
  ...solid("log", LOGS, ({ d, size, turn }) => ({ r: size * 0.09, half: size * 0.18, run: turned(d, flat(d, [0, 0, 1]), -turn), high: size * 0.2, top: size * 0.16 - 0.0015 })),
  ...solid("rock", ROCKS, ({ size }) => ({ r: size * 0.13, high: size * 0.1, top: size * 0.093 - 0.002, edge: size * 0.055 - 0.001 })).filter((o) => ROCKS[o.i].size > 0.1),
  ...solid("fence", FENCES, (p) => ({ r: 0.0025, half: 0.0185, run: across(p), high: 0.019 })),
  ...solid("lamp", LAMPS.map((d) => ({ d })), () => ({ r: 0.0032, high: 0.075 })),
  ...solid("mushroom", BOUNCERS, ({ size }) => ({ r: size * 0.1, high: size * 0.235, top: size * 0.235, edge: size * 0.17 }), MUSHROOMS.length),
];

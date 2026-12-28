/**
 * The lie of the land: a pure description of the planet (radius 1) that the rules, the ground mesh
 * and everything standing on it agree on. Directions are unit vectors in the planet's own space.
 * The places sit where blender/build.py puts them, so the models from public/models/world.glb fit.
 */
export type V3 = readonly [number, number, number];

const RAD = Math.PI / 180;
export const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
export const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export const angle = (a: V3, b: V3) => Math.acos(clamp(dot(a, b), -1, 1));
/** Moves along the ground from `d` towards `heading` (a tangent) by `by` radians. */
export const step = (d: V3, heading: V3, by: number): V3 => {
  const c = Math.cos(by), s = Math.sin(by);
  return unit([d[0] * c + heading[0] * s, d[1] * c + heading[1] * s, d[2] * c + heading[2] * s]);
};
/** The way to go from `d` to reach `to`, along the ground. */
export const towards = (d: V3, to: V3): V3 => {
  const k = dot(d, to);
  return unit([to[0] - d[0] * k, to[1] - d[1] * k, to[2] - d[2] * k]);
};

/** Longitude runs clockwise from the top, latitude from the rim towards the front. Degrees. */
export const at = (lon: number, lat: number): V3 => {
  const a = lon * RAD, b = lat * RAD;
  return [Math.sin(a) * Math.cos(b), Math.cos(a) * Math.cos(b), Math.sin(b)];
};
export const latOf = (d: V3) => Math.asin(clamp(d[2], -1, 1)) / RAD;

export const ROAD_LAT = 15.5;
export const RAIL_LAT = 27.5;
export const LAKE = { d: unit([0.22, 0.18, 0.93]), r: 0.34 };

const HILLS: { d: V3; r: number; h: number }[] = [
  { d: unit([-0.42, -0.26, 0.86]), r: 0.24, h: 0.05 },
  { d: unit([0.3, -0.45, 0.84]), r: 0.2, h: 0.04 },
  { d: unit([-0.34, 0.42, 0.85]), r: 0.18, h: 0.035 },
  // the far side is mountains, with snow on top
  { d: unit([0.08, 0.24, -1]), r: 0.4, h: 0.12 },
  { d: unit([-0.5, -0.1, -0.86]), r: 0.3, h: 0.09 },
  { d: unit([0.42, -0.42, -0.8]), r: 0.32, h: 0.1 },
  { d: unit([-0.1, -0.62, -0.78]), r: 0.22, h: 0.06 },
];

/** The two places that stand among the hills get a level pad. */
const PADS = [at(28, 47), at(208, 45)];

const hash = (x: number, y: number, z: number) => {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
};
/** Smooth value noise, -1..1. */
export function noise(x: number, y: number, z: number) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const f = (t: number) => t * t * (3 - 2 * t);
  const u = f(x - xi), v = f(y - yi), w = f(z - zi);
  const mix = (a: number, b: number, t: number) => a + (b - a) * t;
  const corner = (i: number, j: number, k: number) => hash(xi + i, yi + j, zi + k);
  return (
    mix(
      mix(mix(corner(0, 0, 0), corner(1, 0, 0), u), mix(corner(0, 1, 0), corner(1, 1, 0), u), v),
      mix(mix(corner(0, 0, 1), corner(1, 0, 1), u), mix(corner(0, 1, 1), corner(1, 1, 1), u), v),
      w,
    ) * 2 - 1
  );
}

/** Height above radius 1. Level round the rim, the road and the rail, where things stand. */
export function height(d: V3) {
  const flat = 1 - clamp((Math.abs(latOf(d) - 9) - 25) / 9);
  let h = noise(d[0] * 2.6 + 4, d[1] * 2.6 + 1, d[2] * 2.6 + 7) * 0.014 * (1 - flat);
  for (const hill of HILLS) {
    const t = angle(d, hill.d) / hill.r;
    if (t >= 1) continue;
    const ridge = 1 + 0.45 * noise(d[0] * 9, d[1] * 9, d[2] * 9) + 0.2 * noise(d[0] * 21, d[1] * 21, d[2] * 21);
    h += hill.h * (0.5 + 0.5 * Math.cos(Math.PI * t)) * (hill.h > 0.05 ? ridge : 1);
  }
  for (const pad of PADS) h *= smooth(0.17, 0.3, angle(d, pad));
  const shore = LAKE.r * (1 + 0.14 * noise(d[0] * 5, d[1] * 5, d[2] * 5));
  const t = clamp((shore * 1.15 - angle(d, LAKE.d)) / (shore * 0.3));
  return h * (1 - t) - 0.03 * t * t * (3 - 2 * t);
}

/** How far a tree's green reaches, and how strong it is at a distance of `a` radians. */
const TREE_REACH = 0.4;
export const reach = (a: number) => 1 - smooth(TREE_REACH * 0.45, TREE_REACH, a);

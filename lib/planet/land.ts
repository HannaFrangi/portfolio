import { LAKE, RAIL_LAT, ROAD_LAT, angle, clamp, cross, dot, height, latOf, noise, reach, smooth, towards, unit, type V3 } from "./ground";
import { PLACES, type Place } from "./places";

/** What the land is like: where it's open, where trees stand, how green it is, and where the doors are. */

/** Turns a tangent at `d` round by `a` radians, to the right seen from above. */
export const turned = (d: V3, t: V3, a: number): V3 => {
  const r = cross(t, d), c = Math.cos(a), s = Math.sin(a);
  return unit([t[0] * c + r[0] * s, t[1] * c + r[1] * s, t[2] * c + r[2] * s]);
};
/** Lays a direction flat on the ground at `d`. */
export const flat = (d: V3, t: V3): V3 => {
  const k = dot(d, t);
  return unit([t[0] - d[0] * k, t[1] - d[1] * k, t[2] - d[2] * k]);
};
export const random = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

// ---------------------------------------------------------------- what grows here

export type Tree = { d: V3; kind: 0 | 1 | 2; size: number; turn: number };

/** Is this spot free of water, road, rail and buildings? */
export function open(d: V3, room = 0.02) {
  if (angle(d, LAKE.d) < LAKE.r * 1.16 + room) return false;
  const lat = latOf(d), wide = (room * 180) / Math.PI;
  if (Math.abs(lat - ROAD_LAT) < 2.4 + wide) return false;
  if (Math.abs(lat - RAIL_LAT) < 1 + wide) return false;
  // Nothing between a door and the road either.
  return PLACES.every((p) => angle(d, p.d) > p.pad + room && !(dot(towards(p.d, d), p.front) > 0.8 && angle(d, p.d) < 0.32));
}

export const TREES: Tree[] = (() => {
  const r = random(20261228), trees: Tree[] = [];
  for (let i = 0; i < 4000 && trees.length < 150; i++) {
    const y = r() * 2 - 1, a = r() * 6.283, w = Math.sqrt(1 - y * y);
    const d: V3 = [Math.cos(a) * w, Math.sin(a) * w, y];
    // In groves, with clearings between them.
    if (noise(d[0] * 3.1 + 9, d[1] * 3.1, d[2] * 3.1 + 4) < -0.12 + r() * 0.3) continue;
    if (!open(d, 0.03) || height(d) > 0.05 || trees.some((t) => angle(t.d, d) < 0.075)) continue;
    const k = r();
    trees.push({ d, kind: k < 0.46 ? 0 : k < 0.93 ? 1 : 2, size: 0.85 + r() * 0.5, turn: r() * 6.28 });
  }
  return trees;
})();

/** 0..1: how green the ground is. Trees, front gardens and the roadside spread it; the mountains stay bare. */
export function greenAt(d: V3) {
  let bare = 1 - 0.75 * smooth(17, 7, Math.abs(latOf(d) - ROAD_LAT));
  for (const t of TREES) if (dot(d, t.d) > 0.91) bare *= 1 - reach(angle(d, t.d));
  for (const p of PLACES) if (dot(d, p.d) > 0.91) bare *= 1 - reach(angle(d, p.d));
  return 1 - bare;
}

// ---------------------------------------------------------------- the places

/** How wide a robot is, from its middle. */
export const BODY = 0.011;
/** A spot in a place's own terms: x to the right of the door, z out of the front. */
export const local = (p: Place, d: V3) => {
  const right = cross(p.d, p.front);
  return { x: Math.asin(clamp(dot(d, right), -1, 1)), z: Math.asin(clamp(dot(d, p.front), -1, 1)) };
};
export const spot = (p: Place, x: number, z: number): V3 => {
  const right = cross(p.d, p.front), sx = Math.sin(x), sz = Math.sin(z), up = Math.sqrt(Math.max(0, 1 - sx * sx - sz * sz));
  return unit([p.d[0] * up + right[0] * sx + p.front[0] * sz, p.d[1] * up + right[1] * sx + p.front[1] * sz, p.d[2] * up + right[2] * sx + p.front[2] * sz]);
};
export const doorOf = (p: Place) => spot(p, p.door, p.walls.front + BODY + 0.004);
/** The point in front of the door, clear of the walls. */
export const gateOf = (p: Place) => spot(p, p.door, p.pad + 0.02);

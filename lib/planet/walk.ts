import { LAKE, RAIL_LAT, ROAD_LAT, angle, at, clamp, cross, dot, height, latOf, noise, reach, smooth, step, towards, unit, type V3 } from "./ground";
import { PLACES, placeOf, type Place, type PlaceId } from "./places";

/**
 * Walking about on the planet, with no graphics in it: where the ground is, what's in the way, and
 * how to get from one door to another. The tests walk every route without opening a browser.
 */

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
const random = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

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

/** The ground under your feet, plinths included. */
export function floor(d: V3) {
  let h = height(d);
  for (const p of PLACES) {
    const a = angle(d, p.d);
    if (a < p.pad + 0.006) h = Math.max(h, ((1 + p.top) / Math.cos(a) - 1) * smooth(p.pad + 0.006, p.pad - 0.008, a));
  }
  return h;
}

// ---------------------------------------------------------------- what's in the way

const BODY = 0.011;
/** A spot in a place's own terms: x to the right of the door, z out of the front. */
export const local = (p: Place, d: V3) => {
  const right = cross(p.d, p.front);
  return { x: Math.asin(clamp(dot(d, right), -1, 1)), z: Math.asin(clamp(dot(d, p.front), -1, 1)) };
};
const spot = (p: Place, x: number, z: number): V3 => {
  const right = cross(p.d, p.front), sx = Math.sin(x), sz = Math.sin(z), up = Math.sqrt(Math.max(0, 1 - sx * sx - sz * sz));
  return unit([p.d[0] * up + right[0] * sx + p.front[0] * sz, p.d[1] * up + right[1] * sx + p.front[1] * sz, p.d[2] * up + right[2] * sx + p.front[2] * sz]);
};
export const doorOf = (p: Place) => spot(p, p.door, p.walls.front + BODY + 0.004);
/** The point in front of the door, clear of the walls. */
export const gateOf = (p: Place) => spot(p, p.door, p.pad + 0.02);

/** Stops at walls, water and trunks, and slides along them. */
export function pushOut(d: V3): V3 {
  let at = d;
  const shore = LAKE.r * 1.12;
  if (angle(at, LAKE.d) < shore) at = step(LAKE.d, towards(LAKE.d, at), shore);
  for (const p of PLACES) {
    if (dot(at, p.d) < 0.97) continue;
    const { x, z } = local(p, at), w = p.walls;
    const side = w.side + BODY, back = w.back + BODY, front = w.front + BODY;
    if (Math.abs(x) >= side || z <= -back || z >= front) continue;
    const out = [side - Math.abs(x), z + back, front - z], least = Math.min(...out);
    at = least === out[2] ? spot(p, x, front) : least === out[1] ? spot(p, x, -back) : spot(p, Math.sign(x || 1) * side, z);
  }
  for (const t of TREES) {
    const r = 0.007 * t.size + BODY;
    if (dot(at, t.d) > 0.999 && angle(at, t.d) < r) at = step(t.d, towards(t.d, at), r);
  }
  return at;
}

/** Standing at the door, or at the foot of the rocket? */
export function placeAt(d: V3): Place | null {
  for (const p of PLACES) {
    if (dot(d, p.d) < 0.97) continue;
    const { x, z } = local(p, d);
    if (p.inside) {
      if (Math.abs(x - p.door) < 0.034 && z > 0 && z < p.walls.front + BODY + 0.012) return p;
    } else if (angle(d, p.d) < p.pad) return p;
  }
  return null;
}

/** The closest place, for the menu to point at. */
export const nearest = (d: V3) => PLACES.reduce((best, p) => (dot(d, p.d) > dot(d, best.d) ? p : best));

// ---------------------------------------------------------------- the walker

export type Walker = {
  d: V3;
  /** Which way the robot faces, and which way the camera looks. Tangents at `d`. */
  face: V3;
  look: V3;
  /** Radians a second, eased. */
  speed: number;
  stride: number;
  /** Where it's going by itself, if anywhere. */
  route: V3[];
  heading: PlaceId | null;
};
export type Steer = { x: number; y: number; run: boolean };

export const WALK = 0.125;
export const RUN = 0.24;
const FLY = 0.42;

export function newWalker(): Walker {
  // On the road, a short walk before RoboStars, with the first building just over the horizon.
  const d = at(-27, ROAD_LAT);
  const along = flat(d, cross(d, [0, 0, 1]));
  return { d, face: along, look: along, speed: 0, stride: 0, route: [], heading: null };
}

const lonOf = (d: V3) => (Math.atan2(d[0], d[1]) * 180) / Math.PI;

/** Sends the walker to a door by itself: down to the road, along it the short way round, and up. */
export function sendTo(w: Walker, id: PlaceId) {
  const p = placeOf(id), gate = gateOf(p);
  const from = lonOf(w.d), gap = ((lonOf(gate) - from + 540) % 360) - 180;
  const route: V3[] = [];
  // Straight there if it's just ahead.
  if (angle(w.d, gate) > 0.3) {
    const near = PLACES.find((o) => angle(w.d, o.d) < o.pad);
    if (near) route.push(gateOf(near));
    for (let i = 0, n = Math.max(1, Math.ceil(Math.abs(gap) / 14)); i <= n; i++) route.push(at(from + (gap * i) / n, ROAD_LAT));
  }
  w.heading = id;
  w.route = [...route, gate, doorOf(p)];
}
export function sendToPoint(w: Walker, d: V3) {
  w.heading = null;
  w.route = [d];
}
export function halt(w: Walker) {
  w.route = [];
  w.heading = null;
}
/** Puts the walker outside a place, with the camera looking along the road to whatever comes next. */
export function standOutside(w: Walker, id: PlaceId) {
  const p = placeOf(id);
  w.d = spot(p, p.door, p.walls.front + (p.inside ? 0.06 : 0.088));
  w.face = flat(w.d, p.front);
  w.look = flat(w.d, cross(w.d, [0, 0, 1]));
  if (!p.inside) {
    // Nothing to come out of, so look at it instead.
    w.face = towards(w.d, p.d);
    w.look = turned(w.d, w.face, 0.3);
  }
  w.speed = 0;
  halt(w);
}

/** Round the lake, the buildings and the trees instead of into them. */
function around(from: V3, to: V3, by: number, last: boolean): V3 {
  let next = step(from, towards(from, to), Math.min(by, angle(from, to)));
  if (last) return next;
  const heading = towards(from, to);
  const round: [V3, number][] = [[LAKE.d, LAKE.r * 1.16]];
  for (const p of PLACES) round.push([p.d, Math.hypot(p.walls.side, Math.max(p.walls.back, p.walls.front)) + 0.012]);
  for (const t of TREES) if (dot(from, t.d) > 0.995) round.push([t.d, 0.022]);
  for (const [o, r] of round) {
    if (angle(next, o) >= r || angle(to, o) < r) continue;
    const out = towards(o, from), along = cross(o, out), way = dot(along, heading) >= -0.05 ? by / r : -by / r;
    next = step(o, unit([out[0] + along[0] * way, out[1] + along[1] * way, out[2] + along[2] * way]), r);
  }
  return next;
}

/** One step. Returns how far it got, in radians. */
export function walk(w: Walker, s: Steer, dt: number) {
  const push = Math.min(1, Math.hypot(s.x, s.y));
  if (push > 0.1) halt(w);
  const auto = w.route.length > 0;
  const want = auto ? (w.route.length > 1 || angle(w.d, w.route[0]) > 0.1 ? RUN * 0.85 : WALK) : push > 0.1 ? (s.run ? RUN : WALK) * push : 0;
  w.speed += (want - w.speed) * (1 - Math.exp(-dt * 9));
  if (w.speed < 0.002) {
    w.speed = 0;
    return 0;
  }
  const by = w.speed * dt, from = w.d;
  let next: V3;
  if (auto) {
    const goal = w.route[0];
    // Corners are cut a little; the last stop isn't.
    if (angle(from, goal) < (w.route.length > 2 ? 0.05 : 0.012)) w.route.shift();
    next = around(from, goal, by, w.route.length === 1 && w.heading !== null);
    next = w.heading && w.route.length <= 1 ? next : pushOut(next);
    if (!w.route.length) w.speed *= 0.5;
  } else if (push > 0.1) {
    const heading = turned(from, w.look, Math.atan2(s.x, s.y));
    next = pushOut(step(from, heading, by));
    w.face = flat(from, blend(w.face, heading, 1 - Math.exp(-dt * 11)));
  } else next = pushOut(step(from, w.face, by));

  const moved = angle(from, next);
  if (auto && moved > 1e-6) w.face = flat(from, blend(w.face, towards(from, next), 1 - Math.exp(-dt * 8)));
  w.d = next;
  w.face = flat(next, w.face);
  w.look = flat(next, w.look);
  w.stride += moved;
  return moved;
}

/** The same, up in the air: faster, straight over everything, and slow to turn. */
export function fly(w: Walker, s: Steer, dt: number) {
  const push = Math.min(1, Math.hypot(s.x, s.y));
  if (push > 0.1) halt(w);
  const goal = w.route.at(-1), left = goal ? angle(w.d, goal) : 0;
  if (goal && left < 0.03) w.route = [];
  const want = w.route.length ? Math.min(FLY, 0.05 + left * 1.6) : push > 0.1 ? (s.run ? FLY * 1.8 : FLY) * push : 0;
  w.speed += (want - w.speed) * (1 - Math.exp(-dt * 2.4));
  if (w.speed < 0.002) return void (w.speed = 0);
  const heading = w.route.length ? towards(w.d, goal!) : push > 0.1 ? turned(w.d, w.look, Math.atan2(s.x, s.y)) : w.face;
  w.face = flat(w.d, blend(w.face, heading, 1 - Math.exp(-dt * 3.2)));
  const next = step(w.d, w.face, w.speed * dt);
  w.look = flat(next, w.look);
  w.face = flat(next, w.face);
  w.d = next;
}

/** Between two directions; if they're opposite, go round one side instead of standing still. */
export function blend(a: V3, b: V3, k: number): V3 {
  const near = dot(a, b) < -0.98 ? 0.03 : 0;
  return [a[0] + (b[0] - a[0]) * k + near * a[1], a[1] + (b[1] - a[1]) * k - near * a[0], a[2] + (b[2] - a[2]) * k + near];
}

// ---------------------------------------------------------------- the neighbours

export type Neighbour = { id: number; d: V3; face: V3; to: V3; wait: number; stride: number; cheer: number; greeted: number };

export function neighbours(n: number): Neighbour[] {
  const r = random(77);
  return Array.from({ length: n }, (_, id) => {
    // Nobody stands where the visitor starts.
    const d = at(-8 + (id * 340) / n + r() * 14, ROAD_LAT + (r() - 0.5) * 2.4);
    return { id, d, face: flat(d, cross(d, [0, 0, 1])), to: d, wait: r() * 4, stride: 0, cheer: 0, greeted: -99 };
  });
}

/** They stroll up and down the road, stop at doors, and wave when the visitor comes close. */
export function stroll(all: Neighbour[], w: Walker, t: number, dt: number, random = Math.random): Neighbour | null {
  let met: Neighbour | null = null;
  for (const n of all) {
    n.cheer = Math.max(0, n.cheer - dt);
    const near = angle(n.d, w.d);
    if (near < 0.1 && t - n.greeted > 25) {
      n.greeted = t;
      n.cheer = 2.4;
      n.wait = 2.6;
      met = n;
    }
    if (n.wait > 0) {
      n.wait -= dt;
      if (near < 0.16) n.face = flat(n.d, blend(n.face, towards(n.d, w.d), 1 - Math.exp(-dt * 7)));
      if (n.wait <= 0) {
        const lon = (Math.atan2(n.d[0], n.d[1]) * 180) / Math.PI + (random() < 0.5 ? -1 : 1) * (14 + random() * 40);
        n.to = at(lon, ROAD_LAT + (random() - 0.5) * 3);
      }
      continue;
    }
    const left = angle(n.d, n.to);
    if (left < 0.012) {
      n.wait = 1.5 + random() * 4;
      continue;
    }
    const by = Math.min(left, 0.05 * dt);
    // Along the road, so it bends with it instead of cutting the corner.
    const lon = Math.atan2(n.d[0], n.d[1]), gap = Math.atan2(n.to[0], n.to[1]) - lon;
    const way = Math.atan2(Math.sin(gap), Math.cos(gap));
    const lat = latOf(n.d) + (latOf(n.to) - latOf(n.d)) * Math.min(1, by / left);
    const next = at(((lon + clamp(way, -by, by) / Math.cos((lat * Math.PI) / 180)) * 180) / Math.PI, lat);
    if (angle(next, w.d) > 0.022) {
      if (angle(n.d, next) > 1e-6) n.face = flat(next, blend(n.face, towards(n.d, next), 1 - Math.exp(-dt * 6)));
      n.stride += angle(n.d, next);
      n.d = next;
    } else n.wait = 1.2;
  }
  return met;
}

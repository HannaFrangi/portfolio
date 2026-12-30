import { SOLID, type Solid } from "./garden";
import { LAKE, ROAD_LAT, angle, at, clamp, cross, dot, height, latOf, smooth, step, towards, unit, type V3 } from "./ground";
import { BODY, TREES, doorOf, flat, gateOf, local, random, spot, turned } from "./land";
import { PLACES, placeOf, type Place, type PlaceId } from "./places";
import type { Knock } from "./bump";

/**
 * Walking about on the planet, with no graphics in it: where the ground is, what's in the way, and
 * how to get from one door to another. The tests walk every route without opening a browser.
 */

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

export type Hit = { kind: "wall" | "tree" | Solid["kind"]; i: number };
/** How far up the big things reach, for whatever comes flying. */
const TALL_AS = { wall: 0.19, tree: 0.11 };

/**
 * Out of the walls, trunks and benches, sliding along them, and what was hit last. Only things taller than
 * `high` count. Someone on foot gets over a fence that way, or up on what can be stood on, and over nothing else.
 */
export function clear(d: V3, high = 0, onFoot = false): { d: V3; hit: Hit | null } {
  let at = d, hit: Hit | null = null;
  const feet = high;
  if (onFoot) high = 0;
  if (high < TALL_AS.wall)
    PLACES.forEach((p, i) => {
      if (dot(at, p.d) < 0.97) return;
      const { x, z } = local(p, at), w = p.walls;
      const side = w.side + BODY, back = w.back + BODY, front = w.front + BODY;
      if (Math.abs(x) >= side || z <= -back || z >= front) return;
      const out = [side - Math.abs(x), z + back, front - z], least = Math.min(...out);
      at = least === out[2] ? spot(p, x, front) : least === out[1] ? spot(p, x, -back) : spot(p, Math.sign(x || 1) * side, z);
      hit = { kind: "wall", i };
    });
  if (high < TALL_AS.tree * 1.35)
    TREES.forEach((t, i) => {
      const r = 0.007 * t.size + BODY;
      if (high > TALL_AS.tree * t.size || dot(at, t.d) <= 0.999 || angle(at, t.d) >= r) return;
      at = step(t.d, towards(t.d, at), r);
      hit = { kind: "tree", i };
    });
  for (const o of SOLID) {
    if (dot(at, o.d) <= 0.999 || (onFoot && o.kind === "fence" ? feet + 0.004 >= o.high : onFoot && o.top !== null ? feet + 0.003 >= o.edge : high >= o.high)) continue;
    const middle = nearestOf(o, at), r = o.r + BODY * 0.6;
    if (angle(at, middle) >= r) continue;
    at = step(middle, towards(middle, at), r);
    hit = { kind: o.kind, i: o.i };
  }
  return { d: at, hit };
}

const nearestOf = (o: Solid, d: V3) => (o.run ? step(o.d, o.run, clamp(dot(d, o.run), -o.half, o.half)) : o.d);
/** What's underfoot for someone whose feet are `feet` over the ground, and how high it is there. */
export function topAt(d: V3, feet: number): { high: number; on: Solid | null } {
  let high = 0, on: Solid | null = null;
  for (const o of SOLID) {
    if (o.top === null || dot(d, o.d) <= 0.999) continue;
    const far = angle(d, nearestOf(o, d)) / (o.r + BODY * 0.5);
    if (far >= 1) continue;
    const h = o.edge + (o.top - o.edge) * (1 - far * far);
    if (h > high && h < feet + 0.005) [high, on] = [h, o];
  }
  return { high, on };
}

/** The same for someone on foot, who stops at the water too. `feet` is how high they've jumped. */
export function tread(d: V3, feet = 0) {
  const shore = LAKE.r * 1.12;
  return clear(angle(d, LAKE.d) < shore ? step(LAKE.d, towards(LAKE.d, d), shore) : d, feet, true);
}
export const pushOut = (d: V3) => tread(d).d;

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
  /** What it's up against, and how fast it went into it. */
  hit: (Hit & { into: number; way: V3 }) | null;
  /** Stuck between two things on the way somewhere: seconds of sidestepping left, and to which side. */
  dodge: { t: number; side: 1 | -1 };
};
export type Steer = { x: number; y: number; run: boolean };

export const WALK = 0.125;
export const RUN = 0.24;
const FLY = 0.42;

export function newWalker(): Walker {
  // On the road, a short walk before RoboStars, with the first building just over the horizon.
  const d = at(-27, ROAD_LAT);
  const along = flat(d, cross(d, [0, 0, 1]));
  return { d, face: along, look: along, speed: 0, stride: 0, route: [], heading: null, hit: null, dodge: { t: 0, side: 1 } };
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
  // Fences are for jumping over.
  for (const o of SOLID) if (o.kind !== "fence" && dot(from, o.d) > 0.995) round.push([o.d, o.r + o.half + 0.012]);
  for (const [o, r] of round) {
    if (angle(next, o) >= r || angle(to, o) < r) continue;
    const out = towards(o, from), along = cross(o, out), way = dot(along, heading) >= -0.05 ? by / r : -by / r;
    next = step(o, unit([out[0] + along[0] * way, out[1] + along[1] * way, out[2] + along[2] * way]), r);
  }
  return next;
}

/** Things to jump over or onto. */
export const climbs = (kind: Hit["kind"]) => ["fence", "bench", "log", "rock", "mushroom"].includes(kind);

/** Is this the very thing it was sent to? Then it gets up on it instead of going round. */
export const bound = (w: Walker, hit: Hit) => {
  const goal = w.route.at(-1);
  return !!goal && hit.kind !== "fence" && climbs(hit.kind) && SOLID.some((o) => o.kind === hit.kind && o.i === hit.i && angle(nearestOf(o, goal), goal) < o.r);
};

/** One step. Returns how far it got, in radians. */
export function walk(w: Walker, s: Steer, dt: number, feet = 0) {
  let hit = null as Walker["hit"];
  w.hit = null;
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
  const go = (to: V3) => {
    const off = tread(to, feet), way = towards(from, to);
    // Wedged between two things, out of one is into the other: no further, then.
    if (off.hit && angle(tread(off.d, feet).d, off.d) > 1e-6) off.d = from;
    if (off.hit) w.hit = hit = { ...off.hit, way, into: w.speed * Math.max(0, -dot(way, towards(to, off.d))) };
    return off.d;
  };
  if (auto) {
    const goal = w.route[0];
    // Corners are cut a little; the last stop isn't.
    if (angle(from, goal) < (w.route.length > 2 ? 0.05 : 0.012)) w.route.shift();
    w.dodge.t = Math.max(0, w.dodge.t - dt);
    if (w.dodge.t) next = step(from, turned(from, towards(from, goal), w.dodge.side * 1.7), by);
    else next = around(from, goal, by, w.route.length === 1 && w.heading !== null);
    next = w.heading && w.route.length <= 1 ? next : go(next);
    if (!w.route.length) w.speed *= 0.5;
  } else if (push > 0.1) {
    const heading = turned(from, w.look, Math.atan2(s.x, s.y));
    next = go(step(from, heading, by));
    w.face = flat(from, blend(w.face, heading, 1 - Math.exp(-dt * 11)));
  } else next = go(step(from, w.face, by));

  const moved = angle(from, next);
  // Clicked on something that can't be stood on: this is as near as it gets.
  if (auto && !w.heading && hit && !climbs(hit.kind) && moved < by * 0.1 && w.route.length === 1 && angle(next, w.route[0]) < 0.05) w.route = [];
  if (auto && w.route.length && hit && hit.kind !== "fence" && !bound(w, hit) && moved < by * 0.15) w.dodge = { t: 0.35, side: w.dodge.side === 1 ? -1 : 1 };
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

export type Neighbour = { id: number; d: V3; face: V3; to: V3; wait: number; stride: number; cheer: number; greeted: number; knock: Knock | null };

export function neighbours(n: number): Neighbour[] {
  const r = random(77);
  return Array.from({ length: n }, (_, id) => {
    // Nobody stands where the visitor starts.
    const d = at(-8 + (id * 340) / n + r() * 14, ROAD_LAT + (r() - 0.5) * 2.4);
    return { id, d, face: flat(d, cross(d, [0, 0, 1])), to: d, wait: r() * 4, stride: 0, cheer: 0, greeted: -99, knock: null };
  });
}

/** They stroll up and down the road, stop at doors, and wave when the visitor comes close. */
export function stroll(all: Neighbour[], w: Walker, t: number, dt: number, random = Math.random): Neighbour | null {
  let met: Neighbour | null = null;
  for (const n of all) {
    if (n.knock) continue; // busy falling over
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
      // Whoever was knocked off the road finds a way back round what's in between.
      n.d = Math.abs(latOf(next) - ROAD_LAT) > 2.2 ? pushOut(next) : next;
    } else n.wait = 1.2;
  }
  return met;
}

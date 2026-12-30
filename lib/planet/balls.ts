import { PULL, knockOver } from "./bump";
import { LAKE, ROAD_LAT, angle, at, dot, smooth, step, towards, unit, type V3 } from "./ground";
import { BODY, flat } from "./land";
import { blend, clear, floor, type Hit, type Neighbour, type Walker } from "./walk";

/**
 * Balls to kick about, with no graphics in it. An ordinary kick rolls and bounces. A kick at a sprint sends
 * one over the horizon and all the way round the planet, and down on whoever kicked it.
 */

/** How big: its radius. */
export const BALL = 0.0105;
export type Ball = {
  id: number;
  d: V3;
  /** Along the ground, radians a second. */
  vel: V3;
  /** The height of its underside, and how fast that changes. */
  high: number;
  up: number;
  home: V3;
  /** On its way round: how far it has come, which way it's going, and how high it still was over the ground at the kick. */
  lap: { gone: number; way: V3; told: boolean } | null;
  /** Seconds since it was last kicked, and since it got lost. */
  kicked: number;
  lost: number;
};
export type Bounce = { kind: "kick" | "boot" | "bounce" | "splash" | "incoming" | "whack" | "bowl"; d: V3; hard: number; hit?: Hit; way?: V3 };

const HOP = 0.24; // how fast something has to go to round the bend: a sprint, not a walk
const ROUND = 1; // radians a second, on the way round
const TOP = 0.33; // over the roofs, the trees and the rail
const BACK = 0.012; // where it hits: the middle of the back, measured at the ball's underside
const WATER = -0.0158;
const WHEEZE = 1.15; // how far off you hear it coming

/** Along the road, and off to its side. The first is in view from the start, the second straight ahead. */
const LAIN: [number, number][] = [[-22.8, -1.8], [-11, 0], [21, 1.6], [44, -1.7], [96, 1.4], [146, -1.5], [205, 1.7], [264, -1.6], [325, 1.5]];

export function newBalls(): Ball[] {
  return LAIN.map(([lon, off], id) => {
    const d = at(lon, ROAD_LAT + off);
    return { id, d, home: d, vel: [0, 0, 0], high: floor(d), up: 0, lap: null, kicked: 9, lost: 0 };
  });
}

const size = (v: V3) => Math.hypot(v[0], v[1], v[2]);
const times = (v: V3, k: number): V3 => [v[0] * k, v[1] * k, v[2] * k];
const plus = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const wet = (d: V3) => angle(d, LAKE.d) < LAKE.r * 1.15 && floor(d) < WATER;
const under = (d: V3) => (wet(d) ? WATER - BALL * 0.7 : floor(d));

export function home(b: Ball) {
  Object.assign(b, { d: b.home, vel: [0, 0, 0], high: floor(b.home), up: 0, lap: null, lost: 0 });
}
/** It gives up on going round and drops. */
export function drop(b: Ball) {
  if (!b.lap) return;
  b.vel = times(b.lap.way, 0.3);
  b.up = 0;
  b.lap = null;
}

type Player = { w: Walker; /** Height of the feet over the ground; null when there's nobody to hit. */ feet: number | null };

export function rollBalls(balls: Ball[], { w, feet }: Player, all: Neighbour[], dt: number): Bounce[] {
  const said: Bounce[] = [];
  for (const b of balls) {
    b.kicked += dt;
    if (feet !== null && !b.lap) touch(b, w, feet, said);
    if (b.lap) round(b, w, feet, dt, said);
    else roll(b, dt, said);
    if (!b.lap && size(b.vel) > 0.26 && b.high - floor(b.d) < 0.03)
      for (const n of all)
        if (!n.knock && angle(n.d, b.d) < BALL + BODY) {
          knockOver(n, unit(b.vel), 0.2, 0.17);
          b.vel = times(b.vel, -0.25);
          b.up = 0.1;
          said.push({ kind: "bowl", d: n.d, hard: 1 });
        }
    // Out of sight and out of reach for a while: back to where it was.
    b.lost = angle(b.d, b.home) > 0.5 && angle(b.d, w.d) > 0.9 && !b.lap ? b.lost + dt : 0;
    if (b.lost > 12) home(b);
  }
  return said;
}

/** The visitor's feet. */
function touch(b: Ball, w: Walker, feet: number, said: Bounce[]) {
  const near = angle(b.d, w.d);
  if (near > BALL + BODY || b.kicked < 0.25 || Math.abs(b.high - floor(b.d) - feet) > BALL * 2) return;
  const out = near > 1e-5 ? towards(w.d, b.d) : w.face;
  if (w.speed < 0.03) {
    // Rolled up against somebody standing still.
    const into = dot(b.vel, out);
    if (into < 0) b.vel = plus(b.vel, out, -1.5 * into);
    b.d = step(w.d, out, BALL + BODY);
    return;
  }
  const way = flat(b.d, blend(w.face, out, 0.35));
  b.kicked = 0;
  // Only by hand: nobody on their way to a place gets one in the back.
  if (w.speed > HOP * 0.88 && !w.route.length) {
    b.lap = { gone: 0, way, told: false };
    b.vel = [0, 0, 0];
    said.push({ kind: "boot", d: b.d, hard: 1 });
    return;
  }
  b.vel = times(way, 0.06 + w.speed * 1.5);
  b.up = 0.02 + w.speed * 0.45;
  said.push({ kind: "kick", d: b.d, hard: w.speed / HOP });
}

/** Rolling, bouncing and floating. */
function roll(b: Ball, dt: number, said: Bounce[]) {
  if (!size(b.vel) && !b.up && b.high === under(b.d)) return;
  // In steps shorter than itself, so it can't get through a wall in between.
  const steps = Math.max(1, Math.ceil((size(b.vel) * dt) / (BALL * 0.7)), Math.ceil(dt / 0.02)), h = dt / steps;
  for (let i = 0; i < steps; i++) {
    const v = size(b.vel);
    let next = v ? step(b.d, times(b.vel, 1 / v), v * h) : b.d;
    const off = clear(next, b.high - floor(next));
    if (v) b.vel = times(flat(next, b.vel), v);
    if (off.hit) {
      const out = towards(next, off.d), into = dot(b.vel, out);
      if (into < 0) {
        b.vel = plus(b.vel, out, -1.6 * into);
        if (-into > 0.05) said.push({ kind: "bounce", d: next, hard: Math.min(1, -into * 2), hit: off.hit, way: times(out, -1) });
        // A mushroom gives back more than it gets.
        if (off.hit.kind === "mushroom") {
          b.vel = plus(b.vel, out, 0.3);
          b.up = 0.16;
        }
      }
      next = off.d;
      const still = size(b.vel);
      if (still) b.vel = times(flat(next, b.vel), still);
    }
    b.d = next;

    const ground = under(next);
    b.up -= PULL * h;
    b.high += b.up * h;
    const lying = b.high <= ground || (b.up <= 0 && b.high - ground < 0.0008);
    if (!lying) continue;
    b.high = ground;
    if (wet(next)) {
      if (b.up < -0.06) said.push({ kind: "splash", d: next, hard: Math.min(1, -b.up * 3) });
      b.up = 0;
      // It drifts ashore, where somebody can reach it.
      b.vel = plus(times(b.vel, Math.exp(-h * 2.5)), towards(LAKE.d, next), h * 0.12);
      continue;
    }
    if (b.up < -0.045) {
      said.push({ kind: "bounce", d: next, hard: Math.min(1, -b.up * 3) });
      b.up *= -0.58;
    } else b.up = 0;
    // Downhill, against the grass.
    const e = 0.004, x = flat(next, Math.abs(next[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1]), y: V3 = unit([next[1] * x[2] - next[2] * x[1], next[2] * x[0] - next[0] * x[2], next[0] * x[1] - next[1] * x[0]]);
    const here = floor(next), sx = (floor(step(next, x, e)) - here) / e, sy = (floor(step(next, y, e)) - here) / e;
    if (Math.hypot(sx, sy) > 0.12) b.vel = plus(plus(b.vel, x, -sx * PULL * h), y, -sy * PULL * h);
    const s = size(b.vel), slower = Math.max(0, s * Math.exp(-h * 0.9) - 0.022 * h);
    b.vel = s && slower > 0.002 ? times(b.vel, slower / s) : [0, 0, 0];
  }
}

/** Over the horizon and back. Past the far side it steers for whoever kicked it. */
function round(b: Ball, w: Walker, feet: number | null, dt: number, said: Bounce[]) {
  const steps = Math.ceil((ROUND * dt) / (BALL * 0.7)), by = (ROUND * dt) / steps;
  for (let i = 0; i < steps && b.lap; i++) {
    const { lap } = b, to = angle(b.d, w.d);
    let left = 9;
    if (lap.gone > Math.PI) {
      // The way it's already going, not back the way it came.
      const ahead = towards(b.d, w.d), same = dot(ahead, lap.way) > 0;
      left = same ? to : 2 * Math.PI - to;
      lap.way = flat(b.d, blend(lap.way, same ? ahead : times(ahead, -1), Math.min(1, by * (left < 1 ? 14 : 3))));
      if (left < WHEEZE && !lap.told && feet !== null) {
        lap.told = true;
        said.push({ kind: "incoming", d: b.d, hard: 1 });
      }
    }
    const next = step(b.d, lap.way, by);
    lap.way = flat(next, lap.way);
    lap.gone += by;
    const ground = floor(next), high = Math.max(BACK, TOP * smooth(0, 0.6, lap.gone) * smooth(0.04, 0.75, left));
    const { hit, d } = clear(next, high);
    b.d = d;
    b.high = ground + high;
    if (hit) {
      // Something was in the way, on the way up or down.
      const out = towards(next, d), into = dot(lap.way, out);
      b.vel = times(flat(d, plus(lap.way, out, -1.8 * Math.min(0, into))), 0.35);
      b.up = 0.06;
      b.lap = null;
      said.push({ kind: "bounce", d, hard: 1, hit, way: lap.way });
    } else if (left < BALL + BODY || lap.gone > 4 * Math.PI) {
      const caught = feet !== null && feet < BACK + BALL;
      // Off the back of a head it goes up and on ahead.
      b.vel = times(lap.way, caught ? 0.36 : 0.42);
      b.up = caught ? 0.17 : 0.02;
      b.lap = null;
      b.kicked = 0;
      if (caught) said.push({ kind: "whack", d, hard: 1 });
    }
  }
}

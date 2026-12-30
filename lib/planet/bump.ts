import { angle, smooth, step, towards, type V3 } from "./ground";
import { flat } from "./land";
import { blend, pushOut, tread, type Hit, type Neighbour, type Walker } from "./walk";

/** Running into each other. No graphics in it: who falls which way, for how long, and how it looks at any moment. */

/** How hard the planet pulls, the same for whoever jumps, falls or is a ball. */
export const PULL = 0.3456;

/** A shove or a fall. `lie` is how it ends: on the back (-), on the face (+), or still standing (0). */
export type Knock = { way: V3; speed: number; t: number; up: number; lie: number; turns: number; rest: number };

const RISE = 0.45; // seconds to get up
const ABOUT = 0.021; // two robots side by side
const air = (k: Knock) => (2 * k.up) / PULL;

/** Stepping aside, arms out. */
export const shove = (way: V3, speed: number): Knock => ({ way, speed, t: 0, up: 0.035, lie: 0, turns: 0, rest: 0.25 });
/** Head over heels, then a while on the ground seeing stars. */
export const bowl = (way: V3, speed: number, up: number): Knock => ({ way, speed, t: 0, up, lie: -1.4, turns: 1, rest: 1.9 });
/** Flat on the face, or the back if it came from the front, and quickly up again: this one is the visitor, who wants to get on. */
export const whack = (way: V3, behind: boolean): Knock => ({ way, speed: 0.2, t: 0, up: 0.075, lie: behind ? 1.45 : -1.4, turns: 0, rest: 0.45 });

/** Off a rock and onto the back. */
export const bonk = (way: V3): Knock => ({ way, speed: 0.13, t: 0, up: 0.07, lie: -1.4, turns: 0, rest: 0.4 });

export const flying = (k: Knock) => k.t < air(k);
export const over = (k: Knock) => k.t >= air(k) + k.rest + RISE;

/** How it looks: height off the ground, how far tipped over (radians), how far it has sunk onto its back, and whether it sees stars. */
export function poseOf(k: Knock) {
  const a = air(k), down = k.t >= a;
  if (!k.lie) return { high: down ? 0 : k.up * k.t - (PULL * k.t * k.t) / 2, pitch: -Math.sin(k.t * 17) * 0.3 * Math.exp(-k.t * 3.5), sink: 0, dizzy: false };
  const pitch = down ? k.lie * (1 - smooth(a + k.rest, a + k.rest + RISE, k.t)) : (k.lie + Math.sign(k.lie) * k.turns * Math.PI * 2) * (k.t / a);
  return {
    high: down ? 0 : k.up * k.t - (PULL * k.t * k.t) / 2,
    pitch,
    sink: Math.abs(Math.sin(pitch)) * smooth(a * 0.6, a, k.t),
    dizzy: down && k.t < a + k.rest + RISE * 0.4,
  };
}

/** Moves whoever was hit, and says what they ran into. They stay out of walls and water; it's over when `over(k)`. */
export function tumble(d: V3, k: Knock, dt: number, feet = 0) {
  const slide = flying(k) ? 1 : Math.exp(-(k.t - air(k)) * 7);
  const next = tread(step(d, k.way, k.speed * slide * dt), poseOf(k).high + feet);
  k.t += dt;
  k.way = flat(next.d, k.way);
  return next;
}

export type Bump = { kind: "shove" | "bowl" | "thud" | "up" | "crash"; d: V3; hit?: Hit; way?: V3 };

export function knockOver(n: Neighbour, way: V3, speed: number, up: number) {
  n.knock = bowl(flat(n.d, way), speed, up);
  n.face = flat(n.d, [-way[0], -way[1], -way[2]]); // backwards, looking at whoever did it
  n.wait = 0;
  n.cheer = 0;
}

/** The visitor against the robots, and flying robots against the rest. */
export function bump(all: Neighbour[], w: Walker, grounded: boolean, dt: number): Bump[] {
  const said: Bump[] = [];
  // Sent somewhere from the list, the visitor pushes past politely.
  const sprint = w.speed > 0.19 && !w.route.length;
  for (const n of all) {
    const near = angle(n.d, w.d);
    if (grounded && near < ABOUT && !n.knock?.lie) {
      const out = near > 1e-5 ? towards(w.d, n.d) : w.face;
      if (sprint) {
        knockOver(n, blend(w.face, out, 0.35), 0.24, 0.2);
        w.speed *= 0.7;
        said.push({ kind: "bowl", d: n.d });
      } else {
        if (!n.knock && w.speed > 0.03) {
          n.knock = shove(out, w.speed * 0.6);
          n.wait = 0;
          said.push({ kind: "shove", d: n.d });
        }
        n.d = pushOut(step(w.d, out, ABOUT));
        n.face = flat(n.d, n.face);
      }
    }
    const k = n.knock;
    if (!k) continue;
    const flew = flying(k);
    const { d, hit } = tumble(n.d, k, dt);
    n.d = d;
    n.face = flat(n.d, n.face);
    if (hit && k.lie && flew) said.push({ kind: "crash", d, hit, way: k.way });
    if (k.lie && flew) {
      if (!flying(k)) said.push({ kind: "thud", d: n.d });
      for (const o of all)
        if (o !== n && !o.knock && angle(o.d, n.d) < ABOUT && poseOf(k).high < 0.03) {
          knockOver(o, k.way, 0.17, 0.15);
          said.push({ kind: "bowl", d: o.d });
        }
    }
    if (!over(k)) continue;
    n.knock = null;
    n.wait = k.lie ? 2.4 : 1.2;
    if (k.lie) {
      // No hard feelings.
      n.cheer = 2.2;
      said.push({ kind: "up", d: n.d });
    }
  }
  return said;
}

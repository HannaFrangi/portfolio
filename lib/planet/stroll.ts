import { drop, home, newBalls, rollBalls, type Ball } from "./balls";
import { bonk, bump, over, tumble, whack, type Knock } from "./bump";
import { BUSHES, MUSHROOMS } from "./garden";
import { angle, at as spotAt, clamp, dot, smooth, step as along, towards, unit, type V3 } from "./ground";
import { PLACES, placeOf, type PlaceId } from "./places";
import { headFor, leaving, newVisitor, roomOf, stopAt, walkInside, type RoomId, type RoomPlan, type Visitor } from "./rooms";
import { TREES, flat, gateOf } from "./land";
import { bound, fly, halt, neighbours, newWalker, placeAt, pushOut, sendTo, sendToPoint, floor, standOutside, stroll, topAt, walk, type Hit, type Neighbour, type Steer, type Walker } from "./walk";

export type Moment = "step" | "door" | "meet" | "stop" | "launch" | "moo" | "beam" | "drop" | "jump" | "land" | "kick" | "boot" | "bounce" | "splash" | "incoming" | "whack" | "shove" | "bowl" | "thud" | "up" | "tree" | "rustle" | "rattle" | "clang" | "knock" | "bonk" | "boing";
/** Where it happened, and how hard (0..1). Left out when it's the visitor, or everywhere. */
export type Where = { d: V3; hard: number; what?: Shake };
/** Something that was hit and is still moving: which one, for how long, how hard (0..1), and which way it was pushed. */
export type Shake = { kind: Exclude<Hit["kind"], "wall"> | "bush"; i: number; t: number; hard: number; way: V3 };

/** What the page needs to redraw for. Everything that changes every frame stays out of it. */
export type View = {
  started: boolean;
  /** The room the visitor is in, or null outdoors. */
  room: RoomId | null;
  stop: string | null;
  /** The outdoor place they're standing at (the rocket, the empty plot). */
  at: PlaceId | null;
  /** Where they're walking to by themselves. */
  heading: PlaceId | null;
  /** Between outdoors and indoors: the screen is dark. */
  dark: boolean;
  seen: readonly PlaceId[];
  moved: boolean;
  /** Carried off, flying, or on the way down again. */
  ride: Ride["phase"] | null;
};

type Ride = { phase: "up" | "fly" | "down"; t: number; to?: V3 };
const UP = 2.6, DOWN = 1.7; // seconds in the beam
/** On the dark side, a long way from any road. */
const HIDEOUT = spotAt(-28, -40);
const HOME = { d: HIDEOUT, face: towards(HIDEOUT, [0, 0, 1]), speed: 0, ready: true, idle: 0 };

const [JUMP, PULL] = [4.4, 9.6]; // robot heights a second; it's a small planet, so they come down slowly
const TALL = 0.036; // one robot height
const EARSHOT = 0.7;
export const SHAKES = 1.9; // seconds until something stands still again
const SPRINT = 0.15; // straight into something at this speed is a crash
const SOUND: Record<Shake["kind"], Moment> = { tree: "tree", bush: "rustle", fence: "rattle", lamp: "clang", sign: "rattle", bench: "knock", log: "knock", rock: "knock", mushroom: "boing" };
const SPRING = [6.6, 9]; // robot heights a second off a mushroom: the first time, and at most

const FADE = 0.42; // seconds; matches .planet-dark in planet.css

/** One visit: who is where, and going in and out of doors. Rules only; the scenes draw it. */
export class Stroll {
  walker: Walker = newWalker();
  neighbours: Neighbour[];
  balls: Ball[] = newBalls();
  /** The visitor, hit by a ball. */
  knock: Knock | null = null;
  /** Nobody gets knocked over who asked for less motion. */
  calm = false;
  shakes: Shake[] = [];
  /** What the visitor is leaning on or standing in, so it only counts once, and since when they let go. */
  private against = { id: "", t: 0 };
  private brushed = new Set<string>();
  /** How hard the last mushroom threw the visitor, while they are still bouncing, and whether they have done anything since. */
  private spring = 0;
  private keen = false;
  visitor: Visitor = newVisitor();
  plan: RoomPlan | null = null;
  private steer: Steer = { x: 0, y: 0, run: false };
  time = 0;
  view: View = { started: false, room: null, stop: null, at: null, heading: null, dark: false, seen: [], moved: false, ride: null };
  /** Nobody mentions it. `here` once it's loaded, `ready` when it will take someone. */
  saucer = { ...HOME, here: false, heard: false };
  ride: Ride | null = null;
  /** How high the feet are, in robot heights, and how far through a flip (the second jump in the air). `count` is 0 while standing, on the ground or on something. */
  hop = { high: 0, speed: 0, count: 0, flip: 0 };
  /** Can this room be drawn yet? The walk waits in the dark until it can. */
  ready: (id: RoomId) => boolean = () => true;
  private pending: { run: () => void; t: number; room: RoomId | null } | null = null;
  private subs = new Set<() => void>();
  private ears = new Set<(m: Moment, where?: Where) => void>();
  private lastStep = 0;

  constructor(crowd = 9) {
    this.neighbours = neighbours(crowd);
  }

  subscribe = (f: () => void) => {
    this.subs.add(f);
    return () => void this.subs.delete(f);
  };
  snapshot = () => this.view;
  on(f: (m: Moment, where?: Where) => void) {
    this.ears.add(f);
    return () => void this.ears.delete(f);
  }
  private say(m: Moment, where?: Where) {
    if (where && angle(where.d, this.walker.d) > EARSHOT) return;
    this.ears.forEach((f) => f(m, where));
  }
  private set(change: Partial<View>) {
    if (Object.entries(change).every(([k, v]) => this.view[k as keyof View] === v)) return;
    this.view = { ...this.view, ...change };
    this.subs.forEach((f) => f());
  }

  push(steer: Steer) {
    this.steer = steer;
  }

  jump() {
    const { hop, view } = this;
    if (!view.started || view.dark || this.ride || this.knock || hop.count > 1) return;
    hop.count++;
    this.keen = true;
    hop.speed = hop.count === 1 ? JUMP : JUMP * 0.92;
    this.set({ moved: true });
    this.say("jump");
  }
  private fall(dt: number) {
    const { hop, walker: w } = this;
    if (!hop.count && !hop.high) return;
    // From where the feet were, so a long step can't fall past it.
    const { high, on } = this.plan || this.ride ? { high: 0, on: null } : topAt(w.d, hop.high * TALL), top = high / TALL;
    if (!hop.count) {
      if (on) return void (hop.high = top);
      Object.assign(hop, { count: 1, speed: 0 }); // stepped off
    }
    hop.high += hop.speed * dt;
    hop.speed -= PULL * dt;
    if (hop.count > 1) hop.flip = Math.min(1, hop.flip + dt * 1.7);
    if (hop.high > top || hop.speed > 0) return;
    hop.high = top;
    if (on?.kind === "mushroom" && !this.calm && !this.knock && this.boing(on.i, 1)) return;
    this.spring = 0;
    Object.assign(hop, { high: top, speed: 0, count: 0, flip: 0 });
    this.say("land");
  }
  /** Hit while up on something or in the air: down from there, not from the ground. */
  private dropped() {
    const { hop } = this;
    Object.assign(hop, { speed: 0, count: hop.high ? 1 : 0, flip: 0 });
  }
  /** Up off a mushroom: higher each time for whoever keeps at it, and less and less for whoever just stands there. */
  private boing(i: number, much: number) {
    const { spring, hop, steer } = this;
    const next = !spring ? SPRING[0] * much : this.keen || Math.hypot(steer.x, steer.y) > 0.1 ? Math.min(SPRING[1], spring * 1.17) : spring * 0.68;
    this.keen = false;
    if (next < 2.6) return false;
    this.spring = next;
    Object.assign(hop, { speed: next, count: 1, flip: 0 });
    this.shake("mushroom", i, next / SPRING[1], this.walker.face, this.walker.d);
    return true;
  }

  start() {
    this.set({ started: true });
  }

  /** Walks to a place, leaving the current room first. */
  goTo(id: PlaceId) {
    const { room } = this.view;
    if (this.pending || room === id) return;
    if (this.ride) {
      // It'll drop them off there.
      this.walker.route = [gateOf(placeOf(id))];
      this.walker.heading = id;
      return this.set({ heading: id });
    }
    const go = () => sendTo(this.walker, id);
    if (room) this.leave(go);
    else go();
    this.set({ heading: id, moved: true });
  }
  /** For people in a hurry: straight through the door. */
  jumpTo(id: PlaceId) {
    if (this.pending) return;
    if (this.ride) this.alight();
    if (roomOf(id)) return this.enter(id as RoomId);
    this.change(null, () => {
      this.plan = null;
      standOutside(this.walker, id);
      this.set({ room: null, stop: null });
    });
  }
  walkTo(d: V3) {
    sendToPoint(this.walker, d);
    this.set({ moved: true, heading: null });
  }
  walkInsideTo(x: number, z: number) {
    if (this.plan) headFor(this.plan, this.visitor, x, z);
  }
  /** Walks to one of the room's stops: 1 for the next, -1 for the one before. */
  step(by: 1 | -1) {
    const { plan, visitor: v } = this;
    if (!plan) return;
    const i = plan.stops.findIndex((s) => s.id === this.view.stop);
    const next = i >= 0 ? plan.stops[i + by] : plan.stops.find((s) => s.z < v.z);
    if (next) headFor(plan, v, next.x, next.z);
    else if (by > 0) headFor(plan, v, 0, -99);
  }

  /** Whatever the orange button does right now. */
  onward() {
    const { room, heading, dark, ride } = this.view;
    if (dark) return;
    if (ride === "fly") return this.land();
    if (room) this.step(1);
    else if (heading) this.jumpTo(heading);
  }

  private change(room: RoomId | null, run: () => void) {
    this.knock = null;
    this.balls.forEach((b) => b.lap && home(b));
    this.pending = { run, t: 0, room };
    this.set({ dark: true });
    this.say("door");
  }
  private enter(id: RoomId) {
    halt(this.walker);
    this.change(id, () => {
      this.plan = roomOf(id);
      this.visitor = newVisitor();
      standOutside(this.walker, id);
      // It doesn't wait at the door.
      Object.assign(this.saucer, HOME);
      const { seen } = this.view;
      this.set({ room: id, stop: null, at: null, heading: null, seen: seen.includes(id) ? seen : [...seen, id] });
    });
  }
  leave(then?: () => void) {
    const id = this.view.room;
    if (!id || this.pending) return;
    this.change(null, () => {
      this.plan = null;
      standOutside(this.walker, id);
      this.set({ room: null, stop: null });
      then?.();
    });
  }
  launch() {
    this.say("launch");
  }

  tick(dt: number) {
    this.time += dt;
    const { walker, visitor } = this;
    if (this.pending) {
      const p = this.pending;
      p.t += dt;
      if (p.t < FADE || (p.room && !this.ready(p.room))) return;
      this.pending = null;
      p.run();
      this.set({ dark: false });
      return;
    }
    this.fall(dt);
    const steer = this.view.started ? this.steer : { x: 0, y: 0, run: false };
    if (this.view.started && Math.hypot(steer.x, steer.y) > 0.1) this.set({ moved: true });

    if (this.plan) {
      walkInside(this.plan, visitor, steer, dt);
      this.footstep(visitor.stride / 0.63);
      const stop = stopAt(this.plan, visitor)?.id ?? null;
      if (stop !== this.view.stop) {
        this.set({ stop });
        if (stop) this.say("stop");
      }
      if (leaving(visitor)) this.leave();
      return;
    }

    if (this.ride) return this.carry(this.ride, steer, dt);
    if (!this.falling(dt)) walk(walker, steer, dt, this.hop.high * TALL);
    this.collide(dt);
    this.saucerWaits(dt);
    this.play(dt);
    this.footstep(walker.stride / 0.026);
    if (stroll(this.neighbours, walker, this.time, dt) && this.view.started) this.say("meet");
    if (!this.view.started) return;
    const p = placeAt(walker.d);
    if (p?.inside) return this.enter(p.id as RoomId);
    const at = p?.id ?? null;
    if (at && at !== this.view.at) {
      this.say("stop");
      const { seen } = this.view;
      if (!seen.includes(at)) this.set({ seen: [...seen, at] });
    }
    // Arrived where it was sent, unless it's still on the way past.
    if (at && walker.heading === at && angle(walker.d, PLACES.find((o) => o.id === at)!.d) < 0.075) halt(walker);
    this.set({ at, heading: walker.heading });
  }

  // ---------------------------------------------------------------- the saucer

  /** How far up the visitor is: 0 on the ground, 1 aboard. */
  get aloft() {
    const { ride } = this;
    return !ride ? 0 : ride.phase === "fly" ? 1 : ride.phase === "up" ? smooth(0.15, UP, ride.t) : 1 - smooth(0, DOWN, ride.t);
  }
  /** Back to the ground, wherever that is. */
  land() {
    if (this.ride?.phase !== "fly") return;
    let to = this.walker.d;
    // Somewhere open, or the first thing they see is the back of a tree.
    for (let i = 0; i < 8; i++) {
      const near = TREES.find((t) => angle(t.d, to) < 0.075);
      to = pushOut(near ? along(near.d, towards(near.d, to), 0.08) : to);
    }
    this.ride = { phase: "down", t: 0, to };
    this.walker.speed = 0;
    this.set({ ride: "down" });
    this.say("drop");
  }
  private alight() {
    this.ride = null;
    this.saucer.ready = false;
    this.saucer.idle = 0;
    this.set({ ride: null });
  }

  private saucerWaits(dt: number) {
    const { saucer: s, walker: w } = this, far = angle(s.d, w.d), home = angle(s.d, HIDEOUT);
    if (!s.here || !this.view.started) return;
    if (far > 0.075) s.ready = true;
    // Left somewhere, it goes back after a while.
    s.idle += dt;
    const back = home > 0.004 && s.idle > 7;
    s.speed += ((back ? Math.min(0.5, 0.02 + home) : 0) - s.speed) * (1 - Math.exp(-dt * 1.5));
    if (back) {
      const way = towards(s.d, HIDEOUT);
      s.d = along(s.d, way, Math.min(home, s.speed * dt));
      s.face = towards(s.d, HIDEOUT);
      if (home < 0.006) s.face = HOME.face;
    }
    if (far < 0.3 && !s.heard) this.say("moo");
    s.heard = far < 0.3;
    if (back || !s.ready || far > 0.03) return;
    halt(w);
    w.speed = 0;
    Object.assign(this.hop, { high: 0, speed: 0, count: 0, flip: 0 });
    this.ride = { phase: "up", t: 0 };
    this.knock = null;
    this.set({ ride: "up", moved: true, at: null, heading: null });
    this.say("beam");
  }

  private carry(ride: Ride, steer: Steer, dt: number) {
    const { walker: w, saucer: s } = this;
    ride.t += dt;
    const drift = (to: V3) => {
      w.d = along(w.d, towards(w.d, to), angle(w.d, to) * (1 - Math.exp(-dt * 4)));
      w.look = flat(w.d, w.look);
      w.face = flat(w.d, w.face);
    };
    if (ride.phase === "up") {
      drift(s.d);
      if (ride.t > UP) {
        this.ride = { phase: "fly", t: 0 };
        w.face = s.face;
        this.set({ ride: "fly" });
      }
    } else if (ride.phase === "fly") {
      const { heading } = w;
      fly(w, steer, dt);
      s.d = w.d;
      s.face = w.face;
      if (heading && !w.route.length && w.heading) this.land();
      this.set({ heading: w.heading });
    } else {
      drift(ride.to!);
      s.d = w.d;
      if (ride.t > DOWN) {
        const { heading } = w;
        this.alight();
        if (heading) sendTo(w, heading);
      }
    }
    stroll(this.neighbours, w, this.time, dt);
    this.play(dt);
  }

  // ---------------------------------------------------------------- balls, and who gets in their way

  /** Is the visitor on the way down, or on the way up again? */
  private falling(dt: number) {
    const { knock: k, walker: w } = this;
    if (!k) return false;
    w.speed = 0;
    w.d = tumble(w.d, k, dt, this.hop.high * TALL).d;
    w.hit = null;
    w.face = flat(w.d, w.face);
    w.look = flat(w.d, w.look);
    if (over(k)) this.knock = null;
    return true;
  }
  /** What the visitor walked into this moment. */
  private collide(dt: number) {
    const { walker: w, against } = this, { hit } = w, id = hit ? hit.kind + hit.i : "";
    if (!hit) {
      if (against.id && (against.t += dt) > 0.35) against.id = "";
      return;
    }
    against.t = 0;
    const auto = w.route.length > 0;
    // Over a fence, and up on something if that's where they're going.
    if (auto && !this.hop.count && (hit.kind === "fence" || bound(w, hit))) this.jump();
    if (hit.kind === "mushroom") return void (!auto && !this.calm && this.hop.speed <= 0 && hit.into > 0.02 && this.boing(hit.i, 1));
    if (id === against.id || hit.into < 0.02 || !this.view.started) return;
    against.id = id;
    this.shake(hit.kind, hit.i, hit.into / 0.23, hit.way, w.d);
    if (hit.into < SPRINT || auto || hit.kind === "wall") return;
    w.speed *= 0.25;
    if (hit.kind !== "rock" || this.calm) return;
    this.knock = bonk(flat(w.d, [-hit.way[0], -hit.way[1], -hit.way[2]]));
    w.face = flat(w.d, hit.way);
    this.dropped();
    this.say("bonk", { d: w.d, hard: 1 });
  }
  /** Sets something moving, unless it's a building or already moving harder than that. */
  private shake(kind: Shake["kind"] | "wall", i: number, hard: number, way: V3, d: V3) {
    if (kind === "wall") return;
    const what: Shake = { kind, i, t: 0, hard: clamp(hard, 0.15, 1), way }, was = this.shakes.find((s) => s.kind === kind && s.i === i);
    if (was && was.hard * Math.exp(-was.t * 3) > what.hard) return;
    this.say(SOUND[kind], { d, hard: what.hard, what });
    if (!this.calm) this.shakes = [...this.shakes.filter((s) => s !== was), what];
  }
  /** Whoever goes through a bush, and balls that go through the leaves of a tree. */
  private brush() {
    const { walker: w } = this, inside = new Set<string>();
    const by = (who: string, d: V3, way: V3, speed: number, high: number) => {
      const touch = (kind: "bush" | "tree", i: number) => {
        const id = `${who}-${kind}${i}`;
        inside.add(id);
        if (!this.brushed.has(id)) this.shake(kind, i, speed * 3, way, d);
      };
      if (high < 0.018) BUSHES.forEach((b, i) => dot(d, b.d) > 0.999 && angle(d, b.d) < b.size * 0.24 + 0.005 && touch("bush", i));
      else TREES.forEach((t, i) => dot(d, t.d) > 0.998 && high > 0.032 && high < 0.1 * t.size && angle(d, t.d) < 0.034 * t.size && touch("tree", i));
    };
    if (this.view.started && !this.ride && !this.knock && !this.calm && !w.route.length && w.speed > 0.03 && this.hop.speed <= 0) {
      const i = MUSHROOMS.findIndex((m) => dot(w.d, m.d) > 0.999 && angle(w.d, m.d) < m.size * 0.1 + 0.005 && this.hop.high * TALL < m.size * 0.2);
      if (i >= 0) this.boing(i, 0.8);
    }
    if (this.view.started && !this.ride && !this.knock && w.speed > 0.03) by("me", w.d, w.face, w.speed, this.hop.high * TALL);
    for (const b of this.balls) {
      const speed = b.lap ? 0.4 : Math.hypot(...b.vel);
      if (speed > 0.04) by(`ball${b.id}`, b.d, b.lap ? b.lap.way : unit(b.vel), speed, b.high - floor(b.d));
    }
    this.brushed = inside;
  }

  private play(dt: number) {
    const { walker: w, neighbours: all, knock, ride } = this;
    const here = this.view.started && !ride && !knock, feet = here ? this.hop.high * TALL : null;
    if (ride) this.balls.forEach(drop);
    for (const b of rollBalls(this.balls, { w, feet }, all, dt)) {
      this.say(b.kind, b.kind === "incoming" ? undefined : { d: b.d, hard: b.hard }); // that one is meant to be heard from afar
      if (b.hit) this.shake(b.hit.kind, b.hit.i, b.hard, b.way!, b.d);
      if (b.kind !== "whack" || this.calm) continue;
      const ball = this.balls.find((o) => o.d === b.d)!, way = flat(w.d, unit(ball.vel)), behind = dot(way, w.face) > 0;
      this.knock = whack(way, behind);
      w.face = behind ? way : flat(w.d, [-way[0], -way[1], -way[2]]);
      w.speed = 0;
      this.dropped();
    }
    for (const b of bump(all, w, here && this.hop.high * TALL < 0.02, dt)) {
      if (b.kind !== "crash") this.say(b.kind, { d: b.d, hard: 1 });
      else if (b.hit) this.shake(b.hit.kind, b.hit.i, 0.8, b.way!, b.d);
    }
    this.brush();
    for (const s of this.shakes) s.t += dt;
    if (this.shakes.some((s) => s.t > SHAKES)) this.shakes = this.shakes.filter((s) => s.t <= SHAKES);
  }

  private footstep(n: number) {
    const i = Math.floor(n);
    if (i === this.lastStep) return;
    if (i > this.lastStep && !this.hop.count) this.say("step");
    this.lastStep = i;
  }
}

import { angle, at as spotAt, smooth, step as along, towards, type V3 } from "./ground";
import { PLACES, placeOf, type PlaceId } from "./places";
import { headFor, leaving, newVisitor, roomOf, stopAt, walkInside, type RoomId, type RoomPlan, type Visitor } from "./rooms";
import { TREES, flat, gateOf } from "./land";
import { fly, halt, neighbours, newWalker, placeAt, pushOut, sendTo, sendToPoint, standOutside, stroll, walk, type Neighbour, type Steer, type Walker } from "./walk";

export type Moment = "step" | "door" | "meet" | "stop" | "launch" | "moo" | "beam" | "drop" | "jump" | "land";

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

const FADE = 0.42; // seconds; matches .planet-dark in planet.css

/** One visit: who is where, and going in and out of doors. Rules only; the scenes draw it. */
export class Stroll {
  walker: Walker = newWalker();
  neighbours: Neighbour[];
  visitor: Visitor = newVisitor();
  plan: RoomPlan | null = null;
  private steer: Steer = { x: 0, y: 0, run: false };
  time = 0;
  view: View = { started: false, room: null, stop: null, at: null, heading: null, dark: false, seen: [], moved: false, ride: null };
  /** Nobody mentions it. `here` once it's loaded, `ready` when it will take someone. */
  saucer = { ...HOME, here: false, heard: false };
  ride: Ride | null = null;
  /** Off the ground: how high, in robot heights, and how far through a flip (the second jump in the air). */
  hop = { high: 0, speed: 0, count: 0, flip: 0 };
  /** Can this room be drawn yet? The walk waits in the dark until it can. */
  ready: (id: RoomId) => boolean = () => true;
  private pending: { run: () => void; t: number; room: RoomId | null } | null = null;
  private subs = new Set<() => void>();
  private ears = new Set<(m: Moment) => void>();
  private lastStep = 0;

  constructor(crowd = 9) {
    this.neighbours = neighbours(crowd);
  }

  subscribe = (f: () => void) => {
    this.subs.add(f);
    return () => void this.subs.delete(f);
  };
  snapshot = () => this.view;
  on(f: (m: Moment) => void) {
    this.ears.add(f);
    return () => void this.ears.delete(f);
  }
  private say(m: Moment) {
    this.ears.forEach((f) => f(m));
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
    if (!view.started || view.dark || this.ride || hop.count > 1) return;
    hop.count++;
    hop.speed = hop.count === 1 ? JUMP : JUMP * 0.92;
    this.set({ moved: true });
    this.say("jump");
  }
  private fall(dt: number) {
    const { hop } = this;
    if (!hop.count) return;
    hop.high += hop.speed * dt;
    hop.speed -= PULL * dt;
    if (hop.count > 1) hop.flip = Math.min(1, hop.flip + dt * 1.7);
    if (hop.high > 0 || hop.speed > 0) return;
    Object.assign(hop, { high: 0, speed: 0, count: 0, flip: 0 });
    this.say("land");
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
    walk(walker, steer, dt);
    this.saucerWaits(dt);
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
  }

  private footstep(n: number) {
    const i = Math.floor(n);
    if (i === this.lastStep) return;
    if (i > this.lastStep && !this.hop.count) this.say("step");
    this.lastStep = i;
  }
}

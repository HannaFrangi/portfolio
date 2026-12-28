import { angle, type V3 } from "./ground";
import { PLACES, type PlaceId } from "./places";
import { headFor, leaving, newVisitor, roomOf, stopAt, walkInside, type RoomId, type RoomPlan, type Visitor } from "./rooms";
import { halt, neighbours, newWalker, placeAt, sendTo, sendToPoint, standOutside, stroll, walk, type Neighbour, type Steer, type Walker } from "./walk";

export type Moment = "step" | "door" | "meet" | "stop" | "launch";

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
};

const FADE = 0.42; // seconds; matches .planet-dark in planet.css

/** One visit: who is where, and going in and out of doors. Rules only; the scenes draw it. */
export class Stroll {
  walker: Walker = newWalker();
  neighbours: Neighbour[];
  visitor: Visitor = newVisitor();
  plan: RoomPlan | null = null;
  private steer: Steer = { x: 0, y: 0, run: false };
  time = 0;
  view: View = { started: false, room: null, stop: null, at: null, heading: null, dark: false, seen: [], moved: false };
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

  start() {
    this.set({ started: true });
  }

  /** Walks to a place, leaving the current room first. */
  goTo(id: PlaceId) {
    const { room } = this.view;
    if (this.pending || room === id) return;
    const go = () => sendTo(this.walker, id);
    if (room) this.leave(go);
    else go();
    this.set({ heading: id, moved: true });
  }
  /** For people in a hurry: straight through the door. */
  jumpTo(id: PlaceId) {
    if (this.pending) return;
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

    walk(walker, steer, dt);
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

  private footstep(n: number) {
    const i = Math.floor(n);
    if (i === this.lastStep) return;
    if (i > this.lastStep) this.say("step");
    this.lastStep = i;
  }
}

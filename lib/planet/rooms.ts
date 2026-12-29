import { certificates, currently, education, experience, person, steam, toolkit, type Project } from "@/lib/content";
import plan from "./rooms.json";
import { clamp } from "./ground";
import { mail, placeOf, type PlaceId } from "./places";
import type { Steer } from "./walk";

/**
 * The halls inside the buildings: where the walls and furniture are (from blender/rooms.py), what
 * there is to stop at, and how to walk about in there. Plain numbers, no graphics. The front door
 * is at z = 0 and the way out at the far end, z = -LENGTH.
 */
export type RoomId = keyof typeof plan.rooms;
export type Screen = { id: string; x: number; y: number; z: number; turn: number; w: number; h: number; r: number; tilt?: number };
export type Sign = { text: string; x: number; y: number; z: number; turn: number; h: number; color: string };
export type Stop = { id: string; x: number; z: number; look: number[] };
export type Pane = { x: number; y: number; z: number; w: number; h: number };
export type RoomPlan = {
  screens: Screen[];
  signs: Sign[];
  bots: { x: number; z: number; turn: number }[];
  stops: Stop[];
  blocks: number[][];
  windows: Pane[];
  /** Which way the sun is, and what the floor is made of. */
  sun: number[];
  floor: "planks" | "checker";
  gate?: number;
};

export const [WIDTH, LENGTH, HEIGHT] = plan.size;
export const DOOR = plan.door;
const [DOOR_WIDTH] = DOOR;
/** How much darker than life the light was baked. */
export const DIM = plan.dim;
export const roomOf = (id: PlaceId): RoomPlan | null => (plan.rooms as unknown as Record<string, RoomPlan>)[id] ?? null;

// ---------------------------------------------------------------- what the stops say

export type Link = { label: string; href: string };
export type Words = { title: string; sub?: string; lines: string[]; tags?: string[]; links?: Link[] };

const site = (p: Project): Link[] => (p.href ? [{ label: `Open ${p.hrefLabel}`, href: p.href }] : []);
const part = (p: Project): Words => ({ title: "My part", lines: [`${p.role}.`], tags: p.stack, links: site(p) });

/** Everything here comes from lib/content.ts, so the walk and the regular page can't disagree. */
const WORDS: Record<RoomId, (p: Project) => Record<string, Words>> = {
  robostars: (p) => ({
    site: { title: p.name, sub: p.kind, lines: [p.summary, p.points[0]], links: site(p) },
    dashboard: { title: "The dashboard", lines: [p.points[1]], tags: p.stack },
    roles: { title: "Who gets in where", lines: [p.points[2], `${p.role}.`], links: site(p) },
  }),
  thebooker: (p) => ({
    web: { title: p.name, sub: p.kind, lines: [p.points[0]], links: site(p) },
    booking: { title: "What it does", lines: [p.summary] },
    app: { title: "The app", sub: p.live, lines: [p.points[1], `${p.role}.`], tags: p.stack, links: p.links },
  }),
  sms: (p) => ({
    phones: { title: p.name, sub: p.kind, lines: [p.summary], links: site(p) },
    site: { title: "The same site on a big screen", lines: ["The real site, scrolling by itself."], links: site(p) },
    part: part(p),
  }),
  homeroots: (p) => ({
    site: { title: p.name, sub: p.kind, lines: [p.summary], links: site(p) },
    images: { title: "Lots of pictures, still quick", lines: ["These three are straight from the site. Image optimization is what keeps a page like this fast."] },
    part: part(p),
  }),
  reevu: (p) => ({
    business: { title: p.name, sub: p.kind, lines: [p.points[0], "Reevu isn't public yet, so both screens in here are drawings of it."] },
    admin: { title: "The other dashboard", lines: [p.points[1]] },
    part: part(p),
  }),
  about: () => ({
    hello: {
      title: `Hi, I'm ${person.first}`,
      sub: `${person.role}, ${person.location}`,
      lines: ["I build web and mobile apps, and the admin dashboards behind them."],
      links: [{ label: "Open my CV", href: person.cv }, { label: "LinkedIn", href: person.linkedin }, { label: "GitHub", href: person.github }],
    },
    path: { title: "So far", lines: [...experience, ...education.map((e) => ({ role: e.title, ...e }))].map((e) => `${e.role}, ${e.place}. ${e.period}.`) },
    tools: { title: "Toolkit", lines: toolkit.map((t) => `${t.group}: ${t.items.join(", ")}.`) },
    now: {
      title: "Right now",
      lines: [...currently.map((c) => `${c.label}: ${c.value.charAt(0).toLowerCase()}${c.value.slice(1)}.`), `Certificates: ${certificates.join(", ")}. ${steam} too.`],
      links: [{ label: "Email me", href: mail("Hello from your planet") }],
    },
  }),
};

export function wordsFor(id: RoomId, stop: string): Words {
  return WORDS[id](placeOf(id).project as Project)[stop];
}

/** What the two outdoor places say when you stand at them. */
export const OUTDOORS: Partial<Record<PlaceId, Words>> = {
  contact: {
    title: "Say hi",
    lines: [`Got something you want built, or just want to talk about it? ${person.email}`],
    links: [{ label: "Email me", href: mail("Hello from your planet") }, { label: "LinkedIn", href: person.linkedin }, { label: "GitHub", href: person.github }, { label: "Open my CV", href: person.cv }],
  },
  plot: {
    title: "Nobody's here yet",
    lines: ["This spot is free. It could be your project."],
    links: [{ label: "Ask for the spot", href: mail("A project for the empty plot") }],
  },
};

// ---------------------------------------------------------------- walking inside

const BODY = 0.42;
export const PACE = 3.1;
const HURRY = 5.4;

export type Visitor = {
  x: number;
  z: number;
  /** Which way the robot faces and the camera looks: 0 is down the hall, away from the front door. */
  face: number;
  look: number;
  speed: number;
  stride: number;
  route: [number, number][];
};

export const newVisitor = (): Visitor => ({ x: 0, z: -1.2, face: 0, look: 0, speed: 0, stride: 0, route: [[0, -3.6]] });

/** Keeps to the hall and off the furniture; slides along whatever it touches. */
export function pushOff(room: RoomPlan, x: number, z: number): [number, number] {
  const side = WIDTH / 2 - BODY - 0.1;
  for (let i = 0; i < 2; i++) {
    for (const [bx, bz, hw, hd] of room.blocks) {
      const w = hw + BODY, d = hd + BODY, dx = x - bx, dz = z - bz;
      if (Math.abs(dx) >= w || Math.abs(dz) >= d) continue;
      if (w - Math.abs(dx) < d - Math.abs(dz)) x = bx + Math.sign(dx || 1) * w;
      else z = bz + Math.sign(dz || 1) * d;
    }
    x = clamp(x, -side, side);
  }
  // Only the doorways lead past the end walls.
  const inDoor = Math.abs(x) < DOOR_WIDTH / 2 - 0.2;
  return [x, clamp(z, -LENGTH + (inDoor ? -0.4 : 0.6), inDoor ? 0.4 : -0.6)];
}

/** Sends the visitor somewhere, down the middle of the hall when it's far. */
export function headFor(room: RoomPlan, v: Visitor, x: number, z: number) {
  const [tx, tz] = pushOff(room, x, z);
  const far = Math.abs(tz - v.z) > 2.2;
  v.route = far ? [[0, v.z + Math.sign(tz - v.z) * Math.min(1.2, Math.abs(v.x))], [0, tz - Math.sign(tz - v.z) * Math.min(1.2, Math.abs(tx))], [tx, tz]] : [[tx, tz]];
}

export const turnBetween = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

export function walkInside(room: RoomPlan, v: Visitor, s: Steer, dt: number) {
  const push = Math.min(1, Math.hypot(s.x, s.y));
  if (push > 0.1) v.route = [];
  let heading = v.look + Math.atan2(s.x, s.y), want = push > 0.1 ? (s.run ? HURRY : PACE) * push : 0;
  if (v.route.length) {
    const [tx, tz] = v.route[0];
    const left = Math.hypot(tx - v.x, tz - v.z);
    if (left < (v.route.length > 1 ? 0.5 : 0.12)) v.route.shift();
    heading = Math.atan2(tx - v.x, -(tz - v.z));
    want = v.route.length ? Math.min(PACE * 1.25, 1.2 + left * 3) : 0;
  }
  v.speed += (want - v.speed) * (1 - Math.exp(-dt * 10));
  if (v.speed < 0.04) return void (v.speed = 0);
  if (want > 0) v.face += turnBetween(v.face, heading) * (1 - Math.exp(-dt * 11));
  const by = v.speed * dt, way = want > 0 ? heading : v.face;
  const [x, z] = pushOff(room, v.x + Math.sin(way) * by, v.z - Math.cos(way) * by);
  const moved = Math.hypot(x - v.x, z - v.z);
  // Walking into something: give up on getting there instead of marching on the spot.
  if (v.route.length && moved < by * 0.05) v.route = [];
  v.x = x;
  v.z = z;
  v.stride += moved;
}

/** Through one of the doors? */
export const leaving = (v: Visitor): "front" | "back" | null => (v.z > 0.1 ? "front" : v.z < -LENGTH - 0.1 ? "back" : null);

/** The stop the visitor is at, if any. */
export function stopAt(room: RoomPlan, v: Visitor): Stop | null {
  let best: Stop | null = null, near = 2.9;
  for (const s of room.stops) {
    const d = Math.hypot((s.x - v.x) * 0.55, s.z - v.z);
    if (d < near) [best, near] = [s, d];
  }
  return best;
}

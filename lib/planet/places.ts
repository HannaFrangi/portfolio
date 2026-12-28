import { featured, person, works, type Project } from "@/lib/content";
import { at, towards, type V3 } from "./ground";

export type PlaceId = "robostars" | "thebooker" | "sms" | "homeroots" | "reevu" | "about" | "contact" | "plot";

export type Place = {
  id: PlaceId;
  /** What the sign says. */
  name: string;
  /** Its name in world.glb. */
  node: string;
  d: V3;
  /** Which way its front faces: a tangent at `d`. */
  front: V3;
  /** Turned round from how Blender placed it, so its door faces the road and not the lake. */
  flip?: boolean;
  /** The plinth: its radius (radians), and how high its flat top is over the ground at the middle. */
  pad: number;
  top: number;
  /** The walls, in radians from the middle: to the sides, to the back, and to the front. */
  walls: { side: number; back: number; front: number };
  /** Where the door is along the front (to the right, seen from outside). */
  door: number;
  /** Can you walk in, or do you stop outside? */
  inside: boolean;
  project?: Project;
};

const project = (id: string) => [featured, ...works].find((p) => p.id === id);
const place = (id: PlaceId, name: string, node: string, lon: number, lat: number, rest: Omit<Place, "id" | "name" | "node" | "d" | "front" | "project">): Place => {
  const d = at(lon, lat);
  return { id, name, node: `at_${node}`, d, front: towards(d, [0, 0, rest.flip ? -1 : 1]), project: project(id), ...rest };
};
const RIM = { pad: 0.166, top: 0.002, inside: true };

/** Clockwise along the road, starting where the visitor does, then the two up on the hills. */
export const PLACES: Place[] = [
  place("robostars", "RoboStars", "robostars", 0, 0, { ...RIM, walls: { side: 0.105, back: 0.088, front: 0.052 }, door: 0 }),
  place("thebooker", "TheBooker", "booker", 60, 0, { ...RIM, walls: { side: 0.1, back: 0.09, front: 0.076 }, door: 0.022 }),
  place("sms", "SMS Cleaning", "cleaning", 120, 0, { ...RIM, walls: { side: 0.105, back: 0.09, front: 0.05 }, door: 0.022 }),
  place("homeroots", "HomeRoots", "homeroots", 180, 0, { ...RIM, walls: { side: 0.105, back: 0.09, front: 0.06 }, door: 0 }),
  place("reevu", "Reevu", "reevu", 240, 0, { ...RIM, walls: { side: 0.105, back: 0.09, front: 0.07 }, door: 0 }),
  place("about", "About me", "observatory", 28, 47, { flip: true, pad: 0.128, top: 0.012, inside: true, walls: { side: 0.075, back: 0.072, front: 0.07 }, door: 0 }),
  place("contact", "Say hi", "launchpad", 208, 45, { flip: true, pad: 0.13, top: 0.0135, inside: false, walls: { side: 0.034, back: 0.034, front: 0.034 }, door: 0 }),
  place("plot", "Your project", "plot", 300, 0, { ...RIM, inside: false, walls: { side: 0.075, back: 0.09, front: 0.012 }, door: 0 }),
];

export const placeOf = (id: PlaceId) => PLACES.find((p) => p.id === id)!;
export const mail = (subject: string) => `mailto:${person.email}?subject=${encodeURIComponent(subject)}`;

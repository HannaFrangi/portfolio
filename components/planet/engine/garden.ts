import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { LAKE, RAIL_LAT, angle, at, height, step, type V3 } from "@/lib/planet/ground";
import { BENCHES, BOUNCERS, BUSHES, FENCES, KERB, KINDS, LAMPS, LILIES, LOGS, MUSHROOMS, REEDS, ROCKS, SIGNS, kindOf, wild, type Plant } from "@/lib/planet/garden";
import { TREES, flat } from "@/lib/planet/land";
import { Crowd, meshNamed, plain, stand, type Assets } from "./parts";
import type { Shake } from "@/lib/planet/stroll";
import { bulbMaterial, leafMaterial, meadowMaterial, paintedMaterial, postMaterial, railMaterial } from "./shade";

const TREE = 0.128;
const WATER = -0.0158; // the lake's surface
const SIGHT = 0.95; // how far round the planet anything is drawn from the ground

/** `slot` is its number among the ones being drawn, or -1. */
type Placed = { d: V3; m: THREE.Matrix4; tint: THREE.Color; slot: number };
type Bed = { crowd: Crowd; plants: Placed[]; sight: number; small: boolean };

/** How far each kind tips over when it's hit (radians), and how fast it swings. */
const SWING: Record<Shake["kind"], [number, number]> = { tree: [0.13, 15], bush: [0.4, 21], fence: [0.2, 26], lamp: [0.12, 15], sign: [0.34, 24], bench: [0.05, 30], log: [0.04, 30], rock: [0.03, 34], mushroom: [0.42, 19] };
/** When a lamp that was hit is out, in seconds. Three blinks at most: more than that a second is bad for some eyes. */
const OUT = [[0.03, 0.16], [0.42, 0.52], [0.8, 1.15]];
const DARK = new THREE.Color(0.06, 0.06, 0.06);

/** Everything that grows or stands along the way. From the ground, only what's this side of the horizon is drawn. */
export class Garden {
  group = new THREE.Group();
  private beds: Bed[] = [];
  /** Where everything that can shake is drawn: a lamp is a post and a bulb. */
  private named = new Map<string, { bed: Bed; p: Placed; bulb: boolean }[]>();
  private moving = new Set<string>();
  private turn = new THREE.Matrix4();
  private axis = new THREE.Vector3();
  private m = new THREE.Matrix4();
  private seen: V3 | null = null;
  private from = 0;

  constructor({ garden }: Assets, { low, reduced }: { low: boolean; reduced: boolean }) {
    const shape = (name: string) => plain(meshNamed(garden, name)!);
    const leaves = leafMaterial(!reduced), solid = paintedMaterial(), m = new THREE.Matrix4();
    const bed = (geometry: THREE.BufferGeometry, material: THREE.Material, plants: Plant[], o: { sink?: number; level?: number; shadow?: boolean; sight?: number; small?: boolean; tint?: (k: number, c: THREE.Color) => void; name?: (i: number) => string; bulb?: boolean } = {}) => {
      const crowd = new Crowd(geometry, material, Math.max(1, plants.length), o.shadow ?? true);
      crowd.mesh.receiveShadow = true;
      const placed = plants.map(({ d, size, turn, face, tint = 0.5 }) => {
        const c = new THREE.Color(1, 1, 1);
        o.tint?.(tint, c);
        return { d, m: stand(m, d, face ?? null, size, o.level ?? height(d) - (o.sink ?? 0.0015), turn).clone(), tint: c, slot: -1 };
      });
      const made: Bed = { crowd, plants: placed, sight: o.sight ?? SIGHT, small: o.small ?? false };
      this.beds.push(made);
      if (o.name) placed.forEach((p, i) => this.named.set(o.name!(i), [...(this.named.get(o.name!(i)) ?? []), { bed: made, p, bulb: o.bulb ?? false }]));
      this.group.add(crowd.mesh);
    };
    // No two trees quite the same green.
    const vary = (k: number, c: THREE.Color) => c.setRGB(0.9 + k * 0.22, 0.94 + ((k * 7.3) % 1) * 0.12, 0.86 + ((k * 3.7) % 1) * 0.2);

    KINDS.forEach((name, i) => {
      const these = TREES.flatMap((t, k) => (kindOf(t) === i ? [k] : []));
      bed(shape(name), leaves, these.map((k) => TREES[k]).map((t) => ({ d: t.d, size: TREE * t.size * (i === 1 ? 1.1 : 1), turn: t.turn, tint: (t.turn * 5.7) % 1 })), { sink: 0.003, sight: 1.15, tint: vary, name: (k) => `tree${these[k]}` });
    });
    for (const bloom of [false, true]) {
      const these = BUSHES.flatMap((p, k) => (p.tint! >= 0.62 === bloom ? [k] : []));
      bed(shape(bloom ? "bush_bloom" : "bush"), leaves, these.map((k) => BUSHES[k]), { sink: 0.004, tint: vary, small: low, name: (k) => `bush${these[k]}` });
    }
    bed(shape("reeds"), leaves, REEDS, { sink: 0.002, tint: vary, shadow: false });
    const grey = (k: number, c: THREE.Color) => c.setScalar(0.72 + k * 0.3);
    bed(shape("stone_a"), solid, ROCKS, { sink: 0.002, tint: grey, name: (i) => `rock${i}` });
    bed(shape("stone_b"), solid, KERB, { sink: 0.002, tint: grey, small: true });
    bed(shape("mushrooms"), solid, MUSHROOMS, { shadow: false, sight: 0.6, small: true, name: (i) => `mushroom${i}` });
    bed(shape("mushrooms"), solid, BOUNCERS, { small: true, name: (i) => `mushroom${MUSHROOMS.length + i}` });
    bed(shape("log"), solid, LOGS, { small: true, name: (i) => `log${i}` });
    bed(shape("bench"), solid, BENCHES, { small: true, name: (i) => `bench${i}` });
    bed(shape("signpost"), solid, SIGNS, { small: true, name: (i) => `sign${i}` });
    bed(shape("fence"), solid, FENCES, { small: true, name: (i) => `fence${i}` });
    bed(shape("lilypads"), solid, LILIES, { level: WATER, shadow: false });
    const lamps = LAMPS.map((d) => ({ d, size: 0.108, turn: 0 }));
    bed(shape("lamp"), postMaterial(), lamps, { sight: 1.1, name: (i) => `lamp${i}` });
    bed(shape("lamp_glow"), bulbMaterial(), lamps, { sight: 1.1, shadow: false, name: (i) => `lamp${i}`, bulb: true });
    bed(flower(), meadowMaterial(), wild(low ? 420 : 1700), { sink: 0.0006, shadow: false, sight: 0.55, small: true, tint: (k, c) => c.set(WILD[Math.floor(k * WILD.length)]) });

    this.group.add(...rail(railMaterial()));
  }

  /** Leaves out whatever is round the back of the planet, and from high up whatever is too small to see. */
  update(camera: THREE.Vector3) {
    const r = camera.length(), here: V3 = [camera.x / r, camera.y / r, camera.z / r];
    if (this.seen && angle(here, this.seen) < 0.035 && Math.abs(r - this.from) < 0.06) return;
    this.seen = here;
    this.from = r;
    const horizon = Math.acos(Math.min(1, 1 / r)), further = Math.max(0, horizon - 0.34);
    for (const { crowd, plants, sight, small } of this.beds) {
      const reach = Math.min(sight + further, horizon + 0.42);
      crowd.begin();
      for (const p of plants) p.slot = (!small || r < 1.9) && angle(p.d, here) < reach ? crowd.add(p.m, p.tint) : -1;
      crowd.end();
    }
  }

  /** Swings whatever was hit about its foot, and squashes mushrooms. `lamps` are the pools of light on the ground, one for each. */
  shake(shakes: Shake[], lamps: THREE.Vector3[]) {
    const { m, turn, axis } = this, still = new Set(this.moving);
    this.moving.clear();
    for (const s of shakes) {
      const id = s.kind + s.i;
      still.delete(id);
      this.moving.add(id);
      const [far, fast] = SWING[s.kind], a = far * s.hard * Math.exp(-s.t * 3) * Math.sin(s.t * fast);
      const out = s.kind === "lamp" && s.hard > 0.5 && OUT.some(([from, to]) => s.t > from && s.t < to);
      for (const { bed, p, bulb } of this.named.get(id) ?? []) {
        if (p.slot < 0) continue;
        if (s.kind === "mushroom") {
          // Squashed flat first, then tall, then flat again.
          const flat = far * s.hard * Math.exp(-s.t * 4) * Math.cos(s.t * fast);
          bed.crowd.set(p.slot, m.copy(p.m).scale(axis.set(1 + flat * 0.45, 1 - flat, 1 + flat * 0.45)));
          continue;
        }
        axis.set(...p.d).cross(new THREE.Vector3(...s.way)).normalize();
        const foot = new THREE.Vector3().setFromMatrixPosition(p.m);
        bed.crowd.set(p.slot, m.copy(p.m).setPosition(0, 0, 0).premultiply(turn.makeRotationAxis(axis, a)).setPosition(foot), bulb ? (out ? DARK : p.tint) : undefined);
      }
      if (s.kind === "lamp") lamps[s.i].set(...(out ? ([0, 0, 0] as const) : LAMPS[s.i]));
    }
    for (const id of still) {
      for (const { bed, p } of this.named.get(id) ?? []) if (p.slot >= 0) bed.crowd.set(p.slot, p.m, p.tint);
      if (id.startsWith("lamp")) lamps[+id.slice(4)].set(...LAMPS[+id.slice(4)]);
    }
  }
}

const WILD = ["#ffffff", "#ffd84f", "#ff8f6b", "#b79bff", "#ff9ec4", "#fff1c9", "#8fb4ff"];

/** Five petals, a middle and a stalk: few enough triangles to have a meadow full of them. */
function flower() {
  const petals = Array.from({ length: 5 }, (_, i) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute([0.05, 0.96, 0, 0.3, 1.02, -0.2, 0.62, 0.93, 0, 0.05, 0.96, 0, 0.62, 0.93, 0, 0.3, 1.02, 0.2], 3));
    return paintAll(g.rotateY((i / 5) * Math.PI * 2 + 0.2), "#ffffff", [0, 1, 0]);
  });
  const flat = (g: THREE.BufferGeometry) => {
    const out = g.toNonIndexed();
    out.deleteAttribute("uv");
    return out;
  };
  const middle = paintAll(flat(new THREE.ConeGeometry(0.17, 0.12, 6)).translate(0, 1.03, 0), "#f3a93c", [0, 1, 0]);
  const stalk = paintAll(flat(new THREE.CylinderGeometry(0.03, 0.05, 1, 3, 1, true)).translate(0, 0.5, 0), "#6f9440", [0, 1, 0]);
  return mergeGeometries([...petals, middle, stalk])!;
}

function paintAll(g: THREE.BufferGeometry, color: string, normal?: V3) {
  const n = g.getAttribute("position").count, c = new THREE.Color(color);
  g.setAttribute("color", new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [c.r, c.g, c.b]).flat(), 3));
  if (normal) g.setAttribute("normal", new THREE.Float32BufferAttribute(Array.from({ length: n }, () => normal).flat(), 3));
  return g;
}

/** The monorail: one slim beam all the way round, with a stripe, on slender legs. */
function rail(material: THREE.Material) {
  // The beam's outline, going round: across, up, and its colour.
  const W = 0.0105, H = 0.0085, white = new THREE.Color("#f3efe4"), stripe = new THREE.Color("#e0703a"), under = new THREE.Color("#a9aba1");
  const outline: [number, number, THREE.Color][] = [[-W * 0.72, H, white], [W * 0.72, H, white], [W, H * 0.6, white], [W, H * 0.12, stripe], [W, -H * 0.5, stripe], [W * 0.62, -H, under], [-W * 0.62, -H, under], [-W, -H * 0.5, stripe], [-W, H * 0.12, stripe], [-W, H * 0.6, white]];
  const steps = 260, pos: number[] = [], nor: number[] = [], col: number[] = [], R = 1.0885;
  const point = (i: number, k: number) => {
    const d = new THREE.Vector3(...at((i / steps) * 360, RAIL_LAT)), side = new THREE.Vector3(0, 0, 1).addScaledVector(d, -d.z).normalize();
    const [x, y] = outline[(k + outline.length) % outline.length];
    return d.clone().multiplyScalar(R + y).addScaledVector(side, x);
  };
  const a = new THREE.Vector3(), b = new THREE.Vector3();
  for (let i = 0; i < steps; i++)
    for (let k = 0; k < outline.length; k++) {
      const p = point(i, k), q = point(i + 1, k), r = point(i + 1, k + 1), s = point(i, k + 1);
      const n = a.subVectors(q, p).cross(b.subVectors(s, p)).normalize().clone();
      const out = p.clone().add(r).multiplyScalar(0.5).sub(new THREE.Vector3(...at(((i + 0.5) / steps) * 360, RAIL_LAT)).multiplyScalar(R));
      const turn = n.dot(out) < 0;
      if (turn) n.negate();
      const c = outline[k][2] === outline[(k + 1) % outline.length][2] ? outline[k][2] : k === 2 || k === 8 ? white : under;
      for (const v of turn ? [p, r, q, p, s, r] : [p, q, r, p, r, s]) {
        pos.push(v.x, v.y, v.z);
        nor.push(n.x, n.y, n.z);
        col.push(c.r, c.g, c.b);
      }
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  const beam = new THREE.Mesh(g, material);

  const leg = paintAll(new THREE.LatheGeometry([[0.0135, 0], [0.0135, 0.004], [0.0072, 0.009], [0.0046, 0.03], [0.0046, 0.055], [0.0075, 0.072], [0.0115, 0.0815]].map(([x, y]) => new THREE.Vector2(x, y)), 14), "#ebe6d8");
  leg.deleteAttribute("uv");
  const legs = new Crowd(leg, material, 24, true), m = new THREE.Matrix4();
  legs.begin();
  for (let i = 0; i < 24; i++) legs.add(stand(m, at(i * 15 + 7, RAIL_LAT), null, 1, height(at(i * 15 + 7, RAIL_LAT)) - 0.002));
  legs.end();
  for (const mesh of [beam, legs.mesh]) mesh.castShadow = mesh.receiveShadow = true;
  return [beam, legs.mesh];
}

/** The lake's surface, in rings, knowing how deep it is at every point. */
export function lake(low: boolean) {
  const rings = low ? 26 : 44, around = low ? 72 : 120, pos: number[] = [], depth: number[] = [], index: number[] = [];
  for (let r = 0; r <= rings; r++)
    for (let a = 0; a <= around; a++) {
      const t = (a / around) * Math.PI * 2, side = flat(LAKE.d, [Math.cos(t), Math.sin(t), 0]);
      // turn evenly round the middle, whatever way the lake faces
      const d = step(LAKE.d, side, LAKE.r * 1.2 * Math.sqrt(r / rings));
      pos.push(d[0] * (1 + WATER), d[1] * (1 + WATER), d[2] * (1 + WATER));
      depth.push(WATER - height(d));
      if (r < rings && a < around) {
        const i = r * (around + 1) + a, j = i + around + 1;
        index.push(i, j, i + 1, i + 1, j, j + 1);
      }
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("aDepth", new THREE.Float32BufferAttribute(depth, 1));
  g.setIndex(index);
  return g;
}

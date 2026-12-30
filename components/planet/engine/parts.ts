import * as THREE from "three";
import { mergeGeometries, mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { LAMPS } from "@/lib/planet/garden";
import { LAKE, angle, dot, height, type V3 } from "@/lib/planet/ground";
import { PLACES } from "@/lib/planet/places";
import { greenAt, open } from "@/lib/planet/land";
import { CRATERS, dotMaterial, flowerMaterial, grassMaterial, groundMaterial } from "./shade";

// ---------------------------------------------------------------- loading

export type Assets = Awaited<ReturnType<typeof loadAssets>>;

export async function loadAssets(low: boolean, progress: (share: number) => void) {
  const manager = new THREE.LoadingManager();
  manager.onProgress = (_, done, total) => progress(done / total);
  const gltf = new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder);
  const images = new THREE.TextureLoader(manager);
  const model = (name: string) => gltf.loadAsync(`/models/${name}.glb`).then((g) => g.scene);
  const bake = (name: string) =>
    images.loadAsync(`/models/${name}.webp`).then((t) => {
      t.flipY = false;
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 4;
      return t;
    });
  const [world, garden, sky, robot, robotLite, paint, paintNight, robotPaint] = await Promise.all([
    model("world"), model("garden"), model("sky"), model("robot"), model("robot-lite"),
    bake(low ? "world-props-sm" : "world-props"), bake("world-props-night"), bake("robot"),
  ]);
  world.updateMatrixWorld(true);
  garden.updateMatrixWorld(true);
  sky.updateMatrixWorld(true);
  robot.updateMatrixWorld(true);
  robotLite.updateMatrixWorld(true);
  return { world, garden, sky, robot, robotLite, paint, paintNight, robotPaint };
}

/** Compressed models store whole numbers and a scale; this gives back plain floats in place. */
export function plain(mesh: THREE.Mesh, matrix = mesh.matrixWorld) {
  const out = new THREE.BufferGeometry();
  for (const name of ["position", "normal", "uv", "color"]) {
    const from = mesh.geometry.getAttribute(name);
    if (!from) continue;
    const to = new Float32Array(from.count * from.itemSize);
    for (let i = 0; i < from.count; i++) for (let k = 0; k < from.itemSize; k++) to[i * from.itemSize + k] = from.getComponent(i, k);
    out.setAttribute(name, new THREE.BufferAttribute(to, from.itemSize));
  }
  if (mesh.geometry.index) out.setIndex(Array.from(mesh.geometry.index.array));
  return out.applyMatrix4(matrix);
}

export const meshNamed = (root: THREE.Object3D, name: string) => {
  let found: THREE.Mesh | null = null;
  root.getObjectByName(name)?.traverse((o) => void (found ??= (o as THREE.Mesh).isMesh ? (o as THREE.Mesh) : null));
  return found as THREE.Mesh | null;
};

// ---------------------------------------------------------------- standing on the ground

const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), M = new THREE.Matrix4();
export const v = (d: V3) => new THREE.Vector3(d[0], d[1], d[2]);

/** Stands something at `d`, facing `face` (any direction; it's flattened onto the ground). */
export function stand(out: THREE.Matrix4, d: V3, face: V3 | null, scale: number, lift = 0, turn = 0, stretch = 1) {
  Y.set(d[0], d[1], d[2]);
  if (face) Z.set(face[0], face[1], face[2]);
  else Z.set(0, 0, 1);
  Z.addScaledVector(Y, -Z.dot(Y));
  if (Z.lengthSq() < 1e-6) Z.set(1, 0, 0).addScaledVector(Y, -Y.x);
  Z.normalize();
  X.crossVectors(Y, Z);
  out.makeBasis(X, Y, Z);
  if (turn) out.multiply(M.makeRotationY(turn));
  out.scale(X.set(scale, scale * stretch, scale));
  return out.setPosition(Y.multiplyScalar(1 + lift));
}

// ---------------------------------------------------------------- ground

/** The bare ground: rock, meadow, road and shore, all in one mesh. */
export function buildGround(low: boolean) {
  const ball = new THREE.IcosahedronGeometry(1, low ? 40 : 72);
  ball.deleteAttribute("uv");
  ball.deleteAttribute("normal");
  const g = mergeVertices(ball, 1e-4);
  const pos = g.getAttribute("position"), n = pos.count;
  const heights = new Float32Array(n), greens = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const l = Math.hypot(pos.getX(i), pos.getY(i), pos.getZ(i));
    const d: V3 = [pos.getX(i) / l, pos.getY(i) / l, pos.getZ(i) / l];
    const h = (heights[i] = height(d));
    greens[i] = greenAt(d);
    pos.setXYZ(i, d[0] * (1 + h), d[1] * (1 + h), d[2] * (1 + h));
  }
  g.computeVertexNormals();
  g.setAttribute("aHeight", new THREE.BufferAttribute(heights, 1));
  g.setAttribute("aGreen", new THREE.BufferAttribute(greens, 1));

  // Craters keep clear of the lake and the buildings.
  const craters: THREE.Vector4[] = [];
  for (let i = 0; i < 160 && craters.length < CRATERS; i++) {
    const y = 1 - (2 * (i + 0.5)) / 160, r = Math.sqrt(1 - y * y), a = i * 2.399963 * 5.1 + 0.7;
    const d: V3 = [Math.cos(a) * r, y, Math.sin(a) * r], size = 0.05 + ((i * 7919) % 13) / 105;
    if (angle(d, LAKE.d) < LAKE.r + size * 1.4 || PLACES.some((p) => angle(d, p.d) < 0.21 + size * 1.3)) continue;
    if (craters.some((c) => angle(d, [c.x, c.y, c.z]) < (c.w + size) * 1.35)) continue;
    craters.push(new THREE.Vector4(...d, size));
  }
  while (craters.length < CRATERS) craters.push(new THREE.Vector4(0, 0, 0, 1e-4));
  const lamps = LAMPS.map(v), { material } = groundMaterial(craters, PLACES.map((p) => v(p.d)), lamps, !low);
  const mesh = new THREE.Mesh(g, material);
  mesh.receiveShadow = true;
  return { mesh, lamps };
}

/** Thousands of tufts, in patches: only the patches round the visitor get drawn. */
export function buildGrass(count: number): { mesh: THREE.InstancedMesh; d: V3 }[] {
  // Six curved blades, all lit as if they were the ground.
  const at: number[] = [], up: number[] = [];
  for (let i = 0; i < 6; i++) {
    const a = i * 2.4 + 0.4, r = 0.1 + (i % 3) * 0.1, x = Math.cos(a) * r, z = Math.sin(a) * r, w = 0.052 + (i % 2) * 0.016, tall = 0.62 + ((i * 5) % 6) * 0.075;
    const sx = -Math.sin(a) * w, sz = Math.cos(a) * w, bend = (k: number) => 1 + k * k * 2.1;
    const left = [x - sx, 0, z - sz], right = [x + sx, 0, z + sz], kneeL = [x * bend(0.55) - sx * 0.8, tall * 0.6, z * bend(0.55) - sz * 0.8], kneeR = [x * bend(0.55) + sx * 0.8, tall * 0.6, z * bend(0.55) + sz * 0.8], tip = [x * bend(1), tall, z * bend(1)];
    at.push(...left, ...right, ...kneeR, ...left, ...kneeR, ...kneeL, ...kneeL, ...kneeR, ...tip);
    for (let k = 0; k < 9; k++) up.push(0, 1, 0);
  }
  const blades = new THREE.Float32BufferAttribute(at, 3), normals = new THREE.Float32BufferAttribute(up, 3);
  const even = (i: number, n: number, wobble: number): V3 => {
    const y = 1 - (2 * (i + 0.5)) / n, r = Math.sqrt(1 - y * y), a = i * 2.399963 + wobble;
    return [Math.cos(a) * r, y, Math.sin(a) * r];
  };
  const patches = Array.from({ length: 60 }, (_, i) => ({ d: even(i, 60, 0), tufts: [] as [V3, number, number][] }));
  for (let i = 0; i < count; i++) {
    const d = even(i, count, Math.sin(i * 12.9898) * 0.9);
    if (!open(d, 0.004)) continue;
    const green = greenAt(d);
    // Not on the beach, nor up in the snow.
    const h = height(d);
    if (green < 0.35 || h < -0.0035 || h > 0.05) continue;
    patches.reduce((best, p) => (dot(p.d, d) > dot(best.d, d) ? p : best)).tufts.push([d, green, i]);
  }
  const material = grassMaterial(), m = new THREE.Matrix4();
  return patches.filter((p) => p.tufts.length).map(({ d, tufts }) => {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute("position", blades);
    g.setAttribute("normal", normals);
    g.setAttribute("aGreen", new THREE.InstancedBufferAttribute(new Float32Array(tufts.map((t) => t[1])), 1));
    const mesh = new THREE.InstancedMesh(g, material, tufts.length);
    tufts.forEach(([t, , i], k) => mesh.setMatrixAt(k, stand(m, t, null, 0.0125 * (0.8 + ((i * 0.618) % 1) * 0.5), height(t) - 0.0004, i * 2.1)));
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    return { mesh, d };
  });
}

const PETALS = ["#fff7e6", "#ffd35c", "#ff9a5c", "#f4b6c8", "#d9ccff"].map((c) => new THREE.Color(c));

/** A trail of flowers: each new one takes the place of the oldest. */
export class Flowers {
  mesh: THREE.InstancedMesh;
  private born: THREE.InstancedBufferAttribute;
  private petal: THREE.InstancedBufferAttribute;
  private next = 0;
  private m = new THREE.Matrix4();

  constructor(private max: number) {
    const stem = new THREE.CylinderGeometry(0.05, 0.07, 0.8, 4, 1, true).translate(0, 0.4, 0);
    const middle = new THREE.SphereGeometry(0.13, 7, 5).translate(0, 0.88, 0);
    const petals = Array.from({ length: 5 }, (_, i) => new THREE.SphereGeometry(0.19, 6, 4).scale(1, 0.4, 0.72).translate(0.23, 0.84, 0).rotateY((i / 5) * Math.PI * 2));
    const tint = (g: THREE.BufferGeometry, c: string) => {
      const col = new THREE.Color(c), n = g.getAttribute("position").count, a = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) a.set([col.r, col.g, col.b], i * 3);
      return g.setAttribute("color", new THREE.BufferAttribute(a, 3));
    };
    const g = mergeGeometries([tint(stem, "#5f7d3a"), tint(middle, "#e9a13b"), ...petals.map((p) => tint(p, "#ffffff"))])!;
    this.born = new THREE.InstancedBufferAttribute(new Float32Array(max).fill(1e6), 1).setUsage(THREE.DynamicDrawUsage);
    this.petal = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
    g.setAttribute("aBorn", this.born);
    g.setAttribute("aPetal", this.petal);
    this.mesh = new THREE.InstancedMesh(g, flowerMaterial(), max);
    this.mesh.frustumCulled = false;
  }

  add(d: V3, time: number) {
    if (!open(d, 0.004) || greenAt(d) < 0.62) return;
    const i = this.next++ % this.max;
    this.mesh.setMatrixAt(i, stand(this.m, d, null, 0.0085 + Math.random() * 0.006, height(d) - 0.0005, Math.random() * 6.28));
    this.born.setX(i, time);
    const c = PETALS[Math.floor(Math.random() * PETALS.length)];
    this.petal.setXYZ(i, c.r, c.g, c.b);
    this.mesh.instanceMatrix.needsUpdate = this.born.needsUpdate = this.petal.needsUpdate = true;
  }
}

// ---------------------------------------------------------------- particles

type Puff = { p: THREE.Vector3; v: THREE.Vector3; life: number; age: number; size: number; grow: number; pull: number; color: THREE.Color; alpha: number };

/** Dust, sparks, smoke and leaves. They live in the planet's own space, so they turn with it. */
export class Particles {
  points: THREE.Points;
  private puffs: Puff[] = [];
  private pos: THREE.BufferAttribute;
  private col: THREE.BufferAttribute;
  private size: THREE.BufferAttribute;

  constructor(private max: number, additive: boolean) {
    const g = new THREE.BufferGeometry();
    this.pos = new THREE.BufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.col = new THREE.BufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.size = new THREE.BufferAttribute(new Float32Array(max), 1).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute("position", this.pos);
    g.setAttribute("aColor", this.col);
    g.setAttribute("aSize", this.size);
    this.points = new THREE.Points(g, dotMaterial(additive));
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 6 : 5;
  }

  /** `out` and `wide` are speeds: away from the ground, and sideways. */
  burst(at: THREE.Vector3, n: number, o: { out?: number; wide?: number; life?: number; size?: number; grow?: number; pull?: number; color: string | string[]; alpha?: number; spread?: number }) {
    const up = at.clone().normalize();
    const colors = [o.color].flat();
    for (let i = 0; i < n && this.puffs.length < this.max; i++) {
      const side = new THREE.Vector3().randomDirection();
      side.addScaledVector(up, -side.dot(up));
      this.puffs.push({
        p: at.clone().addScaledVector(side, (o.spread ?? 0) * Math.random()),
        v: up.clone().multiplyScalar((o.out ?? 0.2) * (0.4 + Math.random())).addScaledVector(side, (o.wide ?? 0.1) * (0.4 + Math.random())),
        life: (o.life ?? 0.9) * (0.6 + Math.random() * 0.7),
        age: 0,
        size: (o.size ?? 0.03) * (0.6 + Math.random() * 0.8),
        grow: o.grow ?? 0,
        pull: o.pull ?? 0,
        color: new THREE.Color(colors[Math.floor(Math.random() * colors.length)]),
        alpha: o.alpha ?? 1,
      });
    }
  }

  update(dt: number) {
    this.puffs = this.puffs.filter((q) => (q.age += dt) < q.life);
    this.puffs.forEach((q, i) => {
      if (q.pull) q.v.addScaledVector(q.p, (-q.pull * dt) / q.p.length());
      q.v.multiplyScalar(Math.exp(-dt * 1.6));
      q.p.addScaledVector(q.v, dt);
      const t = q.age / q.life;
      this.pos.setXYZ(i, q.p.x, q.p.y, q.p.z);
      this.col.setXYZW(i, q.color.r, q.color.g, q.color.b, q.alpha * (1 - t) * Math.min(1, t * 8));
      this.size.setX(i, q.size * (1 + q.grow * t));
    });
    this.points.geometry.setDrawRange(0, this.puffs.length);
    this.pos.needsUpdate = this.col.needsUpdate = this.size.needsUpdate = true;
  }
}

// ---------------------------------------------------------------- crowds

/** Many copies of one thing in a single draw, set afresh every frame. */
export class Crowd {
  mesh: THREE.InstancedMesh;
  private n = 0;
  constructor(geometry: THREE.BufferGeometry, material: THREE.Material, private max: number, shadow = false) {
    this.mesh = new THREE.InstancedMesh(geometry, material, max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = shadow;
    this.mesh.count = 0;
  }
  begin() {
    this.n = 0;
  }
  /** Returns its number among the ones drawn, or -1 if there's no room. */
  add(m: THREE.Matrix4, color?: THREE.Color) {
    if (this.n >= this.max) return -1;
    this.mesh.setMatrixAt(this.n, m);
    if (color) this.mesh.setColorAt(this.n, color);
    return this.n++;
  }
  /** Changes one that is already there, until the next `begin`. */
  set(i: number, m: THREE.Matrix4, color?: THREE.Color) {
    this.mesh.setMatrixAt(i, m);
    this.mesh.instanceMatrix.needsUpdate = true;
    if (!color) return;
    this.mesh.setColorAt(i, color);
    this.mesh.instanceColor!.needsUpdate = true;
  }
  end() {
    this.mesh.count = this.n;
    this.mesh.visible = this.n > 0;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}

type RobotPart = { crowd: Crowd; joint: string; at: THREE.Vector3; tinted: boolean };
const TINTS = ["#ffffff", "#ffd9c2", "#d6ecff", "#e3f2c9", "#fff0b8", "#f1dcff"].map((c) => new THREE.Color(c));

/** The robots, drawn part by part: every left arm in one go, then every right arm, and so on. */
export class Robots {
  parts: RobotPart[] = [];
  private body = new THREE.Matrix4();
  private local = new THREE.Matrix4();
  private euler = new THREE.Euler();
  private quat = new THREE.Quaternion();
  private one = new THREE.Vector3(1, 1, 1);
  private pos = new THREE.Vector3();

  constructor(model: THREE.Object3D, material: (name: string) => THREE.Material, max: number, shadow: boolean) {
    const eyes = [-0.17, 0.17].map((x) => new THREE.CapsuleGeometry(0.06, 0.08, 3, 8).translate(x, 0.4, 0.49));
    const parts: [string, THREE.BufferGeometry, string][] = [["head", mergeGeometries(eyes)!, "eyes"]];
    model.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      let joint: THREE.Object3D | null = mesh;
      while (joint && !joint.name.endsWith("_joint")) joint = joint.parent;
      if (!joint) return;
      const local = joint.matrixWorld.clone().invert().multiply(mesh.matrixWorld);
      const kind = (mesh.material as THREE.Material).name;
      parts.push([joint.name.replace("_joint", ""), plain(mesh, local), kind.startsWith("robot") ? "shell" : kind]);
    });
    for (const [joint, geometry, kind] of parts) {
      const at = new THREE.Vector3().setFromMatrixPosition(model.getObjectByName(`${joint}_joint`)!.matrixWorld);
      this.parts.push({ crowd: new Crowd(geometry, material(kind), max, shadow && kind === "shell"), joint, at, tinted: kind === "shell" });
    }
  }

  begin() {
    this.parts.forEach((p) => p.crowd.begin());
  }
  end() {
    this.parts.forEach((p) => p.crowd.end());
  }

  add(base: THREE.Matrix4, id: number, t: number, phase: number, walking: number, cheer: number, flail = 0) {
    const step = Math.sin(phase) * walking;
    const hop = cheer > 0 ? Math.abs(Math.sin(t * 7 + id)) * 0.5 * Math.min(1, cheer * 2) : 0;
    const bob = Math.abs(Math.cos(phase)) * 0.09 * walking + Math.sin(t * 1.7 + id) * 0.015 * (1 - walking) + hop;
    const wave = Math.min(1, cheer * 2);
    const lookY = Math.sin(t * 0.7 + id * 1.7) * 0.35 * (1 - walking);
    for (const part of this.parts) {
      const j = part.joint;
      this.pos.copy(part.at);
      this.euler.set(0, 0, 0);
      if (j === "leg_l") this.euler.x = step * 0.62;
      else if (j === "leg_r") this.euler.x = -step * 0.62;
      else if (j === "arm_l") this.euler.set(-step * 0.7, 0, -0.16 - wave * 2.2);
      else if (j === "arm_r") this.euler.set(step * 0.7, 0, 0.16 + wave * (2.3 + Math.sin(t * 8 + id) * 0.3));
      else if (j === "head") this.euler.set(-wave * 0.15, lookY, 0);
      if (flail && j.startsWith("arm")) this.euler.set(-0.7, 0, (j === "arm_l" ? -1 : 1) * (1.5 + Math.sin(t * 16 + id) * 0.5) * flail);
      if (flail && j.startsWith("leg")) this.euler.x = (j === "leg_l" ? -0.6 : 0.35) * flail;
      this.pos.y += j.startsWith("leg") ? hop : bob;
      this.local.compose(this.pos, this.quat.setFromEuler(this.euler), this.one);
      part.crowd.add(this.body.multiplyMatrices(base, this.local), part.tinted ? TINTS[id % TINTS.length] : undefined);
    }
  }
}

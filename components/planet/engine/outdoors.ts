import * as THREE from "three";
import { angle, cross, height, smooth, step, towards, unit, type V3 } from "@/lib/planet/ground";
import { PLACES, placeOf, type PlaceId } from "@/lib/planet/places";
import type { Stroll } from "@/lib/planet/stroll";
import { TREES, floor, open } from "@/lib/planet/walk";
import { Bot, type BotLook } from "./bot";
import { Follow } from "./camera";
import { Crowd, Flowers, LAMPS, Particles, Robots, buildGrass, buildGround, meshNamed, plain, puff, stand, v, type Assets } from "./parts";
import { airMaterial, paintMaterial, paneMaterial, planetLit, shared, skyMaterial, spaceMaterial, treeMaterial, waterMaterial } from "./shade";
import { stars } from "./stars";

const DAY = 300; // seconds
export const BOT = 0.0145;
const TREE = 0.115;

export type Tag = { id: PlaceId; el: HTMLElement };

const strip = (name: string) => name.replace(/[._]?\d*$/, "");

/** The planet itself: everything outside the buildings. */
export class Outdoors {
  scene = new THREE.Scene();
  follow: Follow;
  private tags: Tag[] = [];
  private sun = new THREE.DirectionalLight("#fff1dc", 2.75);
  private grass: { mesh: THREE.InstancedMesh; d: V3 }[];
  private flowers = new Flowers(420);
  private lastFlower: V3 = [0, 0, 1];
  private air: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  private sky: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  private robots: Robots;
  private bot: Bot;
  private clouds: Crowd;
  private dust = new Particles(420, false);
  private light = new Particles(260, true);
  private moving: Record<string, THREE.Object3D | undefined> = {};
  private cars: THREE.Object3D[] = [];
  private rocketHome = new THREE.Vector3();
  private launched: number | null = null;
  private lastPuff = 0;
  private walking = 0;
  private m = new THREE.Matrix4();
  private raycaster = new THREE.Raycaster();
  private p = new THREE.Vector3();

  constructor(private visit: Stroll, assets: Assets, look: BotLook, private opts: { low: boolean; reduced: boolean }) {
    const { low, reduced } = opts;
    const { scene, sun } = this;
    this.follow = new Follow(reduced);
    if (!low) {
      sun.castShadow = true;
      sun.shadow.mapSize.set(2048, 2048);
      sun.shadow.camera.near = 0.5;
      sun.shadow.camera.far = 6;
      sun.shadow.normalBias = 0.004;
      sun.shadow.bias = -0.0005;
      sun.shadow.radius = 3;
    }
    scene.add(sun, sun.target, new THREE.HemisphereLight("#e6efff", "#c4b196", 0.95));

    const space = new THREE.Mesh(new THREE.SphereGeometry(40, 32, 16), spaceMaterial());
    space.renderOrder = -10;
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(20, 48, 32), skyMaterial());
    this.sky.renderOrder = -8;
    this.sky.frustumCulled = false;
    this.air = new THREE.Mesh(new THREE.SphereGeometry(1.24, 64, 48), airMaterial());
    this.air.renderOrder = 4;
    scene.add(space, stars(low ? 700 : 1500), this.sky, this.air, buildGround(low));

    const water = new THREE.Mesh(plain(meshNamed(assets.world, "water")!), waterMaterial());
    water.renderOrder = 2;
    scene.add(water);
    this.grass = buildGrass(low ? 11000 : 46000);
    for (const g of this.grass) scene.add(g.mesh);
    this.addBuildings(assets);

    // -- things that come in crowds
    const prop = (name: string) => plain(meshNamed(assets.props, `prop_${name}`)!);
    const leaves = treeMaterial(assets.paint, !reduced), paint = paintMaterial(assets.paint, assets.paintNight);
    const trees = ["tree_round", "tree_cone", "tree_tall"].map((n) => new Crowd(prop(n), leaves, TREES.length, true));
    trees.forEach((c) => c.begin());
    for (const t of TREES) trees[t.kind].add(stand(this.m, t.d, null, TREE * t.size, height(t.d) - 0.002, t.turn));
    const lamps = [new Crowd(prop("lamp"), paint, LAMPS.length, true), new Crowd(prop("lamp_glow"), paneMaterial(), LAMPS.length)];
    lamps.forEach((c) => c.begin());
    for (const d of LAMPS) lamps.forEach((c) => c.add(stand(this.m, d, [0, 0, 1], 0.115, height(d) - 0.002)));
    const rocks = new Crowd(prop("rock"), planetLit(new THREE.MeshLambertMaterial({ color: "#8b7d74" })), 70, true);
    rocks.begin();
    for (let i = 0; i < 600; i++) {
      const y = 1 - (2 * (i + 0.5)) / 600, r = Math.sqrt(1 - y * y), a = i * 2.399963 * 7.3;
      const d: V3 = [Math.cos(a) * r, y, Math.sin(a) * r];
      if ((i * 7919) % 5 > 1 || !open(d, 0.02) || TREES.some((t) => angle(t.d, d) < 0.04)) continue;
      rocks.add(stand(this.m, d, null, 0.03 + ((i * 31) % 17) / 260, height(d) - 0.003, i));
    }
    for (const c of [...trees, ...lamps, rocks]) {
      c.end();
      scene.add(c.mesh);
    }

    const parts: Record<string, THREE.Material> = { shell: look.shell, glass: look.glass, eyes: look.eyes, bulb: look.bulb };
    this.robots = new Robots(assets.robotLite, (k) => parts[k] ?? look.shell, 12, true);
    for (const p of this.robots.parts) scene.add(p.crowd.mesh);
    this.bot = new Bot(assets.robot, look, true);
    this.bot.group.matrixAutoUpdate = false;
    this.clouds = new Crowd(puff(), planetLit(new THREE.MeshLambertMaterial({ color: "#fffaf0", transparent: true, opacity: 0.95 })), 14);
    this.clouds.mesh.renderOrder = 5;
    scene.add(this.bot.group, this.flowers.mesh, this.clouds.mesh, this.dust.points, this.light.points);
  }

  private addBuildings({ world, paint, paintNight }: Assets) {
    const root = world.getObjectByName("planet") ?? world;
    const bubble = planetLit(new THREE.MeshPhongMaterial({ color: "#dff5ff", specular: "#ffffff", shininess: 120, transparent: true, opacity: 0.45, depthWrite: false }));
    const solid = paintMaterial(paint, paintNight), pane = paneMaterial();
    for (const name of [...PLACES.map((p) => p.node), "at_dish", "rail", "car_0", "car_1", "car_2", "boat"]) {
      const node = root.getObjectByName(name)?.clone(true);
      if (!node) continue;
      node.traverse((o) => {
        if (o.name) this.moving[o.name] ??= o;
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        const kind = strip((mesh.material as THREE.Material).name);
        mesh.material = kind === "glow" ? pane : kind === "bubble" ? bubble : solid;
        mesh.castShadow = mesh.receiveShadow = kind !== "glow" && kind !== "bubble";
        if (kind === "bubble") mesh.renderOrder = 3;
      });
      // Some doors face the road only if the whole building turns round on its spot.
      const p = PLACES.find((o) => o.node === name);
      if (p?.flip) node.applyMatrix4(new THREE.Matrix4().makeRotationAxis(v(p.d), Math.PI));
      this.scene.add(node);
      if (name.startsWith("car_")) this.cars.push(node);
    }
    if (this.moving.at_rocket) this.rocketHome.copy(this.moving.at_rocket.position);
  }

  /** The name tags to place over the buildings. */
  label(tags: Tag[]) {
    this.tags = tags;
  }

  // ---------------------------------------------------------------- pointing

  /** What a tap here means: a place to walk to, or a neighbour to greet. */
  pick(x: number, y: number): { place: PlaceId } | { ground: V3 } | { neighbour: number } | null {
    const { raycaster: ray, p } = this;
    ray.setFromCamera(new THREE.Vector2(x, y), this.follow.camera);
    let best: PlaceId | null = null, near = Infinity;
    for (const o of PLACES) {
      const hit = ray.ray.intersectSphere(new THREE.Sphere(v(o.d).multiplyScalar(1.07), 0.105), p);
      if (!hit || !this.follow.sees(v(o.d).multiplyScalar(1.1))) continue;
      const far = hit.distanceTo(this.follow.camera.position);
      if (far < near) [best, near] = [o.id, far];
    }
    for (const n of this.visit.neighbours) {
      const hit = ray.ray.intersectSphere(new THREE.Sphere(v(n.d).multiplyScalar(1.02), 0.026), p);
      if (hit && hit.distanceTo(this.follow.camera.position) < Math.min(near, 0.8)) return { neighbour: n.id };
    }
    const ground = ray.ray.intersectSphere(new THREE.Sphere(new THREE.Vector3(), 1.002), p);
    if (best && !(ground && ground.distanceTo(this.follow.camera.position) < near - 0.02)) return { place: best };
    return ground ? { ground: unit([ground.x, ground.y, ground.z]) } : null;
  }

  greet(id: number) {
    const n = this.visit.neighbours.find((o) => o.id === id);
    if (!n) return;
    n.cheer = n.wait = 2.2;
    n.face = towards(n.d, this.visit.walker.d);
    this.light.burst(v(n.d).multiplyScalar(1.05), 9, { color: ["#ffd27a", "#8ff0e6"], out: 0.08, wide: 0.05, size: 0.016, life: 0.7 });
  }

  mark(d: V3) {
    this.light.burst(v(d).multiplyScalar(1 + floor(d) + 0.004), 12, { color: ["#ffd27a", "#fff2cf"], out: 0.02, wide: 0.07, size: 0.01, life: 0.6 });
  }

  launch() {
    this.launched ??= 0;
  }

  // ---------------------------------------------------------------- every frame

  resize(w: number, h: number, ratio: number) {
    this.follow.resize(w, h);
    const px = (h * ratio) / (2 * Math.tan((50 * Math.PI) / 360));
    for (const q of [this.dust, this.light]) (q.points.material as THREE.ShaderMaterial).uniforms.uScale.value = px;
  }

  update(dt: number) {
    const { visit, follow, m } = this;
    const w = visit.walker, still = this.opts.reduced;
    const t = (shared.uTime.value += dt);
    follow.update(w, t, dt);
    const cam = follow.camera.position, up = cam.length() - 1;

    // -- the sun goes round, so every place gets its own morning and night
    const lon = 0.55 + (t / DAY) * Math.PI * 2;
    const sun = shared.uSun.value.set(Math.sin(lon), Math.cos(lon), 0.62).normalize();
    shared.uWalker.value.set(...w.d).multiplyScalar(1 + floor(w.d));
    // Sharp shadows where the visitor is, coarser ones for the whole planet.
    const wide = 0.42 + 0.95 * smooth(0.3, 1.6, up), c = this.sun.shadow.camera;
    this.sun.target.position.copy(shared.uWalker.value).multiplyScalar(1 - smooth(0.3, 1.6, up));
    this.sun.position.copy(sun).multiplyScalar(3).add(this.sun.target.position);
    if (Math.abs(c.right - wide) > 0.002) {
      c.left = c.bottom = -wide;
      c.right = c.top = wide;
      c.updateProjectionMatrix();
    }

    const inside = 1 - smooth(0.12, 0.75, up);
    this.sky.material.uniforms.uInside.value = this.air.material.uniforms.uInside.value = inside;
    this.sky.visible = inside > 0.001;
    this.air.visible = inside < 0.999;
    for (const g of this.grass) g.mesh.visible = up < 1.4 && angle(g.d, w.d) < 0.86;

    // -- the visitor
    this.walking += ((w.speed > 0.01 ? 1 : 0) - this.walking) * (1 - Math.exp(-dt * 10));
    const wave = visit.view.started ? 0 : 1;
    stand(this.bot.group.matrix, w.d, w.face, BOT, floor(w.d));
    this.bot.group.matrixWorldNeedsUpdate = true;
    this.bot.update(t, dt, { stride: w.stride * 120, walking: this.walking, waving: wave });
    if (angle(w.d, this.lastFlower) > 0.013) {
      this.lastFlower = w.d;
      const side = unit(cross(w.d, w.face));
      for (const s of [-1, 1]) this.flowers.add(step(w.d, [side[0] * s, side[1] * s, side[2] * s], 0.014 + Math.random() * 0.03), t);
      if (w.speed > 0.18 && !still) this.dust.burst(shared.uWalker.value, 2, { color: ["#dfcfa8", "#cdbba0"], out: 0.02, wide: 0.02, size: 0.012, grow: 1.6, life: 0.7, alpha: 0.35 });
    }

    // -- the neighbours
    this.robots.begin();
    for (const n of visit.neighbours) this.robots.add(stand(m, n.d, n.face, BOT * 0.92, floor(n.d)), n.id, t, n.stride * 130, n.wait > 0 ? 0 : 1, n.cheer);
    this.robots.end();

    this.clouds.begin();
    const spot = new THREE.Vector3();
    for (let i = 0; i < 10; i++) {
      const turn = i * 2.4 + t * (still ? 0 : 0.006 + (i % 3) * 0.002), lat = -0.75 + ((i * 0.37) % 1) * 1.7;
      const d: V3 = [Math.sin(turn) * Math.cos(lat), Math.cos(turn) * Math.cos(lat), Math.sin(lat)];
      // The swoop goes straight through this layer, so they make way.
      const aside = Math.max(smooth(0.06, 0.4, Math.hypot(d[0] * 1.32 - cam.x, d[1] * 1.32 - cam.y, d[2] * 1.32 - cam.z)), 0);
      // Nor do they drift behind the words on the title: those sit at the top on a tall screen, on the left on a wide one.
      const { x, y } = spot.set(d[0] * 1.32, d[1] * 1.32, d[2] * 1.32).project(follow.camera);
      const words = follow.camera.aspect < 1 ? smooth(0.12, 0.26, y) : smooth(0, -0.14, x) * smooth(0.75, 0.55, Math.abs(y));
      const size = (0.13 + (i % 4) * 0.03) * aside * (1 - words * (1 - follow.k));
      this.clouds.add(stand(m, d, cross([0, 0, 1], d), Math.max(1e-4, size), 0.3 + (i % 3) * 0.035));
    }
    this.clouds.end();

    const { moving } = this;
    if (!still) {
      if (moving.pole) moving.pole.rotation.y = t * 1.6;
      if (moving.jib) moving.jib.rotation.y = Math.sin(t * 0.35) * 0.7 - 0.2;
      if (moving.dome) moving.dome.rotation.y = Math.sin(t * 0.22) * 0.9;
      if (moving.load) moving.load.rotation.set(Math.cos(t * 0.35 - 0.5) * 0.16, 0, Math.sin(t * 0.8) * 0.04);
      if (moving.bubbles) moving.bubbles.rotation.z = Math.sin(t * 0.5) * 0.06;
      for (const car of this.cars) car.rotation.z = -t * 0.12;
      moving.boat?.rotateY(0.09 * dt);
    }
    this.updateRocket(dt);
    this.dust.update(dt);
    this.light.update(dt);
    this.placeTags();
  }

  private updateRocket(dt: number) {
    const rocket = this.moving.at_rocket;
    if (!rocket || this.launched === null) return void (this.follow.lift = 0);
    const t = (this.launched += dt);
    const up = t < 1.4 ? 0 : (t - 1.4) ** 2.4 * 0.35;
    this.follow.lift = t < 6.5 ? smooth(1.2, 3.4, t) : 0;
    rocket.position.set(this.rocketHome.x, this.rocketHome.y + up, this.rocketHome.z);
    const world = rocket.getWorldPosition(new THREE.Vector3());
    if (t < 6 && t - this.lastPuff > 0.03) {
      this.lastPuff = t;
      this.light.burst(world, 5, { color: ["#ffb45e", "#ffe9b8", "#ff7a3a"], out: -0.3, wide: 0.04, size: 0.02, life: 0.45, spread: 0.007 });
      this.dust.burst(world, t < 3 ? 5 : 2, { color: ["#f3ead6", "#d8d2c4"], out: t < 3 ? 0.02 : -0.1, wide: t < 3 ? 0.16 : 0.04, size: 0.028, grow: 2, life: 2, alpha: 0.4, spread: 0.015 });
    }
    if (t > 9) {
      // It comes home, so it can go again.
      rocket.position.copy(this.rocketHome);
      this.launched = null;
      this.lastPuff = 0;
    }
  }

  /** The name tags are real buttons; the scene only says where they go. */
  private placeTags() {
    const { camera } = this.follow, w = this.visit.walker;
    for (const { id, el } of this.tags) {
      const o = placeOf(id), far = angle(o.d, w.d);
      const p = v(o.d).multiplyScalar(id === "contact" ? 1.215 : 1.265);
      const ahead = this.p.copy(p).sub(camera.position).dot(camera.getWorldDirection(new THREE.Vector3())) > 0;
      const show = this.follow.k === 1 && far < 1.15 && far > 0.09 && id !== this.visit.view.at && ahead && this.follow.sees(p);
      el.style.visibility = show ? "visible" : "hidden";
      if (!show) continue;
      const q = p.project(camera), box = el.offsetParent as HTMLElement | null;
      if (!box) continue;
      el.style.transform = `translate(${(((q.x + 1) / 2) * box.clientWidth).toFixed(1)}px, ${Math.max(76, ((1 - q.y) / 2) * box.clientHeight).toFixed(1)}px)`;
      el.style.opacity = smooth(1.15, 0.9, far).toFixed(2);
    }
  }
}

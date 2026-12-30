import * as THREE from "three";
import { angle, cross, smooth, step, towards, unit, type V3 } from "@/lib/planet/ground";
import { BUSHES, kindOf } from "@/lib/planet/garden";
import { TREES, flat, turned } from "@/lib/planet/land";
import { PLACES, placeOf, type PlaceId } from "@/lib/planet/places";
import type { Moment, Stroll, Where } from "@/lib/planet/stroll";
import { floor } from "@/lib/planet/walk";
import { poseOf } from "@/lib/planet/bump";
import { Balls } from "./balls";
import { Bot, LYING, type BotLook } from "./bot";
import { Follow } from "./camera";
import { Crowd, Flowers, Particles, Robots, buildGrass, buildGround, stand, v, type Assets } from "./parts";
import { airMaterial, paintMaterial, paneMaterial, planetLit, shared, skyMaterial, spaceMaterial, turnSun, waterMaterial } from "./shade";
import { Garden, lake } from "./garden";
import { LEAVES, Leaves, Life } from "./life";
import { Saucer } from "./saucer";
import { Heavens } from "./sky";
import { stars } from "./stars";

export const BOT = 0.0145;
const TALL = 0.036; // the robot, in the planet's own size

export type Tag = { id: PlaceId; el: HTMLElement };

/** A fat little star, standing up. */
function star() {
  const points = Array.from({ length: 10 }, (_, i) => new THREE.Vector2(Math.sin((i / 5) * Math.PI), Math.cos((i / 5) * Math.PI)).multiplyScalar(i % 2 ? 0.5 : 1));
  return new THREE.ExtrudeGeometry(new THREE.Shape(points), { depth: 0.3, bevelEnabled: false }).translate(0, 0, -0.15);
}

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
  private balls: Balls;
  private stars: ReturnType<typeof stars>;
  private garden: Garden;
  private pools: THREE.Vector3[];
  private life: Life;
  private leaves: Leaves;
  private heavens: Heavens;
  private saucer: Saucer;
  private lifted = new Map<number, number>();
  private dust = new Particles(420, false);
  private light = new Particles(260, true);
  private moving: Record<string, THREE.Object3D | undefined> = {};
  private cars: THREE.Object3D[] = [];
  private rocketHome = new THREE.Vector3();
  private launched: number | null = null;
  private lastPuff = 0;
  private walking = 0;
  private hopped = false;
  private m = new THREE.Matrix4();
  private tip = new THREE.Matrix4();
  private sore = new Crowd(star(), new THREE.MeshBasicMaterial({ color: "#ffc22e", toneMapped: false }), 36);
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
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(20, 48, 32), skyMaterial(low));
    this.sky.renderOrder = -8;
    this.sky.frustumCulled = false;
    this.air = new THREE.Mesh(new THREE.SphereGeometry(1.24, 64, 48), airMaterial());
    this.air.renderOrder = 4;
    this.stars = stars(low ? 1100 : 2600);
    const ground = buildGround(low);
    this.pools = ground.lamps;
    scene.add(space, this.stars, this.sky, this.air, ground.mesh);

    const water = new THREE.Mesh(lake(low), waterMaterial());
    water.renderOrder = 2;
    scene.add(water);
    this.grass = buildGrass(low ? 24000 : 125000);
    for (const g of this.grass) scene.add(g.mesh);
    this.addBuildings(assets);

    this.garden = new Garden(assets, opts);
    this.life = new Life(opts);
    this.leaves = new Leaves(low ? 60 : 160);
    scene.add(this.garden.group, this.life.group, this.leaves.mesh);

    const parts: Record<string, THREE.Material> = { shell: look.shell, glass: look.glass, eyes: look.eyes, bulb: look.bulb };
    this.robots = new Robots(assets.robotLite, (k) => parts[k] ?? look.shell, 12, true);
    for (const p of this.robots.parts) scene.add(p.crowd.mesh);
    this.bot = new Bot(assets.robot, look, true);
    this.bot.group.matrixAutoUpdate = false;
    this.heavens = new Heavens(assets, opts);
    this.saucer = new Saucer(reduced);
    this.balls = new Balls(visit.balls.length);
    visit.on(this.felt);
    scene.add(this.balls.mesh, this.sore.mesh, this.bot.group, this.flowers.mesh, this.heavens.group, this.saucer.group, this.dust.points, this.light.points);
  }

  private addBuildings({ world, paint, paintNight }: Assets) {
    const root = world.getObjectByName("planet") ?? world;
    const bubble = planetLit(new THREE.MeshPhongMaterial({ color: "#dff5ff", specular: "#ffffff", shininess: 120, transparent: true, opacity: 0.45, depthWrite: false }));
    const solid = paintMaterial(paint, paintNight), pane = paneMaterial();
    for (const name of [...PLACES.map((p) => p.node), "at_dish", "car_0", "car_1", "car_2", "boat"]) {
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
  pick(x: number, y: number): { place: PlaceId } | { ground: V3 } | { neighbour: number } | { saucer: V3 } | { self: true } | null {
    const { raycaster: ray, p } = this;
    ray.setFromCamera(new THREE.Vector2(x, y), this.follow.camera);
    const w = this.visit.walker;
    if (!this.visit.ride && ray.ray.intersectSphere(new THREE.Sphere(v(w.d).multiplyScalar(1 + floor(w.d) + TALL * 0.5), TALL * 0.5), p)) return { self: true };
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
    const { saucer, ride } = this.visit;
    if (saucer.here && !ride && ray.ray.intersectSphere(new THREE.Sphere(v(saucer.d).multiplyScalar(1.17), 0.08), p) && p.distanceTo(this.follow.camera.position) < near && this.follow.sees(p)) return { saucer: saucer.d };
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

  /** What a hit looks like, apart from whoever falls over. */
  private felt = (m: Moment, where?: Where) => {
    if (this.opts.reduced || !where) return;
    const { d, hard, what } = where, p = v(d).multiplyScalar(1 + floor(d) + 0.012);
    if (m === "whack" || m === "bonk") this.follow.jolt = 1;
    if (what?.kind === "tree") {
      const t = TREES[what.i];
      this.leaves.drop(Math.round((this.opts.low ? 16 : 40) * hard * hard) + 2, t.d, 0.04 * t.size, [0.035 * t.size, 0.1 * t.size], LEAVES[kindOf(t)]);
    } else if (what?.kind === "bush") this.leaves.drop(2 + Math.round(hard * 5), BUSHES[what.i].d, 0.016, [0.006, 0.022], LEAVES[0]);
    if (what && what.hard > 0.6 && what.kind !== "bush" && what.kind !== "mushroom" && angle(d, this.visit.walker.d) < 0.03) this.follow.jolt = Math.max(this.follow.jolt, 0.35);
    if (m === "boing") this.dust.burst(p.multiplyScalar(1.02), Math.round(4 + hard * 8), { color: ["#ffe9b8", "#ffd0a0", "#fff6e2"], out: 0.03, wide: 0.09, size: 0.007, pull: 0.05, life: 0.9, alpha: 0.7 });
    // Paint, not light: on phones light this close to the camera turns the road white.
    if (m === "whack" || m === "bowl" || m === "bonk") this.dust.burst(p.multiplyScalar(1.008), 12, { color: ["#ffc93c", "#fff2cf", "#ff8a45"], out: 0.1, wide: 0.14, size: 0.0055, pull: 0.2, life: 0.6 });
    else if (m === "boot" || m === "thud") this.dust.burst(p, 10, { color: ["#e8dcc0", "#cdbba0"], out: 0.02, wide: 0.07, size: 0.014, grow: 1.8, life: 0.7, alpha: 0.45 });
    else if (m === "bounce" && hard > 0.3) this.dust.burst(p, 4, { color: ["#e8dcc0", "#cdbba0"], out: 0.012, wide: 0.04, size: 0.01, grow: 1.6, life: 0.5, alpha: 0.35 });
    else if (m === "splash") this.light.burst(p, 16, { color: ["#dff5ff", "#a9dcf0"], out: 0.13, wide: 0.05, size: 0.011, life: 0.6 });
  };

  /** Tips a robot over about its middle, and sets it down on its back. */
  private tipped(m: THREE.Matrix4, pitch: number, sink: number) {
    if (!pitch) return m;
    return m.multiply(this.tip.makeTranslation(0, 1.3 - sink * LYING, 0)).multiply(this.tip.makeRotationX(pitch)).multiply(this.tip.makeTranslation(0, -1.3, 0));
  }
  /** Three stars going round a sore head. */
  private dazed(d: V3, face: V3, lie: number, t: number) {
    const head = step(d, lie < 0 ? [-face[0], -face[1], -face[2]] : face, 0.017), side = flat(head, face);
    for (const k of [0, 2.094, 4.189]) this.sore.add(stand(this.m, step(head, turned(head, side, t * 4 + k), 0.0125), face, 0.0036, floor(d) + 0.03 + Math.sin(t * 6 + k * 2) * 0.0015, t * 5 + k));
  }

  // ---------------------------------------------------------------- every frame

  resize(w: number, h: number, ratio: number) {
    this.follow.resize(w, h);
    const px = (h * ratio) / (2 * Math.tan((50 * Math.PI) / 360));
    for (const q of [this.dust, this.light]) (q.points.material as THREE.ShaderMaterial).uniforms.uScale.value = px;
    this.life.resize(px);
  }

  update(dt: number) {
    const { visit, follow, m } = this;
    const w = visit.walker, still = this.opts.reduced;
    const t = (shared.uTime.value += dt), hop = visit.hop.high * TALL;
    follow.hop = hop;
    follow.update(w, t, dt);
    const cam = follow.camera.position, up = cam.length() - 1;

    const sun = turnSun(w.d);
    shared.uWalker.value.set(...w.d).multiplyScalar(1 + floor(w.d) + follow.aloft * 0.32);
    // Sharp shadows where the visitor is, coarser ones for the whole planet.
    const wide = 0.42 + 0.95 * smooth(0.3, 1.6, up), c = this.sun.shadow.camera;
    this.sun.target.position.copy(shared.uWalker.value).multiplyScalar(1 - smooth(0.3, 1.6, up));
    this.sun.position.copy(sun).multiplyScalar(3).add(this.sun.target.position);
    if (Math.abs(c.right - wide) > 0.002) {
      c.left = c.bottom = -wide;
      c.right = c.top = wide;
      c.updateProjectionMatrix();
    }

    // Flying is still under the same sky; only the view from space is without one.
    const inside = Math.max(1 - smooth(0.12, 0.75, up), smooth(0, 0.4, follow.aloft));
    this.sky.material.uniforms.uInside.value = this.air.material.uniforms.uInside.value = inside;
    this.sky.visible = inside > 0.001;
    this.stars.material.uniforms.uTitle.value = 1 - follow.k;
    this.stars.material.uniforms.uTall.value = follow.camera.aspect < 1 ? 1 : 0;
    this.air.visible = inside < 0.999;
    for (const g of this.grass) g.mesh.visible = up < 1.4 && angle(g.d, w.d) < 0.86;

    this.garden.update(cam);
    this.garden.shake(visit.shakes, this.pools);
    this.life.update(t, dt, w.d, up, this.dust);
    this.leaves.update(dt);

    // -- the visitor
    const { ride } = visit;
    this.saucer.update(t, dt, visit, follow, this.light);
    this.walking += ((w.speed > 0.01 && !ride ? 1 : 0) - this.walking) * (1 - Math.exp(-dt * 10));
    const wave = visit.view.started && !ride ? 0 : 1, fall = visit.knock ? poseOf(visit.knock) : null;
    this.sore.begin();
    if (fall?.dizzy && !still) this.dazed(w.d, w.face, visit.knock!.lie, t);
    this.balls.update(visit.balls, dt, this.light, still);
    if (!this.saucer.passenger(this.bot.group.matrix, visit, t, BOT)) stand(this.bot.group.matrix, w.d, w.face, BOT, floor(w.d) + hop + (fall?.high ?? 0));
    const airborne = visit.hop.count > 0;
    if (this.hopped && !airborne) this.dust.burst(v(w.d).multiplyScalar(1 + floor(w.d) + hop), 9, { color: ["#e8dcc0", "#cdbba0"], out: 0.012, wide: 0.05, size: 0.012, grow: 1.8, life: 0.6, alpha: 0.4 });
    this.hopped = airborne;
    this.bot.group.matrixWorldNeedsUpdate = true;
    this.bot.update(t, dt, { stride: w.stride * 120, walking: this.walking, waving: wave, hop: ride ? undefined : visit.hop, fall: fall ?? undefined });
    if (!ride && !hop && angle(w.d, this.lastFlower) > 0.013) {
      this.lastFlower = w.d;
      const side = unit(cross(w.d, w.face));
      for (const s of [-1, 1]) this.flowers.add(step(w.d, [side[0] * s, side[1] * s, side[2] * s], 0.014 + Math.random() * 0.03), t);
      if (w.speed > 0.18 && !still) this.dust.burst(shared.uWalker.value, 2, { color: ["#dfcfa8", "#cdbba0"], out: 0.02, wide: 0.02, size: 0.012, grow: 1.6, life: 0.7, alpha: 0.35 });
    }

    // -- the neighbours
    this.robots.begin();
    for (const n of visit.neighbours) {
      // Whoever is under the saucer when it flies over comes along for a moment.
      const was = this.lifted.get(n.id) ?? 0, taken = ride?.phase === "fly" && angle(n.d, visit.saucer.d) < 0.045 ? 1 : 0;
      const up = was + (taken - was) * (1 - Math.exp(-dt * (taken ? 5 : 2.2)));
      this.lifted.set(n.id, up);
      const hit = n.knock && !still ? poseOf(n.knock) : null;
      if (hit?.dizzy && angle(n.d, w.d) < 0.9) this.dazed(n.d, n.face, n.knock!.lie, t + n.id);
      this.tipped(stand(m, n.d, n.face, BOT * 0.92, floor(n.d) + up * 0.13 + (hit?.high ?? 0), still ? 0 : up * 7), hit?.pitch ?? 0, hit?.sink ?? 0);
      this.robots.add(m, n.id, t, n.stride * 130, n.wait > 0 || up > 0.05 || n.knock ? 0 : 1, up > 0.05 ? 1 : n.cheer, hit ? 1 : 0);
    }
    this.robots.end();
    this.sore.end();

    this.heavens.update(t, dt, follow, inside);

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

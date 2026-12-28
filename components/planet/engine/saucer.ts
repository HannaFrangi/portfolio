import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { angle, smooth, step, towards, type V3 } from "@/lib/planet/ground";
import type { Stroll } from "@/lib/planet/stroll";
import { floor } from "@/lib/planet/walk";
import type { Follow } from "./camera";
import { meshNamed, plain, stand, type Particles } from "./parts";
import { beamMaterial, nightlightMaterial, paneMaterial, planetLit } from "./shade";

const WIDE = 0.15, COW = 0.034;
const RESTS = 0.17, FLIES = 0.3; // how high it hangs, waiting and flying
/** Where you stand once it's yours: on the hull, behind the dome. In the saucer's own size. */
const DECK = { back: 0.29, up: 0.1 };

/** What's on the dark side of the planet. It isn't on any list, and nothing on the page mentions it. */
export class Saucer {
  group = new THREE.Group();
  private ship = new THREE.Group();
  private lamps: THREE.Object3D | null = null;
  private cow: THREE.Mesh | null = null;
  private beam = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 1, 1, 48, 1, true).translate(0, 0.5, 0), beamMaterial(false));
  private pool = new THREE.Mesh(new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2), beamMaterial(true));
  private asked = false;
  private high = RESTS;
  private lean = 0;
  private sway: V3 = [0, 0, 1]; // the cow hangs a little behind
  private spark = 0;
  private hung = 0.42;
  private up = new THREE.Vector3();
  private tip = new THREE.Matrix4();

  constructor(private reduced: boolean) {
    this.group.visible = false;
    this.beam.renderOrder = 7;
    this.pool.renderOrder = 6;
    for (const o of [this.ship, this.beam, this.pool]) o.matrixAutoUpdate = false;
    this.group.add(this.ship, this.beam, this.pool);
  }

  /** Fetched after the landing, so it never holds up the title. */
  private async load(visit: Stroll) {
    const { scene } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync("/models/egg.glb");
    scene.updateMatrixWorld(true);
    const shape = (name: string) => plain(meshNamed(scene, name)!), paint = nightlightMaterial();
    const glass = planetLit(new THREE.MeshPhongMaterial({ color: "#c8fff0", specular: "#ffffff", shininess: 90, emissive: "#1c4a40", transparent: true, opacity: 0.32, depthWrite: false }), { key: "saucer-glass" });
    const dome = new THREE.Mesh(shape("ufo_dome"), glass);
    dome.renderOrder = 8;
    this.lamps = new THREE.Mesh(shape("ufo_glow"), paneMaterial());
    this.ship.add(new THREE.Mesh(shape("ufo"), paint), this.lamps, dome);
    this.cow = new THREE.Mesh(shape("cow"), paint);
    this.cow.matrixAutoUpdate = false;
    this.group.add(this.cow);
    this.group.traverse((o) => (o.frustumCulled = false));
    this.sway = visit.saucer.d;
    this.group.visible = visit.saucer.here = true;
  }

  update(t: number, dt: number, visit: Stroll, follow: Follow, light: Particles) {
    if (follow.k < 1) return;
    if (!this.asked) {
      this.asked = true;
      this.load(visit).catch(() => {}); // then there simply isn't one
    }
    follow.aloft = visit.aloft;
    if (!this.cow || !this.lamps) return;
    const { saucer: s, ride } = visit, { reduced } = this, { d } = s, far = angle(d, visit.walker.d), still = reduced ? 0 : t;
    this.group.visible = far < 1.4;
    if (!this.group.visible) return;

    const flying = ride?.phase === "fly", speed = flying ? visit.walker.speed : s.speed;
    this.high += ((ride ? FLIES : RESTS) - this.high) * (1 - Math.exp(-dt * 1.7));
    // Waiting, it dips towards whoever comes up to it, so they can see who's waving.
    this.lean += ((ride ? speed * 0.75 : 0.2 * smooth(0.5, 0.2, far)) - this.lean) * (1 - Math.exp(-dt * 4));
    const high = this.high + Math.sin(still * 1.3) * 0.004;
    stand(this.ship.matrix, d, s.face, WIDE, high).multiply(this.tip.makeRotationX(this.lean + Math.sin(still * 0.9) * 0.03));
    this.lamps.rotation.y = t * (reduced ? 0.1 : 0.9);

    // -- the beam, down to whatever is below
    const low = floor(d) + 0.0015, long = high - 0.02 - low;
    const pulse = 1 + (reduced ? 0 : Math.sin(t * 2.6) * 0.06), wide = 0.034 * pulse;
    stand(this.beam.matrix, d, s.face, wide, low, 0, long / wide);
    stand(this.pool.matrix, d, s.face, wide * 1.25, low + 0.002);
    this.spark -= dt;
    if (!reduced && this.spark < 0) {
      this.spark = 0.07;
      this.up.set(...d).multiplyScalar(1 + low + 0.01);
      light.burst(this.up, 1, { color: ["#b8ffe2", "#eafff6"], out: 0.13, wide: 0.012, size: 0.006, life: 1, spread: 0.02 });
    }

    // -- the cow turns slowly in the light, and swings behind when it flies
    const gap = angle(this.sway, d);
    this.sway = gap > 0.6 ? d : step(this.sway, towards(this.sway, d), gap * (1 - Math.exp(-dt * 5)));
    this.hung += ((flying ? 0.66 : 0.42) - this.hung) * (1 - Math.exp(-dt * 2));
    const k = this.hung + Math.sin(still * 0.8) * 0.06;
    stand(this.cow.matrix, this.sway, s.face, COW, low + long * k, still * 0.7).multiply(this.tip.makeRotationX(0.25 + Math.sin(still * 1.1) * 0.22));
    for (const o of [this.ship, this.beam, this.pool, this.cow]) o.matrixWorldNeedsUpdate = true;
  }

  /** Where the visitor's robot is while the saucer has it, or null when it's on its own feet. */
  passenger(out: THREE.Matrix4, visit: Stroll, t: number, size: number): THREE.Matrix4 | null {
    const { ride, walker: w, saucer: s } = visit;
    if (!ride) return null;
    if (ride.phase === "fly") {
      const pop = smooth(0, 0.35, ride.t);
      this.tip.makeTranslation(0, DECK.up, -DECK.back).scale(this.up.setScalar((size / WIDE) * Math.max(pop, 1e-3)));
      return out.copy(this.ship.matrix).multiply(this.tip);
    }
    const a = visit.aloft, low = floor(w.d);
    return stand(out, w.d, s.face, size * Math.max(1e-3, smooth(1, 0.86, a)), low + (this.high - 0.03 - low) * a, this.reduced ? 0 : t * 2.2 * Math.min(1, a * 6));
  }
}

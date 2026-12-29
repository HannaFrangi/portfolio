import * as THREE from "three";
import { angle, height, smooth, step, type V3 } from "@/lib/planet/ground";
import { kindOf } from "@/lib/planet/garden";
import { TREES, flat, greenAt, turned } from "@/lib/planet/land";
import { Crowd, stand, v, type Particles } from "./parts";
import { fireflyMaterial, shared, wingMaterial } from "./shade";

type Fly = { d: V3; way: number; phase: number; high: number };
const WINGS = ["#ff9b54", "#ffe27a", "#8fd3ff", "#ffb3d1", "#ffffff"].map((c) => new THREE.Color(c));
const FALLING: Record<number, string[]> = { 3: ["#ffd6e0", "#f7a8bd", "#ffffff"], 2: ["#ff9b3d", "#e2622a", "#ffc65c"] };

/** Any direction along the ground. */
const around = (d: V3, a: number) => turned(d, flat(d, Math.abs(d[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1]), a);

/** Small company: butterflies by day, fireflies by night, and petals coming down under the right trees. */
export class Life {
  group = new THREE.Group();
  private butterflies: Fly[];
  private wings: Crowd;
  private fireflies: Fly[];
  private lights: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private m = new THREE.Matrix4();
  private wait = 0;

  constructor(private opts: { low: boolean; reduced: boolean }) {
    const { low } = opts, fly = (): Fly => ({ d: [0, 0, -1], way: Math.random() * 6.28, phase: Math.random() * 100, high: Math.random() });
    this.butterflies = Array.from({ length: low ? 7 : 16 }, fly);
    this.fireflies = Array.from({ length: low ? 36 : 110 }, fly);

    const wing = new THREE.BufferGeometry();
    wing.setAttribute("position", new THREE.Float32BufferAttribute([1, -1].flatMap((s) => [0, 0, 0.5, s * 1, 0, 0.95, s * 0.9, 0, 0.05, 0, 0, 0.5, s * 0.9, 0, 0.05, 0, 0, -0.1, 0, 0, 0.1, s * 0.75, 0, -0.1, s * 0.5, 0, -0.75, 0, 0, 0.1, s * 0.5, 0, -0.75, 0, 0, -0.35]), 3));
    wing.setAttribute("normal", new THREE.Float32BufferAttribute(Array.from({ length: 24 }, () => [0, 1, 0]).flat(), 3));
    this.wings = new Crowd(wing, wingMaterial(), this.butterflies.length);

    const g = new THREE.BufferGeometry(), n = this.fireflies.length;
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("aPhase", new THREE.BufferAttribute(new Float32Array(this.fireflies.map((f) => f.phase)), 1));
    this.lights = new THREE.Points(g, fireflyMaterial());
    this.lights.frustumCulled = false;
    this.lights.renderOrder = 6;
    this.group.add(this.wings.mesh, this.lights);
  }

  /** Keeps near the visitor: whoever is left behind turns up again somewhere ahead. */
  private wander(f: Fly, here: V3, t: number, dt: number, pace: number, reach: number) {
    if (angle(f.d, here) > reach) {
      f.d = step(here, around(here, Math.random() * 6.28), reach * Math.sqrt(0.02 + Math.random() * 0.9));
    }
    f.way += Math.sin(t * 0.9 + f.phase) * dt * 2.4;
    const way = around(f.d, f.way);
    f.d = step(f.d, way, pace * dt);
    return way;
  }

  resize(px: number) {
    this.lights.material.uniforms.uScale.value = px;
  }

  update(t: number, dt: number, here: V3, up: number, petals: Particles) {
    const { reduced } = this.opts, near = up < 0.5, day = smooth(0.05, 0.3, v(here).dot(shared.uSun.value)), night = smooth(0.05, -0.2, v(here).dot(shared.uSun.value));
    this.group.visible = near && !reduced;
    if (!this.group.visible) return;

    this.wings.begin();
    if (day > 0.02)
      for (const [i, f] of this.butterflies.entries()) {
        const way = this.wander(f, here, t, dt, 0.022, 0.34);
        if (greenAt(f.d) < 0.5) continue;
        const high = height(f.d) + 0.017 + f.high * 0.02 + Math.sin(t * 2.3 + f.phase) * 0.004 + Math.abs(Math.sin(t * 9 + f.phase)) * 0.0018;
        this.wings.add(stand(this.m, f.d, way, 0.0046 * day, high), WINGS[i % WINGS.length]);
      }
    this.wings.end();

    this.lights.visible = night > 0.01;
    if (this.lights.visible) {
      const at = this.lights.geometry.getAttribute("position") as THREE.BufferAttribute;
      this.fireflies.forEach((f, i) => {
        this.wander(f, here, t, dt, 0.009, 0.5);
        const r = 1 + height(f.d) + 0.008 + f.high * 0.05 + Math.sin(t * 0.7 + f.phase) * 0.006;
        at.setXYZ(i, f.d[0] * r, f.d[1] * r, f.d[2] * r);
      });
      at.needsUpdate = true;
      this.lights.material.uniforms.uNight.value = night;
    }

    this.wait -= dt;
    if (this.wait > 0) return;
    this.wait = 0.16;
    const under = TREES.filter((o) => angle(o.d, here) < 0.3 && FALLING[kindOf(o)]);
    const tree = under[Math.floor(Math.random() * under.length)];
    if (!tree) return;
    const top = v(tree.d).multiplyScalar(1 + height(tree.d) + 0.05 * tree.size + Math.random() * 0.02);
    petals.burst(top, 1, { color: FALLING[kindOf(tree)], out: 0, wide: 0.02, pull: 0.022, size: 0.0055, life: 4.6, spread: 0.03, alpha: 0.95 });
  }
}

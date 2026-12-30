import * as THREE from "three";
import { BALL, type Ball } from "@/lib/planet/balls";
import { Crowd, v, type Particles } from "./parts";
import { paintedMaterial } from "./shade";

const STRIPES = ["#e8683a", "#fff6e2", "#2f9c95", "#fff6e2", "#f4b93f", "#fff6e2"].map((c) => new THREE.Color(c));

/** A beach ball: six stripes from pole to pole, and a white button on each end. */
function beachBall() {
  const g = new THREE.SphereGeometry(1, 36, 20).toNonIndexed(), p = g.getAttribute("position"), col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i += 3) {
    const [x, y, z] = [0, 1, 2].map((k) => (p.getComponent(i, k) + p.getComponent(i + 1, k) + p.getComponent(i + 2, k)) / 3);
    const turn = (Math.atan2(z, x) / (Math.PI * 2) + 1) % 1;
    const c = Math.abs(y) > 0.95 ? STRIPES[1] : STRIPES[Math.floor(turn * STRIPES.length)];
    for (let k = 0; k < 3; k++) col.set([c.r, c.g, c.b], (i + k) * 3);
  }
  // Round, not faceted.
  g.setAttribute("normal", p.clone());
  g.deleteAttribute("uv");
  return g.setAttribute("color", new THREE.BufferAttribute(col, 3));
}

/** Draws the balls, rolling the way they go. */
export class Balls {
  mesh: THREE.InstancedMesh;
  private crowd: Crowd;
  private seen: { p: THREE.Vector3; q: THREE.Quaternion }[] = [];
  private spark = 0;
  private m = new THREE.Matrix4();
  private to = new THREE.Vector3();
  private axis = new THREE.Vector3();
  private turn = new THREE.Quaternion();
  private size = new THREE.Vector3(BALL, BALL, BALL);

  constructor(count: number) {
    this.crowd = new Crowd(beachBall(), paintedMaterial(), count, true);
    this.mesh = this.crowd.mesh;
    this.mesh.receiveShadow = true;
  }

  update(balls: Ball[], dt: number, light: Particles, reduced: boolean) {
    this.spark -= dt;
    this.crowd.begin();
    balls.forEach((b, i) => {
      const to = this.to.copy(v(b.d)).multiplyScalar(1 + b.high + BALL);
      const was = (this.seen[i] ??= { p: to.clone(), q: new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v(b.home)).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(1.1, i, 0.4))) });
      const far = was.p.distanceTo(to);
      // Put back where it belongs, it doesn't roll there.
      if (far > 1e-6 && far < 0.3) {
        this.axis.crossVectors(to, was.p).normalize().negate();
        was.q.premultiply(this.turn.setFromAxisAngle(this.axis, (b.lap ? 0.35 : 1) * (far / BALL)));
      }
      was.p.copy(to);
      this.crowd.add(this.m.compose(to, was.q, this.size));
      if (b.lap && this.spark < 0 && !reduced) light.burst(to, 1, { color: ["#ffd27a", "#fff2cf", "#ff9a5c"], out: 0.004, wide: 0.012, size: 0.013, life: 0.8, spread: 0.003 });
    });
    if (this.spark < 0) this.spark = 0.022;
    this.crowd.end();
  }
}

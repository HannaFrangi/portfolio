import * as THREE from "three";
import { angle, clamp, dot, step, type V3 } from "@/lib/planet/ground";
import { PLACES } from "@/lib/planet/places";
import { flat, local, turned } from "@/lib/planet/land";
import { floor, type Walker } from "@/lib/planet/walk";

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (2 - 2 * t) ** 3 / 2);
const SWOOP = 3.4; // seconds from space down to the road
const FAR_OUT = 3.6;
const HIGH = 0.29; // up in the air
const ACROSS = new THREE.Vector3(1, 0, 0);

/** Would a camera here be inside a building? */
const walled = (d: V3) =>
  PLACES.some((p) => {
    if (dot(d, p.d) < 0.96) return false;
    const { x, z } = local(p, d), w = p.walls, room = 0.016;
    return Math.abs(x) < w.side + room && z > -w.back - room && z < w.front + room;
  });

/**
 * Follows the walker over the planet, a little above and behind. Before the walk starts it hangs in
 * space with the whole planet in view, and comes down from there in one long swoop.
 */
export class Follow {
  camera = new THREE.PerspectiveCamera(46, 1, 0.006, 70);
  /** 0 in space, 1 on the ground. */
  k = 0;
  /** How far behind the walker, and how far up it looks (for the rocket). */
  reach = 0.17;
  lift = 0;
  /** Looking up (+) or down (-), in radians, when the mouse is the camera. */
  tilt = 0;
  /** 0 on the ground, 1 while something is carrying the walker through the air. */
  aloft = 0;
  /** How high the walker has jumped. The camera only goes some of the way, and more of it off a mushroom. */
  hop = 0;
  /** A knock, 1 at its hardest. It wears off by itself. */
  jolt = 0;
  private landing = false;
  private near = 0.17;
  private high = 0;
  private lifted = 0;
  private inset = new THREE.Vector2();
  private size = new THREE.Vector2(1, 1);
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private a = new THREE.Vector3();
  private b = new THREE.Vector3();
  private c = new THREE.Vector3();
  private turn = new THREE.Quaternion();
  private rock = new THREE.Euler();

  constructor(private reduced: boolean) {}

  resize(w: number, h: number) {
    this.size.set(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }
  /** Moves the planet aside for the title: pixels, right and down. */
  setInset(right: number, bottom: number) {
    this.inset.set(right / 2, bottom / 2);
  }
  land(now = false) {
    this.landing = true;
    if (now || this.reduced) this.k = 1;
  }
  zoom(by: number) {
    this.reach = clamp(this.reach * by, 0.09, 0.42);
  }

  update(w: Walker, t: number, dt: number) {
    const { camera, a, b, c } = this;
    if (this.landing && this.k < 1) this.k = Math.min(1, this.k + dt / SWOOP);
    const k = ease(this.k);

    // -- on the ground: as far back as there's room for
    const back: V3 = [-w.look[0], -w.look[1], -w.look[2]];
    let free = 0.045;
    const { aloft } = this, reach = this.reach * (1 + aloft * 1.15);
    while (free < reach && (aloft > 0.5 || !walled(step(w.d, back, free + 0.012)))) free += 0.012;
    this.near += (Math.min(free, reach) - this.near) * (1 - Math.exp(-dt * (free < this.near && !aloft ? 14 : 3)));
    const ground = floor(w.d) * (1 - aloft) + HIGH * aloft + this.hop * 0.4 + Math.max(0, this.hop - 0.05) * 0.45;
    this.high += (ground - this.high) * (1 - Math.exp(-dt * 8));
    this.lifted += (this.lift - this.lifted) * (1 - Math.exp(-dt * 1.6));
    let d = step(w.d, back, this.near);
    let eye = Math.max(floor(d) + 0.022, this.high + 0.046 + this.near * 0.27 - this.lifted * 0.03);
    a.set(d[0], d[1], d[2]).multiplyScalar(1 + eye);
    b.set(w.d[0], w.d[1], w.d[2]).multiplyScalar(1 + this.high + 0.036 + this.lifted * 0.24).addScaledVector(c.set(w.look[0], w.look[1], w.look[2]), 0.06);
    c.set(w.d[0], w.d[1], w.d[2]);
    this.q.setFromRotationMatrix(this.m.lookAt(a, b, c));
    // From the air the planet is the thing to see, so there it starts out looking down.
    const tilt = Math.max(-1.05, this.tilt - 0.52 * aloft);
    if (tilt) {
      // Round the walker's head and back down to the grass, where it stops and only the view goes on up.
      const head = this.high + 0.036, far = Math.hypot(this.near, eye - head), up = Math.atan2(eye - head, this.near) - tilt;
      d = step(w.d, back, far * Math.cos(up));
      eye = Math.max(floor(d) + 0.026, head + far * Math.sin(up));
      a.set(d[0], d[1], d[2]).multiplyScalar(1 + eye);
      this.q.multiply(this.turn.setFromAxisAngle(ACROSS, tilt));
    }

    if (k < 1) {
      // -- in space: over the front of the planet, rocking gently
      const sway = this.reduced ? 0 : Math.sin(t * 0.07) * 0.22;
      const over = step(w.d, turned(w.d, w.look, 0.75 + sway), 0.5), up = flat(over, [0, 0.75, -0.66]);
      const portrait = this.size.x < this.size.y;
      const far = portrait ? FAR_OUT * clamp(0.78 / (this.size.x / this.size.y), 1, 1.5) : FAR_OUT;
      const wide = angle(over, d), dir = step(over, flat(over, d), wide * k);
      const r = Math.exp(Math.log(far) * (1 - k) + Math.log(1 + eye) * k);
      a.set(dir[0], dir[1], dir[2]).multiplyScalar(r);
      b.set(0, 0, 0);
      c.set(up[0], up[1], up[2]);
      const space = new THREE.Quaternion().setFromRotationMatrix(this.m.lookAt(c.clone().set(over[0], over[1], over[2]), b, new THREE.Vector3(up[0], up[1], up[2])));
      this.q.slerpQuaternions(space, this.q.clone(), k * k * (3 - 2 * k));
    }
    camera.position.copy(a);
    camera.quaternion.copy(this.q);
    this.jolt = this.jolt < 0.01 ? 0 : this.jolt * Math.exp(-dt * 6);
    if (this.jolt && !this.reduced) camera.quaternion.multiply(this.turn.setFromEuler(this.rock.set(Math.sin(t * 61) * 0.028 * this.jolt, Math.sin(t * 47) * 0.02 * this.jolt, Math.sin(t * 53) * 0.035 * this.jolt)));

    const portrait = this.size.x < this.size.y;
    const fov = 40 + ((portrait ? 72 : 50) - 40) * k;
    if (Math.abs(camera.fov - fov) > 0.01) camera.fov = fov;
    const { x, y } = this.size;
    if (k < 1) camera.setViewOffset(x, y, this.inset.x * (1 - k), this.inset.y * (1 - k), x, y);
    else if (camera.view?.enabled) camera.clearViewOffset();
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }

  /** Is this point in front of the horizon? */
  sees(p: THREE.Vector3) {
    const c = this.camera.position, d = this.c.copy(p).sub(c), len = d.length();
    d.divideScalar(len);
    const b = -c.dot(d), off = c.lengthSq() - b * b;
    return off > 0.985 || b > len || b < 0;
  }
}

import * as THREE from "three";
import { angle, at, cross, smooth, step, towards, type V3 } from "@/lib/planet/ground";
import type { Follow } from "./camera";
import { Crowd, meshNamed, plain, stand, type Assets } from "./parts";
import { balloonMaterial, birdMaterial, bodyMaterial, cloudMaterial, paintedMaterial, paneMaterial, ringMaterial, shared, streakMaterial } from "./shade";

const FAR = 14; // how far off the moons hang: always the same, wherever the visitor walks
const AXIS: V3 = [0, 0, 1];
const SHAPES = ["heap", "bank", "tuft", "tower", "drift"];

let seed = 11;
const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

// ---------------------------------------------------------------- where things are

type Cloud = { lon: number; lat: number; r: number; size: number; shape: number; turn: number; drift: number };

/** Low clouds near the visitor, and bigger ones higher up that show further round the planet. */
function layer(n: number, low: boolean): Cloud[] {
  return Array.from({ length: n }, (_, i) => {
    const s = 1 - (2 * (i + 0.5)) / n;
    return {
      lon: i * 2.399963 + random() * 0.3,
      lat: Math.asin(Math.max(-0.98, Math.min(0.98, s + (random() - 0.5) * 0.1))),
      r: low ? 1.27 + random() * 0.1 : 1.5 + random() * 0.24,
      size: low ? 0.055 + random() * 0.06 : 0.15 + random() * 0.16,
      shape: Math.floor(random() * SHAPES.length),
      turn: random() * 0.6 - 0.3,
      drift: (low ? 0.005 : 0.0025) * (0.7 + random() * 0.6),
    };
  });
}

const BALLOONS = [
  { lon: 52, lat: 25, r: 1.3, size: 0.075 },
  { lon: 96, lat: -4, r: 1.37, size: 0.085 },
  { lon: 143, lat: 27, r: 1.33, size: 0.07 },
  { lon: 199, lat: 2, r: 1.29, size: 0.08 },
  { lon: 246, lat: 30, r: 1.38, size: 0.09 },
  { lon: 292, lat: 0, r: 1.31, size: 0.07 },
  { lon: 334, lat: 28, r: 1.34, size: 0.08 },
];

/** Where the airship first crosses the road, and which way it was going. */
const CROSSING = at(16, 9), ACROSS = towards(CROSSING, at(34, 60));

const BODIES = [
  { lon: 61, lat: 12, size: 1.25, color: ["#e9b98a", "#c97b4c"], ring: true },
  { lon: 98, lat: 16, size: 0.62, color: ["#efeadb", "#b9b3a2"], ring: false },
  { lon: 150, lat: -4, size: 0.4, color: ["#a9c7a0", "#5f8f7c"], ring: false },
  { lon: 204, lat: 9, size: 0.95, color: ["#9fc3cf", "#5b87a6"], ring: true },
  { lon: 256, lat: 15, size: 0.55, color: ["#efeadb", "#b9b3a2"], ring: false },
  { lon: 308, lat: -2, size: 0.45, color: ["#e79a73", "#a9543c"], ring: false },
];

/** Everything overhead: clouds, birds, balloons, the moons, and falling stars at night. */
export class Heavens {
  group = new THREE.Group();
  private first = layer(10, true).map((c, i) => ({ ...c, r: 1.32, size: 0.13 + (i % 4) * 0.03, lat: -0.75 + ((i * 0.37) % 1) * 1.7, lon: i * 2.4, drift: 0.006 + (i % 3) * 0.002, shape: 0 }));
  private near: Cloud[];
  private far: Cloud[];
  private clouds: Crowd[];
  private birds: Crowd;
  private balloons: Crowd[];
  private airship = new THREE.Group();
  private bodies: { group: THREE.Group; d: THREE.Vector3; materials: THREE.ShaderMaterial[] }[];
  private streak: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private fall = { age: 9, wait: 2.5, from: new THREE.Vector3(), way: new THREE.Vector3() };
  private m = new THREE.Matrix4();
  private spot = new THREE.Vector3();
  private room = 0; // more of it for whoever flies through

  constructor({ sky }: Assets, private opts: { low: boolean; reduced: boolean }) {
    const { low } = opts, shape = (name: string) => plain(meshNamed(sky, name)!);
    this.near = layer(low ? 80 : 130, true);
    this.far = layer(low ? 60 : 105, false);
    const white = cloudMaterial();
    this.clouds = SHAPES.map((name) => new Crowd(shape(`cloud_${name}`), white, 60));
    for (const c of this.clouds) c.mesh.renderOrder = 5;
    this.birds = new Crowd(shape("bird"), birdMaterial(), 70);
    const cloth = balloonMaterial();
    this.balloons = [0, 1, 2].map((i) => new Crowd(shape(`balloon_${i}`), cloth, 3));
    this.airship.add(new THREE.Mesh(shape("airship"), paintedMaterial()), new THREE.Mesh(shape("airship_glow"), paneMaterial()));
    this.airship.matrixAutoUpdate = false;
    this.bodies = BODIES.map(({ lon, lat, size, color, ring }) => {
      const group = new THREE.Group(), materials = [bodyMaterial(color[0], color[1], ring)];
      const ball = new THREE.Mesh(new THREE.SphereGeometry(size, 40, 28), materials[0]);
      ball.renderOrder = -7;
      group.add(ball);
      if (ring) {
        materials.push(ringMaterial(color[0], color[1], size * 1.35, size * 2.15));
        const band = new THREE.Mesh(new THREE.RingGeometry(size * 1.35, size * 2.15, 90, 1), materials[1]);
        band.renderOrder = -6;
        group.add(band);
      }
      const [x, y, z] = at(lon, lat);
      group.traverse((o) => (o.frustumCulled = false));
      // Level with whoever sees it low over the road, then tipped sideways and towards them.
      const [ux, uy, uz] = at(lon - 78, 15);
      group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(ux - x * 0.8, uy - y * 0.8, uz - z * 0.8 + 0.42).normalize());
      return { group, d: new THREE.Vector3(x, y, z), materials };
    });
    this.streak = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), streakMaterial());
    this.streak.renderOrder = -5;
    this.streak.frustumCulled = false;
    this.group.add(...this.clouds.map((c) => c.mesh), this.birds.mesh, ...this.balloons.map((c) => c.mesh), this.airship, ...this.bodies.map((b) => b.group), this.streak);
  }

  update(t: number, dt: number, follow: Follow, inside: number) {
    const { reduced } = this.opts, { camera } = follow, cam = camera.position, still = reduced ? 0 : t;
    const here: V3 = [cam.x / cam.length(), cam.y / cam.length(), cam.z / cam.length()];
    // Only the first few clouds are there in the view from space; the rest arrive with the landing.
    const landed = smooth(0.62, 1, follow.k);
    // The higher up, the further round the planet there is to see.
    const further = Math.max(0, Math.acos(Math.min(1, 1 / cam.length())) - 0.34) * landed;

    this.room = follow.aloft;
    for (const c of this.clouds) c.begin();
    for (const c of this.first) this.cloud(c, still, 1 - this.behindWords(c, still, follow), cam);
    if (landed > 0)
      for (const c of [...this.near, ...this.far]) {
        const lon = c.lon + still * c.drift, d = this.dir(lon, c.lat);
        // Below the horizon there's no point drawing it.
        if (angle(d, here) < (c.r < 1.45 ? 0.86 : 1.22) + further) this.cloud(c, still, landed, cam);
      }
    for (const c of this.clouds) c.end();

    this.birds.begin();
    if (!reduced && landed > 0) this.flocks(t, landed, here, 0.75 + further);
    this.birds.end();

    for (const c of this.balloons) c.begin();
    if (landed > 0)
      BALLOONS.forEach((b, i) => {
        const lon = (b.lon * Math.PI) / 180 + Math.sin(still * 0.021 + i * 2) * 0.09, lat = (b.lat * Math.PI) / 180 + Math.sin(still * 0.017 + i) * 0.05;
        const d = this.dir(lon, lat);
        stand(this.m, d, cross(AXIS, d), b.size * landed, b.r - 1 + Math.sin(still * 0.35 + i * 1.7) * 0.008, still * 0.05 + i);
        this.balloons[i % this.balloons.length].add(this.m);
      });
    for (const c of this.balloons) c.end();

    // One airship circles the planet, crossing over the road so it's mostly seen from the side.
    this.airship.visible = landed > 0;
    const over = step(CROSSING, ACROSS, (still - 16) * 0.0125), next = step(CROSSING, ACROSS, (still - 15) * 0.0125);
    stand(this.airship.matrix, over, [next[0] - over[0], next[1] - over[1], next[2] - over[2]], 0.12 * Math.max(landed, 1e-3), 0.29 + Math.sin(still * 0.5) * 0.004);
    this.airship.matrixWorldNeedsUpdate = true;

    for (const b of this.bodies) {
      b.group.visible = inside > 0.01;
      b.group.position.copy(cam).addScaledVector(b.d, FAR);
      for (const m of b.materials) m.uniforms.uInside.value = inside;
    }
    this.fallingStar(dt, follow, inside);
  }

  private dir(lon: number, lat: number): V3 {
    return [Math.sin(lon) * Math.cos(lat), Math.cos(lon) * Math.cos(lat), Math.sin(lat)];
  }

  private cloud(c: Cloud, t: number, share: number, cam: THREE.Vector3) {
    const d = this.dir(c.lon + t * c.drift, c.lat);
    // The camera goes straight through this layer on its way down, so they make way.
    const aside = smooth(0.06 + this.room * 0.3, (c.r > 1.45 ? 0.3 : c.size > 0.12 ? 0.4 : 0.2) + this.room * 0.5, Math.hypot(d[0] * c.r - cam.x, d[1] * c.r - cam.y, d[2] * c.r - cam.z));
    const size = c.size * aside * share;
    if (size > 0.002) this.clouds[c.shape].add(stand(this.m, d, cross(AXIS, d), size, c.r - 1, c.turn));
  }

  /** The words on the title sit at the top on a tall screen, on the left on a wide one. Nothing drifts behind them. */
  private behindWords(c: Cloud, t: number, follow: Follow) {
    const d = this.dir(c.lon + t * c.drift, c.lat);
    const { x, y } = this.spot.set(d[0], d[1], d[2]).multiplyScalar(c.r).project(follow.camera);
    const words = follow.camera.aspect < 1 ? smooth(0.12, 0.26, y) : smooth(0, -0.14, x) * smooth(0.75, 0.55, Math.abs(y));
    return words * (1 - follow.k);
  }

  /** Nine flocks wander up and down the road, seven birds in a loose V each. */
  private flocks(t: number, share: number, here: V3, sight: number) {
    for (let f = 0; f < 9; f++) {
      const way = f % 2 ? 1 : -1, pace = 0.016 + (f % 3) * 0.004;
      const spot = (s: number) => this.dir((f / 9) * Math.PI * 2 + way * s * pace, 0.24 + Math.sin(s * 0.05 + f * 1.9) * 0.3);
      const d = spot(t);
      if (angle(d, here) > sight) continue;
      const next = spot(t + 0.5), side = cross(d, next), long = Math.hypot(...side) || 1;
      const ahead: V3 = [next[0] - d[0], next[1] - d[1], next[2] - d[2]], far = Math.hypot(...ahead) || 1;
      for (let i = 0; i < 7; i++) {
        const row = Math.ceil(i / 2), left = i % 2 ? 1 : -1;
        const out = left * row * 0.0125 + Math.sin(t * 0.8 + i * 2.1 + f) * 0.002, back = row * 0.011 + Math.sin(t * 0.6 + i * 1.3) * 0.002;
        const p: V3 = [d[0] + (side[0] / long) * out - (ahead[0] / far) * back, d[1] + (side[1] / long) * out - (ahead[1] / far) * back, d[2] + (side[2] / long) * out - (ahead[2] / far) * back];
        this.birds.add(stand(this.m, p, [ahead[0] / far, ahead[1] / far, ahead[2] / far], 0.0085 * share, 0.17 + (f % 4) * 0.03 + Math.sin(t * 0.9 + i) * 0.002));
      }
    }
  }

  /** Every few seconds at night, one falls somewhere in view. */
  private fallingStar(dt: number, follow: Follow, inside: number) {
    const { fall, streak } = this, { camera } = follow, up = this.spot.copy(camera.position).normalize();
    const night = smooth(0, -0.2, up.dot(shared.uSun.value)) * inside;
    streak.visible = false;
    if (this.opts.reduced || night < 0.05) return;
    fall.age += dt;
    if (fall.age > fall.wait) {
      fall.age = 0;
      fall.wait = 3 + Math.random() * 5;
      fall.from.set(Math.random() * 1.5 - 0.75, 0.45 + Math.random() * 0.45, 0.5).unproject(camera).sub(camera.position).normalize();
      fall.way.randomDirection().cross(fall.from).normalize();
      if (fall.way.dot(up) > 0) fall.way.negate();
    }
    const k = fall.age / 0.9;
    if (k > 1) return;
    streak.visible = true;
    const at = fall.from.clone().addScaledVector(fall.way, k * 0.3).normalize();
    const along = fall.way.clone().addScaledVector(at, -fall.way.dot(at)).normalize(), across = new THREE.Vector3().crossVectors(at, along);
    streak.matrixAutoUpdate = false;
    streak.matrix.makeBasis(along.multiplyScalar(1.7), across.multiplyScalar(0.035), at.clone().negate()).setPosition(at.multiplyScalar(FAR).add(camera.position));
    streak.matrixWorldNeedsUpdate = true;
    streak.material.uniforms.uAlpha.value = Math.sin(k * Math.PI) * night;
  }
}

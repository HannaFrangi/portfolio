import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { angle, clamp } from "@/lib/planet/ground";
import { PLACES } from "@/lib/planet/places";
import { roomOf, type RoomId } from "@/lib/planet/rooms";
import type { Stroll } from "@/lib/planet/stroll";
import { flat, turned } from "@/lib/planet/land";
import type { BotLook } from "./bot";
import { Glow, INDOORS, OUTDOORS } from "./glow";
import { Hall, type HallKit } from "./hall";
import { Mirror, roomLit } from "./indoors";
import { Outdoors } from "./outdoors";
import type { Assets } from "./parts";
import { planetLit, shared } from "./shade";

/** How far down the screen the dot sits; matches .planet-aim in planet.css. */
const AIM = 0.44;

/** Draws the visit: the planet when the visitor is outside, the right hall when they're in one. */
export class Stage {
  outdoors: Outdoors;
  private renderer: THREE.WebGLRenderer;
  private halls = new Map<RoomId, Promise<Hall> | Hall>();
  private inside: RoomId | null = null;
  private kit: HallKit;
  /** Only where there's power to spare; phones draw straight to the screen. */
  private glow: Glow | null = null;
  private mirror: Mirror | null = null;
  private ratio: number;
  private slow = 0;
  private dragged = 0;
  /** The mouse is the camera, like in a game: nothing else turns it while the visitor walks. */
  private mouse = false;
  frames = 0;

  constructor(readonly canvas: HTMLCanvasElement, private visit: Stroll, assets: Assets, private opts: { low: boolean; reduced: boolean; font: string; failed: (e: unknown) => void }) {
    const { low, reduced, font } = opts;
    // With the lens on, it does the smoothing of edges.
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: low, powerPreference: "high-performance" });
    this.ratio = Math.min(window.devicePixelRatio || 1, low ? 1.25 : 2);
    this.renderer.setPixelRatio(this.ratio);
    if (!low) {
      this.glow = new Glow(this.renderer);
      this.mirror = new Mirror();
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFShadowMap;
    }
    const eyes = new THREE.MeshBasicMaterial({ color: "#8ff0e6", toneMapped: false }), bulb = new THREE.MeshBasicMaterial({ color: "#ff8a45", toneMapped: false });
    const paint = { map: assets.robotPaint }, visor = { color: "#141a1c", specular: "#8fa6a8", shininess: 60 };
    const outside: BotLook = { shell: planetLit(new THREE.MeshLambertMaterial(paint)), glass: planetLit(new THREE.MeshPhongMaterial(visor)), eyes, bulb };
    const indoors: BotLook = { shell: roomLit(new THREE.MeshLambertMaterial(paint)), glass: roomLit(new THREE.MeshPhongMaterial(visor)), eyes, bulb };
    this.outdoors = new Outdoors(visit, assets, outside, { low, reduced });
    this.kit = { gltf: new GLTFLoader().setMeshoptDecoder(MeshoptDecoder), images: new THREE.TextureLoader(), robot: assets.robot, look: indoors, low, reduced, font };
    visit.ready = (id) => this.hall(id) instanceof Hall;
    this.resize();
  }

  /** Starts loading a hall if it isn't there yet. Phones keep only the last two. */
  private hall(id: RoomId): Hall | Promise<Hall> {
    const have = this.halls.get(id);
    if (have) {
      this.halls.delete(id);
      this.halls.set(id, have);
      return have;
    }
    const loading = Hall.load(id, this.kit).then(async (hall) => {
      hall.resize(this.canvas.clientWidth || 1, this.canvas.clientHeight || 1);
      hall.arrive(this.visit);
      this.tone(true);
      // Compiled for where it will be drawn, so walking in doesn't stutter.
      this.renderer.setRenderTarget(this.glow?.picture ?? null);
      const compiled = this.renderer.compileAsync(hall.scene, hall.camera);
      this.renderer.setRenderTarget(null);
      this.tone(this.inside !== null);
      await compiled.catch(() => {});
      // The window may have changed shape meanwhile.
      hall.resize(this.canvas.clientWidth || 1, this.canvas.clientHeight || 1);
      this.halls.set(id, hall);
      const extra = [...this.halls].filter(([k, h]) => h instanceof Hall && k !== id && k !== this.inside);
      while (extra.length > (this.opts.low ? 1 : 3)) {
        const [k, h] = extra.shift()!;
        (h as Hall).dispose();
        this.halls.delete(k);
      }
      return hall;
    });
    loading.catch(this.opts.failed);
    this.halls.set(id, loading);
    return loading;
  }

  /** Colours come out as painted; only the very brightest are rolled off. */
  private tone(indoors: boolean) {
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = indoors ? 1.02 : 1.12;
  }

  // ---------------------------------------------------------------- pointer

  private spot(x: number, y: number): [number, number] {
    const r = this.canvas.getBoundingClientRect();
    return [((x - r.left) / r.width) * 2 - 1, 1 - ((y - r.top) / r.height) * 2];
  }

  /** The middle of the view, where the mouse points while it's the camera. Just above the robot's head. */
  aim(): [number, number] {
    const r = this.canvas.getBoundingClientRect();
    return [r.left + r.width / 2, r.top + r.height * AIM];
  }
  tap(x: number, y: number) {
    const { visit } = this;
    if (visit.view.dark) return;
    const [px, py] = this.spot(x, y);
    if (this.inside) {
      const hall = this.halls.get(this.inside);
      if (!(hall instanceof Hall)) return;
      const hit = hall.pick(px, py);
      if (!hit) return;
      if ("bot" in hit) hall.greet(hit.bot);
      else if ("floor" in hit) visit.walkInsideTo(...hit.floor);
      else {
        const s = visit.plan!.stops.find((o) => o.id === hit.stop)!;
        visit.walkInsideTo(s.x, s.z);
      }
      return;
    }
    const hit = this.outdoors.pick(px, py);
    if (!hit) return;
    if ("place" in hit) visit.goTo(hit.place);
    else if ("self" in hit) visit.jump();
    else if ("neighbour" in hit) this.outdoors.greet(hit.neighbour);
    else if ("saucer" in hit) visit.walkTo(hit.saucer);
    else {
      visit.walkTo(hit.ground);
      this.outdoors.mark(hit.ground);
    }
  }

  /** Is there something under the pointer worth a hand cursor? */
  hot(x: number, y: number) {
    const [px, py] = this.spot(x, y);
    if (!this.inside) {
      const hit = this.outdoors.pick(px, py);
      return !!hit && !("ground" in hit);
    }
    const hall = this.halls.get(this.inside);
    const hit = hall instanceof Hall ? hall.pick(px, py) : null;
    return !!hit && !("floor" in hit);
  }

  /** Looking round: radians to the right. */
  look(by: number) {
    this.dragged = 1.6;
    const { walker, visitor } = this.visit;
    if (this.inside) {
      visitor.look += by;
      const hall = this.halls.get(this.inside);
      if (hall instanceof Hall) hall.looking = 1.6;
    } else walker.look = turned(walker.d, walker.look, by);
  }
  steerByMouse(on: boolean) {
    this.mouse = on;
    // Given back: whatever's on the wall may turn the camera again.
    for (const hall of this.halls.values()) if (hall instanceof Hall) hall.looking = Math.min(hall.looking, 1.6);
  }
  /** The mouse moved: radians to the right and up. */
  turn(right: number, up: number) {
    const { visit } = this, { follow } = this.outdoors;
    if (visit.view.dark) return;
    this.dragged = 1.6;
    if (this.inside) {
      const hall = this.halls.get(this.inside);
      if (!(hall instanceof Hall)) return;
      hall.turn(visit.visitor, right, up);
      hall.looking = 1e9; // until it walks to the next stop by itself
    } else if (follow.k === 1) {
      visit.walker.look = turned(visit.walker.d, visit.walker.look, right);
      follow.tilt = clamp(follow.tilt + up, -0.8, 1.2);
    }
  }
  zoom(by: number) {
    if (!this.inside) this.outdoors.follow.zoom(by);
  }

  // ---------------------------------------------------------------- every frame

  resize() {
    const w = this.canvas.clientWidth || 1, h = this.canvas.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.glow?.resize();
    this.mirror?.resize(this.canvas.width, this.canvas.height);
    this.outdoors.resize(w, h, this.ratio);
    for (const hall of this.halls.values()) if (hall instanceof Hall) hall.resize(w, h);
  }

  frame(dt: number) {
    const { visit, renderer } = this;
    dt = Math.min(dt, 0.1);
    this.swing(dt);
    const { room } = visit.view;
    if (room !== this.inside) {
      this.inside = room;
      this.outdoors.follow.tilt = 0;
      const hall = room && this.halls.get(room);
      if (hall instanceof Hall) hall.arrive(visit);
      this.tone(!!room);
      // Whoever took the shortcut inside before the camera had landed comes out to a landed one.
      this.outdoors.follow.land(true);
    }
    const hall = room ? this.halls.get(room) : null;
    if (hall instanceof Hall) {
      shared.uTime.value += dt;
      hall.update(visit, shared.uTime.value, dt, this.canvas.height);
      if (this.mirror) hall.reflect(renderer, this.mirror);
      if (this.glow) this.glow.render(hall.scene, hall.camera, shared.uTime.value, INDOORS);
      else renderer.render(hall.scene, hall.camera);
    } else {
      this.outdoors.update(dt);
      const { scene, follow } = this.outdoors;
      if (this.glow) this.glow.render(scene, follow.camera, shared.uTime.value, OUTDOORS);
      else renderer.render(scene, follow.camera);
      this.prepare();
    }
    this.frames++;
    // A machine that can't keep up gets fewer pixels rather than fewer frames.
    this.slow = dt > 1 / 32 ? this.slow + 1 : Math.max(0, this.slow - 1);
    if (this.slow > 50 && this.ratio > 0.8) {
      this.slow = 0;
      this.ratio = Math.max(0.75, this.ratio * 0.75);
      renderer.setPixelRatio(this.ratio);
      this.resize();
    }
  }

  /** The camera drifts round behind whoever is walking, unless it was just turned by hand. */
  private swing(dt: number) {
    this.dragged = Math.max(0, this.dragged - dt);
    if (this.dragged > 0) return;
    const { walker: w, visitor: v } = this.visit;
    if (this.mouse) {
      if (!(this.inside ? v : w).route.length) return;
      // Walking by itself: the camera may look where it's going again.
      const hall = this.inside && this.halls.get(this.inside);
      if (hall instanceof Hall) hall.looking = 0;
    }
    if (this.inside) {
      if (v.speed < 0.4) return;
      const gap = Math.atan2(Math.sin(v.face - v.look), Math.cos(v.face - v.look));
      v.look += gap * (1 - Math.exp(-dt * (v.route.length ? 1.4 : 1.1 * Math.abs(Math.sin(gap)) + 0.05)));
      return;
    }
    if (w.speed < 0.02) return;
    this.outdoors.follow.tilt *= Math.exp(-dt * 1.5);
    const side = w.look[0] * w.face[0] + w.look[1] * w.face[1] + w.look[2] * w.face[2];
    const rate = w.route.length ? 2 : 1.5 * Math.sqrt(Math.max(0, 1 - side * side)) + 0.05;
    const k = 1 - Math.exp(-dt * rate), near = side < -0.95 && w.route.length ? dt : 0;
    w.look = flat(w.d, [w.look[0] + (w.face[0] - w.look[0]) * k + near, w.look[1] + (w.face[1] - w.look[1]) * k, w.look[2] + (w.face[2] - w.look[2]) * k + near]);
  }

  /** Fetches a hall while the visitor is still walking up to it. */
  private prepare() {
    const { walker, view } = this.visit;
    if (!view.started || this.frames % 20) return;
    if (view.heading && roomOf(view.heading)) this.hall(view.heading as RoomId);
    const next = PLACES.find((p) => p.inside && angle(p.d, walker.d) < 0.55);
    if (next) this.hall(next.id as RoomId);
  }

  dispose() {
    for (const s of [this.outdoors.scene, ...[...this.halls.values()].flatMap((h) => (h instanceof Hall ? [h.scene] : []))])
      s.traverse((o) => {
        const mesh = o as THREE.Mesh;
        mesh.geometry?.dispose();
        for (const m of [mesh.material].flat()) m?.dispose?.();
      });
    this.halls.clear();
    this.glow?.dispose();
    this.mirror?.dispose();
    this.renderer.dispose();
  }
}

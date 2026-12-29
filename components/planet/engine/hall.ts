import * as THREE from "three";
import type { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { drawReevu } from "@/components/three/reevu-screen";
import { currently, education, experience } from "@/lib/content";
import { clamp, dot, smooth, type V3 } from "@/lib/planet/ground";
import { DIM, DOOR, HEIGHT, LENGTH, WIDTH, roomOf, turnBetween, type RoomId, type Screen, type Sign, type Visitor } from "@/lib/planet/rooms";
import type { Stroll } from "@/lib/planet/stroll";
import { Bot, type BotLook } from "./bot";
import { Beams, enter, glassMaterial, indoor, outlook, roomMaterial, setHour, type Mirror } from "./indoors";
import { Crowd } from "./parts";
import { turnSun } from "./shade";

export type HallKit = { gltf: GLTFLoader; images: THREE.TextureLoader; robot: THREE.Object3D; look: BotLook; low: boolean; reduced: boolean; font: string };

const BOT = 0.5;
/** A little more light than Blender gave the rooms. */
const BRIGHT = 1.72;

/** Which capture hangs in which frame. `crop` picks one photo out of a page: x, y, width, height in 0..1 from the top left. */
const PICTURES: Partial<Record<RoomId, Record<string, { file: string; crop?: [number, number, number, number] }>>> = {
  robostars: { site: { file: "robostars-site" } },
  thebooker: { site: { file: "thebooker-site" }, phone: { file: "thebooker-phone" } },
  sms: { site: { file: "sms-cleaning-site" }, phone: { file: "sms-cleaning-phone" } },
  homeroots: {
    site: { file: "homeroots-site" },
    "frame-0": { file: "homeroots-site", crop: [0.36, 0.592, 0.28, 0.0435] },
    "frame-1": { file: "homeroots-site", crop: [0.0, 0.01, 1, 0.145] },
    "frame-2": { file: "homeroots-site", crop: [0.665, 0.592, 0.28, 0.0435] },
  },
  about: { portrait: { file: "portrait", crop: [0, 0, 1, 1] } },
};

type Scrolling = { screen: Screen; map: THREE.Texture; shows: number; at: number; from: number; to: number };

/** One of the halls inside the buildings. The room and its light come from blender/rooms.py. */
export class Hall {
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(50, 1, 0.1, 60);
  /** Things a tap can land on: a screen or a robot. */
  private targets: { mesh: THREE.Object3D; stop?: string; bot?: number }[] = [];
  private plan;
  private bot: Bot;
  private others: { bot: Bot; x: number; z: number; wave: number }[] = [];
  private shades: THREE.Mesh[] = [];
  private signs: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>[] = [];
  private scrolling: Scrolling[] = [];
  private gate: { panels: THREE.Mesh[]; lamp: THREE.MeshBasicMaterial; open: number } | null = null;
  private grime: { g: CanvasRenderingContext2D; map: THREE.CanvasTexture; last: [number, number] } | null = null;
  private bubbles: Crowd | null = null;
  private beams: Beams;
  private around: THREE.HemisphereLight;
  private lamp: THREE.DirectionalLight;
  /** Things that don't know the hour by themselves, with their colour by day. */
  private screens: { of: THREE.MeshBasicMaterial; color: THREE.Color }[] = [];
  private paints: { of: THREE.MeshBasicMaterial; color: THREE.Color }[] = [];
  private trash: { dispose(): void }[] = [];
  private raycaster = new THREE.Raycaster();
  private m = new THREE.Matrix4();
  // The camera: where it is, what it looks at, and how much it has turned to what's on the wall.
  private eye = new THREE.Vector3(0, 2.3, 0);
  private aim = new THREE.Vector3(0, 1.4, -4);
  private glance = 0;
  private still = 0;
  private walking = 0;
  private portrait = false;
  private raise = 0;
  private size = new THREE.Vector2(1, 1);
  /** Set while the visitor looks round by hand. */
  looking = 0;
  private tilt = 0;

  static async load(id: RoomId, kit: HallKit) {
    const { gltf, images, low } = kit;
    const texture = (url: string) =>
      images.loadAsync(url).then((t) => {
        t.colorSpace = THREE.SRGBColorSpace;
        t.anisotropy = 8;
        return t;
      });
    const files = [...new Set(Object.values(PICTURES[id] ?? {}).map((p) => p.file))];
    const [room, day, lamps, ...maps] = await Promise.all([
      gltf.loadAsync(`/models/room-${id}.glb`).then((g) => g.scene),
      texture(`/models/room-${id}-day${low ? "-sm" : ""}.webp`),
      texture(`/models/room-${id}-lamps.webp`),
      ...files.map((f) => texture(`/textures/${f}${low && f !== "portrait" ? "-sm" : ""}.webp`)),
    ]);
    day.flipY = lamps.flipY = false;
    return new Hall(id, kit, room, day, lamps, new Map(files.map((f, i) => [f, maps[i]])));
  }

  private constructor(readonly id: RoomId, private kit: HallKit, room: THREE.Object3D, day: THREE.Texture, lamps: THREE.Texture, maps: Map<string, THREE.Texture>) {
    const plan = (this.plan = roomOf(id)!);
    const { scene } = this;
    scene.background = new THREE.Color("#1c1a16");
    this.trash.push(day, lamps, ...maps.values());

    // -- the room: plain colours times the baked light
    const glow = room.getObjectByName(`${id}_glow`);
    room.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const from = mesh.material as THREE.MeshStandardMaterial;
      let lit = false;
      for (let p: THREE.Object3D | null = mesh; p; p = p.parent) lit ||= p === glow;
      // Lamps are brighter than white where there's a lens to make them glow.
      const color = from.color.clone().multiplyScalar(lit ? (kit.low ? 1 : 1.7) : BRIGHT / DIM);
      mesh.material = lit ? new THREE.MeshBasicMaterial({ color, toneMapped: false }) : from.name === "mirror" ? glassMaterial() : roomMaterial(color, day, lamps, plan.floor, !kit.low);
      this.trash.push(mesh.geometry, mesh.material);
    });
    this.beams = new Beams(plan, !kit.low);
    const outside = outlook(plan, DOOR, !kit.low);
    scene.add(room, outside, this.beams.group);
    for (const g of [outside, this.beams.group])
      g.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (mesh.geometry) this.trash.push(mesh.geometry, mesh.material as THREE.Material);
      });

    // -- lamps for whatever moves; the room brought its own light
    this.lamp = new THREE.DirectionalLight("#fff3df");
    this.lamp.position.set(1.5, 6, 3);
    this.around = new THREE.HemisphereLight("#fff8ec", id === "about" ? "#7d5f4c" : "#cdb79a");
    scene.add(this.lamp, this.around);

    this.bot = new Bot(kit.robot, kit.look, false);
    this.bot.group.scale.setScalar(BOT);
    scene.add(this.bot.group, this.shade());
    plan.bots.forEach((b, i) => {
      const bot = new Bot(kit.robot, kit.look, false);
      bot.group.scale.setScalar(BOT * 0.94);
      bot.group.position.set(b.x, 0, b.z);
      bot.group.rotation.y = b.turn;
      const shade = this.shade();
      shade.position.set(b.x, 0.035, b.z);
      scene.add(bot.group, shade);
      this.others.push({ bot, x: b.x, z: b.z, wave: 0 });
      this.targets.push({ mesh: bot.group, bot: i });
    });

    for (const s of plan.screens) this.hang(s, maps);
    this.signs = plan.signs.map((s) => this.sign(s));
    scene.add(...this.signs);
    if (plan.gate !== undefined) this.addGate(plan.gate);
    if (id === "sms") this.addGrime();
  }

  /** A soft shadow under a robot's feet. */
  private shade() {
    const mesh = new THREE.Mesh(new THREE.CircleGeometry(0.62, 32).rotateX(-Math.PI / 2), shadeMaterial());
    mesh.position.y = 0.05;
    mesh.renderOrder = 1;
    this.shades.push(mesh);
    this.trash.push(mesh.geometry, mesh.material as THREE.Material);
    return mesh;
  }

  // ---------------------------------------------------------------- what hangs on the walls

  private hang(s: Screen, maps: Map<string, THREE.Texture>) {
    const picture = PICTURES[this.id]?.[s.id];
    let map: THREE.Texture;
    let scroll: [number, number] | null = null;
    if (picture) {
      map = maps.get(picture.file)!.clone();
      const image = map.image as { width: number; height: number };
      if (picture.crop) {
        const [x, y, w, h] = picture.crop;
        // Fill the frame without stretching.
        const have = (w * image.width) / (h * image.height), want = s.w / s.h;
        const cw = have > want ? (w * want) / have : w, ch = have > want ? h : (h * have) / want;
        map.repeat.set(cw, ch);
        map.offset.set(x + (w - cw) / 2, 1 - y - ch - (h - ch) * (s.id === "portrait" ? 0.1 : 0.5));
      } else scroll = [0, 1];
    } else if (s.id === "business" || s.id === "admin") {
      map = canvasTexture(drawReevu(this.kit.low ? 0.5 : 1));
      scroll = s.id === "business" ? [0, 0.72] : [0.72, 1];
    } else map = canvasTexture(this.card(s));
    if (scroll) {
      const image = map.image as { width: number; height: number };
      const shows = Math.min(1, ((s.h / s.w) * image.width) / image.height);
      map.repeat.set(1, shows);
      const from = scroll[0] * 1, to = Math.max(from, scroll[1] - shows);
      const item = { screen: s, map, shows, at: 0, from, to };
      map.offset.set(0, 1 - shows - from);
      this.scrolling.push(item);
    }
    const mesh = new THREE.Mesh(roundedPlane(s.w, s.h, s.r), new THREE.MeshBasicMaterial({ map, toneMapped: false }));
    if (s.id === "portrait") {
      // A cut-out photo: it needs something behind it.
      mesh.material.transparent = true;
      const back = new THREE.Mesh(mesh.geometry, new THREE.MeshBasicMaterial({ color: "#b9c49a", toneMapped: false }));
      back.position.z = -0.01;
      mesh.add(back);
      this.trash.push(back.material);
      this.screens.push({ of: back.material, color: back.material.color.clone() });
    }
    mesh.position.set(s.x, s.y, s.z);
    mesh.rotation.set(s.tilt ?? 0, s.turn, 0, "YXZ");
    this.scene.add(mesh);
    this.screens.push({ of: mesh.material, color: mesh.material.color.clone() });
    const stop = this.plan.stops.reduce((a, b) => (Math.hypot(b.look[0] - s.x, b.look[1] - s.z) < Math.hypot(a.look[0] - s.x, a.look[1] - s.z) ? b : a));
    this.targets.push({ mesh, stop: stop.id });
    this.trash.push(map, mesh.geometry, mesh.material);
  }

  /** Small drawn cards: the desks in the workshop, the plaques in the observatory. */
  private card(s: Screen) {
    const [kind, n] = s.id.split(/-(.*)/), k = 420;
    const c = document.createElement("canvas");
    c.width = Math.round(s.w * k);
    c.height = Math.round(s.h * k);
    const g = c.getContext("2d")!, sans = "system-ui, sans-serif";
    const text = (t: string, x: number, y: number, size: number, color: string, weight = 600, face = sans) => {
      g.fillStyle = color;
      do g.font = `${weight} ${size--}px ${face}`;
      while (g.measureText(t).width > c.width - x * 1.6 && size > 12);
      g.fillText(t, x, y);
    };
    if (kind === "desk") {
      g.fillStyle = "#f7f4ec";
      g.fillRect(0, 0, c.width, c.height);
      g.fillStyle = "#1f6f9c";
      g.fillRect(0, 0, c.width, 62);
      text(n, 24, 44, 34, "#ffffff", 700);
      // Shapes, not invented numbers.
      const round = (x: number, y: number, w: number, h: number, r: number, color: string) => {
        g.fillStyle = color;
        g.beginPath();
        g.roundRect(x, y, w, h, r);
        g.fill();
      };
      if (n === "Gallery") for (let i = 0; i < 6; i++) round(24 + (i % 3) * 126, 84 + Math.floor(i / 3) * 92, 114, 80, 10, ["#e0703a", "#8cc4de", "#eab54a", "#8b9a5c", "#1f8c80", "#f0c9b0"][i]);
      else if (n === "Marketing") for (let i = 0; i < 6; i++) round(32 + i * 62, 250 - (i * 37 + 40) % 130, 40, 10 + (i * 37 + 40) % 130, 8, i === 4 ? "#e0703a" : "#8cc4de");
      else
        for (let i = 0; i < 3; i++) {
          round(24, 82 + i * 62, c.width - 48, 50, 12, "#ffffff");
          round(36, 92 + i * 62, 30, 30, n === "Tutors" ? 15 : 7, ["#e0703a", "#eab54a", "#1f8c80"][i]);
          round(82, 94 + i * 62, 130 + ((i * 53) % 70), 11, 5, "#50606b");
          round(82, 113 + i * 62, 90 + ((i * 31) % 50), 9, 4, "#c9ced1");
        }
      return c;
    }
    g.fillStyle = "#f7f2e6";
    g.fillRect(0, 0, c.width, c.height);
    if (kind === "now") {
      text("Right now", 28, 56, 34, "#c2541f", 700);
      currently.forEach((o, i) => text(o.label, 28, 116 + i * 60, 30, "#13180a"));
      return c;
    }
    const job = kind === "job" ? experience[+n] : null, study = education[+n];
    const [what, where, when] = job ? [job.role, job.place, job.period] : [study.title, study.place, study.period];
    const top = c.height / 2 - 78;
    text(when, 48, top + 34, 38, "#b84e1c", 700);
    text(what, 48, top + 104, 64, "#13180a", 700, this.kit.font);
    text(where, 48, top + 164, 44, "#55524a", 500);
    return c;
  }

  private sign(s: Sign) {
    const c = document.createElement("canvas"), g = c.getContext("2d")!;
    const size = this.kit.low ? 110 : 190, font = `800 ${size}px ${this.kit.font}`;
    g.font = font;
    c.width = Math.ceil(g.measureText(s.text).width + size * 0.3);
    c.height = Math.ceil(size * 1.3);
    g.font = font;
    g.fillStyle = s.color;
    g.textBaseline = "middle";
    g.fillText(s.text, size * 0.15, c.height * 0.52);
    const map = canvasTexture(c);
    // Long names shrink to fit between the wall's ends.
    const h = Math.min(s.h * 1.3, (7.6 * c.height) / c.width), w = (h * c.width) / c.height;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false }));
    mesh.position.set(s.x, s.y, s.z);
    mesh.rotation.y = s.turn;
    // However dark its paint is, lit up it's about as bright as the next one.
    const paint = new THREE.Color(s.color);
    mesh.userData.lit = new THREE.Color().setScalar(Math.min(5, 0.72 / Math.max(paint.r, paint.g, paint.b)));
    this.trash.push(map, mesh.geometry, mesh.material);
    return mesh;
  }

  // ---------------------------------------------------------------- one trick per room

  /** RoboStars: a gate that checks who you are, and lets you in. */
  private addGate(z: number) {
    const glass = new THREE.MeshBasicMaterial({ color: "#a8dcec", transparent: true, opacity: 0.42, depthWrite: false });
    const lamp = new THREE.MeshBasicMaterial({ color: "#e0703a", toneMapped: false });
    const panels = [-1, 1].map(() => new THREE.Mesh(new THREE.BoxGeometry(1.24, 2.2, 0.06).translate(0, 1.15, z), glass));
    const bar = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.12, 0.05).translate(0, 3.1, z + 0.31), lamp);
    this.scene.add(...panels, bar);
    this.gate = { panels, lamp, open: 0 };
    this.paints.push({ of: glass, color: glass.color.clone() });
    this.trash.push(glass, lamp, bar.geometry, ...panels.map((p) => p.geometry));
  }

  /** SMS Cleaning: a dirty floor that comes up clean wherever you walk, and bubbles. */
  private addGrime() {
    const c = document.createElement("canvas");
    c.width = 360;
    c.height = 960;
    const g = c.getContext("2d")!;
    let seed = 11;
    const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    g.fillStyle = "rgba(112, 88, 58, 0.5)";
    g.fillRect(0, 0, c.width, c.height);
    for (let i = 0; i < 420; i++) {
      const r = 6 + random() ** 3 * 62, x = random() * c.width, y = random() * c.height;
      const spot = g.createRadialGradient(x, y, 0, x, y, r);
      spot.addColorStop(0, `rgba(84, 62, 38, ${0.1 + random() * 0.2})`);
      spot.addColorStop(1, "rgba(84, 62, 38, 0)");
      g.fillStyle = spot;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    }
    const map = canvasTexture(c);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(WIDTH, LENGTH).rotateX(-Math.PI / 2).translate(0, 0.012, -LENGTH / 2), new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false }));
    this.scene.add(mesh);
    this.grime = { g, map, last: [0, -1] };
    this.paints.push({ of: mesh.material, color: mesh.material.color.clone() });
    this.bubbles = new Crowd(new THREE.SphereGeometry(1, 20, 14), bubbleMaterial(), 40);
    this.bubbles.mesh.renderOrder = 3;
    this.scene.add(this.bubbles.mesh);
    this.trash.push(map, mesh.geometry, mesh.material, this.bubbles.mesh.geometry, this.bubbles.mesh.material as THREE.Material);
  }

  private wipe(x: number, z: number) {
    const { grime } = this;
    if (!grime || Math.hypot(x - grime.last[0], z - grime.last[1]) < 0.12) return;
    const { g, map, last } = grime, k = 360 / WIDTH;
    g.globalCompositeOperation = "destination-out";
    g.lineCap = "round";
    for (const [width, alpha] of [[2.3, 0.3], [1.8, 0.6], [1.3, 1]]) {
      g.strokeStyle = `rgba(0,0,0,${alpha})`;
      g.lineWidth = width * k;
      g.beginPath();
      g.moveTo((last[0] + WIDTH / 2) * k, (last[1] + LENGTH) * k);
      g.lineTo((x + WIDTH / 2) * k, (z + LENGTH) * k);
      g.stroke();
    }
    grime.last = [x, z];
    map.needsUpdate = true;
  }

  // ---------------------------------------------------------------- pointing

  pick(x: number, y: number): { stop: string } | { bot: number } | { floor: [number, number] } | null {
    const { raycaster: ray } = this;
    ray.setFromCamera(new THREE.Vector2(x, y), this.camera);
    let best: (typeof this.targets)[number] | null = null, near = Infinity;
    for (const t of this.targets) {
      const hit = ray.intersectObject(t.mesh, true)[0];
      if (hit && hit.distance < near) [best, near] = [t, hit.distance];
    }
    const p = ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3());
    if (best?.stop) return { stop: best.stop };
    if (best?.bot !== undefined) return { bot: best.bot };
    if (!p) return null;
    return { floor: [clamp(p.x, -WIDTH / 2, WIDTH / 2), clamp(p.z, -LENGTH - 0.4, 0.4)] };
  }
  greet(i: number) {
    this.others[i].wave = 2.4;
  }

  // ---------------------------------------------------------------- every frame

  resize(w: number, h: number) {
    this.size.set(w, h);
    this.camera.aspect = w / h;
    this.portrait = w < h;
    this.camera.fov = this.portrait ? 68 : 52;
    this.camera.updateProjectionMatrix();
    // Seen up close on a tall screen, a long sign has to be smaller to be read whole.
    for (const s of this.signs) s.scale.setScalar(this.portrait ? Math.min(1, (Math.abs(s.position.x) > 4 ? 3.7 : 4.6) / s.geometry.parameters.width) : 1);
  }

  /** Puts the camera behind the visitor straight away, for walking in. */
  arrive(visit: Stroll) {
    this.glance = this.still = this.looking = this.tilt = 0;
    this.follow(visit, 10);
  }

  /** The mouse is the camera: it turns at once, from wherever it was pointing. */
  turn(v: Visitor, right: number, up: number) {
    if (this.glance > 0.01) {
      // It had turned to something on the wall by itself. Carry on from there.
      v.look = Math.atan2(this.aim.x - this.eye.x, -(this.aim.z - this.eye.z));
      this.glance = this.tilt = 0;
    }
    v.look += right;
    for (const p of [this.eye, this.aim]) {
      const x = p.x - v.x, z = p.z - v.z, c = Math.cos(right), s = Math.sin(right);
      p.x = v.x + x * c - z * s;
      p.z = v.z + x * s + z * c;
    }
    this.tilt = clamp(this.tilt + up, -0.6, 0.75);
  }

  private follow(visit: Stroll, dt: number) {
    const v = visit.visitor, stop = this.plan.stops.find((s) => s.id === visit.view.stop);
    // Standing still in front of something: turn to it. Walking on: face the hall again.
    this.still = v.speed > 0.6 || this.looking > 0 ? 0 : this.still + dt;
    this.looking = Math.max(0, this.looking - dt);
    if (!this.looking) this.tilt *= Math.exp(-dt * 3);
    const wall = stop && Math.abs(stop.look[0]) > 1.5 && Math.abs(stop.look[0] - v.x) > 0.8 ? stop : null;
    const want = wall && this.still > 0.12 ? 1 : 0;
    this.glance += (want - this.glance) * (1 - Math.exp(-dt * (this.kit.reduced ? 60 : want ? 2.6 : 4.5)));
    const g = this.glance * this.glance * (3 - 2 * this.glance);
    if (wall) this.toward = [wall.look[0], wall.look[1]];
    const [tx, tz] = this.toward;
    const face = Math.atan2(tx - v.x, -(tz - v.z)), by = turnBetween(v.look, face) * g * (this.portrait ? 1 : 0.82);
    const yaw = v.look + by;
    const back = (this.portrait ? 4.6 : 4) + g * (this.portrait ? 5 : 1.9);

    // As far back as the room allows.
    const sx = Math.sin(yaw), sz = -Math.cos(yaw), side = WIDTH / 2 - 0.7;
    let far = back;
    if (sx > 0.01) far = Math.min(far, (v.x + side) / sx);
    if (sx < -0.01) far = Math.min(far, (v.x - side) / sx);
    if (sz < -0.01) far = Math.min(far, (v.z + 0.25) / sz);
    if (sz > 0.01) far = Math.min(far, (v.z + LENGTH - 0.4) / sz);
    // Turned by hand it could end up inside the furniture, so it stops short of that.
    if (this.looking)
      for (let r = 1.5; r < far; r += 0.15) if (this.plan.blocks.some(([x, z, w, d]) => Math.abs(v.x - sx * r - x) < w + 0.4 && Math.abs(v.z - sz * r - z) < d + 0.4)) far = r;
    far = Math.max(1.1, far);
    const eye = new THREE.Vector3(v.x - sx * far, 1.75 + Math.min(far, 5) * 0.17, v.z - sz * far);
    const look = new THREE.Vector3(v.x + sx * 1.6, 1.42, v.z + sz * 1.6);
    look.lerp(new THREE.Vector3(tx, this.portrait ? 1.75 : 2.1, tz), g * (this.portrait ? 0.62 : 0.72));
    // On a wide screen the words sit on one side, so what they're about moves to the other.
    const k = 1 - Math.exp(-dt * 9);
    this.eye.lerp(eye, k);
    this.aim.lerp(look, k);
    this.camera.position.copy(this.eye);
    this.camera.lookAt(this.aim);
    if (this.tilt) {
      const t = this.tilt * (1 - g), out = Math.hypot(this.eye.x - v.x, this.eye.z - v.z), up = Math.atan2(this.eye.y - 1.42, out) - t;
      const long = Math.hypot(out, this.eye.y - 1.42), near = (long * Math.cos(up)) / Math.max(out, 0.01);
      this.camera.position.set(v.x + (this.eye.x - v.x) * near, clamp(1.42 + long * Math.sin(up), 0.3, HEIGHT - 0.5), v.z + (this.eye.z - v.z) * near);
      this.camera.rotateX(t);
    }
    // The words sit at the bottom, so the room moves up a little to make space.
    this.raise += ((wall ? (this.portrait ? 0.17 : 0.11) : stop ? 0.05 : 0) - this.raise) * (1 - Math.exp(-dt * 4));
    const { x: w, y: h } = this.size;
    this.camera.setViewOffset(w, h, 0, this.raise * h, w, h);
    this.camera.updateMatrixWorld();
  }
  private toward: [number, number] = [0, -LENGTH];

  /** The floor's reflection, drawn before the hall itself. Beams aren't solid, so they stay out of it. */
  reflect(renderer: THREE.WebGLRenderer, mirror: Mirror) {
    mirror.render(renderer, this.scene, this.camera, this.bubbles ? [this.beams.group, this.bubbles.mesh] : [this.beams.group]);
  }

  /** The same hour in here as outside the door. */
  private light(d: V3) {
    const { day, night } = setHour(dot(d, turnSun(d).toArray())), level = indoor.uLevel.value;
    this.around.color.copy(WARM).lerp(DAYLIGHT, day);
    this.around.intensity = (this.id === "about" ? 1.5 : 1.9) * (0.78 + 0.22 * day - 0.46 * night);
    this.lamp.intensity = 1.25 + 0.25 * day - 0.35 * night;
    // The screens shine by themselves, only not as hard in the dark.
    for (const s of this.screens) s.of.color.copy(s.color).multiplyScalar(1 - 0.3 * night);
    for (const p of this.paints) p.of.color.copy(p.color).multiply(level);
    // Signs are paint by day and light up after dark.
    for (const s of this.signs) s.material.color.copy(level).lerp(s.userData.lit as THREE.Color, night);
  }

  update(visit: Stroll, t: number, dt: number, tall: number) {
    // Every frame, because another hall may have finished loading meanwhile and they share these.
    enter(this.plan);
    const v: Visitor = visit.visitor, { reduced } = this.kit;
    this.walking += ((v.speed > 0.2 ? 1 : 0) - this.walking) * (1 - Math.exp(-dt * 10));
    const { group } = this.bot;
    group.position.set(v.x, 0.03 + visit.hop.high * 1.15, v.z);
    group.rotation.y = Math.PI - v.face;
    const stop = this.plan.stops.find((s) => s.id === visit.view.stop);
    const lookX = stop && this.walking < 0.5 ? clamp(-turnBetween(v.face, Math.atan2(stop.look[0] - v.x, -(stop.look[1] - v.z))), -0.9, 0.9) : 0;
    this.bot.update(t, dt, { stride: v.stride * 5, walking: this.walking, waving: 0, lookX, hop: visit.hop });
    this.shades[0].position.set(v.x, 0.05, v.z);
    for (const o of this.others) {
      const near = Math.hypot(o.x - v.x, o.z - v.z);
      o.wave = Math.max(0, o.wave - dt);
      if (near < 3.4 && near > 0.5 && !o.wave && Math.sin(t * 0.5 + o.x) > 0.6) o.wave = 1.8;
      o.bot.update(t + o.z, dt, { stride: 0, walking: 0, waving: smooth(0, 0.4, o.wave) });
    }
    this.follow(visit, dt);
    this.light(visit.walker.d);
    indoor.uBody.value.set(v.x, group.position.y, v.z, 0);
    this.beams.update(this.camera, tall);

    // -- the screens scroll while you stand at them
    for (const s of this.scrolling) {
      const near = smooth(6.5, 3.5, Math.abs(s.screen.z - v.z));
      if (!reduced) s.at += dt * near;
      const length = (s.to - s.from) / 0.03, wait = 2.5, whole = 2 * (length + wait);
      const p = s.at % whole;
      const k = p < wait ? 0 : p < wait + length ? (p - wait) / length : p < 2 * wait + length ? 1 : 1 - (p - 2 * wait - length) / length;
      s.map.offset.y = 1 - s.shows - (s.from + (s.to - s.from) * smooth(0, 1, k));
    }
    if (this.gate && this.plan.gate !== undefined) {
      const { gate } = this;
      const want = Math.abs(v.z - this.plan.gate) < 2.6 ? 1 : 0;
      gate.open += (want - gate.open) * (1 - Math.exp(-dt * 5));
      gate.panels.forEach((p, i) => (p.position.x = (i ? 1 : -1) * (0.62 + gate.open * 1.2)));
      gate.lamp.color.set("#e0703a").lerp(GREEN, smooth(0.2, 0.7, gate.open));
    }
    this.wipe(v.x, v.z);
    if (this.bubbles) {
      this.bubbles.begin();
      for (let i = 0; i < 26; i++) {
        const rise = (t * (0.05 + (i % 5) * 0.012) + i * 0.381) % 1, x = Math.sin(i * 7.3) * 4 + Math.sin(t * 0.6 + i) * 0.2, z = -1.5 - ((i * 0.618) % 1) * (LENGTH - 3);
        const r = (0.05 + (i % 4) * 0.035) * smooth(0, 0.08, rise) * smooth(1, 0.96, rise);
        this.bubbles.add(this.m.makeScale(r, r, r).setPosition(x, 0.2 + rise * (HEIGHT - 0.6), z));
      }
      this.bubbles.end();
    }
  }

  dispose() {
    this.trash.forEach((t) => t.dispose());
  }
}

const GREEN = new THREE.Color("#7fbf4a");
const DAYLIGHT = new THREE.Color("#fff8ec"), WARM = new THREE.Color("#ffd9a8");

function canvasTexture(c: HTMLCanvasElement) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function roundedPlane(w: number, h: number, r: number) {
  const s = new THREE.Shape(), x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y).lineTo(x + w - r, y).quadraticCurveTo(x + w, y, x + w, y + r).lineTo(x + w, y + h - r).quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h).quadraticCurveTo(x, y + h, x, y + h - r).lineTo(x, y + r).quadraticCurveTo(x, y, x + r, y);
  const g = new THREE.ShapeGeometry(s, 8), uv = g.getAttribute("uv");
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / w + 0.5, uv.getY(i) / h + 0.5);
  return g;
}

const shadeMaterial = () =>
  new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexShader: "varying vec2 vP; void main() { vP = position.xz / 0.62; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: "varying vec2 vP; void main() { gl_FragColor = vec4(0.09, 0.06, 0.03, 0.5 * pow(max(0.0, 1.0 - length(vP)), 1.4)); }",
  });

const bubbleMaterial = () =>
  new THREE.ShaderMaterial({
    uniforms: { uLevel: indoor.uLevel },
    transparent: true,
    depthWrite: false,
    vertexShader: "varying vec3 vN; varying vec3 vV; void main() { vec4 p = modelViewMatrix * instanceMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * mat3(instanceMatrix) * normal); vV = normalize(-p.xyz); gl_Position = projectionMatrix * p; }",
    fragmentShader: `
      varying vec3 vN; varying vec3 vV; uniform vec3 uLevel;
      void main() {
        float rim = pow(1.0 - max(dot(normalize(vN), normalize(vV)), 0.0), 2.2);
        vec3 film = 0.75 + 0.25 * cos(6.283 * (vN.y * 0.7 + vec3(0.0, 0.33, 0.67)));
        float shine = smoothstep(0.93, 0.97, dot(normalize(vN), normalize(vec3(-0.5, 0.7, 0.6))));
        gl_FragColor = vec4(mix(film * uLevel, vec3(1.0), shine), rim * 0.75 + shine * 0.9 + 0.05);
        #include <colorspace_fragment>
      }`,
  });

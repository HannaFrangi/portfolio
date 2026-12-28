"use client";

import { useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame, type ThreeElements } from "@react-three/fiber";
import { useTexture } from "@react-three/drei";
import { rippleShader, useScreenRipple, type RippleUniforms } from "./ripple";
import { textureFor, useQuality } from "@/lib/quality";
import { useTheme } from "@/lib/theme";
import { FinishMaterial, clamp01, easeOutBack, grainTexture, motion, palette, useDetail, useSwatch } from "./kit";
import { useModel } from "./world";

type V3 = [number, number, number];

/** Scale multiplier for a springy entrance `delay` seconds after the canvas starts. */
function pop(time: number, delay?: number) {
  if (delay === undefined || motion.reduced) return 1;
  return Math.max(0, easeOutBack(clamp01((time - delay) / 0.9)));
}

/* -------------------------------------------------------------- planets */

/** Deterministic 0..1 noise for the band textures. */
function bandRng(seed: number) {
  let t = seed * 9301 + 49297;
  return () => ((t = (t * 9301 + 49297) % 233280) / 233280);
}

const bandCache = new Map<string, THREE.CanvasTexture>();
/**
 * Soft latitude bands, like a gas giant drawn in the site palette: the base colour
 * with lighter and darker stripes of uneven width.
 */
function bandTexture(base: string, stripe: string, seed: number) {
  const key = `${base}|${stripe}|${seed}`;
  const hit = bandCache.get(key);
  if (hit) return hit;
  const c = document.createElement("canvas");
  c.width = 8;
  c.height = 256;
  const g = c.getContext("2d")!;
  const r = bandRng(seed);
  const a = new THREE.Color(base), b = new THREE.Color(stripe);
  for (let y = 0; y < 256; y++) {
    // A few broad bands plus fine wobble, softened so the flocked sheen still reads.
    const band = Math.sin(y * 0.09 + seed) * 0.5 + Math.sin(y * 0.23 + seed * 2) * 0.3 + (r() - 0.5) * 0.15;
    g.fillStyle = `#${a.clone().lerp(b, clamp01(0.5 + band * 0.6)).getHexString()}`;
    g.fillRect(0, y, 8, 1);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  bandCache.set(key, t);
  return t;
}

const ringCache = new Map<string, THREE.CanvasTexture>();
/** A 1D ring texture read by radius: bands of the ring colour with transparent gaps. */
function ringTexture(color: string) {
  const hit = ringCache.get(color);
  if (hit) return hit;
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 4;
  const g = c.getContext("2d")!;
  const col = new THREE.Color(color);
  const [cr, cg, cb] = [col.r, col.g, col.b].map((v) => Math.round(v * 255));
  for (let x = 0; x < 256; x++) {
    const u = x / 255;
    const edge = Math.min(u / 0.08, (1 - u) / 0.08, 1);
    const gap = u > 0.58 && u < 0.64 ? 0.15 : 1; // a Cassini-style gap
    const alpha = edge * gap * (0.55 + Math.sin(u * 40) * 0.2 + Math.sin(u * 13) * 0.15);
    g.fillStyle = `rgba(${cr},${cg},${cb},${clamp01(alpha).toFixed(3)})`;
    g.fillRect(x, 0, 1, 4);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  ringCache.set(color, t);
  return t;
}

/** A flat ring whose UVs run inner edge to outer edge, so ringTexture reads by radius. */
function ringGeometry(inner: number, outer: number) {
  const geo = new THREE.RingGeometry(inner, outer, 128, 1);
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const r = Math.hypot(pos.getX(i), pos.getY(i));
    uv.setXY(i, (r - inner) / (outer - inner), 0.5);
  }
  return geo;
}

/**
 * A soft banded planet in the flocked studio finish, optionally with a ring and a
 * small moon. Spins slowly on a tilted axis, bobs, and can pop in on load.
 */
export function Planet({
  position,
  scale = 1,
  color = palette.sage,
  stripe = palette.cream,
  seed = 1,
  ring,
  moon,
  tilt = 0.4,
  delay,
}: {
  position: V3;
  scale?: number;
  color?: string;
  stripe?: string;
  seed?: number;
  /** Ring colour; omit for no ring. */
  ring?: string;
  /** Moon colour; omit for no moon. */
  moon?: string;
  tilt?: number;
  delay?: number;
}) {
  const root = useRef<THREE.Group>(null);
  const body = useRef<THREE.Mesh>(null);
  const moonRig = useRef<THREE.Group>(null);
  const detail = useDetail();
  const low = useQuality() === "low";
  const base = useSwatch(color);
  const band = useSwatch(stripe);
  const ringColor = useSwatch(ring ?? palette.sand);
  const map = useMemo(() => (typeof document === "undefined" ? null : bandTexture(base, band, seed)), [base, band, seed]);
  const ringMap = useMemo(() => (ring && typeof document !== "undefined" ? ringTexture(ringColor) : null), [ring, ringColor]);
  const ringGeo = useMemo(() => (ring ? ringGeometry(1.35, 2.15) : null), [ring]);

  useFrame((state, delta) => {
    const time = state.clock.elapsedTime;
    const g = root.current;
    if (!g) return;
    g.scale.setScalar(Math.max(0.001, scale * pop(time, delay)));
    if (motion.reduced) return;
    g.position.y = position[1] + Math.sin(time * 0.7 + seed) * 0.08;
    if (body.current) body.current.rotation.y += delta * 0.18;
    if (moonRig.current) moonRig.current.rotation.y = time * 0.6 + seed;
  });

  return (
    <group ref={root} position={position} scale={delay === undefined ? scale : 0.001}>
      <group rotation={[0.25, 0, tilt]}>
        <mesh ref={body}>
          <sphereGeometry args={[1, detail.sphere, Math.round(detail.sphere * 0.75)]} />
          {low ? (
            <meshStandardMaterial map={map} roughness={0.9} />
          ) : (
            <meshPhysicalMaterial
              map={map}
              roughness={0.95}
              sheen={1}
              sheenRoughness={0.55}
              sheenColor={new THREE.Color(base).lerp(new THREE.Color("#ffffff"), 0.45)}
              normalMap={grainTexture()}
              normalScale={new THREE.Vector2(0.3, 0.3)}
            />
          )}
        </mesh>
        {ringGeo && ringMap && (
          <mesh geometry={ringGeo} rotation-x={-Math.PI / 2 + 0.12}>
            <meshStandardMaterial map={ringMap} transparent depthWrite={false} side={THREE.DoubleSide} roughness={0.6} metalness={0.2} />
          </mesh>
        )}
      </group>
      {moon && (
        <group ref={moonRig} rotation-z={0.35}>
          <mesh position={[1.45, 0, 0]} scale={0.2}>
            <sphereGeometry args={[1, 24, 18]} />
            <FinishMaterial finish="clay" color={moon} />
          </mesh>
        </group>
      )}
    </group>
  );
}

/** Retro-futurist orbit: a thin chrome ring with a small planet riding it. Can spin in on load. */
export function Orbit({
  radius,
  tilt = [1.2, 0, 0.3],
  position = [0, 0, 0],
  speed = 0.25,
  planet = palette.accent,
  planetSize = 0.12,
  phase = 0,
  delay,
  children,
}: {
  radius: number;
  tilt?: V3;
  position?: V3;
  speed?: number;
  planet?: string;
  planetSize?: number;
  phase?: number;
  delay?: number;
  /** What rides the ring instead of the little planet. Its +Y points the way it's going. */
  children?: React.ReactNode;
}) {
  const rider = useRef<THREE.Group>(null);
  const ring = useRef<THREE.Group>(null);
  useFrame((state) => {
    const time = state.clock.elapsedTime;
    if (rider.current) rider.current.rotation.z = motion.reduced ? phase : time * speed + phase;
    if (ring.current && delay !== undefined) {
      const e = pop(time, delay);
      ring.current.scale.setScalar(Math.max(0.001, e));
      ring.current.rotation.z = (1 - Math.min(1, e)) * 2.5;
    }
  });
  return (
    <group position={position} rotation={tilt}>
      <group ref={ring} scale={delay === undefined ? 1 : 0.001}>
        <mesh>
          <torusGeometry args={[radius, 0.012, 12, 200]} />
          <FinishMaterial finish="chrome" color={palette.chrome} />
        </mesh>
        <group ref={rider}>
          {children ? (
            <group position={[radius, 0, 0]}>{children}</group>
          ) : (
            <mesh position={[radius, 0, 0]} scale={planetSize}>
              <sphereGeometry args={[1, 32, 24]} />
              <FinishMaterial finish="glow" color={planet} />
            </mesh>
          )}
        </group>
      </group>
    </group>
  );
}

/* ------------------------------------------------------------ screens */

/** A flat panel with rounded corners, its UVs running 0..1 across it like a plane's. */
function screenGeometry(w: number, h: number, r: number) {
  const s = new THREE.Shape();
  const x = w / 2, y = h / 2;
  s.moveTo(-x + r, -y);
  s.lineTo(x - r, -y);
  s.absarc(x - r, -y + r, r, -Math.PI / 2, 0, false);
  s.lineTo(x, y - r);
  s.absarc(x - r, y - r, r, 0, Math.PI / 2, false);
  s.lineTo(-x + r, y);
  s.absarc(-x + r, y - r, r, Math.PI / 2, Math.PI, false);
  s.lineTo(-x, -y + r);
  s.absarc(-x + r, -y + r, r, Math.PI, Math.PI * 1.5, false);
  const geo = new THREE.ShapeGeometry(s, 10);
  const pos = geo.attributes.position, uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / w + 0.5, pos.getY(i) / h + 0.5);
  return geo;
}

/**
 * Signature move: a device screen showing a full-page capture of the real site,
 * scrolled by `scroll()` (0 = top of the site, 1 = bottom) every frame.
 */
function ScrollingScreen({
  src,
  texture: given,
  width,
  height,
  radius,
  scroll,
}: {
  src?: string;
  texture?: THREE.Texture;
  width: number;
  height: number;
  radius: number;
  scroll?: () => number;
}) {
  const { mesh, uniforms } = useScreenRipple(width / height);
  const geometry = useMemo(() => screenGeometry(width, height, radius), [width, height, radius]);
  return (
    <mesh ref={mesh} geometry={geometry}>
      {given ? (
        <ScreenMaterial texture={given} aspect={width / height} scroll={scroll} ripple={uniforms} />
      ) : (
        <LoadedScreen src={src!} aspect={width / height} scroll={scroll} ripple={uniforms} />
      )}
    </mesh>
  );
}

function LoadedScreen({ src, aspect, scroll, ripple }: { src: string; aspect: number; scroll?: () => number; ripple: RippleUniforms }) {
  const quality = useQuality();
  const texture = useTexture(textureFor(src, quality), (t) => {
    const tex = t as THREE.Texture;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
  });
  return <ScreenMaterial texture={texture} aspect={aspect} scroll={scroll} ripple={ripple} />;
}

function ScreenMaterial({
  texture,
  aspect,
  scroll,
  ripple,
}: {
  texture: THREE.Texture;
  aspect: number;
  scroll?: () => number;
  ripple: RippleUniforms;
}) {
  const material = useRef<THREE.MeshBasicMaterial>(null);
  // Each screen gets its own clone, so two screens can show one image at different scroll points.
  const map = useMemo(() => {
    const t = texture.clone();
    t.needsUpdate = true;
    return t;
  }, [texture]);
  const compile = useMemo(() => (shader: Parameters<typeof rippleShader>[0]) => rippleShader(shader, ripple, map), [ripple, map]);
  useFrame(() => {
    const m = material.current?.map;
    const img = m?.image as { width: number; height: number } | undefined;
    if (!m || !img) return;
    const imgAspect = img.width / img.height;
    if (imgAspect > aspect) {
      // Wider than the screen: fit height, centre horizontally.
      m.repeat.set(aspect / imgAspect, 1);
      m.offset.set((1 - m.repeat.x) / 2, 0);
    } else {
      // Taller than the screen (full-page capture): fit width, scroll vertically.
      const visible = imgAspect / aspect;
      const s = clamp01(scroll ? scroll() : 0);
      m.repeat.set(1, visible);
      m.offset.set(0, (1 - visible) * (1 - s));
    }
  });
  return <meshBasicMaterial ref={material} map={map} toneMapped={false} onBeforeCompile={compile} />;
}

type DeviceProps = { src?: string; texture?: THREE.Texture; scroll?: () => number } & ThreeElements["group"];

/** Shared finishes for the device shells modelled in blender/devices.py. */
const metal = new THREE.MeshStandardMaterial({ color: "#c9ccc0", metalness: 0.92, roughness: 0.3 });
const HARDWARE: Record<string, THREE.Material> = {
  metal,
  glass: new THREE.MeshPhysicalMaterial({ color: "#0f120b", roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.06 }),
  dark: new THREE.MeshStandardMaterial({ color: "#1d2116", roughness: 0.5 }),
  well: new THREE.MeshStandardMaterial({ color: "#262a1e", roughness: 0.7 }),
  key: new THREE.MeshStandardMaterial({ color: "#3a4030", roughness: 0.6 }),
  trackpad: new THREE.MeshStandardMaterial({ color: "#b9bdb0", metalness: 0.7, roughness: 0.38 }),
};

/** The parts of one device from devices.glb whose names start with `prefix`. */
function Shell({ prefix }: { prefix: string }) {
  const { scene } = useModel("devices");
  const parts = useMemo(
    () =>
      scene.children
        .filter((o) => o.name.startsWith(prefix))
        .map((o) => {
          const part = o.clone(true);
          part.traverse((m) => {
            const mesh = m as THREE.Mesh;
            if (mesh.isMesh) mesh.material = HARDWARE[(mesh.material as THREE.Material).name] ?? metal;
          });
          return part;
        }),
    [scene, prefix],
  );
  return parts.map((o) => <primitive key={o.name} object={o} dispose={null} />);
}

export function Tablet({ src, texture, scroll, ...props }: DeviceProps) {
  return (
    <group {...props}>
      <Shell prefix="tablet" />
      <group position={[0, 0, 0.0625]}>
        <ScrollingScreen src={src} texture={texture} width={3.02} height={2.02} radius={0.085} scroll={scroll} />
      </group>
    </group>
  );
}

export function Phone({ src, scroll, ...props }: DeviceProps) {
  return (
    <group {...props}>
      <Shell prefix="phone" />
      <group position={[0, 0, 0.0625]}>
        <ScrollingScreen src={src} width={0.955} height={2.085} radius={0.115} scroll={scroll} />
      </group>
      {/* camera pill, on the glass above the picture */}
      <mesh position={[0, 0.955, 0.0635]} rotation-z={Math.PI / 2}>
        <capsuleGeometry args={[0.03, 0.13, 4, 12]} />
        <meshBasicMaterial color="#0f120b" />
      </mesh>
    </group>
  );
}

export function Laptop({ src, scroll, lean = -0.28, ...props }: DeviceProps & { lean?: number }) {
  return (
    <group {...props}>
      <Shell prefix="laptop_base" />
      {/* lid, hinged at the back edge */}
      <group position={[0, 0.05, 0]} rotation-x={lean}>
        <Shell prefix="laptop_lid" />
        <group position={[0, 1.1, 0.0405]}>
          <ScrollingScreen src={src} width={3.06} height={1.96} radius={0.06} scroll={scroll} />
        </group>
      </group>
    </group>
  );
}

/** A soft pool of shade under something that floats. Lies flat; needs no lights. */
let shade: THREE.DataTexture | null = null;
function shadeTexture() {
  if (shade) return shade;
  const n = 64;
  const data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const d = Math.min(1, Math.hypot(x - n / 2 + 0.5, y - n / 2 + 0.5) / (n / 2));
      data.set([255, 255, 255, Math.round(255 * (0.5 + 0.5 * Math.cos(Math.PI * d)) ** 1.6)], (y * n + x) * 4);
    }
  shade = new THREE.DataTexture(data, n, n);
  shade.magFilter = shade.minFilter = THREE.LinearFilter;
  shade.needsUpdate = true;
  return shade;
}

export function Shade({ size = [2, 1], opacity = 0.35, ...props }: { size?: [number, number]; opacity?: number } & ThreeElements["group"]) {
  const dark = useTheme() === "dark";
  return (
    <group {...props}>
      <mesh rotation-x={-Math.PI / 2} scale={[size[0], size[1], 1]} renderOrder={-1}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial color={dark ? "#000000" : "#4d5233"} map={shadeTexture()} transparent opacity={opacity} depthWrite={false} toneMapped={false} />
      </mesh>
    </group>
  );
}

/* -------------------------------------------------------------- reevu */

/**
 * Reevu has no public site and no screenshot yet, so its screen is drawn:
 * a tall review dashboard in the site palette (shapes, not invented numbers),
 * tall enough to scroll like the real captures.
 */
export function useReevuScreen() {
  // Drawn at half resolution on the low tier, like the photographed screens.
  const k = useQuality() === "low" ? 0.5 : 1;
  return useMemo(() => {
    if (typeof document === "undefined") return undefined;
    const W = 1200, H = 2600;
    const c = document.createElement("canvas");
    c.width = W * k;
    c.height = H * k;
    const g = c.getContext("2d");
    if (!g) return undefined;
    g.scale(k, k);
    const round = (x: number, y: number, w: number, h: number, r: number, fill: string) => {
      g.fillStyle = fill;
      g.beginPath();
      g.roundRect(x, y, w, h, r);
      g.fill();
    };
    const star = (cx: number, cy: number, on: boolean) => {
      g.fillStyle = on ? "#E0703A" : "#DBDFD9";
      g.beginPath();
      for (let k = 0; k < 10; k++) {
        const a = (k * Math.PI) / 5 - Math.PI / 2;
        const rad = k % 2 ? 7 : 16;
        g.lineTo(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad);
      }
      g.fill();
    };
    const lines = (x: number, y: number, widths: number[], color = "#DBDFD9") =>
      widths.forEach((w, i) => round(x, y + i * 24, w, 12, 6, color));

    g.fillStyle = "#F4F1E8";
    g.fillRect(0, 0, W, H);
    round(0, 0, 230, H, 0, "#595F3E");
    g.fillStyle = "#EDE8DC";
    g.font = "700 40px system-ui, sans-serif";
    g.fillText("Reevu", 40, 80);
    for (let i = 0; i < 7; i++) round(40, 150 + i * 62, i === 1 ? 150 : 120, 22, 11, i === 1 ? "#E0703A" : "rgba(237,232,220,0.35)");

    g.fillStyle = "#13180A";
    g.font = "600 34px system-ui, sans-serif";
    g.fillText("Business panel", 280, 80);
    round(900, 50, 250, 44, 22, "#DBDFD9");

    // rating cards
    for (let i = 0; i < 3; i++) {
      round(280 + i * 300, 130, 270, 150, 20, "#FFFFFF");
      round(305 + i * 300, 160, 110, 16, 8, "#C2B396");
      for (let s = 0; s < 5; s++) star(320 + i * 300 + s * 40, 230, s < 4 - (i % 2));
    }
    // trend chart
    round(280, 310, 570, 440, 20, "#FFFFFF");
    const bars = [0.35, 0.5, 0.42, 0.66, 0.58, 0.8, 0.72, 0.9];
    bars.forEach((b, i) => round(320 + i * 62, 700 - b * 320, 38, b * 320, 10, i === bars.length - 1 ? "#738B54" : "#959D69"));
    round(880, 310, 270, 440, 20, "#FFFFFF");
    for (let i = 0; i < 5; i++) {
      round(905, 340 + i * 82, 44, 44, 22, i % 2 ? "#C2B396" : "#959D69");
      lines(965, 346 + i * 82, [150, 110], "#595F3E");
    }

    // recent reviews
    g.fillStyle = "#13180A";
    g.font = "600 30px system-ui, sans-serif";
    g.fillText("Recent reviews", 280, 820);
    for (let i = 0; i < 6; i++) {
      const y = 860 + i * 170;
      round(280, y, 870, 150, 20, "#FFFFFF");
      round(305, y + 25, 56, 56, 28, i % 2 ? "#C2B396" : "#959D69");
      lines(380, y + 30, [180, 120], "#595F3E");
      for (let s = 0; s < 5; s++) star(1000 + s * 30, y + 45, s < 5 - (i % 3));
      lines(305, y + 100, [760, 540]);
    }

    // moderation queue (super admin)
    g.fillStyle = "#13180A";
    g.fillText("Moderation queue", 280, 1920);
    for (let i = 0; i < 4; i++) {
      const y = 1960 + i * 150;
      round(280, y, 870, 130, 20, "#FFFFFF");
      lines(305, y + 30, [420, 300]);
      round(900, y + 40, 100, 44, 22, "#738B54");
      round(1015, y + 40, 110, 44, 22, "#EDE8DC");
    }

    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  }, [k]);
}

/* ---------------------------------------------------------- robostars logo */

// Traced from the client's logo (722 x 1134 px). Coordinates in source pixels, y down.
const LOGO_W = 722, LOGO_H = 1134;
const LOGO_BLUE = "#1791c8";
const LOGO_ORANGE = "#f58220";

const px = (x: number, y: number) => new THREE.Vector2((x - LOGO_W / 2) / LOGO_H, -(y - LOGO_H / 2) / LOGO_H);

function polygon(points: [number, number][]) {
  const shape = new THREE.Shape();
  points.forEach(([x, y], i) => {
    const p = px(x, y);
    if (i === 0) shape.moveTo(p.x, p.y);
    else shape.lineTo(p.x, p.y);
  });
  shape.closePath();
  return shape;
}

function circle(cx: number, cy: number, r: number) {
  const c = px(cx, cy);
  const s = new THREE.Shape();
  s.absarc(c.x, c.y, r / LOGO_H, 0, Math.PI * 2, false);
  return s;
}

/** The two eye sockets in the head, in logo units, and their radius. */
export const LOGO_EYES = [px(291, 313), px(433, 313)];
export const LOGO_EYE_R = 31 / LOGO_H;

/** One shared set of logo geometries for the badge and the build-a-robot game. */
let logoCache: ReturnType<typeof buildLogoParts> | null = null;
export function logoParts() {
  return (logoCache ??= buildLogoParts());
}

function buildLogoParts() {
  const head = polygon([[73, 208], [643, 208], [515, 438], [200, 438]]);
  for (const [cx, cy] of [[291, 313], [433, 313]]) {
    const hole = new THREE.Path();
    const c = px(cx, cy);
    hole.absarc(c.x, c.y, 31 / LOGO_H, 0, Math.PI * 2, true);
    head.holes.push(hole);
  }
  const antenna = [polygon([[340, 60], [378, 60], [378, 212], [340, 212]]), circle(358, 40, 40)];
  const leftArm = polygon([[0, 312], [97, 312], [182, 466], [312, 466], [259, 598], [163, 598]]);
  const rightArm = polygon([[722, 312], [623, 312], [538, 466], [408, 466], [461, 598], [557, 598]]);
  const star = polygon([
    [357, 488], [402, 627], [550, 629], [433, 715], [476, 855],
    [358, 770], [240, 855], [283, 715], [167, 629], [313, 628],
  ]);
  const point = polygon([[358, 828], [457, 906], [357, 1128], [257, 897]]);
  // The same outline as one flat sheet, for the build game's target outline: one layer
  // everywhere (overlaps merged), so it draws as a clean silhouette.
  const flat = (shapes: THREE.Shape | THREE.Shape[]) => new THREE.ShapeGeometry(shapes, 24);
  const extrude = (shapes: THREE.Shape | THREE.Shape[]) =>
    new THREE.ExtrudeGeometry(shapes, { depth: 0.07, bevelEnabled: true, bevelThickness: 0.018, bevelSize: 0.01, bevelSegments: 3, curveSegments: 24 });
  // Each part flies in from its own direction, like a robot being assembled.
  return [
    { geo: extrude(antenna), flat: flat(antenna), color: LOGO_BLUE, from: [0, 1.2, 0.3] },
    { geo: extrude(head), flat: flat(head), color: LOGO_BLUE, from: [0, 0.8, -0.6] },
    { geo: extrude(leftArm), flat: flat(leftArm), color: LOGO_BLUE, from: [-1.1, 0.1, 0.2] },
    { geo: extrude(rightArm), flat: flat(rightArm), color: LOGO_BLUE, from: [1.1, 0.1, 0.2] },
    { geo: extrude(star), flat: flat(star), color: LOGO_ORANGE, from: [0, -0.2, 1.2], star: true },
    { geo: extrude(point), flat: flat(point), color: LOGO_BLUE, from: [0, -1.1, 0] },
  ] as { geo: THREE.ExtrudeGeometry; flat: THREE.BufferGeometry; color: string; from: V3; star?: boolean }[];
}


"use client";

import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame, useLoader, type RootState, type ThreeElements } from "@react-three/fiber";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { getQuality, useQuality } from "@/lib/quality";
import { getTheme, useTheme } from "@/lib/theme";
import { motion } from "./kit";

/**
 * The tiny planet: everything Hanna has shipped, as places on one little world. Modelled and lit
 * in Blender (see /blender). Its paint and soft shadows are baked into textures, so the browser
 * only adds the sun. A second bake holds the town's own lights, and fades in with Night shift.
 */

export const LANDMARKS = ["robostars", "booker", "cleaning", "homeroots", "reevu", "plot"] as const;
export type LandmarkName = (typeof LANDMARKS)[number] | "observatory" | "launchpad";

/** Where each landmark stands on the rim, clockwise from the top. Matches SITES in blender/build.py. */
export const SITE_ANGLE: Record<(typeof LANDMARKS)[number], number> = {
  robostars: 0,
  booker: Math.PI / 3,
  cleaning: (2 * Math.PI) / 3,
  homeroots: Math.PI,
  reevu: (4 * Math.PI) / 3,
  plot: (5 * Math.PI) / 3,
};

/** The road the robot walks: how far it is from the rim towards the viewer (blender's ROAD_LAT). */
export const ROAD_LAT = THREE.MathUtils.degToRad(15.5);

const withMeshopt = (loader: GLTFLoader) => void loader.setMeshoptDecoder(MeshoptDecoder);
export const useModel = (name: "world" | "clouds" | "robot" | "devices") => useLoader(GLTFLoader, `/models/${name}.glb`, withMeshopt);

/** Baked textures follow the glTF convention (origin top left). */
const asBake = (t: THREE.Texture) => {
  t.flipY = false;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
};
export const useBake = (name: string) => {
  const texture = useLoader(THREE.TextureLoader, `/models/${name}.webp`);
  return useMemo(() => asBake(texture), [texture]);
};

// ---------------------------------------------------------------- day and night

/** 0 in daylight, 1 at night. Eased once per frame, whichever scene gets there first. */
export const night = { value: typeof document !== "undefined" && getTheme() === "dark" ? 1 : 0, at: -1 };

function easeNight(state: RootState, delta: number) {
  const now = state.clock.elapsedTime;
  if (night.at === now) return;
  night.at = now;
  const target = getTheme() === "dark" ? 1 : 0;
  const k = motion.reduced ? 1 : 1 - Math.exp(-Math.min(delta, 1 / 20) * 2.6);
  night.value = Math.abs(target - night.value) < 0.002 ? target : night.value + (target - night.value) * k;
  const n = night.value;
  paint.emissiveIntensity = ground.emissiveIntensity = n * 2.1;
  // The windows come on a little before it's fully dark.
  glow.color.lerpColors(PANE_DAY, PANE_NIGHT, Math.min(1, n * 1.6));
  water.color.lerpColors(WATER_DAY, WATER_NIGHT, n);
  // Rougher after dark, so the warm lamp panel reads as a glow and not as an orange square.
  water.roughness = mixed(0.12, 0.6);
  cloudy.color.lerpColors(CLOUD_DAY, CLOUD_NIGHT, n);
}

// By day the windows are glass with a bit of sky in it; at night there's someone home.
const PANE_DAY = new THREE.Color("#a9c4bd");
const PANE_NIGHT = new THREE.Color("#ffc068").multiplyScalar(1.35);
const WATER_DAY = new THREE.Color("#6fa9a0");
const WATER_NIGHT = new THREE.Color("#24414a");
const CLOUD_DAY = new THREE.Color("#fffaf0");
const CLOUD_NIGHT = new THREE.Color("#8f9296");

// One set of materials for every scene, so the whole town changes together.
const black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
black.needsUpdate = true;
const paint = new THREE.MeshLambertMaterial({ emissive: "#ffffff", emissiveMap: black, emissiveIntensity: 0 });
const ground = new THREE.MeshLambertMaterial({ emissive: "#ffffff", emissiveMap: black, emissiveIntensity: 0 });
const glow = new THREE.MeshBasicMaterial({ color: PANE_DAY, toneMapped: false });
const water = new THREE.MeshStandardMaterial({ color: WATER_DAY, roughness: 0.12, metalness: 0, transparent: true, opacity: 0.86 });
const bubble = new THREE.MeshPhysicalMaterial({ color: "#eaf7ff", roughness: 0.03, transparent: true, opacity: 0.42, iridescence: 1, iridescenceIOR: 1.4, clearcoat: 1, depthWrite: false });
const cloudy = new THREE.MeshLambertMaterial({ color: CLOUD_DAY });

/**
 * The bake already holds the sky's light. three.js would add the room that metal and glass
 * reflect on top of it, which lights the paint twice and turns every colour neon.
 */
for (const m of [paint, ground, cloudy]) {
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = `#undef USE_ENVMAP\n${shader.vertexShader}`;
    shader.fragmentShader = `#undef USE_ENVMAP\n${shader.fragmentShader}`;
  };
}

const MATERIALS: Record<string, THREE.Material> = { props: paint, ground_baked: ground, glow, water, bubble };

let lit = false;
/** Fetches the night bake the first time it's needed, so daytime visitors never download it. */
function lightTheTown() {
  if (lit) return;
  lit = true;
  const loader = new THREE.TextureLoader();
  loader.load("/models/world-props-night.webp", (t) => void (paint.emissiveMap = asBake(t)));
  loader.load("/models/world-ground-night.webp", (t) => void (ground.emissiveMap = asBake(t)));
}

let size: "" | "-sm" | undefined;
/** Loads the world once and dresses it. Every scene clones from this. */
export function useWorld() {
  size ??= getQuality() === "low" ? "-sm" : ""; // decided once: swapping mid-visit would blink
  const { scene } = useModel("world");
  const props = useBake(`world-props${size}`);
  const land = useBake(`world-ground${size}`);
  const dark = useTheme() === "dark";
  useEffect(() => {
    if (dark) lightTheTown();
  }, [dark]);
  useMemo(() => dress(scene, props, land), [scene, props, land]);
  useFrame(easeNight);
  return scene;
}

/** Puts the bakes and the shared materials on the freshly loaded world. */
function dress(root: THREE.Object3D, props: THREE.Texture, land: THREE.Texture) {
  if (paint.map === props) return;
  paint.map = props;
  ground.map = land;
  paint.needsUpdate = ground.needsUpdate = true;
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const name = (mesh.material as THREE.Material).name.replace(/[._]\d+$/, "");
    const material = MATERIALS[name];
    if (material) mesh.material = material;
    const solid = material === paint || material === ground;
    mesh.castShadow = material === paint;
    mesh.receiveShadow = solid;
    if (material === bubble || material === water) mesh.renderOrder = 2;
  });
}

// ---------------------------------------------------------------- moving parts

type Part = { node: THREE.Object3D; base: THREE.Vector3 };
/** Finds the parts of a cloned landmark (or the whole planet) that move by themselves. */
function moving(root: THREE.Object3D) {
  const find = (name: string): Part | null => {
    const node = root.getObjectByName(name);
    return node ? { node, base: node.position.clone() } : null;
  };
  return {
    pole: find("pole"),
    jib: find("jib"),
    load: find("load"),
    dome: find("dome"),
    bubbles: find("bubbles"),
    boat: find("boat"),
    rocket: find("at_rocket"),
    cars: [0, 1, 2].map((i) => root.getObjectByName(`car_${i}`)).filter((o) => !!o),
  };
}

const BOAT_SPEED = 0.09;

function animate(parts: ReturnType<typeof moving>, t: number, delta: number) {
  if (parts.pole) parts.pole.node.rotation.y = t * 1.6;
  if (parts.jib) parts.jib.node.rotation.y = Math.sin(t * 0.35) * 0.7 - 0.2;
  if (parts.load) {
    // The brick swings behind the turning arm.
    parts.load.node.rotation.x = Math.cos(t * 0.35 - 0.5) * 0.16;
    parts.load.node.rotation.z = Math.sin(t * 0.8) * 0.04;
  }
  if (parts.dome) parts.dome.node.rotation.y = Math.sin(t * 0.22) * 0.9;
  if (parts.bubbles) {
    const b = parts.bubbles;
    b.node.position.y = b.base.y + Math.sin(t * 0.9) * 0.05;
    b.node.rotation.z = Math.sin(t * 0.5) * 0.06;
  }
  if (parts.boat) parts.boat.node.rotateY(BOAT_SPEED * Math.min(delta, 1 / 20));
  parts.cars.forEach((c) => (c.rotation.z = -t * 0.12));
}

function launch({ rocket }: ReturnType<typeof moving>, height: number) {
  if (rocket) rocket.node.position.y = rocket.base.y + height;
}

/** The whole planet, radius 1, its landmarks round the rim. Turn it about Z to bring one to the top. */
export function Planet({ shadows = false, ...props }: { shadows?: boolean } & ThreeElements["group"]) {
  const world = useWorld();
  const { planet, parts } = useMemo(() => {
    const planet = world.clone(true);
    planet.traverse((o) => {
      if (!shadows) o.castShadow = o.receiveShadow = false;
    });
    return { planet, parts: moving(planet) };
  }, [world, shadows]);
  useFrame((state, delta) => {
    if (!motion.reduced) animate(parts, state.clock.elapsedTime, delta);
  });
  return (
    <group {...props}>
      <primitive object={planet} dispose={null} />
    </group>
  );
}

/** One place on its own plinth (radius 1), taken off the planet to stand beside its project. */
export function Landmark({
  name,
  shadows = false,
  lift,
  ...props
}: {
  name: LandmarkName;
  shadows?: boolean;
  /** Launchpad only: how high the rocket is, in plinth units. */
  lift?: () => number;
} & ThreeElements["group"]) {
  const world = useWorld();
  const { model, parts } = useMemo(() => {
    const model = world.getObjectByName(`at_${name}`)!.clone(true);
    model.position.set(0, 0, 0);
    model.quaternion.identity();
    model.scale.setScalar(1);
    model.traverse((o) => {
      if (!shadows) o.castShadow = o.receiveShadow = false;
    });
    return { model, parts: moving(model) };
  }, [world, name, shadows]);
  useFrame((state, delta) => {
    if (!motion.reduced) animate(parts, state.clock.elapsedTime, delta);
    if (lift) launch(parts, lift());
  });
  return (
    <group {...props}>
      <primitive object={model} dispose={null} />
    </group>
  );
}

/** The retro rocket by itself, nose up, about 0.94 tall. */
export function Rocket(props: ThreeElements["group"]) {
  const world = useWorld();
  const model = useMemo(() => {
    const m = world.getObjectByName("at_rocket")!.clone(true);
    m.position.set(0, -0.47, 0); // turns about its middle
    m.traverse((o) => void (o.castShadow = o.receiveShadow = false));
    return m;
  }, [world]);
  return (
    <group {...props}>
      <primitive object={model} dispose={null} />
    </group>
  );
}

/** A soft clay cloud that drifts sideways and wraps round. */
export function Cloud({ variant = 0, drift = 0.05, range = 0, position = [0, 0, 0], ...props }: { variant?: 0 | 1; drift?: number; range?: number; position?: [number, number, number] } & Omit<ThreeElements["group"], "position">) {
  const { scene } = useModel("clouds");
  const g = useRef<THREE.Group>(null);
  const model = useMemo(() => {
    const m = scene.getObjectByName(`cloud_${variant}`)!.clone(true);
    m.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).material = cloudy;
    });
    return m;
  }, [scene, variant]);
  useFrame((state, delta) => {
    easeNight(state, delta);
    if (!g.current || motion.reduced) return;
    const t = state.clock.elapsedTime;
    const x = position[0] + t * drift;
    g.current.position.x = range ? THREE.MathUtils.euclideanModulo(x + range, range * 2) - range : position[0] + Math.sin(t * drift) * 0.3;
    g.current.position.y = position[1] + Math.sin(t * 0.4 + position[0]) * 0.04;
  });
  return (
    <group ref={g} position={position} {...props}>
      <primitive object={model} dispose={null} />
    </group>
  );
}

// ---------------------------------------------------------------- light

const SKY_DAY = new THREE.Color("#ffffff");
const SKY_NIGHT = new THREE.Color("#b4bccb");
const BOUNCE_DAY = new THREE.Color("#d9d6bd");
const BOUNCE_NIGHT = new THREE.Color("#2c303c");
const SUN_DAY = new THREE.Color("#ffe9c4");
const SUN_NIGHT = new THREE.Color("#b9c9f2");
const mixed = (a: number, b: number) => a + (b - a) * night.value;

/**
 * Sunlight for the baked models: the sky's share is already in the paint, so this is an even sky
 * plus one warm sun (a cool moon after dark). `reach` is the half-width its shadows cover.
 */
export function Sunlight({ shadows = false, reach = 3, position = [3.2, 5, 4.2] }: { shadows?: boolean; reach?: number; position?: [number, number, number] }) {
  const high = useQuality() === "high";
  const sky = useRef<THREE.HemisphereLight>(null);
  const sun = useRef<THREE.DirectionalLight>(null);
  useFrame((state, delta) => {
    easeNight(state, delta);
    if (sky.current) {
      sky.current.color.lerpColors(SKY_DAY, SKY_NIGHT, night.value);
      sky.current.groundColor.lerpColors(BOUNCE_DAY, BOUNCE_NIGHT, night.value);
      sky.current.intensity = mixed(2.9, 0.62);
    }
    if (sun.current) {
      sun.current.color.lerpColors(SUN_DAY, SUN_NIGHT, night.value);
      sun.current.intensity = mixed(1.7, 0.6);
    }
  });
  return (
    <>
      <hemisphereLight ref={sky} />
      <directionalLight
        ref={sun}
        position={position}
        castShadow={shadows && high}
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.012}
        shadow-radius={5}
        shadow-camera-left={-reach}
        shadow-camera-right={reach}
        shadow-camera-top={reach}
        shadow-camera-bottom={-reach}
        shadow-camera-near={0.1}
        shadow-camera-far={20}
      />
    </>
  );
}

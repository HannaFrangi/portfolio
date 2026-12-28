"use client";

import {
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from 'react';
import type { ThreeEvent } from "@react-three/fiber";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import { useQuality } from "@/lib/quality";
import { useTheme } from "@/lib/theme";
import { PerspectiveCamera, useTexture, View } from "@react-three/drei";
import { SpotBox } from "./ripple";
import { frameFeatured, PORTRAIT, portraitRest, scatterSpots, useNearby } from "./shared";
import type { Project } from "@/lib/content";
import {
  Reflections,
  Studio,
  clamp01,
  easeInOut,
  easeOut,
  easeOutBack,
  motion,
  palette,
  pinsActive,
  pointer,
  sectionProgress,
} from './kit';
import { Laptop, LOGO_EYE_R, LOGO_EYES, logoParts, Orbit, Planet as FarPlanet, Phone, Shade, Tablet, useReevuScreen } from "./pieces";
import { Bot, type RobotDrive } from "./bot";
import { cruise, Globe, type Spin } from "./globe";
import { Cloud, Landmark, LANDMARKS, Rocket, ROAD_LAT, SITE_ANGLE, Sunlight, type LandmarkName } from "./world";

const damp = (from: number, to: number, dt: number, rate = 5) => from + (to - from) * (1 - Math.exp(-dt * rate));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** Local 0..1 for the slice [a, b] of a larger timeline. */
const span = (p: number, a: number, b: number) => clamp01((p - a) / (b - a));

/* ------------------------------------------------------------------ hero */

/** Vertical fade for the bottom of the portrait (alphaMap reads the green channel). */
const portraitFade = (() => {
  if (typeof document === "undefined") return null;
  const data = new Uint8Array(4 * 64);
  for (let i = 0; i < 64; i++) {
    const v = Math.round(255 * Math.min(1, Math.max(0, (i / 63 - 0.1) / 0.28)));
    data.set([v, v, v, 255], i * 4);
  }
  const t = new THREE.DataTexture(data, 1, 64);
  // DataTextures default to nearest sampling, which shows as bands in a gradient.
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
})();

/** Sharpens the cut-out's soft edge so the faint light fringe from the original photo drops out. */
const tightenMatte = (shader: { fragmentShader: string }) => {
  shader.fragmentShader = shader.fragmentShader.replace(
    "#include <map_fragment>",
    "#include <map_fragment>\n  diffuseColor.a = smoothstep(0.35, 0.8, diffuseColor.a);",
  );
};

/** Top of the head in the portrait's own space: the plane spans -3.75..0.75 and the
 *  photo has ~9% of headroom above the hair. */
const HEAD_TOP = 0.33;

/**
 * Hanna stands on the planet, between the town and the road: the houses go by behind the
 * portrait and the robot walks past in front. This far towards the camera, and that much
 * smaller, so the portrait keeps the size it always had.
 */
const STANDS_AT = 1.34;
const STANDS_SCALE = (9 - STANDS_AT) / 9;

/** The planet in the hero: its radius, and how far below the middle its skyline sits. */
const HERO_R = 3.7;
const HERO_SKYLINE = -1.22;

/** The rocket's lap: behind the neck, across the chest, clear of the ground. */
const LAP = { radius: 1.75, position: [0, -0.78, 0] as [number, number, number], tilt: [-1.36, -0.13, 0] as [number, number, number] };

function Portrait() {
  const texture = useTexture(PORTRAIT, (t) => {
    (t as THREE.Texture).colorSpace = THREE.SRGBColorSpace;
  });
  // The static portrait in the page shows until this 3D one exists, then steps aside.
  useEffect(() => {
    document.documentElement.dataset.portrait = "3d";
  }, []);
  // Night shift: lit by the warm lamp rather than daylight, a touch dimmer than the screens.
  const dark = useTheme() === "dark";
  const img = texture.image as { width: number; height: number };
  const h = 4.5;
  return (
    <mesh position={[0, -1.5, 0]}>
      <planeGeometry args={[(h * img.width) / img.height, h]} />
      {/* The bottom fades into the page like the landscape behind it, instead of ending
          in a hard line where the hero's 3D box is clipped. A low alphaTest still drops
          the empty pixels around the cut-out so they never hide the orbit ring. */}
      <meshBasicMaterial
        map={texture}
        color={dark ? "#d8c6b0" : "#ffffff"}
        alphaMap={portraitFade}
        transparent
        alphaTest={0.02}
        toneMapped={false}
        onBeforeCompile={tightenMatte}
      />
    </mesh>
  );
}

function HeroScene() {
  const back = useRef<THREE.Group>(null);
  const mid = useRef<THREE.Group>(null);
  const front = useRef<THREE.Group>(null);
  const root = useRef<THREE.Group>(null);
  const globe = useRef<THREE.Group>(null);
  // Opens with the robotics academy over one shoulder and the salon coming up on the other side.
  const spin = useRef<Spin>({ angle: SITE_ANGLE.robostars + 0.4, velocity: 0 });
  const lastScroll = useRef(0);
  const size = useThree((s) => s.size);
  // Highest the top of the head may sit (world y, before the root scale) without covering
  // the "See my work" button. Short phone screens (Safari with its toolbars) need it.
  const headCeiling = useRef<number | null>(null);

  useEffect(() => {
    const measure = () => {
      const hero = document.getElementById("top");
      const cta = hero?.querySelector<HTMLElement>('a[href="#work"]');
      if (!hero || !cta) return;
      // offsetTop, not getBoundingClientRect: the button rises in on load, and the
      // transform would put it higher than where it comes to rest.
      let bottom = cta.offsetHeight;
      for (let el: HTMLElement | null = cta; el && el !== hero; el = el.offsetParent as HTMLElement | null) {
        bottom += el.offsetTop;
      }
      const halfHeight = 9 * Math.tan(Math.PI / 12); // camera 9, fov 30, at the portrait's depth
      headCeiling.current = halfHeight * (1 - (2 * (bottom + 16)) / hero.offsetHeight);
    };
    measure();
    // Re-measure whenever the hero copy reflows: web fonts swapping in push the button down.
    const copy = document.querySelector('#top a[href="#work"]')?.parentElement?.parentElement;
    const observer = new ResizeObserver(measure);
    if (copy) observer.observe(copy);
    document.fonts?.ready.then(measure);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 1 / 30);
    const rootScale = Math.min(1, (size.width / size.height) * 0.9 + 0.2);
    // The hero leaves over one viewport of scroll.
    const out = motion.reduced ? 0 : clamp01(window.scrollY / window.innerHeight);
    const intro = motion.reduced ? 1 : easeOut(clamp01(state.clock.elapsedTime / 1.4));
    // depth: pointer parallax strength; lift: scroll speed; spread: how far the layer scatters outward
    const layers: [THREE.Group | null, number, number, number][] = [
      [back.current, 0.12, -0.7, 0.35],
      [mid.current, 0.05, 0, 0],
      [front.current, 0.3, 2.2, 0.8],
    ];
    // As high as it can sit with the photo's bottom edge still below the fold, and lower if
    // the head would otherwise cover the button.
    let portraitY = portraitRest(rootScale);
    if (headCeiling.current !== null) portraitY = Math.min(portraitY, headCeiling.current / rootScale - HEAD_TOP);
    for (const [g, depth, lift, spread] of layers) {
      if (!g) continue;
      const px = motion.reduced ? 0 : pointer.sx * depth;
      const py = motion.reduced ? 0 : pointer.sy * depth * 0.6;
      const base = g === mid.current ? portraitY * STANDS_SCALE : 0;
      g.position.x = damp(g.position.x, px, dt);
      g.position.y = damp(g.position.y, base + py + out * lift - (1 - intro) * lift * 0.4, dt, 8);
      const s = (1 + out * spread) * (g === mid.current ? STANDS_SCALE : 1);
      g.scale.set(damp(g.scale.x, s, dt, 8), damp(g.scale.y, s, dt, 8), 1);
    }
    if (mid.current && !motion.reduced) mid.current.rotation.y = damp(mid.current.rotation.y, pointer.sx * 0.08, dt);

    // The planet rises into place on load, rolls on its own, and rolls with the scroll: the
    // robot on top breaks into a run to keep up.
    const s = spin.current;
    const scrolled = motion.reduced ? 0 : window.scrollY - lastScroll.current;
    lastScroll.current = window.scrollY;
    cruise(s, 0.055 + THREE.MathUtils.clamp((scrolled / window.innerHeight) * 28, -1.1, 1.1), dt, 5);
    const g = globe.current;
    if (g) {
      const arrive = motion.reduced ? 1 : easeOut(clamp01((state.clock.elapsedTime - 0.25) / 1.7));
      const top = HERO_SKYLINE / rootScale;
      g.position.set(motion.reduced ? 0 : pointer.sx * 0.1, top - HERO_R - (1 - arrive) * 2.4 + out * 0.5, 0);
      g.rotation.x = 0.1 - (motion.reduced ? 0 : pointer.sy * 0.025) + out * 0.12;
    }

    if (root.current) root.current.scale.setScalar(rootScale);
    for (const g of [back.current, front.current]) if (g) g.position.z = damp(g.position.z, out * 1.6, dt, 8);
  });

  const high = useQuality() === "high";
  // Hanna rises from behind a planet that carries every project on this page.
  return (
    <group ref={root}>
      <group ref={back}>
        <FarPlanet seed={1} position={[-3.95, 0.05, -3.4]} scale={0.52} color={palette.moss} stripe={palette.sage} ring={palette.sand} tilt={0.35} delay={0.35} />
        <FarPlanet seed={2} position={[4.35, 0.3, -3.8]} scale={0.5} color={palette.sand} stripe={palette.cream} moon={palette.accent} tilt={-0.3} delay={0.5} />
        <Suspense fallback={null}>
          <Cloud variant={0} position={[-3.1, -0.95, -3]} scale={0.95} drift={0.12} />
          <Cloud variant={1} position={[3.3, -0.85, -2.6]} scale={0.9} drift={0.1} />
          <Cloud variant={1} position={[-4.9, 1.35, -5]} scale={0.8} drift={0.08} />
        </Suspense>
      </group>
      <group ref={mid} position-z={STANDS_AT}>
        <Suspense fallback={null}>
          <Portrait />
        </Suspense>
        <Orbit {...LAP} speed={0.35} delay={0.9}>
          <Suspense fallback={null}>
            {/* nose along the ring, belly to the viewer */}
            <Rocket scale={0.42} />
          </Suspense>
        </Orbit>
      </group>
      <Suspense fallback={null}>
        <group ref={globe} scale={HERO_R} position={[0, -9, 0]}>
          <Globe spin={spin} walkAt={-0.25} walkLat={ROAD_LAT + 0.045} shadows={high} wave={() => 1} gaze={() => ({ x: pointer.sx, y: pointer.sy })} />
        </group>
      </Suspense>
      <group ref={front}>
        <Suspense fallback={null}>
          <Cloud variant={0} position={[-2.75, -2.2, 1.4]} scale={0.62} drift={0.16} />
        </Suspense>
      </group>
    </group>
  );
}

/* ------------------------------------------------------ featured (peak) */

/**
 * The pinned RoboStars showcase, one timeline driven by scroll:
 *   0.00-0.18  the tablet swings from edge-on to face the visitor
 *   0.18-0.85  its screen scrolls the real robostarslb.com top to bottom
 *   0.04-0.30  the academy grows out of the ground beside it
 *   0.30-0.55  the robot walks in from the right
 *   0.55-1.00  the robot waves; the tablet settles toward the camera
 */
function FeaturedScene({ spot, screen }: { spot: RefObject<HTMLElement | null>; screen: string }) {
  const tablet = useRef<THREE.Group>(null);
  const robot = useRef<THREE.Group>(null);
  const academy = useRef<THREE.Group>(null);
  const drive = useRef<RobotDrive>({ walking: 0, waving: 0 });
  const progress = useRef(0);
  const near = useNearby(spot);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 1 / 30);
    const section = spot.current?.closest("[data-progress]") ?? null;
    const target = motion.reduced ? 0.6 : sectionProgress(section, spot.current);
    // Smooth the timeline itself so wheel steps glide.
    progress.current = damp(progress.current, target, dt, 7);
    const p = progress.current;
    const t = motion.reduced ? 0 : state.clock.elapsedTime;

    frameFeatured(state.camera as THREE.PerspectiveCamera, spot.current);

    const turn = easeOut(span(p, 0, 0.18));
    const settle = easeInOut(span(p, 0.85, 1));
    const g = tablet.current;
    if (g) {
      g.rotation.y = lerp(-1.45, -0.32, turn) + settle * 0.2 + pointer.sx * 0.12;
      g.rotation.x = -0.08 - pointer.sy * 0.06;
      g.position.set(lerp(-0.7, -0.45, turn), lerp(-1.3, 0.28, turn) - settle * 0.16 + Math.sin(t * 0.9) * 0.05, settle * 0.6);
      g.scale.setScalar(lerp(0.7, 0.86, turn));
    }

    const walk = span(p, 0.3, 0.55);
    drive.current.walking = walk > 0 && walk < 1 ? 1 : 0;
    drive.current.waving = easeOut(span(p, 0.55, 0.65));
    const r = robot.current;
    if (r) {
      r.position.x = lerp(7.5, 0.18, walk);
      r.rotation.y = walk < 1 ? -1.2 : damp(r.rotation.y, 0.12, dt, 4);
    }
    const a = academy.current;
    if (a) {
      const grow = span(p, 0.04, 0.3);
      a.scale.setScalar(Math.max(0.001, easeOutBack(grow) * 1.2));
      a.rotation.y = -0.42 + (1 - easeOut(grow)) * 2 + pointer.sx * 0.1;
    }
  });

  const scroll = () => easeInOut(span(progress.current, 0.18, 0.85));

  return (
    <SpotBox.Provider value={spot}>
      <group ref={tablet}>
        <Suspense fallback={null}>
          {near && <Tablet src={screen} scroll={scroll} />}
        </Suspense>
      </group>
      {/* The camera looks level, so the ground tips towards it: that's what makes it a place. */}
      <group rotation-x={0.2} position={[0, -1.72, 0]}>
        <Suspense fallback={null}>
          <group ref={academy} position={[1.42, 0, -0.35]}>
            <Landmark name="robostars" shadows />
          </group>
          <Shade position={[1.42, -0.1, -0.35]} size={[3.7, 3.4]} opacity={0.42} />
          <group ref={robot} position={[7.5, -0.05, 1.05]} rotation-y={-1.2} scale={0.36}>
            <Bot drive={drive} shadows />
            <Shade position={[0, 0.01, 0.05]} size={[2.1, 1.7]} opacity={0.5} />
          </group>
        </Suspense>
      </group>
    </SpotBox.Provider>
  );
}

/* --------------------------------------------------------------- devices */

/**
 * Where a work card is on its own timeline. On desktop the cards ride a sideways
 * rail, so their horizontal position drives entry and screen scroll; phones use
 * ordinary vertical scroll. The screen sits at the top of the site while its card
 * arrives and reaches the bottom as the card leaves, so nobody lands mid-page.
 */
function cardTimeline(card: Element | null, box: Element | null) {
  if (!card) return { enter: 0, scroll: 0 };
  const r = card.getBoundingClientRect();
  const vw = window.innerWidth, vh = window.innerHeight;
  const vertical = clamp01((vh - r.top) / (r.height * 0.6));
  if (pinsActive()) {
    const horizontal = clamp01((vw - r.left) / (r.width * 0.7));
    const rail = card.closest<HTMLElement>('[data-rail]');
    const frame = rail?.parentElement;
    if (!rail || !frame)
      return { enter: Math.min(vertical, horizontal), scroll: 0 };
    // The card's right edge before the rail moved, and where the rail's full travel leaves it.
    const rest =
      r.right -
      (rail.getBoundingClientRect().left - frame.getBoundingClientRect().left);
    const travel = Math.max(0, rail.scrollWidth - rail.clientWidth);
    // Top once the card is fully in view (or from the start, if it begins in view);
    // bottom once it reaches the left edge or the rail runs out.
    const start = Math.min(vw, rest);
    const end = Math.max(r.width, rest - travel);
    const scroll =
      start - end > 1 ? clamp01((start - r.right) / (start - end)) : 0;
    return { enter: Math.min(vertical, horizontal), scroll };
  }
  // Phones: cards are nearly a screen tall, so time it off the device box: top once the
  // whole box is on screen, bottom as it slides under the header.
  const b = (box ?? card).getBoundingClientRect();
  const start = Math.max(vh - b.height, vh * 0.35);
  const end = 80;
  return { enter: vertical, scroll: clamp01((start - b.top) / (start - end)) };
}

/** The landmark that stands for each project. */
const PLACE: Record<string, LandmarkName> = { thebooker: "booker", sms: "cleaning", homeroots: "homeroots", reevu: "reevu" };

/** Rough width x height of each device arrangement at scale 1, for framing. */
const FOOTPRINT = { tablet: [2.9, 2.0], phones: [3.05, 2.1], phonesTall: [2.5, 2.85], laptop: [4.15, 3.35] } as const;

function DeviceScene({ project, spot }: { project: Project; spot: RefObject<HTMLElement | null> }) {
  const rig = useRef<THREE.Group>(null);
  const place = useRef<THREE.Group>(null);
  const screenScroll = useRef(0);
  const reevu = useReevuScreen();
  const near = useNearby(spot);
  const size = useThree((s) => s.size);
  // Tall panes (the split feature cards) stack the phone in front of the tablet instead of beside it.
  const tall = size.width / size.height < 0.9;

  useFrame((state, delta) => {
    const g = rig.current;
    if (!g) return;
    const dt = Math.min(delta, 1 / 30);
    // Hover and entry follow the whole card, not just the 3D box.
    const card = spot.current?.closest("article") ?? null;
    const hover = !motion.reduced && !!card?.matches(":hover");
    const { enter, scroll } = motion.reduced ? { enter: 1, scroll: 0.3 } : cardTimeline(card, spot.current);
    screenScroll.current = damp(screenScroll.current, scroll, dt, 6);
    const e = easeOut(enter);
    const t = motion.reduced ? 0 : state.clock.elapsedTime;
    // Devices spin in once as they arrive, then idle-sway; hover hands control to the cursor.
    g.rotation.y = damp(g.rotation.y, (hover ? pointer.sx * 0.3 : Math.sin(t * 0.4) * 0.08) - (1 - e) * 2.4, dt, 6);
    g.rotation.x = damp(g.rotation.x, hover ? -pointer.sy * 0.15 : 0, dt);
    // The devices keep to the top of the pane; the landmark stands under them, bottom left.
    g.position.y = damp(g.position.y, (hover ? 0.44 : 0.34) - (1 - e) * 1.2, dt);
    g.position.x = tall ? 0 : 0.42;
    // Frame the device to fill the pane (camera 7, fov 30) without touching its edges.
    const visH = 2 * 7 * Math.tan((15 * Math.PI) / 180);
    const visW = visH * (state.size.width / state.size.height);
    const [fw, fh] = FOOTPRINT[project.device === "phones" && tall ? "phonesTall" : project.device];
    const fit = Math.min(1.1, (0.86 * visW) / fw, (0.7 * visH) / fh);
    g.scale.setScalar(damp(g.scale.x, (hover ? 1.06 : 1) * lerp(0.6, 1, e) * fit, dt));

    // It pops up out of the card once the devices have landed, then turns with the cursor.
    const l = place.current;
    if (l) {
      const grow = easeOutBack(clamp01((enter - 0.55) / 0.45));
      const unit = Math.min(visW * 0.22, visH * 0.2);
      l.scale.setScalar(Math.max(0.001, damp(l.scale.x, grow * unit * (hover ? 1.08 : 1), dt, 9)));
      // In front of the devices, so nearer the camera, where the pane's edges are closer in.
      const closer = (7 - 1.1) / 7;
      l.position.set((-visW / 2) * closer + unit * 1.12, (-visH / 2) * closer + unit * 0.62, 1.1);
      l.rotation.y = damp(l.rotation.y, (hover ? pointer.sx * 0.5 : Math.sin(t * 0.3) * 0.12) + 0.3 - (1 - e) * 2, dt, 5);
    }
  });

  const scroll = () => screenScroll.current;
  return (
    <SpotBox.Provider value={spot}>
      {near && PLACE[project.id] && (
        <Suspense fallback={null}>
          {/* tipped towards the camera (x turns after y), so you look down onto its plot */}
          <group ref={place} scale={0.001} rotation-x={0.2}>
            <Landmark name={PLACE[project.id]} shadows />
            <Shade position={[0, -0.09, 0]} size={[3, 2.9]} opacity={0.4} />
          </group>
        </Suspense>
      )}
      <group ref={rig}>
        <Suspense fallback={null}>
          {near && project.device === "phones" && (
            <>
              {project.backScreen && (
                <Tablet
                  src={project.backScreen}
                  scroll={scroll}
                  position={tall ? [-0.25, 0.5, -0.8] : [-0.55, 0.25, -0.8]}
                  rotation-y={0.35}
                  scale={0.75}
                />
              )}
              <Phone
                src={project.screen}
                scroll={scroll}
                position={tall ? [0.55, -0.45, 0.4] : [0.8, -0.1, 0.4]}
                rotation-y={-0.3}
                scale={0.95}
              />
            </>
          )}
          {near && project.device === "laptop" && (
            <Laptop src={project.screen} scroll={scroll} position={[-0.12, -0.8, -0.6]} rotation={[0.32, -0.45, 0]} scale={0.95} />
          )}
          {near && project.device === "tablet" && (
            <Tablet
              src={project.screen === "reevu" ? undefined : project.screen}
              texture={project.screen === "reevu" ? reevu : undefined}
              scroll={scroll}
              rotation={[-0.05, -0.3, 0.04]}
              scale={0.9}
            />
          )}
        </Suspense>
      </group>
    </SpotBox.Provider>
  );
}

/* --------------------------------------------------------------- process */

/** One place per step: look, build, launch. */
const STEP_PLACES: LandmarkName[] = ["observatory", "plot", "launchpad"];

/**
 * A miniature over each How-I-work step. It grows out of the ground as the thread reaches it, and
 * the last one lights its engine: shipping is the rocket leaving the pad.
 */
function StepScene({ index, at, spot }: { index: number; at: number; spot: RefObject<HTMLElement | null> }) {
  const place = useRef<THREE.Group>(null);
  const flame = useRef<THREE.Group>(null);
  const grown = useRef(0);
  const height = useRef(0);
  const ship = index === 2;

  useFrame((state, delta) => {
    const dt = Math.min(delta, 1 / 30);
    const section = spot.current?.closest<HTMLElement>("[data-progress]");
    const p = Number(section?.style.getPropertyValue("--p") || 1);
    const t = motion.reduced ? 0 : state.clock.elapsedTime;
    grown.current = motion.reduced ? 1 : damp(grown.current, p > at - 0.12 ? 1 : 0, dt, 4);
    const g = place.current;
    if (g) {
      g.scale.setScalar(Math.max(0.001, easeOutBack(clamp01(grown.current)) * (index === 1 ? 0.96 : 1.12)));
      g.rotation.y = damp(g.rotation.y, 0.28 + (1 - grown.current) * 2 + (motion.reduced ? 0 : pointer.sx * 0.35), dt, 5);
    }
    if (ship) {
      const target = !motion.reduced && p > 0.86 ? 0.62 + Math.sin(t * 1.4) * 0.07 : 0;
      height.current = damp(height.current, target, dt, target > height.current ? 1.5 : 2.5);
      const f = flame.current;
      if (f) {
        const on = clamp01(height.current / 0.12);
        f.visible = on > 0.02;
        f.position.y = 0.17 + height.current;
        f.scale.set(on, on * (1 + Math.sin(t * 41) * 0.14 + Math.sin(t * 23) * 0.1), on);
      }
    }
  });

  return (
    <group rotation-x={0.24} position={[0, -0.98, 0]}>
      <group ref={place} scale={0.001}>
        <Landmark name={STEP_PLACES[index]} shadows lift={ship ? () => height.current : undefined} />
        <Shade position={[0, -0.09, 0]} size={ship || index === 0 ? [2.4, 2.3] : [2.9, 2.8]} opacity={0.42} />
        {ship && (
          <group ref={flame} visible={false}>
            <mesh rotation-x={Math.PI} position={[0, -0.15, 0]}>
              <coneGeometry args={[0.075, 0.34, 20, 1, true]} />
              <meshBasicMaterial color="#ffb347" toneMapped={false} transparent opacity={0.92} />
            </mesh>
            <mesh rotation-x={Math.PI} position={[0, -0.08, 0]}>
              <coneGeometry args={[0.042, 0.2, 16, 1, true]} />
              <meshBasicMaterial color="#fff6dc" toneMapped={false} />
            </mesh>
          </group>
        )}
      </group>
    </group>
  );
}

/* --------------------------------------------------------------- closing */

/** What the closing robot does when clicked; `n` changes on every poke so the scene notices. */
type Poke = { n: number; kind: "hop" | "spin" | "sleep" | "wake" };
type Site = (typeof LANDMARKS)[number];

/** Radians the visitor has dragged since the last frame, and whether they're still holding on. */
type Drag = { turned: number; held: boolean };

/** Where the closing planet sits in its box, so a drag can be read as a turn of the wheel. */
type Hub = { x: number; y: number; r: number };

const WALK_AT = -0.2;

/** Reads what the visitor has dragged so far and starts counting again. */
function takeTurn(d: Drag) {
  const { turned } = d;
  d.turned = 0;
  return turned;
}

/**
 * The resolve: the whole planet from the hero, every project round its rim and one plot still
 * empty. Drag to spin it; the robot on top has to keep up. Clicking the robot is an easter egg.
 */
function ClosingScene({
  spot,
  pokeRef,
  onPoke,
  bubbleRef,
  labelRef,
  onPass,
  drag,
  hub,
}: {
  spot: RefObject<HTMLElement | null>;
  pokeRef: RefObject<Poke>;
  onPoke: () => void;
  bubbleRef: RefObject<HTMLDivElement | null>;
  labelRef: RefObject<HTMLDivElement | null>;
  /** Called when a different landmark reaches the top, or none is there. */
  onPass: (site: Site | null) => void;
  drag: RefObject<Drag>;
  hub: RefObject<Hub>;
}) {
  const world = useRef<THREE.Group>(null);
  const spin = useRef<Spin>({ angle: SITE_ANGLE.plot - 0.9, velocity: 0 });
  const gather = useRef(0);
  const passing = useRef<Site | null>(null);
  const strolling = useRef(1);
  // The click reaction plays on an inner group, so it never fights the walk.
  const hop = useRef<THREE.Group>(null);
  const reaction = useRef({ seen: 0, kind: "hop" as Poke["kind"], start: -10, asleep: false });
  const point = useMemo(() => new THREE.Vector3(), []);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 1 / 30);
    const now = state.clock.elapsedTime;
    const halfH = 9 * Math.tan(Math.PI / 12);
    const halfW = halfH * (state.size.width / state.size.height);
    const radius = Math.min(1.55, halfW / 1.32);
    const box = spot.current?.getBoundingClientRect();

    const target = motion.reduced || !box ? 1 : clamp01((window.innerHeight - box.top) / (box.height * 0.75));
    gather.current = damp(gather.current, target, dt, 4);
    const e = easeOut(gather.current);

    const re = reaction.current;
    if (pokeRef.current.n !== re.seen) {
      re.seen = pokeRef.current.n;
      re.kind = pokeRef.current.kind;
      re.start = now;
      if (re.kind === "sleep") re.asleep = true;
      if (re.kind === "wake") re.asleep = false;
    }

    // Held: the wheel follows the hand. Let go: it keeps its momentum, then settles to a stroll
    // that stops every so often for a wave.
    const s = spin.current;
    const d = drag.current;
    if (d.held) {
      s.velocity = damp(s.velocity, THREE.MathUtils.clamp(takeTurn(d) / dt, -9, 9), dt, 24);
    } else {
      strolling.current = re.asleep || now % 15 > 10.5 || now - re.start < 2.6 ? 0 : 1;
      cruise(s, strolling.current * 0.075 + (1 - e) * 1.6, dt, Math.abs(s.velocity) > 0.3 ? 1.3 : 3);
    }

    const g = world.current;
    if (g) {
      g.scale.setScalar(Math.max(0.001, radius * lerp(0.62, 1, e)));
      g.position.set(motion.reduced ? 0 : pointer.sx * 0.06, -0.42 - (1 - e) * 1.4, 0);
      g.rotation.x = 0.13 - (motion.reduced ? 0 : pointer.sy * 0.05);
      g.updateWorldMatrix(true, false);
    }
    const toBox = (v: THREE.Vector3) => {
      v.project(state.camera);
      return [((v.x + 1) / 2) * (box?.width ?? 0), ((1 - v.y) / 2) * (box?.height ?? 0)] as const;
    };
    if (g && box) {
      const [cx, cy] = toBox(g.localToWorld(point.set(0, 0, 0)));
      const [, ty] = toBox(g.localToWorld(point.set(0, 1, 0)));
      Object.assign(hub.current, { x: box.left + cx, y: box.top + cy, r: cy - ty });

      // Whichever landmark is at the top gets its name up, like a station going by.
      let near: Site | null = null;
      for (const site of LANDMARKS) {
        const a = Math.atan2(Math.sin(SITE_ANGLE[site] - s.angle), Math.cos(SITE_ANGLE[site] - s.angle));
        if (Math.abs(a) < 0.34) {
          near = site;
          const [x, y] = toBox(g.localToWorld(point.set(Math.sin(a) * 1.33, Math.cos(a) * 1.33, 0)));
          if (labelRef.current) labelRef.current.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
        }
      }
      if (e < 0.9) near = null;
      if (near !== passing.current) {
        passing.current = near;
        onPass(near);
      }
    }

    // Hop on a click; the fifth click is a full spin; waking up is a startled hop.
    const h = hop.current;
    if (h && box) {
      const u = (now - re.start) / (re.kind === "spin" ? 0.9 : 0.45);
      const active = !motion.reduced && u >= 0 && u < 1 && re.kind !== "sleep";
      h.position.y = active ? Math.sin(Math.PI * u) * (re.kind === "spin" ? 1.6 : 0.9) : 0;
      h.rotation.y = active && re.kind === "spin" ? easeInOut(u) * Math.PI * 2 : 0;
      if (bubbleRef.current) {
        const [x, y] = toBox(h.localToWorld(point.set(0, 3.3, 0)));
        bubbleRef.current.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      }
    }
  });

  return (
    <Suspense fallback={null}>
      <Cloud variant={0} position={[-3.6, 1.1, -2.6]} scale={0.8} drift={0.1} />
      <Cloud variant={1} position={[3.7, 0.5, -2.2]} scale={0.85} drift={0.12} />
      <Cloud variant={1} position={[-3.2, -1.35, 0.4]} scale={0.6} drift={0.14} />
      <group ref={world} scale={0.001}>
        <Globe
          spin={spin}
          walkAt={WALK_AT}
          shadows
          wave={() => 1}
          gaze={() => ({ x: pointer.sx, y: pointer.sy })}
          botRef={hop}
          onBotClick={onPoke}
          sleeping={() => reaction.current.asleep}
        />
        <Orbit radius={1.62} tilt={[1.28, 0.1, 0.3]} speed={-0.28} delay={undefined}>
          <group rotation-z={Math.PI}>
            <Rocket scale={0.3} />
          </group>
        </Orbit>
      </group>
    </Suspense>
  );
}

/* ------------------------------------------------------ build-a-robot game */

export type BuilderCommand = { type: "scatter" | "build"; n: number };

const SNAP = 0.2; // how close (badge units) a piece must land to click into place
/** Logo scale on the board. The victory pop multiplies this, so it must never be reset to 1. */
const BOARD = 2.2;

/**
 * The RoboStars logo in pieces on a table. Drag each piece onto its outline; within
 * SNAP it clicks home. All six placed: a victory spin and a sparkle burst.
 */
function BuilderScene({
  command,
  interactive,
  onProgress,
}: {
  command: BuilderCommand;
  interactive: boolean;
  onProgress: (placed: number) => void;
}) {
  const parts = useMemo(() => logoParts(), []);
  const board = useRef<THREE.Group>(null);
  const meshes = useRef<(THREE.Mesh | null)[]>([]);
  const ghosts = useRef<(THREE.Mesh | null)[]>([]);
  const sparkles = useRef<THREE.Group>(null);
  const size = useThree((s) => s.size);
  const game = useRef({
    pos: parts.map(() => new THREE.Vector3()),
    rot: parts.map(() => 0),
    placed: parts.map(() => false),
    dragging: -1,
    grab: new THREE.Vector3(),
    won: -10,
    reported: -1,
    touched: 0,
    /** Where each piece is actually drawn (includes the idle-hint nudge). */
    vis: parts.map(() => new THREE.Vector3()),
  });
  const scratch = useMemo(() => ({ plane: new THREE.Plane(new THREE.Vector3(0, 0, 1), 0), hit: new THREE.Vector3() }), []);

  // Each piece's own centre and rough radius. Pieces are drawn in logo coordinates and
  // turn about the logo's origin, so scattering has to aim the centre, not the origin.
  const extents = useMemo(
    () =>
      parts.map((part) => {
        part.geo.computeBoundingBox();
        const box = part.geo.boundingBox!;
        const centre = box.getCenter(new THREE.Vector3()).setZ(0);
        const size = box.getSize(new THREE.Vector3());
        return { centre, radius: Math.hypot(size.x, size.y) / 2 };
      }),
    [parts],
  );

  // Scatter either side of the outline, inside the box, clear of the progress label top-left.
  const scatter = () => {
    const g = game.current;
    // Half the visible area in board units (camera at 5, fov 30).
    const halfY = (5 * Math.tan(THREE.MathUtils.degToRad(15))) / BOARD;
    const halfX = (halfY * size.width) / size.height;
    const spots = scatterSpots(extents.map((e) => e.radius), halfX, halfY);
    parts.forEach((_, i) => {
      const { centre } = extents[i];
      const target = new THREE.Vector3(spots[i].x, spots[i].y, 0);
      g.rot[i] = (Math.random() - 0.5) * 1.2;
      // pos = target - (centre turned by the piece's rotation)
      g.pos[i].copy(target).sub(centre.clone().applyAxisAngle(new THREE.Vector3(0, 0, 1), g.rot[i]));
      g.placed[i] = false;
    });
    g.won = -10;
  };

  useEffect(() => {
    const g = game.current;
    if (command.type === "build") g.placed = g.placed.map(() => true);
    else scatter();
    // `scatter` reads layout at call time; re-running on resize would reshuffle a game in progress.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [command.n]);

  useFrame((state, delta) => {
    const g = game.current;
    const dt = Math.min(delta, 1 / 30);
    const t = state.clock.elapsedTime;
    parts.forEach((_, i) => {
      const m = meshes.current[i];
      if (!m) return;
      if (g.placed[i]) {
        // Glide home and square up.
        const k = motion.reduced ? 1 : 1 - Math.exp(-dt * 12);
        g.pos[i].lerp(new THREE.Vector3(), k);
        g.rot[i] += (0 - g.rot[i]) * k;
      }
      const floating = !g.placed[i] && g.dragging !== i && !motion.reduced;
      // Idle hint: after a few quiet seconds, the first loose piece drifts part-way toward
      // its slot and back, showing what to do without a word.
      const hinting = floating && i === g.placed.indexOf(false) && performance.now() - g.touched > 3500;
      const nudge = hinting ? 0.35 * (0.5 - 0.5 * Math.cos(t * 2.4)) : 0;
      m.position.set(
        g.pos[i].x * (1 - nudge),
        g.pos[i].y * (1 - nudge) + (floating ? Math.sin(t * 1.5 + i) * 0.02 : 0),
        g.dragging === i ? 0.25 : 0,
      );
      g.vis[i].set(m.position.x, m.position.y, 0);
      // The outline under a piece goes once the piece is home, so it never shows through
      // the gaps (or the eyes) of the finished logo.
      const ghost = ghosts.current[i];
      if (ghost) ghost.visible = !g.placed[i] || g.pos[i].length() > 0.01;
      m.rotation.set(0, 0, g.rot[i]);
      const lift = g.dragging === i ? 1.08 : 1;
      m.scale.setScalar(damp(m.scale.x, lift, dt, 12));
    });

    // Dev-only: where each piece and its home are on screen (NDC), for the drag test harness.
    if (process.env.NODE_ENV !== "production" && board.current) {
      const cam = state.camera;
      const ndc = (v: THREE.Vector3) => board.current!.localToWorld(v.clone()).project(cam);
      // A point guaranteed to be on each piece (centroid of its first front-face triangle),
      // turned by the piece's current rotation. Grab there, drop at the same point minus
      // the piece's offset, and the piece lands home: what a person does by eye.
      const onPiece = (i: number) => {
        const a = parts[i].geo.attributes.position;
        const c = new THREE.Vector3(
          (a.getX(0) + a.getX(1) + a.getX(2)) / 3,
          (a.getY(0) + a.getY(1) + a.getY(2)) / 3,
          0,
        );
        return c.applyAxisAngle(new THREE.Vector3(0, 0, 1), g.rot[i]);
      };
      (window as unknown as { __builder: unknown }).__builder = {
        pieces: g.vis.map((p, i) => ndc(p.clone().add(onPiece(i)))),
        homes: parts.map((_, i) => ndc(onPiece(i))),
        placed: [...g.placed],
      };
    }

    const placed = g.placed.filter(Boolean).length;
    if (placed !== g.reported) {
      g.reported = placed;
      if (placed === parts.length && g.won < 0) g.won = t;
      onProgress(placed);
    }

    // Victory: one full spin with a pop, and sparkles flying out.
    const since = g.won < 0 ? -1 : t - g.won;
    if (board.current) {
      const k = since < 0 || motion.reduced ? 0 : clamp01(since / 1.4);
      board.current.rotation.y = easeInOut(k) * Math.PI * 2;
      board.current.scale.setScalar(BOARD * (1 + Math.sin(Math.PI * k) * 0.12));
    }
    if (sparkles.current) {
      const k = since < 0 ? 1 : clamp01(since / 1.6);
      sparkles.current.visible = since >= 0 && k < 1 && !motion.reduced;
      sparkles.current.children.forEach((c, i) => {
        const a = (i / sparkles.current!.children.length) * Math.PI * 2;
        const r = easeOut(k) * 1.4;
        c.position.set(Math.cos(a) * r, Math.sin(a) * r, 0.3);
        c.scale.setScalar((1 - k) * 0.06);
      });
    }
  });

  // Dragging happens on the z = 0 plane of the board.
  const toBoard = (e: ThreeEvent<PointerEvent>) => {
    if (!e.ray.intersectPlane(scratch.plane, scratch.hit) || !board.current) return null;
    return board.current.worldToLocal(scratch.hit.clone());
  };

  const onDown = (i: number) => (e: ThreeEvent<PointerEvent>) => {
    const g = game.current;
    if (!interactive || g.placed[i] || g.dragging !== -1) return;
    e.stopPropagation();
    const p = toBoard(e);
    if (!p) return;
    g.dragging = i;
    g.touched = performance.now();
    // Start from where the piece is drawn, so grabbing it mid-hint doesn't make it jump.
    g.pos[i].copy(g.vis[i]);
    g.grab.copy(p).sub(g.pos[i]);
    (e.target as Element).setPointerCapture?.(e.pointerId);
    document.body.style.cursor = "grabbing";
  };
  const onMove = (i: number) => (e: ThreeEvent<PointerEvent>) => {
    const g = game.current;
    if (g.dragging !== i) return;
    const p = toBoard(e);
    if (p) g.pos[i].copy(p.sub(g.grab)).setZ(0);
  };
  const onUp = (i: number) => (e: ThreeEvent<PointerEvent>) => {
    const g = game.current;
    if (g.dragging !== i) return;
    g.dragging = -1;
    (e.target as Element).releasePointerCapture?.(e.pointerId);
    document.body.style.cursor = "";
    if (g.pos[i].length() < SNAP) g.placed[i] = true;
  };

  return (
    <group ref={board} scale={BOARD}>
      {/* the outline to build onto */}
      {parts.map((part, i) => (
        <mesh
          key={`ghost-${i}`}
          ref={(m) => void (ghosts.current[i] = m)}
          geometry={part.flat}
          position={[0, 0, -0.12]}
        >
          {/* Writes depth and draws only where nothing is yet, so overlapping shapes
              (the antenna's ball and stick) stay one even layer. */}
          <meshBasicMaterial color={palette.olive} transparent opacity={0.12} depthFunc={THREE.LessDepth} />
        </mesh>
      ))}
      {parts.map((part, i) => (
        <mesh
          key={i}
          ref={(m) => void (meshes.current[i] = m)}
          geometry={part.geo}
          onPointerDown={onDown(i)}
          onPointerMove={onMove(i)}
          onPointerUp={onUp(i)}
          onPointerOver={() => {
            if (!game.current.placed[i] && game.current.dragging === -1) document.body.style.cursor = "grab";
          }}
          onPointerOut={() => {
            if (game.current.dragging === -1) document.body.style.cursor = "";
          }}
        >
          <meshPhysicalMaterial color={part.color} roughness={0.25} clearcoat={1} clearcoatRoughness={0.1} />
          {/* White eyes fill the head's sockets, like the printed logo, instead of being
              holes the background shows through. Set just behind the face so they read as inset. */}
          {i === 1 &&
            LOGO_EYES.map((eye, k) => (
              <mesh key={k} position={[eye.x, eye.y, 0.04]} rotation={[Math.PI / 2, 0, 0]}>
                <cylinderGeometry args={[LOGO_EYE_R * 0.97, LOGO_EYE_R * 0.97, 0.08, 32]} />
                {/* a little self-lit, so they stay white under the warm night lights */}
                <meshPhysicalMaterial color="#ffffff" emissive="#ffffff" emissiveIntensity={0.45} roughness={0.2} clearcoat={1} clearcoatRoughness={0.1} />
              </mesh>
            ))}
        </mesh>
      ))}
      <group ref={sparkles} visible={false}>
        {Array.from({ length: 14 }, (_, i) => (
          <mesh key={i}>
            <octahedronGeometry args={[1, 0]} />
            <meshStandardMaterial color={i % 2 ? "#f58220" : "#1791c8"} emissive={i % 2 ? "#f58220" : "#1791c8"} emissiveIntensity={0.8} />
          </mesh>
        ))}
      </group>
    </group>
  );
}

/* ----------------------------------------------------------------- spots */

/**
 * A DOM box the shared canvas renders into (drei View). The box keeps its place
 * in the layout; the 3D is painted over it by the fixed canvas.
 */
function Spot({
  className,
  camera = 8,
  fov = 30,
  children,
  spotRef,
  interactive = false,
  sun,
}: {
  className: string;
  /** Lit by the planet's sun, its shadows covering this half-width. Without it: the studio. */
  sun?: number;
  camera?: number;
  fov?: number;
  children: React.ReactNode;
  spotRef?: RefObject<HTMLDivElement | null>;
  /** Only for 3D that takes pointer input: drei's View aims events only when the event
   *  target is its own box, so that box must receive them. */
  interactive?: boolean;
}) {
  return (
    // Decorative boxes are pointer-events-none: they only tell the shared canvas where to
    // draw, and clicks and taps must reach the page beneath (the hero CTA sits under one).
    <div ref={spotRef} className={`${interactive ? "" : "pointer-events-none"} ${className}`} aria-hidden>
      <View className="absolute inset-0">
        <PerspectiveCamera makeDefault position={[0, 0, camera]} fov={fov} />
        {sun ? (
          <>
            <Reflections intensity={0.75} />
            <Sunlight shadows reach={sun} />
          </>
        ) : (
          <Studio />
        )}
        {children}
      </View>
    </div>
  );
}

export function HeroSpot({ className }: { className: string }) {
  return (
    <Spot className={className} camera={9} sun={3.6}>
      <HeroScene />
    </Spot>
  );
}

export function FeaturedSpot({ className, screen }: { className: string; screen: string }) {
  const ref = useRef<HTMLDivElement>(null);
  return (
    <Spot className={className} spotRef={ref} sun={3.4}>
      <FeaturedScene spot={ref} screen={screen} />
    </Spot>
  );
}

export function DeviceSpot({ className, project }: { className: string; project: Project }) {
  const ref = useRef<HTMLDivElement>(null);
  return (
    <Spot className={className} camera={7} spotRef={ref} sun={3}>
      <DeviceScene project={project} spot={ref} />
    </Spot>
  );
}

export function StepSpot({ className, index, at }: { className: string; index: number; at: number }) {
  const ref = useRef<HTMLDivElement>(null);
  return (
    <Spot className={className} camera={5.7} spotRef={ref} sun={2}>
      <StepScene index={index} at={at} spot={ref} />
    </Spot>
  );
}

export function BuilderSpot({
  className,
  command,
  interactive,
  onProgress,
}: {
  className: string;
  command: BuilderCommand;
  interactive: boolean;
  onProgress: (placed: number) => void;
}) {
  return (
    <Spot className={className} camera={5} interactive>
      <BuilderScene command={command} interactive={interactive} onProgress={onProgress} />
    </Spot>
  );
}

const ROBOT_LINES = [
  'Beep boop. Hi!',
  "I'm a robot, not a button.",
  "It's a small planet, but it ships.",
  "Hire Hanna and I'm included.",
  'Psst: try the build-a-bot game up there.',
  'Drag the planet. I can keep up.',
];

/** Name plates for the closing planet. */
const SITES: Record<Site, [string, string]> = {
  robostars: ["RoboStars", "Robotics academy"],
  booker: ["TheBooker", "Booking platform"],
  cleaning: ["SMS Cleaning", "Service company"],
  homeroots: ["HomeRoots", "Interior design"],
  reevu: ["Reevu", "Restaurant reviews"],
  plot: ["Empty plot", "Room for your project"],
};

export function ClosingSpot({ className }: { className: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const bubble = useRef<HTMLDivElement>(null);
  const poke = useRef<Poke>({ n: 0, kind: 'hop' });
  const label = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag>({ turned: 0, held: false });
  const hub = useRef<Hub>({ x: 0, y: 0, r: 1 });
  const grab = useRef<{ id: number; x: number; y: number; live: boolean; rim: boolean } | null>(null);
  const [site, setSite] = useState<Site | null>(null);
  const clicks = useRef(0);
  const hide = useRef<number>(undefined);
  const [line, setLine] = useState<string | null>(null);

  useEffect(() => () => window.clearTimeout(hide.current), []);

  // Drag to spin. Touch only claims sideways swipes (touch-action below), so the page still scrolls.
  const onDown = (e: React.PointerEvent) => {
    const { x, y, r } = hub.current;
    const reach = Math.hypot(e.clientX - x, e.clientY - y);
    if (e.button !== 0 || reach > r * 1.45) return;
    grab.current = { id: e.pointerId, x: e.clientX, y: e.clientY, live: false, rim: reach > r * 0.7 };
  };
  const onMove = (e: React.PointerEvent) => {
    const g = grab.current;
    if (!g || g.id !== e.pointerId) return;
    if (!g.live) {
      // A few pixels of slack, so a click on the robot stays a click.
      if (Math.hypot(e.clientX - g.x, e.clientY - g.y) < 6) return;
      g.live = drag.current.held = true;
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    const { x, y, r } = hub.current;
    // Held by the rim it turns like a wheel, by the angle swept round the hub. Held by the middle
    // there's nothing to sweep, so it rolls along with the hand.
    const ax = g.x - x, ay = g.y - y, bx = e.clientX - x, by = e.clientY - y;
    const reach = Math.max(r * 0.6, Math.hypot(ax, ay));
    drag.current.turned -= g.rim ? (ax * (by - ay) - ay * (bx - ax)) / (reach * reach) : (bx - ax) / r;
    g.x = e.clientX;
    g.y = e.clientY;
  };
  const onUp = (e: React.PointerEvent) => {
    if (grab.current?.id !== e.pointerId) return;
    grab.current = null;
    drag.current.held = false;
  };

  const onPoke = () => {
    const asleep = poke.current.kind === 'sleep';
    clicks.current = asleep ? 0 : clicks.current + 1;
    const n = clicks.current;
    const kind: Poke['kind'] = asleep
      ? 'wake'
      : n === 10
        ? 'sleep'
        : n === 5
          ? 'spin'
          : 'hop';
    poke.current = { n: poke.current.n + 1, kind };
    let text: string;
    if (kind === 'wake') text = "I'm up! I'm up!";
    else if (kind === 'sleep') text = "That's it. Nap time. Zzz…";
    else if (kind === 'spin') text = 'Okay, you found the easter egg 🥚';
    else {
      const options = ROBOT_LINES.filter((l) => l !== line);
      text = options[Math.floor(Math.random() * options.length)];
    }
    setLine(text);
    window.clearTimeout(hide.current);
    // Asleep, the bubble stays up as a snore until the next click.
    hide.current = window.setTimeout(
      () => setLine(kind === 'sleep' ? 'Zzz…' : null),
      2800,
    );
  };

  return (
    // z-[35]: above the shared canvas (z-30) so the bubble isn't hidden behind the planet,
    // below the fixed header (z-40). overflow-x-clip: before the robot walks in, the bubble's
    // anchor sits off-screen right and would otherwise widen the page on phones.
    <div
      className={`${className} planet-stage z-[35] overflow-x-clip`}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}>
      <Spot className='absolute inset-0' camera={9} spotRef={ref} interactive sun={2.6}>
        <ClosingScene
          spot={ref}
          pokeRef={poke}
          onPoke={onPoke}
          bubbleRef={bubble}
          labelRef={label}
          onPass={setSite}
          drag={drag}
          hub={hub}
        />
      </Spot>
      {/* The name of whatever is passing the top. Everything in it is also in Selected works. */}
      <div ref={label} aria-hidden className='pointer-events-none absolute left-0 top-0'>
        {site && !line && (
          <div key={site} className='site-label'>
            <strong>{SITES[site][0]}</strong>
            {SITES[site][1]}
          </div>
        )}
      </div>
      {/* Positioned each frame by the scene; the inner box sits up and to the left of the head. */}
      <div
        ref={bubble}
        aria-hidden
        className='pointer-events-none absolute left-0 top-0'>
        {line && (
          <div key={line} className='robot-bubble'>
            {line}
          </div>
        )}
      </div>
    </div>
  );
}

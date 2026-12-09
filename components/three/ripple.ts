"use client";

import { createContext, useContext, useMemo, useRef, type RefObject } from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";

/**
 * Liquid ripple on the project screens: the capture bends in rings around the cursor, splitting
 * slightly into red, green and blue at the crests like light through water.
 *
 * The 3D spots are pointer-events-none (clicks must reach the page), so three.js never gets
 * pointer events for them. Each scene instead provides its spot's DOM box, and every screen
 * raycasts the mouse through its own view's camera to find where on the capture it is.
 */
export const SpotBox = createContext<RefObject<HTMLElement | null> | null>(null);

// One shared mouse position, in client pixels. Mouse only: touch screens keep a still capture.
const mouse = { x: -1e4, y: -1e4, moved: 0 };
if (typeof window !== "undefined") {
  window.addEventListener(
    "pointermove",
    (e) => {
      if (e.pointerType !== "mouse") return;
      mouse.moved += Math.hypot(e.clientX - mouse.x, e.clientY - mouse.y);
      mouse.x = e.clientX;
      mouse.y = e.clientY;
    },
    { passive: true },
  );
}
const reduced = typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export type RippleUniforms = {
  uRipTime: { value: number };
  uRipMouse: { value: THREE.Vector2 };
  uRipHover: { value: number };
  uRipAspect: { value: number };
  uRipRepeat: { value: THREE.Vector2 };
};

const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();
const hits: THREE.Intersection[] = [];

/** Call in the component that owns the screen mesh; hand `uniforms` to its material. */
export function useScreenRipple(aspect: number) {
  const box = useContext(SpotBox);
  const mesh = useRef<THREE.Mesh>(null);
  const uniforms = useMemo<RippleUniforms>(
    () => ({
      uRipTime: { value: 0 },
      uRipMouse: { value: new THREE.Vector2(0.5, 0.5) },
      uRipHover: { value: 0 },
      uRipAspect: { value: aspect },
      uRipRepeat: { value: new THREE.Vector2(1, 1) },
    }),
    [aspect],
  );
  const state = useRef({ energy: 0, seen: 0 });
  // The View's own camera (useFrame's state can be the root canvas's).
  const camera = useThree((s) => s.camera);
  useFrame((_, delta) => step(uniforms, state.current, box?.current, mesh.current, camera, delta));

  return { mesh, uniforms };
}

/** One frame: find the cursor on the screen, then ease the ripple's strength toward it. */
function step(
  u: RippleUniforms,
  s: { energy: number; seen: number },
  el: HTMLElement | null | undefined,
  m: THREE.Mesh | null,
  camera: THREE.Camera,
  delta: number,
) {
  const dt = Math.min(delta, 0.1);
  let target = 0;
  if (!reduced && el && m) {
    const r = el.getBoundingClientRect();
    if (mouse.x >= r.left && mouse.x <= r.right && mouse.y >= r.top && mouse.y <= r.bottom) {
      ndc.set(((mouse.x - r.left) / r.width) * 2 - 1, -(((mouse.y - r.top) / r.height) * 2 - 1));
      raycaster.setFromCamera(ndc, camera);
      hits.length = 0;
      m.raycast(raycaster, hits);
      const uv = hits[0]?.uv;
      if (uv) {
        // Glide toward the cursor rather than jump, so the rings drag like a wake.
        u.uRipMouse.value.lerp(uv, 1 - Math.exp(-dt * 14));
        // Moving stirs the surface; holding still lets it settle to a calm swell.
        s.energy = Math.min(1, s.energy + (mouse.moved - s.seen) / 400);
        target = 0.3 + 0.7 * s.energy;
      }
    }
  }
  s.seen = mouse.moved;
  s.energy *= Math.exp(-dt * 1.6);
  const h = u.uRipHover;
  h.value += (target - h.value) * (1 - Math.exp(-dt * (target > h.value ? 8 : 3)));
  // Time only runs while there is a ripple to see.
  if (h.value > 0.001) u.uRipTime.value += dt;
}

/** Patches a MeshBasicMaterial's texture lookup. Compose after other onBeforeCompile hooks. */
export function rippleShader(
  shader: { uniforms: Record<string, unknown>; vertexShader: string; fragmentShader: string },
  uniforms: RippleUniforms,
  map: THREE.Texture,
) {
  uniforms.uRipRepeat.value = map.repeat;
  Object.assign(shader.uniforms, uniforms);
  shader.vertexShader = shader.vertexShader
    .replace("#include <common>", "#include <common>\nvarying vec2 vRipUv;")
    .replace("#include <uv_vertex>", "#include <uv_vertex>\nvRipUv = uv;");
  shader.fragmentShader = shader.fragmentShader
    .replace(
      "#include <common>",
      `#include <common>
      varying vec2 vRipUv;
      uniform float uRipTime;
      uniform vec2 uRipMouse;
      uniform float uRipHover;
      uniform float uRipAspect;
      uniform vec2 uRipRepeat;`,
    )
    .replace(
      "#include <map_fragment>",
      `#ifdef USE_MAP
        vec2 rp = vRipUv - uRipMouse;
        rp.x *= uRipAspect;
        float rd = length(rp);
        // Rings travelling outward, fading with distance from the cursor.
        float rw = sin(rd * 44.0 - uRipTime * 7.0) * exp(-rd * 6.0) * uRipHover;
        vec2 rdir = rd > 1e-4 ? rp / rd : vec2(0.0);
        rdir.x /= uRipAspect;
        // Displacement in screen space, scaled into the capture's (scrolled, cropped) UVs.
        vec2 rs = rdir * rw * 0.016 * uRipRepeat;
        vec4 sampledDiffuseColor = vec4(
          texture2D(map, vMapUv + rs * 1.35).r,
          texture2D(map, vMapUv + rs).g,
          texture2D(map, vMapUv + rs * 0.65).b,
          1.0
        );
        // A soft glint along each crest.
        sampledDiffuseColor.rgb += pow(max(rw, 0.0), 2.0) * 0.1;
        diffuseColor *= sampledDiffuseColor;
      #endif`,
    );
}

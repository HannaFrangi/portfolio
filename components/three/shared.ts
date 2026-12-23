"use client";

import { useEffect, useState, type RefObject } from "react";
import * as THREE from "three";

/** What the three looks' scenes have in common, so a framing fix lands in all of them. */

export const PORTRAIT = "/textures/portrait.webp";

/** The ring he stands in: behind his neck, across his chest, never over his face. */
export const PORTRAIT_RING = {
  radius: 1.7,
  position: [0, -1.12, 0] as [number, number, number],
  tilt: [-1.3, -0.16, 0] as [number, number, number],
};

/**
 * The portrait's resting height for a hero scaled by `scale`. The photo has faded out 3.2 units
 * below its origin, and the visible half-height is 2.41: narrow screens shrink the scene, so
 * the portrait has to drop for that faded edge to stay out of sight.
 */
export const portraitRest = (scale: number) => Math.min(0, 3.2 - 2.41 / scale);

/** Half the width the RoboStars arrangement needs, in world units, to stay off the copy. */
const FEATURED_HALF = 2.05;

/**
 * Aims the RoboStars camera. Its 3D box bleeds past the grid column so nothing is sliced
 * mid-page; this keeps the scale and centre the arrangement would have on the column alone.
 * A column too narrow for it moves the scene into the bleed on the right, then zooms out.
 */
export function frameFeatured(cam: THREE.PerspectiveCamera, el: HTMLElement | null) {
  const col = el?.parentElement;
  if (!el || !col || !cam.isPerspectiveCamera) return;
  const a = el.getBoundingClientRect();
  const b = col.getBoundingClientRect();
  const height = Math.max(1, b.height);
  const base = Math.tan(THREE.MathUtils.degToRad(15)); // fov 30 over the column's height, camera at 8
  const unit = (2 * 8 * base) / height;
  const half = (b.width / 2) * unit;
  const shift = Math.min(Math.max(0, FEATURED_HALF - half), Math.max(0, a.right - b.right) * unit * 0.6);
  const zoom = Math.max(1, FEATURED_HALF / (half + shift));
  const fov = THREE.MathUtils.radToDeg(2 * Math.atan((base * zoom * a.height) / height));
  if (Math.abs(cam.fov - fov) > 0.01) {
    cam.fov = fov;
    cam.updateProjectionMatrix();
  }
  cam.position.x = ((a.right - b.right - (b.left - a.left)) / 2) * unit * zoom - shift;
  cam.position.y = -((a.bottom - b.bottom - (b.top - a.top)) / 2) * unit * zoom;
}

/**
 * True from the moment the box's section is within a screen of the viewport. The device screens
 * wait for it, so their site captures aren't downloaded until someone scrolls that way. It
 * watches the section, not the box: cards further along the Works rail are clipped by their
 * frame, which an observer reports as "not visible" however large its margin.
 */
export function useNearby(spot: RefObject<HTMLElement | null>) {
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = spot.current?.closest("[data-section]") ?? spot.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        setNear(true);
        observer.disconnect();
      },
      { rootMargin: "100% 0px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [spot]);
  return near;
}

/**
 * Where the loose logo pieces lie before the game starts: either side of the outline, inside
 * the box, and apart from each other, the progress label and the "Tap to play" button.
 * Each piece takes the roomiest of a few random spots, so every game still starts differently.
 */
export function scatterSpots(radii: number[], halfX: number, halfY: number) {
  // antenna, head, left arm, right arm, star, point: alternate sides, spread top to bottom.
  const rows = [0.12, 0.3, -0.02, 0.05, -0.3, -0.28];
  const taken = [
    { x: -halfX + 0.16, y: halfY - 0.08, r: 0.13 },
    { x: -halfX + 0.42, y: halfY - 0.08, r: 0.13 },
    { x: 0, y: -halfY + 0.12, r: 0.12 },
  ];
  const spots: { x: number; y: number }[] = [];
  // Biggest first: small pieces fit around the head, not the other way round.
  const order = radii.map((_, i) => i).sort((a, b) => radii[b] - radii[a]);
  for (const i of order) {
    const radius = radii[i];
    const side = i % 2 === 0 ? -1 : 1;
    const room = Math.max(0, halfX - radius * 0.95 - 0.45);
    let best = { x: 0, y: 0 };
    let bestScore = -Infinity;
    for (let n = 0; n < 60; n++) {
      // Narrow boxes (phones): stay inside the box even if that means overlapping the outline.
      const x = side * Math.min(0.45 + Math.random() * room, halfX - radius * 1.15);
      const y = THREE.MathUtils.clamp(rows[i] + (Math.random() - 0.5) * 0.7, radius - halfY, halfY - radius);
      const gap = Math.min(...taken.map((t) => Math.hypot(t.x - x, t.y - y) - t.r - radius * 0.8));
      const score = Math.min(gap, 0.03) - Math.abs(y - rows[i]) * 0.05;
      if (score > bestScore) {
        bestScore = score;
        best = { x, y };
      }
    }
    spots[i] = best;
    taken.push({ ...best, r: radius * 0.8 });
  }
  return spots;
}

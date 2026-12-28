"use client";

import { useEffect, useRef } from "react";
import type { Running } from "./PlanetWalk";

const STICK = 58; // pixels from the middle to full speed

/**
 * Walking by keyboard, mouse and finger. A mouse drag looks round; a finger drag is a joystick that
 * appears wherever it lands. A tap or click with no drag walks to that spot.
 */
export default function Touch({ visit, stage }: Pick<Running, "visit" | "stage">) {
  const pad = useRef<HTMLDivElement>(null);
  const stick = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = pad.current!, knob = stick.current!;
    const held = new Set<string>();
    let finger: { x: number; y: number } = { x: 0, y: 0 };
    const KEYS: Record<string, [number, number]> = {
      ArrowUp: [0, 1], KeyW: [0, 1], ArrowDown: [0, -1], KeyS: [0, -1], ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0],
    };
    const steer = (run = false) => {
      let x = finger.x, y = finger.y;
      for (const k of held) {
        x += KEYS[k][0];
        y += KEYS[k][1];
      }
      visit.push({ x, y, run: run || Math.hypot(finger.x, finger.y) > 1.5 });
    };
    const down = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "Escape") return visit.leave();
      if (KEYS[e.code]) {
        e.preventDefault();
        held.add(e.code);
      } else if (e.key !== "Shift") return;
      steer(e.shiftKey);
    };
    const up = (e: KeyboardEvent) => {
      held.delete(e.code);
      steer(e.shiftKey);
    };
    const drop = () => {
      held.clear();
      finger = { x: 0, y: 0 };
      knob.hidden = true;
      steer();
    };

    let from: { id: number; x: number; y: number; lastX: number; moved: boolean; mouse: boolean } | null = null;
    const press = (e: PointerEvent) => {
      if (from || e.button) return;
      el.setPointerCapture(e.pointerId);
      from = { id: e.pointerId, x: e.clientX, y: e.clientY, lastX: e.clientX, moved: false, mouse: e.pointerType === "mouse" };
    };
    const move = (e: PointerEvent) => {
      if (!from) {
        if (e.pointerType === "mouse") el.dataset.over = stage.hot(e.clientX, e.clientY) ? "thing" : "";
        return;
      }
      if (e.pointerId !== from.id) return;
      const dx = e.clientX - from.x, dy = e.clientY - from.y;
      if (!from.moved && Math.hypot(dx, dy) < (from.mouse ? 5 : 10)) return;
      from.moved = true;
      if (from.mouse) {
        el.dataset.over = "drag";
        stage.look((e.clientX - from.lastX) * -0.0045);
        from.lastX = e.clientX;
        return;
      }
      finger = { x: dx / STICK, y: -dy / STICK };
      const far = Math.max(1, Math.hypot(finger.x, finger.y));
      knob.hidden = false;
      knob.style.transform = `translate(${from.x}px, ${from.y}px)`;
      (knob.firstElementChild as HTMLElement).style.transform = `translate(${dx / far}px, ${dy / far}px)`;
      steer();
    };
    const lift = (e: PointerEvent) => {
      if (!from || e.pointerId !== from.id) return;
      if (!from.moved && e.type === "pointerup") stage.tap(e.clientX, e.clientY);
      from = null;
      el.dataset.over = "";
      drop();
    };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      stage.zoom(Math.exp(Math.max(-60, Math.min(60, e.deltaY)) * 0.002));
    };

    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", drop);
    el.addEventListener("pointerdown", press);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", lift);
    el.addEventListener("pointercancel", lift);
    el.addEventListener("wheel", wheel, { passive: false });
    el.focus({ preventScroll: true });
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", drop);
      el.removeEventListener("pointerdown", press);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", lift);
      el.removeEventListener("pointercancel", lift);
      el.removeEventListener("wheel", wheel);
    };
  }, [visit, stage]);

  return (
    <>
      <div ref={pad} className="planet-touch" tabIndex={0} role="application" aria-label="The planet. Walk with the arrow keys, or pick a place from the list." />
      <div ref={stick} className="planet-stick" hidden>
        <i />
      </div>
    </>
  );
}

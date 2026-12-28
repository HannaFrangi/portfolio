"use client";

import { useEffect, useRef } from "react";
import { PLACES } from "@/lib/planet/places";
import { canHold, held, hold, justFreed, onHold } from "./mouse";
import type { Running } from "./PlanetWalk";

const STICK = 58; // pixels from the middle to full speed
const TURN = 0.0024; // radians for each pixel the mouse moves

/**
 * Walking by keyboard, mouse and finger. On a computer the mouse is the camera and a click goes to
 * whatever the dot is on; while it's free (Esc), dragging looks round and a click takes it again. A finger
 * drag is a joystick that appears wherever it lands, and a tap walks to that spot.
 */
export default function Touch({ visit, stage }: Pick<Running, "visit" | "stage">) {
  const pad = useRef<HTMLDivElement>(null);
  const stick = useRef<HTMLDivElement>(null);
  const aim = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = pad.current!, knob = stick.current!, dot = aim.current!, { canvas } = stage;
    const keys = new Set<string>();
    let finger: { x: number; y: number } = { x: 0, y: 0 };
    const KEYS: Record<string, [number, number]> = {
      ArrowUp: [0, 1], KeyW: [0, 1], ArrowDown: [0, -1], KeyS: [0, -1], ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0],
    };
    const steer = (run = false) => {
      let x = finger.x, y = finger.y;
      for (const k of keys) {
        x += KEYS[k][0];
        y += KEYS[k][1];
      }
      visit.push({ x, y, run: run || Math.hypot(finger.x, finger.y) > 1.5 });
    };
    const down = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "Escape") return held() || justFreed(e.timeStamp) ? undefined : visit.leave();
      if (e.repeat && !KEYS[e.code]) return;
      if (e.code === "KeyE") return visit.onward();
      // On a button, the space bar presses it.
      if (e.code === "Space" && !(e.target as Element).closest?.("a, button")) {
        e.preventDefault();
        return visit.jump();
      }
      const place = /^Digit\d$/.test(e.code) && PLACES[Number(e.code[5]) - 1];
      if (place) return visit.goTo(place.id);
      if (KEYS[e.code]) {
        e.preventDefault();
        keys.add(e.code);
      } else if (e.key !== "Shift") return;
      steer(e.shiftKey);
    };
    const up = (e: KeyboardEvent) => {
      keys.delete(e.code);
      steer(e.shiftKey);
    };
    const drop = () => {
      keys.clear();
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
      if (!from.moved && e.type === "pointerup") {
        const { clientX: x, clientY: y } = e, take = from.mouse && canHold();
        // Taking the mouse back shouldn't send anyone walking, unless the click was on something.
        if (!take || stage.hot(x, y)) stage.tap(x, y);
        if (take) hold(canvas);
      }
      from = null;
      el.dataset.over = "";
      drop();
    };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      stage.zoom(Math.exp(Math.max(-60, Math.min(60, e.deltaY)) * 0.002));
    };

    // -- while the mouse is the camera, everything it does goes to the canvas
    let look = 0;
    const turn = (e: MouseEvent) => {
      if (!held()) return;
      // Some browsers throw in a wild jump now and then.
      const far = (n: number) => Math.max(-240, Math.min(240, n)) * TURN;
      stage.turn(far(e.movementX), -far(e.movementY));
    };
    const click = (e: MouseEvent) => held() && !e.button && stage.tap(...stage.aim());
    const change = () => {
      stage.steerByMouse(held());
      dot.hidden = !held();
      window.clearInterval(look);
      if (held()) look = window.setInterval(() => (dot.dataset.over = stage.hot(...stage.aim()) ? "thing" : ""), 120);
    };
    const letGo = onHold(change);
    change();
    canvas.addEventListener("mousemove", turn);
    canvas.addEventListener("mousedown", click);
    canvas.addEventListener("wheel", wheel, { passive: false });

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
      letGo();
      window.clearInterval(look);
      canvas.removeEventListener("mousemove", turn);
      canvas.removeEventListener("mousedown", click);
      canvas.removeEventListener("wheel", wheel);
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
      <div ref={aim} className="planet-aim" hidden />
    </>
  );
}

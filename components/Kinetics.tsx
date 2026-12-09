"use client";

import { useEffect } from "react";
import { Spring, onTick, springs } from "@/lib/spring";

const MAGNETIC = ".pill, [data-magnetic]";
const CARD = ".clay";
type Magnet = { x: Spring; y: Spring; s: Spring };

/**
 * Spring physics for a mouse. Buttons lean toward the cursor and squash when pressed, and glass
 * cards catch a light where the cursor is. It moves only `translate` / `scale` and CSS
 * variables, never layout. Touch screens and reduced motion get the plain page.
 */
export default function Kinetics() {
  useEffect(() => {
    const fine = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!fine || reduced) return;

    const root = document.documentElement;
    root.classList.add("kinetic");

    // ---- buttons: magnetic lean + press squash -------------------------------------------
    const magnets = new Map<HTMLElement, Magnet>();
    const magnet = (el: HTMLElement) => {
      let m = magnets.get(el);
      if (!m) {
        m = { x: new Spring(0, springs.fluid), y: new Spring(0, springs.fluid), s: new Spring(1, springs.snappy) };
        magnets.set(el, m);
      }
      return m;
    };
    let hovered: HTMLElement | null = null;

    // ---- glass cards: light follows the cursor -------------------------------------------
    let lit: HTMLElement | null = null;

    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      const target = e.target instanceof Element ? e.target : null;

      const m = target?.closest<HTMLElement>(MAGNETIC) ?? null;
      if (m !== hovered) {
        if (hovered) {
          const old = magnet(hovered);
          old.x.set(0, springs.bouncy);
          old.y.set(0, springs.bouncy);
        }
        hovered = m;
      }
      if (m) {
        const r = m.getBoundingClientRect();
        const mg = magnet(m);
        mg.x.set(Math.max(-10, Math.min(10, (e.clientX - (r.left + r.width / 2)) * 0.3)), springs.fluid);
        mg.y.set(Math.max(-7, Math.min(7, (e.clientY - (r.top + r.height / 2)) * 0.4)), springs.fluid);
      }

      const card = target?.closest<HTMLElement>(CARD) ?? null;
      if (card !== lit) {
        lit?.removeAttribute("data-lit");
        lit = card;
        card?.setAttribute("data-lit", "");
      }
      if (card) {
        const r = card.getBoundingClientRect();
        card.style.setProperty("--lx", `${(e.clientX - r.left).toFixed(0)}px`);
        card.style.setProperty("--ly", `${(e.clientY - r.top).toFixed(0)}px`);
      }
    };

    const onDown = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || e.button !== 0) return;
      if (hovered) magnet(hovered).s.set(0.94, springs.snappy);
    };
    const onUp = () => magnets.forEach((m) => m.s.set(1, springs.bouncy));
    const onLeave = () => {
      lit?.removeAttribute("data-lit");
      lit = null;
      if (hovered) {
        const m = magnet(hovered);
        m.x.set(0, springs.bouncy);
        m.y.set(0, springs.bouncy);
        hovered = null;
      }
    };

    const stop = onTick((dt) => {
      let busy = false;
      magnets.forEach((m, el) => {
        m.x.step(dt);
        m.y.step(dt);
        m.s.step(dt);
        const home = m.x.value === 0 && m.y.value === 0 && m.s.value === 1;
        el.style.translate = home ? "" : `${m.x.value.toFixed(2)}px ${m.y.value.toFixed(2)}px`;
        el.style.scale = m.s.value === 1 ? "" : m.s.value.toFixed(4);
        if (home && m.x.resting && m.y.resting && m.s.resting) magnets.delete(el);
        else busy = true;
      });
      return busy;
    });

    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerdown", onDown, { passive: true });
    window.addEventListener("pointerup", onUp, { passive: true });
    document.documentElement.addEventListener("pointerleave", onLeave);
    return () => {
      stop();
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointerup", onUp);
      document.documentElement.removeEventListener("pointerleave", onLeave);
      magnets.forEach((_, el) => {
        el.style.translate = "";
        el.style.scale = "";
      });
      lit?.removeAttribute("data-lit");
      root.classList.remove("kinetic");
    };
  }, []);
  return null;
}

"use client";

import { useEffect } from "react";
import { Spring, onTick, springs, wake, type SpringConfig } from "@/lib/spring";

const MAGNETIC = ".pill, [data-magnetic]";
const CARD = ".clay";
/** Where the ghost likes to go: things it can press, and headings it can select. */
const PRESSABLE = "main .pill, main .link, main .chip";
const SELECTABLE = "main h1, main h2";

/** A slow, human glide (ζ≈0.9): the ghost drifts, it doesn't snap. */
const drift: SpringConfig = { stiffness: 46, damping: 12, mass: 0.75 };

type Magnet = { x: Spring; y: Spring; s: Spring };

/**
 * Spring physics for a mouse. Buttons lean toward the cursor and squash when pressed, glass
 * cards catch a light where the cursor is, and a ghost cursor, like a collaborator in a shared
 * file, wanders the page on its own: it presses buttons and selects headings. It moves only
 * `translate` / `scale` / `transform` and CSS variables, never layout. Touch screens and
 * reduced motion get the plain page.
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
    const press = (el: HTMLElement) => {
      magnet(el).s.set(0.93, springs.snappy);
      window.setTimeout(() => magnet(el).s.set(1, springs.bouncy), 130);
    };
    let hovered: HTMLElement | null = null;
    const mouse = { x: -1e4, y: -1e4 };

    // ---- glass cards: light follows the cursor -------------------------------------------
    let lit: HTMLElement | null = null;

    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      mouse.x = e.clientX;
      mouse.y = e.clientY;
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
      mouse.x = mouse.y = -1e4;
      lit?.removeAttribute("data-lit");
      lit = null;
      if (hovered) {
        const m = magnet(hovered);
        m.x.set(0, springs.bouncy);
        m.y.set(0, springs.bouncy);
        hovered = null;
      }
    };

    // ---- the ghost collaborator ------------------------------------------------------------
    const ghost = document.createElement("div");
    ghost.className = "ghost-cursor";
    ghost.setAttribute("aria-hidden", "true");
    ghost.innerHTML =
      '<svg width="18" height="24" viewBox="0 0 18 24"><path d="M1.5 1.5v18.2l4.9-4.7 3.9 7.8 3.1-1.5-3.9-7.7h6.9z"/></svg>';
    const frame = document.createElement("div");
    frame.className = "ghost-select";
    frame.setAttribute("aria-hidden", "true");
    frame.innerHTML = "<i></i><i></i><i></i><i></i>";
    document.body.append(frame, ghost);

    const gx = new Spring(window.innerWidth + 40, drift);
    const gy = new Spring(window.innerHeight * 0.6, drift);
    const gs = new Spring(1, springs.snappy);
    // The ghost aims at a point inside an element (as fractions of its box), so it rides along
    // when the page scrolls. On the way it passes a waypoint off to one side: a curve, not a ruler line.
    type Aim = { el: HTMLElement; fx: number; fy: number; kind: "press" | "select" };
    let aim: Aim | null = null;
    let via: { x: number; y: number } | null = null;
    let arrived = false;
    let selected: HTMLElement | null = null;
    let timer = 0;

    const inView = (r: DOMRect) => r.width > 0 && r.top > 70 && r.bottom < window.innerHeight - 20 && r.left > 10 && r.right < window.innerWidth - 10;
    // Headings are full-width blocks (and their lines can be too): measure the visible words
    // themselves, so a selection hugs the text. The screen-reader copy is skipped.
    const range = document.createRange();
    const box = (el: HTMLElement, text: boolean) => {
      if (!text) return el.getBoundingClientRect();
      let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
      const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let n = walk.nextNode(); n; n = walk.nextNode()) {
        if (!n.textContent?.trim() || n.parentElement?.closest(".sr-only")) continue;
        range.selectNodeContents(n);
        const q = range.getBoundingClientRect();
        if (!q.width) continue;
        l = Math.min(l, q.left);
        t = Math.min(t, q.top);
        r = Math.max(r, q.right);
        b = Math.max(b, q.bottom);
      }
      return l === Infinity ? el.getBoundingClientRect() : new DOMRect(l, t, r - l, b - t);
    };
    const point = (a: Aim) => {
      const r = box(a.el, a.kind === "select");
      return { x: r.left + r.width * a.fx, y: r.top + r.height * a.fy, r };
    };

    const choose = () => {
      timer = 0;
      if (document.hidden) return schedule(3000);
      const pick = (sel: string, kind: Aim["kind"]) =>
        [...document.querySelectorAll<HTMLElement>(sel)]
          .filter((el) => {
            const r = box(el, kind === "select");
            // Stay out of the visitor's way: never go where their own cursor is.
            return inView(r) && Math.hypot(r.left + r.width / 2 - mouse.x, r.top + r.height / 2 - mouse.y) > 180;
          })
          .map((el) => ({ el, kind }));
      const options = [...pick(PRESSABLE, "press"), ...pick(SELECTABLE, "select")].filter((o) => o.el !== aim?.el);
      if (!options.length) {
        // Nothing to do here: slip off the side of the screen until there is.
        aim = null;
        selected = null;
        gx.set(window.innerWidth + 40);
        return schedule(2500);
      }
      const o = options[Math.floor(Math.random() * options.length)];
      aim =
        o.kind === "press"
          ? { el: o.el, kind: o.kind, fx: 0.35 + Math.random() * 0.4, fy: 0.45 + Math.random() * 0.25 }
          : { el: o.el, kind: o.kind, fx: 0.15 + Math.random() * 0.7, fy: 0.85 };
      arrived = false;
      selected = null;
      const to = point(aim);
      const dx = to.x - gx.value;
      const dy = to.y - gy.value;
      const bend = (Math.random() < 0.5 ? -1 : 1) * (0.12 + Math.random() * 0.12);
      via = { x: gx.value + dx * 0.5 - dy * bend, y: gy.value + dy * 0.5 + dx * bend };
      // The loop may be asleep; the springs only wake it once it is running.
      wake();
    };
    const schedule = (ms: number) => {
      window.clearTimeout(timer);
      timer = window.setTimeout(choose, ms);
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

      if (aim) {
        const p = point(aim);
        // Its target scrolled away: give up and pick something else.
        if (!inView(p.r) && !timer) {
          aim = null;
          selected = null;
          schedule(400);
        } else if (via) {
          gx.set(via.x);
          gy.set(via.y);
          if (Math.hypot(gx.value - via.x, gy.value - via.y) < 60) via = null;
        } else {
          gx.set(p.x);
          gy.set(p.y);
          if (!arrived && Math.hypot(gx.value - p.x, gy.value - p.y) < 3) {
            arrived = true;
            if (aim.kind === "press") {
              gs.set(0.8, springs.snappy);
              window.setTimeout(() => gs.set(1, springs.bouncy), 130);
              press(aim.el);
            } else selected = aim.el;
            schedule(aim.kind === "select" ? 2600 + Math.random() * 1400 : 1400 + Math.random() * 1600);
          }
        }
      }
      gx.step(dt);
      gy.step(dt);
      gs.step(dt);
      ghost.style.transform = `translate3d(${gx.value.toFixed(1)}px, ${gy.value.toFixed(1)}px, 0) scale(${gs.value.toFixed(3)})`;

      if (selected) {
        const r = box(selected, true);
        frame.style.width = `${r.width + 16}px`;
        frame.style.height = `${r.height + 12}px`;
        frame.style.transform = `translate3d(${r.left - 8}px, ${r.top - 6}px, 0)`;
        frame.dataset.on = "";
      } else delete frame.dataset.on;

      return busy || !gx.resting || !gy.resting || !gs.resting || !!selected;
    });

    // Let the intro play first, then the ghost drifts in from the right.
    schedule(2600);
    const onScroll = () => wake();

    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerdown", onDown, { passive: true });
    window.addEventListener("pointerup", onUp, { passive: true });
    window.addEventListener("scroll", onScroll, { passive: true });
    document.documentElement.addEventListener("pointerleave", onLeave);
    return () => {
      stop();
      window.clearTimeout(timer);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("scroll", onScroll);
      document.documentElement.removeEventListener("pointerleave", onLeave);
      magnets.forEach((_, el) => {
        el.style.translate = "";
        el.style.scale = "";
      });
      lit?.removeAttribute("data-lit");
      ghost.remove();
      frame.remove();
      root.classList.remove("kinetic");
    };
  }, []);
  return null;
}

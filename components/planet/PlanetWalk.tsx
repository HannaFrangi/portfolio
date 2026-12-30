"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type MouseEvent } from "react";
import { getQuality } from "@/lib/quality";
import { Stroll } from "@/lib/planet/stroll";
import type { Stage } from "./engine/stage";
import Hud from "./Hud";
import { canHold, hold } from "./mouse";
import { Sound } from "./sound";
import "./planet.css";

export type Running = { visit: Stroll; stage: Stage; sound: Sound };

/** The classic page's sections. Old links to them (/#work and friends) still have to work. */
const CLASSIC = /^#(work|works|process|about|toolkit|contact|build|closing|main)$/;

export default function PlanetWalk() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [running, setRunning] = useState<Running | null>(null);
  const [share, setShare] = useState(0);
  const [started, setStarted] = useState(false);

  useEffect(() => {
    if (CLASSIC.test(window.location.hash)) return window.location.replace(`/site${window.location.hash}`);
    let gone = false, raf = 0, stage: Stage | null = null, sound: Sound | null = null;
    const observer = new ResizeObserver(() => stage?.resize());
    // No WebGL, or it failed halfway: everything is on the regular page too.
    const failed = (e: unknown) => {
      console.warn("The planet couldn't start, showing the regular site instead.", e);
      if (!gone) window.location.replace("/site");
    };

    (async () => {
      const low = getQuality() === "low";
      const [{ Stage }, { loadAssets }] = await Promise.all([import("./engine/stage"), import("./engine/parts")]);
      const assets = await loadAssets(low, (s) => !gone && setShare(s));
      // Signs inside the buildings are drawn in the site's own display face.
      const font = getComputedStyle(document.documentElement).getPropertyValue("--font-syne").trim() || "system-ui";
      await document.fonts.load(`800 40px ${font}`).catch(() => {});
      if (gone || !canvas.current) return;
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const visit = new Stroll();
      visit.calm = reduced;
      sound = new Sound();
      stage = new Stage(canvas.current, visit, assets, { low, reduced, font, failed });
      visit.on(sound.hear);
      visit.on((m) => m === "launch" && stage?.outdoors.launch());
      observer.observe(canvas.current);
      let last = performance.now();
      const loop = (now: number) => {
        raf = requestAnimationFrame(loop);
        const dt = Math.min(0.1, (now - last) / 1000);
        last = now;
        visit.tick(dt);
        sound!.update(dt, visit.view.room !== null);
        stage!.frame(dt);
      };
      raf = requestAnimationFrame(loop);
      setRunning({ visit, stage, sound });
    })().catch(failed);

    return () => {
      gone = true;
      cancelAnimationFrame(raf);
      observer.disconnect();
      stage?.dispose();
      sound?.close();
    };
  }, []);

  // The title sits beside the planet, or above it on a phone.
  useEffect(() => {
    if (!running) return;
    const place = () => {
      const w = window.innerWidth, h = window.innerHeight;
      running.stage.outdoors.follow.setInset(w >= 900 ? -w * 0.38 : 0, w >= 900 ? 0 : -h * 0.42);
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [running]);

  const start = (e: MouseEvent) => {
    if (!running) return;
    // Pressed with a mouse, not from the keyboard.
    if (e.detail > 0 && canHold()) hold(running.stage.canvas);
    running.sound.wake();
    running.stage.outdoors.follow.land();
    running.visit.start();
    setStarted(true);
  };

  return (
    <div className="planet-walk" data-state={started ? "walking" : running ? "ready" : "loading"}>
      <canvas ref={canvas} className="planet-canvas" />
      {started && running ? (
        <Hud {...running} />
      ) : (
        <div className="planet-title">
          <h1 className="font-display">Hi, I&apos;m Hanna</h1>
          <p>
            I build web and mobile apps, and the admin dashboards behind them. This is my portfolio. It&apos;s a small planet: every
            building is a project, and you can walk right in.
          </p>
          <div className="planet-actions">
            <button type="button" className="planet-go" onClick={start} disabled={!running}>
              {running ? "Start walking" : `Loading ${Math.round(share * 100)}%`}
            </button>
            <Link href="/site" className="planet-quiet">
              Just show me the site
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}

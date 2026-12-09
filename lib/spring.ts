/**
 * A tiny Hooke's-law spring (F = -k·x - c·v), stepped on one shared animation frame.
 * Unlike a duration-based ease, a spring keeps its velocity when its target moves mid-flight,
 * so interrupted motion never snaps. Presets follow the damping ratio ζ = c / (2·√(k·m)):
 * ζ ≥ 0.65 for anything you interact with, lower only for one-off playful pops.
 */
export type SpringConfig = { stiffness: number; damping: number; mass: number };

export const springs = {
  /** ζ≈0.83: presses, toggles, icons. ~220ms, barely any overshoot. */
  snappy: { stiffness: 520, damping: 34, mass: 0.8 },
  /** ζ≈0.87: cursor followers and magnetic pulls. Quick, with a soft settle. */
  fluid: { stiffness: 320, damping: 24, mass: 0.6 },
  /** ζ≈0.45: releases and rewards. A lively overshoot, once. */
  bouncy: { stiffness: 400, damping: 18, mass: 1 },
} satisfies Record<string, SpringConfig>;

export class Spring {
  value: number;
  velocity = 0;
  target: number;
  config: SpringConfig;

  constructor(value: number, config: SpringConfig) {
    this.value = value;
    this.target = value;
    this.config = config;
  }

  set(target: number, config?: SpringConfig) {
    this.target = target;
    if (config) this.config = config;
    wake();
  }

  /** Jump straight to a value with no motion (first placement, reduced motion). */
  snap(value: number) {
    this.value = this.target = value;
    this.velocity = 0;
  }

  get resting() {
    return Math.abs(this.velocity) < 0.01 && Math.abs(this.target - this.value) < 0.001;
  }

  step(dt: number) {
    const { stiffness: k, damping: c, mass: m } = this.config;
    // Sub-stepped semi-implicit Euler: stable even at high stiffness on a 30fps frame.
    const h = dt / 4;
    for (let i = 0; i < 4; i++) {
      this.velocity += ((-k * (this.value - this.target) - c * this.velocity) / m) * h;
      this.value += this.velocity * h;
    }
    if (this.resting) this.snap(this.target);
  }
}

/** Everything that animates registers a tick; the loop sleeps once every tick says it's done. */
type Tick = (dt: number) => boolean;
const ticks = new Set<Tick>();
let raf = 0;
let last = 0;

function frame(now: number) {
  // Clamp the step so a backgrounded tab doesn't come back with one giant jump.
  const dt = Math.min((now - last) / 1000, 1 / 30);
  last = now;
  let busy = false;
  ticks.forEach((t) => {
    if (t(dt)) busy = true;
  });
  raf = busy ? requestAnimationFrame(frame) : 0;
}

export function wake() {
  if (raf || typeof window === "undefined") return;
  last = performance.now();
  raf = requestAnimationFrame(frame);
}

export function onTick(tick: Tick) {
  ticks.add(tick);
  wake();
  return () => {
    ticks.delete(tick);
    if (!ticks.size && raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
  };
}

import type { Moment, Where } from "@/lib/planet/stroll";

const KEY = "planet-sound";
const SCALE = [0, 2, 4, 7, 9]; // major pentatonic: any two notes sound fine together
const note = (i: number, base = 261.63) => base * 2 ** ((SCALE[((i % 5) + 5) % 5] + 12 * Math.floor(i / 5)) / 12);

/** Every sound is made on the spot, so there is nothing to download. Quiet on purpose. */
export class Sound {
  on: boolean;
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private hiss!: AudioBuffer;
  private pad: { gain: GainNode; filter: BiquadFilterNode } | null = null;
  private indoors = false;
  private nextNote = 0;
  private step = 0;

  constructor() {
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(KEY);
    } catch {}
    this.on = saved !== "off";
  }

  /** Browsers only allow sound after a click, so this runs from one. */
  wake() {
    if (!this.on || this.ctx) return void this.ctx?.resume();
    const ctx = (this.ctx = new AudioContext());
    this.master = ctx.createGain();
    this.master.gain.value = 0.32;
    const limit = ctx.createDynamicsCompressor();
    this.master.connect(limit).connect(ctx.destination);
    this.hiss = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = this.hiss.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

    // A low chord underneath, muffled indoors.
    const gain = ctx.createGain(), filter = ctx.createBiquadFilter();
    gain.gain.value = 0;
    filter.type = "lowpass";
    filter.frequency.value = 900;
    filter.connect(gain).connect(this.master);
    for (const [f, detune] of [[65.41, -4], [98, 5], [130.81, 3], [164.81, -6]]) {
      const o = ctx.createOscillator();
      o.type = "triangle";
      o.frequency.value = f;
      o.detune.value = detune;
      o.connect(filter);
      o.start();
    }
    gain.gain.linearRampToValueAtTime(0.09, ctx.currentTime + 4);
    this.pad = { gain, filter };
  }

  toggle() {
    this.on = !this.on;
    try {
      localStorage.setItem(KEY, this.on ? "on" : "off");
    } catch {}
    if (this.on) this.wake();
    else void this.ctx?.suspend();
  }

  private ping(f: number, o: { type?: OscillatorType; at?: number; long?: number; loud?: number; to?: number } = {}) {
    const { ctx } = this;
    if (!ctx || !this.on) return;
    const t = ctx.currentTime + (o.at ?? 0), long = o.long ?? 0.35;
    const osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = o.type ?? "sine";
    osc.frequency.setValueAtTime(f, t);
    if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t + long);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(o.loud ?? 0.25, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + long);
    osc.connect(g).connect(this.master);
    osc.start(t);
    osc.stop(t + long + 0.05);
  }

  /** Something round and full of air. */
  private thump(f: number, loud: number) {
    this.ping(f, { long: 0.16, loud, to: f * 0.42 });
  }

  private noise(o: { from: number; to: number; long: number; loud: number; type?: BiquadFilterType; at?: number }) {
    const { ctx } = this;
    if (!ctx || !this.on) return;
    const t = ctx.currentTime + (o.at ?? 0);
    const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = this.hiss;
    src.loop = true;
    f.type = o.type ?? "lowpass";
    f.frequency.setValueAtTime(o.from, t);
    f.frequency.exponentialRampToValueAtTime(o.to, t + o.long);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(o.loud, t + Math.min(0.15, o.long * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0001, t + o.long);
    src.connect(f).connect(g).connect(this.master);
    src.start(t);
    src.stop(t + o.long + 0.05);
  }

  hear = (m: Moment, where?: Where) => {
    const hard = where?.hard ?? 1;
    if (m === "step") this.noise({ from: this.indoors ? 1500 : 700, to: 260, long: 0.07, loud: 0.05 + Math.random() * 0.03 });
    else if (m === "door") {
      this.noise({ from: 300, to: 1500, long: 0.7, loud: 0.12, type: "bandpass" });
      [3, 5, 8].forEach((n, i) => this.ping(note(n), { at: 0.12 + i * 0.1, long: 0.9, loud: 0.13, type: "triangle" }));
    } else if (m === "meet") {
      const f = 520 + Math.random() * 260;
      this.ping(f, { type: "square", long: 0.09, loud: 0.05 });
      this.ping(f * 1.5, { type: "square", long: 0.12, loud: 0.05, at: 0.11 });
    } else if (m === "stop") this.ping(note(5 + (this.step++ % 5)), { long: 0.7, loud: 0.12, type: "triangle" });
    else if (m === "launch") {
      this.noise({ from: 120, to: 900, long: 6, loud: 0.8 });
      [0, 3, 5, 7, 8, 10].forEach((n, i) => this.ping(note(n), { at: 1.6 + i * 0.22, long: 1.6, loud: 0.18, type: "triangle" }));
    } else if (m === "jump") this.ping(300, { type: "triangle", long: 0.22, loud: 0.1, to: 640 });
    else if (m === "land") this.noise({ from: 420, to: 140, long: 0.14, loud: 0.16 });
    else if (m === "kick") this.thump(150 + hard * 60, 0.1 + hard * 0.12);
    else if (m === "boot") {
      this.thump(260, 0.34);
      this.noise({ from: 500, to: 3200, long: 0.7, loud: 0.09, type: "bandpass" });
    } else if (m === "bounce") this.thump(190 + hard * 90, 0.05 + hard * 0.12);
    else if (m === "splash") this.noise({ from: 2600, to: 500, long: 0.5, loud: 0.06 + hard * 0.12 });
    else if (m === "incoming") this.ping(1900, { long: 1, loud: 0.07, to: 420 });
    else if (m === "whack") {
      this.thump(230, 0.42);
      this.ping(740, { type: "square", long: 0.12, loud: 0.05, to: 300, at: 0.05 });
      [9, 11, 10, 12].forEach((n, i) => this.ping(note(n), { at: 0.35 + i * 0.13, long: 0.25, loud: 0.05 }));
    } else if (m === "shove") this.ping(430, { type: "square", long: 0.1, loud: 0.04, to: 620 });
    else if (m === "bowl") {
      this.thump(210, 0.32);
      this.ping(900, { type: "square", long: 0.5, loud: 0.045, to: 260, at: 0.04 });
    } else if (m === "thud") {
      this.thump(110, 0.26);
      [0, 0.07, 0.13].forEach((at) => this.ping(1300 + Math.random() * 900, { type: "triangle", long: 0.09, loud: 0.05, at }));
    } else if (m === "tree") {
      this.thump(125, 0.1 + hard * 0.2);
      this.noise({ from: 3600, to: 1500, long: 0.5 + hard * 0.6, loud: 0.03 + hard * 0.07, type: "bandpass", at: 0.04 });
    } else if (m === "rustle") this.noise({ from: 4200, to: 1900, long: 0.32, loud: 0.03 + hard * 0.05, type: "bandpass" });
    else if (m === "rattle") [0, 0.06, 0.13, 0.22].forEach((at, i) => this.ping(420 + (i % 2) * 130 + Math.random() * 40, { type: "triangle", long: 0.07, loud: (0.05 + hard * 0.11) * (1 - i * 0.2), to: 240, at }));
    else if (m === "clang") {
      // A hollow post: notes that don't belong together, dying away slowly.
      [1, 2.76, 5.4].forEach((k, i) => this.ping(392 * k, { long: 1.3 - i * 0.35, loud: (0.05 + hard * 0.1) / (i + 1) }));
      if (hard > 0.5) this.noise({ from: 5200, to: 3800, long: 0.3, loud: 0.035, type: "bandpass", at: 0.42 });
    } else if (m === "knock") this.thump(170, 0.06 + hard * 0.16);
    else if (m === "bonk") {
      this.ping(330, { type: "triangle", long: 0.24, loud: 0.3, to: 150 });
      [12, 11, 9].forEach((n, i) => this.ping(note(n), { at: 0.3 + i * 0.13, long: 0.22, loud: 0.045 }));
    } else if (m === "boing") {
      // Up, and a wobble on the way: the higher the jump, the higher the note.
      const f = 120 + hard * 130;
      this.ping(f, { type: "triangle", long: 0.3, loud: 0.2, to: f * 2.6 });
      [0.1, 0.19, 0.27].forEach((at, i) => this.ping(f * (2 + i * 0.35), { long: 0.12, loud: 0.09 - i * 0.02, to: f * (1.5 + i * 0.35), at }));
    } else if (m === "up") [0, 1].forEach((i) => this.ping(560 * 1.4 ** i, { type: "square", long: 0.1, loud: 0.04, at: i * 0.12 }));
    else if (m === "moo") {
      this.ping(138, { type: "sawtooth", long: 0.5, loud: 0.05, to: 172 });
      this.ping(170, { type: "sawtooth", long: 1.1, loud: 0.055, to: 112, at: 0.3 });
    } else if (m === "beam" || m === "drop") {
      // A wobbly slide, up on the way in and down on the way out.
      const n = m === "beam" ? 13 : 9;
      for (let i = 0; i < n; i++) {
        const k = m === "beam" ? i : n - i, f = 210 * 1.13 ** k;
        this.ping(f, { at: i * 0.18, long: 0.3, loud: 0.07, to: f * (i % 2 ? 1.16 : 0.92) });
      }
    }
  };

  /** Now and then a note over the chord, softer and slower indoors. */
  update(dt: number, indoors: boolean) {
    const { ctx, pad } = this;
    if (!ctx || !pad || !this.on) return;
    if (indoors !== this.indoors) {
      this.indoors = indoors;
      pad.filter.frequency.linearRampToValueAtTime(indoors ? 320 : 900, ctx.currentTime + 1.5);
    }
    this.nextNote -= dt;
    if (this.nextNote > 0) return;
    this.nextNote = 1.4 + Math.random() * (indoors ? 5 : 2.6);
    this.ping(note(4 + Math.floor(Math.random() * 9)), { long: 2.4, loud: indoors ? 0.035 : 0.05 });
  }

  close() {
    void this.ctx?.close();
    this.ctx = null;
  }
}

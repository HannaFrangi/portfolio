import { expect, test } from "@playwright/test";
import { BENCHES, FENCES, LILIES, LOGS, MUSHROOMS, REEDS, SIGNS, SOLID } from "../lib/planet/garden";
import { LAKE, angle, at, dot, type V3 } from "../lib/planet/ground";
import { PLACES } from "../lib/planet/places";
import { OUTDOORS, LENGTH, WIDTH, roomOf, wordsFor, type RoomId } from "../lib/planet/rooms";
import { Stroll } from "../lib/planet/stroll";
import { hourOf, sunHeight, sunOver } from "../lib/planet/sun";
import { TREES, gateOf, local } from "../lib/planet/land";
import { neighbours, newWalker, placeAt, pushOut, sendTo, standOutside, stroll, walk, type Walker } from "../lib/planet/walk";

const STILL = { x: 0, y: 0, run: false };
const DT = 1 / 60;

/** Inside a wall or in the water? */
const stuckIn = (d: V3) => {
  if (angle(d, LAKE.d) < LAKE.r * 1.05) return "lake";
  for (const p of PLACES) {
    const { x, z } = local(p, d);
    if (angle(d, p.d) < 0.3 && Math.abs(x) < p.walls.side - 0.002 && z > 0.002 - p.walls.back && z < p.walls.front - 0.002) return p.id;
  }
  return null;
};

test.describe("walking on the planet", () => {
  test.beforeEach(({}, testInfo) => test.skip(testInfo.project.name !== "desktop", "No browser involved, once is enough"));

  test("every door can be reached from the start and from every other door", () => {
    const slow: string[] = [];
    for (const from of [null, ...PLACES]) {
      for (const to of PLACES) {
        if (from === to) continue;
        const w = newWalker();
        if (from) standOutside(w, from.id);
        sendTo(w, to.id);
        let t = 0;
        while (placeAt(w.d)?.id !== to.id && t < 60) {
          walk(w, STILL, DT);
          t += DT;
        }
        const name = `${from?.id ?? "start"} to ${to.id}`;
        expect(placeAt(w.d)?.id, `${name}, ended ${angle(w.d, to.d).toFixed(2)} away`).toBe(to.id);
        if (t > 25) slow.push(`${name}: ${t.toFixed(0)} s`);
      }
    }
    expect(slow).toEqual([]);
  });

  test("nobody walks through walls or into the lake", () => {
    let a = 5;
    const random = () => (a = (a * 16807) % 2147483647) / 2147483647;
    for (let run = 0; run < 12; run++) {
      const w: Walker = newWalker();
      if (run) standOutside(w, PLACES[run % PLACES.length].id);
      let steer = STILL;
      for (let i = 0; i < 6000; i++) {
        if (i % 45 === 0) steer = { x: random() * 2 - 1, y: random() * 2 - 0.6, run: random() < 0.5 };
        walk(w, steer, DT);
        const bad = stuckIn(w.d);
        if (bad) throw new Error(`walked into ${bad} on run ${run}, step ${i}`);
      }
      expect(Math.hypot(...w.d)).toBeCloseTo(1, 6);
      expect(Math.abs(w.d[0] * w.look[0] + w.d[1] * w.look[1] + w.d[2] * w.look[2])).toBeLessThan(1e-6);
    }
  });

  test("coming out of a place doesn't walk straight back in", () => {
    for (const p of PLACES.filter((p) => p.inside)) {
      const w = newWalker();
      standOutside(w, p.id);
      expect(placeAt(w.d), p.id).toBeNull();
      expect(angle(pushOut(w.d), w.d), p.id).toBeLessThan(1e-6);
    }
  });

  test("the neighbours keep to the road and say hello", () => {
    const all = neighbours(12), w = newWalker();
    w.d = at(200, 15.5);
    let met = 0;
    for (let i = 0; i < 60 * 90; i++) if (stroll(all, w, i * DT, DT)) met++;
    for (const n of all) expect(Math.abs((Math.asin(n.d[2]) * 180) / Math.PI - 15.5)).toBeLessThan(3);
    expect(met).toBeGreaterThan(0);
    expect(TREES.length).toBeGreaterThan(100);
  });

  test("every hall can be walked from the front door out the back, stop by stop", () => {
    for (const p of PLACES.filter((p) => p.inside)) {
      const id = p.id as RoomId, visit = new Stroll();
      const until = (done: () => boolean, what: string) => {
        for (let t = 0; t < 40; t += DT) {
          visit.tick(DT);
          const { x, z } = visit.visitor;
          for (const [bx, bz, hw, hd] of visit.plan?.blocks ?? []) if (Math.abs(x - bx) < hw && Math.abs(z - bz) < hd) throw new Error(`${id}: walked into furniture at ${x.toFixed(1)}, ${z.toFixed(1)}`);
          if (done()) return;
        }
        throw new Error(`${id}: never got to "${what}"`);
      };
      visit.start();
      visit.goTo(id);
      until(() => visit.view.room === id, "inside");
      for (const stop of roomOf(id)!.stops) {
        visit.step(1);
        until(() => visit.view.stop === stop.id && visit.visitor.speed === 0, stop.id);
        const words = wordsFor(id, stop.id);
        expect(words.title && words.lines.length, `${id}, ${stop.id}`).toBeTruthy();
        expect(JSON.stringify(words)).not.toContain("undefined");
      }
      visit.step(1);
      until(() => visit.view.room === null, "back outside");
      // And it stays outside instead of falling back in.
      for (let i = 0; i < 120; i++) visit.tick(DT);
      expect(visit.view).toMatchObject({ room: null, dark: false, seen: [id] });
    }
  });

  test("nobody gets out through the walls of a hall", () => {
    let a = 9;
    const random = () => (a = (a * 16807) % 2147483647) / 2147483647;
    for (const p of PLACES.filter((p) => p.inside)) {
      const visit = new Stroll();
      visit.start();
      visit.jumpTo(p.id);
      for (let i = 0; i < 9000; i++) {
        if (i % 40 === 0) visit.push({ x: random() * 2 - 1, y: random() * 2 - 1, run: random() < 0.5 });
        visit.tick(DT);
        if (!visit.plan) visit.jumpTo(p.id);
        const { x, z } = visit.visitor;
        if (Math.abs(x) > WIDTH / 2 || z > 0.5 || z < -LENGTH - 0.5) throw new Error(`${p.id}: got out at ${x.toFixed(1)}, ${z.toFixed(1)}`);
      }
    }
  });

  test("the rocket and the empty plot say something too", () => {
    for (const id of ["contact", "plot"] as const) {
      const visit = new Stroll();
      visit.start();
      visit.goTo(id);
      for (let t = 0; t < 40 && !(visit.view.at === id && !visit.view.heading); t += DT) visit.tick(DT);
      expect(visit.view).toMatchObject({ at: id, heading: null });
      expect(OUTDOORS[id]!.links!.length).toBeGreaterThan(0);
    }
  });

  test("the saucer takes whoever finds it, and always lets them out somewhere they can stand", () => {
    const visit = new Stroll(), run = (seconds: number, until = () => false) => {
      for (let t = 0; t < seconds && !until(); t += DT) visit.tick(DT);
    };
    const home = visit.saucer.d;
    visit.start();
    // Nothing happens there until it has loaded.
    visit.walkTo(home);
    run(20);
    expect(visit.view.ride).toBeNull();
    visit.saucer.here = true;
    run(4, () => visit.view.ride === "fly");
    expect(visit.view.ride).toBe("fly");

    let a = 3;
    const random = () => (a = (a * 16807) % 2147483647) / 2147483647;
    for (let trip = 0; trip < 60; trip++) {
      visit.push({ x: random() * 2 - 1, y: random() * 2 - 1, run: random() < 0.5 });
      run(1 + random() * 6);
      visit.push(STILL);
      visit.land();
      run(3, () => !visit.view.ride);
      expect(visit.view.ride).toBeNull();
      expect(stuckIn(visit.walker.d), `trip ${trip}`).toBeNull();
      expect(angle(pushOut(visit.walker.d), visit.walker.d), `trip ${trip}`).toBeLessThan(0.002);
      // It leaves them alone, and goes home by itself.
      run(30);
      expect(visit.view.ride).toBeNull();
      expect(angle(visit.saucer.d, home), `trip ${trip}`).toBeLessThan(0.01);
      visit.walker.d = home;
      visit.saucer.ready = true;
      run(4, () => visit.view.ride === "fly");
      expect(visit.view.ride).toBe("fly");
    }
  });

  test("the saucer drops people off at any place on the list", () => {
    for (const p of PLACES) {
      const visit = new Stroll();
      visit.start();
      visit.saucer.here = true;
      visit.walker.d = visit.saucer.d;
      for (let t = 0; t < 4; t += DT) visit.tick(DT);
      expect(visit.view.ride).toBe("fly");
      visit.goTo(p.id);
      const there = () => (p.inside ? visit.view.room === p.id : visit.view.at === p.id && !visit.view.ride);
      for (let t = 0; t < 30 && !there(); t += DT) visit.tick(DT);
      expect(there(), p.id).toBe(true);
      expect(visit.view.ride).toBeNull();
    }
  });

  test("jumping comes back down, twice at most, and never through a wall", () => {
    const visit = new Stroll();
    visit.jump();
    expect(visit.hop.count, "not before the walk has started").toBe(0);
    visit.start();
    let top = 0, air = 0;
    const fall = (again: boolean) => {
      top = air = 0;
      visit.jump();
      for (let t = 0; t < 5 && visit.hop.count; t += DT) {
        visit.tick(DT);
        if (again && t > 0.3 && visit.hop.count) visit.jump(); // held down, so more often than it may
        top = Math.max(top, visit.hop.high);
        air += DT;
      }
      expect(visit.hop).toEqual({ high: 0, speed: 0, count: 0, flip: 0 });
    };
    fall(false);
    expect(top).toBeGreaterThan(0.7);
    expect(air).toBeLessThan(1.3);
    const once = top;
    fall(true);
    expect(top).toBeGreaterThan(once * 1.3);
    expect(top).toBeLessThan(2.4);
  });

  test("it's the same time everywhere on the planet as on the visitor's clock", () => {
    expect(hourOf(new Date(2026, 0, 1, 18, 30))).toBe(18.5);
    // The limits the shaders use: over 0.36 is full daylight, under -0.4 is deep night.
    for (const h of [8.5, 10, 12, 14, 16]) expect(sunHeight(h), `${h}:00`).toBeGreaterThan(0.36);
    for (const h of [21, 23, 0, 2, 4]) expect(sunHeight(h), `${h}:00`).toBeLessThan(-0.4);
    for (const h of [6.3, 18.7]) expect(Math.abs(sunHeight(h)), `${h}:00`).toBeLessThan(0.05);
    const spots = [newWalker().d, ...PLACES.map((p) => p.d), at(-28, -40), at(90, 89.9), [0, 0, 1] as V3, [0, 0, -1] as V3];
    for (const d of spots)
      for (let h = 0; h < 24; h += 0.25) {
        const sun = sunOver(d, h);
        expect(Math.hypot(...sun)).toBeCloseTo(1, 6);
        expect(dot(sun, d), `${d} at ${h}`).toBeCloseTo(sunHeight(h), 6);
        // It moves on smoothly, past midnight too.
        expect(angle(sun, sunOver(d, (h + 0.25) % 24))).toBeLessThan(0.15);
      }
  });

  test("nothing stands in the road, in the lake or in front of a door", () => {
    const lat = (d: V3) => (Math.asin(d[2]) * 180) / Math.PI;
    for (const { d, r: wide, half } of SOLID) {
      const r = wide + half;
      expect(Math.abs(lat(d) - 15.5) - (r * 180) / Math.PI).toBeGreaterThan(2);
      for (const p of PLACES) expect(angle(d, gateOf(p)), p.id).toBeGreaterThan(r + 0.02);
      expect(angle(d, LAKE.d)).toBeGreaterThan(LAKE.r);
    }
    for (const bed of [BENCHES, SIGNS, FENCES, LOGS, REEDS, LILIES, MUSHROOMS]) expect(bed.length).toBeGreaterThan(2);
  });
});

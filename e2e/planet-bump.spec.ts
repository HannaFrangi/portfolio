import { expect, test } from "@playwright/test";
import { BALL, type Ball } from "../lib/planet/balls";
import { LAKE, ROAD_LAT, angle, at, cross, dot, height, latOf, step, towards, type V3 } from "../lib/planet/ground";
import { BOUNCERS, BUSHES, FENCES, MUSHROOMS, SOLID } from "../lib/planet/garden";
import { TREES, flat, local, turned } from "../lib/planet/land";
import { PLACES } from "../lib/planet/places";
import { Stroll } from "../lib/planet/stroll";
import { clear, floor, placeAt, topAt, tread } from "../lib/planet/walk";

const DT = 1 / 60;
const FORWARD = { x: 0, y: 1, run: false }, SPRINT = { x: 0, y: 1, run: true }, STILL = { x: 0, y: 0, run: false };

const inWall = (d: V3) =>
  PLACES.some((p) => {
    const { x, z } = local(p, d);
    return angle(d, p.d) < 0.3 && Math.abs(x) < p.walls.side - 0.002 && z > 0.002 - p.walls.back && z < p.walls.front - 0.002;
  });

/** A visit on an open stretch of road with one ball straight ahead, and nobody else about. */
function alone(ahead = 0.06, crowd = 0) {
  const visit = new Stroll(crowd);
  visit.start();
  visit.balls.length = 1;
  const [ball] = visit.balls, w = visit.walker;
  ball.d = step(w.d, w.look, ahead);
  ball.high = floor(ball.d);
  const heard: string[] = [];
  visit.on((m) => heard.push(m));
  const run = (seconds: number, until = () => false, dt = DT) => {
    let t = 0;
    for (; t < seconds && !until(); t += dt) visit.tick(dt);
    return t;
  };
  return { visit, ball, heard, run };
}
const still = (b: Ball) => !b.lap && Math.hypot(...b.vel) === 0 && b.up === 0;

test.describe("things that react on the planet", () => {
  test.beforeEach(({}, testInfo) => test.skip(testInfo.project.name !== "desktop", "No browser involved, once is enough"));

  test("a ball walked into rolls off and comes to rest", () => {
    const { visit, ball, heard, run } = alone();
    const from = ball.d;
    visit.push(FORWARD);
    run(3, () => heard.includes("kick"));
    expect(heard).toContain("kick");
    visit.push(STILL);
    run(20, () => still(ball));
    expect(still(ball)).toBe(true);
    expect(angle(from, ball.d)).toBeGreaterThan(0.06);
    expect(angle(from, ball.d)).toBeLessThan(0.6);
    expect(ball.high).toBeCloseTo(floor(ball.d), 4);
    expect(visit.knock).toBeNull();
  });

  for (const [name, after, dt] of [["standing still", STILL, DT], ["still running", SPRINT, DT], ["on a slow phone", STILL, 0.1]] as const)
    test(`a ball sprinted into goes right round and hits the visitor in the back, ${name}`, () => {
      const { visit, ball, heard, run } = alone(0.1);
      visit.push(SPRINT);
      run(3, () => !!ball.lap, dt);
      expect(ball.lap).not.toBeNull();
      visit.push(after);
      let far = 0, gone = 0, last = ball.d;
      const t = run(20, () => {
        // Along the road, round the bend.
        const { walker: w } = visit;
        if (after.run) w.look = flat(w.d, cross(w.d, [0, 0, 1]));
        far = Math.max(far, angle(visit.walker.d, ball.d));
        gone += angle(last, ball.d);
        last = ball.d;
        return !!visit.knock;
      }, dt);
      expect(visit.knock, `after ${t.toFixed(1)} s`).not.toBeNull();
      expect(far, "it was on the other side of the planet").toBeGreaterThan(3);
      expect(gone).toBeGreaterThan(Math.PI * 1.9);
      expect(t).toBeLessThan(12);
      expect(dot(visit.knock!.way, visit.walker.face), "from behind").toBeGreaterThan(0.7);
      expect(visit.knock!.lie, "onto the face").toBeGreaterThan(1);
      expect(heard).toEqual(expect.arrayContaining(["boot", "incoming", "whack"]));
      // And they get up again, and can walk on.
      run(4, () => !visit.knock, dt);
      expect(visit.knock).toBeNull();
      const here = visit.walker.d;
      visit.push(FORWARD);
      run(1, () => false, dt);
      expect(angle(here, visit.walker.d)).toBeGreaterThan(0.05);
    });

  test("jumping lets the ball pass underneath", () => {
    const { visit, ball, heard, run } = alone(0.1);
    visit.push(SPRINT);
    run(3, () => !!ball.lap);
    visit.push(STILL);
    run(20, () => heard.includes("incoming"));
    run(5, () => !ball.lap || angle(ball.d, visit.walker.d) < 0.3);
    visit.jump();
    run(3, () => !ball.lap);
    expect(ball.lap).toBeNull();
    run(1);
    expect(heard).not.toContain("whack");
    expect(visit.knock).toBeNull();
  });

  test("balls stay out of walls and above the ground, and lost ones come back", () => {
    let a = 11;
    const random = () => (a = (a * 16807) % 2147483647) / 2147483647;
    const visit = new Stroll(0);
    visit.start();
    for (let i = 0; i < 60 * 60 * 6; i++) {
      // Every few seconds each one is booted somewhere, from wherever it is.
      if (i % 300 === 0)
        for (const b of visit.balls) {
          const to = at(random() * 360, random() * 160 - 80), k = 0.2 + random() * 0.9, along = dot(to, b.d);
          b.lap = null;
          b.vel = [(to[0] - b.d[0] * along) * k, (to[1] - b.d[1] * along) * k, (to[2] - b.d[2] * along) * k];
          b.up = random() * 0.25;
        }
      visit.tick(i % 7 ? DT : 0.1);
      for (const b of visit.balls) {
        if (!b.d.every(Number.isFinite) || !Number.isFinite(b.high)) throw new Error(`not a number at step ${i}`);
        if (inWall(b.d) && b.high < 0.1) throw new Error(`in a wall at step ${i}`);
        if (angle(b.d, LAKE.d) > LAKE.r * 1.2 && b.high < floor(b.d) - 1e-6) throw new Error(`under the ground at step ${i}`);
      }
    }
    // Left alone, they are all somewhere the visitor can get at, or back where they started.
    visit.walker.d = at(200, ROAD_LAT);
    for (let i = 0; i < 60 * 90; i++) visit.tick(DT);
    for (const b of visit.balls) {
      expect(angle(b.d, LAKE.d)).toBeGreaterThan(LAKE.r * 1.1);
      expect(Math.min(angle(b.d, b.home), angle(b.d, visit.walker.d) - 0.4)).toBeLessThan(0.55);
    }
  });

  test("a robot walked into steps aside, one sprinted into falls, gets up and goes back to the road", () => {
    for (const steer of [FORWARD, SPRINT]) {
      const { visit, heard, run } = alone(3, 1);
      const [n] = visit.neighbours, w = visit.walker;
      n.d = step(w.d, w.look, 0.12);
      n.wait = 99;
      n.greeted = 1e9;
      visit.push(steer);
      run(4, () => !!n.knock);
      expect(n.knock).not.toBeNull();
      visit.push(STILL);
      expect(heard.includes("bowl")).toBe(steer.run);
      let top = 0;
      run(8, () => {
        top = Math.max(top, n.knock ? Math.abs(n.knock.lie) : 0);
        expect(inWall(n.d)).toBe(false);
        expect(angle(n.d, LAKE.d)).toBeGreaterThan(LAKE.r);
        return !n.knock;
      });
      expect(n.knock).toBeNull();
      expect(top > 1).toBe(steer.run);
      if (steer.run) expect(n.cheer).toBeGreaterThan(1);
      n.wait = 0.1;
      w.d = at(150, ROAD_LAT);
      run(60);
      expect(Math.abs(latOf(n.d) - ROAD_LAT)).toBeLessThan(3);
      expect(visit.knock).toBeNull();
    }
  });

  test("a fast ball knocks a robot over, and a slow one doesn't", () => {
    for (const speed of [0.12, 0.6]) {
      const { visit, ball, run } = alone(0.1, 1);
      const [n] = visit.neighbours, w = visit.walker;
      n.d = step(w.d, w.look, 0.2);
      n.wait = 99;
      n.greeted = 1e9;
      ball.vel = [w.look[0] * speed, w.look[1] * speed, w.look[2] * speed];
      let lie = 0;
      run(3, () => {
        lie = Math.max(lie, Math.abs(n.knock?.lie ?? 0));
        return false;
      });
      expect(lie > 1, `at ${speed}`).toBe(speed > 0.3);
    }
  });

  test("every place on the list is still reached, without a fall on the way", () => {
    for (const p of PLACES) {
      const visit = new Stroll();
      visit.start();
      visit.goTo(p.id);
      const there = () => (p.inside ? visit.view.room === p.id : visit.view.at === p.id && !visit.view.heading);
      let t = 0;
      for (; t < 40 && !there(); t += DT) {
        visit.tick(DT);
        expect(visit.knock, p.id).toBeNull();
      }
      expect(there(), p.id).toBe(true);
    }
  });

  test("going indoors with a ball in the air is safe", () => {
    const { visit, ball, run } = alone(0.1);
    visit.push(SPRINT);
    run(3, () => !!ball.lap);
    visit.push(STILL);
    visit.jumpTo("robostars");
    run(12);
    expect(visit.view.room).toBe("robostars");
    expect(visit.knock).toBeNull();
    expect(ball.lap).toBeNull();
    visit.leave();
    run(15);
    expect(visit.view.room).toBeNull();
    expect(visit.knock).toBeNull();
    expect(BALL).toBeGreaterThan(0);
  });

  // ---------------------------------------------------------------- things that stand there

  /** Puts the visitor a little way off, looking straight at it, with nothing else in between. */
  function facing(d: V3, away: number, from: V3 = [0, 0, 1]) {
    const it = alone(3);
    it.visit.balls.length = 0;
    const w = it.visit.walker;
    for (let a = 0; a < 6.28; a += 0.2) {
      const side = turned(d, flat(d, from), a), here = step(d, side, away);
      const free = [1, 0.8, 0.6].every((k) => !clear(step(d, side, away * k)).hit) && !placeAt(here) && angle(here, LAKE.d) > LAKE.r * 1.25;
      if (!free) continue;
      w.d = here;
      w.look = w.face = towards(here, d);
      return it;
    }
    return null;
  }
  const kinds = ["tree", "rock", "bench", "log", "sign", "fence", "lamp"] as const;
  const some = (kind: (typeof kinds)[number]) => (kind === "tree" ? TREES.map((t, i) => ({ d: t.d, i })) : SOLID.filter((o) => o.kind === kind)).slice(0, 12);

  for (const kind of kinds)
    test(`a ${kind} is in the way, and feels it`, () => {
      let tried = 0;
      for (const o of some(kind))
        for (const steer of [FORWARD, SPRINT]) {
          const it = facing(o.d, 0.09);
          if (!it) continue;
          tried++;
          const { visit, run } = it, from = visit.walker.d;
          visit.push(steer);
          let hardest = 0;
          run(1.2, () => {
            for (const s of visit.shakes) if (s.kind === kind && s.i === o.i) hardest = Math.max(hardest, s.hard);
            expect(sunk(visit.walker.d), "standing in something").toBeLessThan(1e-6);
            return false;
          });
          expect(hardest, `${kind} ${o.i}`).toBeGreaterThan(steer.run ? 0.5 : 0.1);
          // Round things can be slid past; a fence can't.
          if (kind === "fence") expect(angle(from, visit.walker.d), "went through it").toBeLessThan(0.14);
          // It stands still again by itself.
          visit.push(STILL);
          run(4);
          expect(visit.shakes).toEqual([]);
        }
      expect(tried).toBeGreaterThan(5);
    });

  test("sprinting into a rock ends on the back, walking into one doesn't", () => {
    for (const steer of [FORWARD, SPRINT]) {
      const { visit, heard, run } = some("rock").map((o) => facing(o.d, 0.09)).find(Boolean)!;
      visit.push(steer);
      let lie = 0;
      run(1, () => {
        lie = Math.min(lie, visit.knock?.lie ?? 0);
        return !!visit.knock;
      });
      visit.push(STILL);
      expect(lie < -1).toBe(steer.run);
      expect(heard.includes("bonk")).toBe(steer.run);
      run(3);
      expect(visit.knock).toBeNull();
    }
  });

  test("a bush rustles and lets the visitor through", () => {
    const it = BUSHES.map((b, i) => ({ b, i, it: facing(b.d, 0.06) })).find((o) => o.it && !clear(o.b.d).hit)!, { visit, heard, run } = it.it!;
    visit.push(FORWARD);
    run(0.8, () => angle(visit.walker.d, it.b.d) < 0.006);
    expect(angle(visit.walker.d, it.b.d)).toBeLessThan(0.012);
    expect(heard.filter((m) => m === "rustle")).toHaveLength(1);
    expect(visit.shakes.some((s) => s.kind === "bush" && s.i === it.i)).toBe(true);
  });

  test("a fence can be jumped, and a walk to a spot behind one jumps it by itself", () => {
    for (const byHand of [true, false]) {
      const fence = FENCES[1], { visit, heard, run } = facing(fence.d, 0.06, [0, 0, -1])!, w = visit.walker;
      const there = step(fence.d, towards(fence.d, w.d).map((v) => -v) as unknown as V3, 0.06);
      if (byHand) {
        visit.push(FORWARD);
        run(0.1);
        visit.jump();
      } else visit.walkTo(there);
      run(2, () => angle(w.d, there) < 0.015);
      expect(angle(w.d, there), byHand ? "by hand" : "by itself").toBeLessThan(0.016);
      expect(heard).toContain("jump");
    }
  });

  test("from anywhere on the planet, any place on the list can be reached", () => {
    let a = 23;
    const random = () => (a = (a * 16807) % 2147483647) / 2147483647;
    const stuck: string[] = [];
    for (let n = 0; n < 600; n++) {
      const y = random() * 2 - 1, turn = random() * 6.283, r = Math.sqrt(1 - y * y), d: V3 = [Math.cos(turn) * r, Math.sin(turn) * r, y];
      if (angle(d, LAKE.d) < LAKE.r * 1.13 || clear(d).hit || placeAt(d)) continue;
      const visit = new Stroll(0), p = PLACES[n % PLACES.length];
      visit.start();
      visit.walker.d = d;
      visit.walker.look = visit.walker.face = flat(d, [0.3, 0.4, 0.8]);
      visit.goTo(p.id);
      const there = () => (p.inside ? visit.view.room === p.id : visit.view.at === p.id && !visit.view.heading);
      let t = 0;
      for (; t < 45 && !there() && !visit.view.room; t += DT) {
        visit.tick(DT);
        if (visit.knock) throw new Error(`fell over on the way to ${p.id}`);
      }
      if (!there()) stuck.push(`${p.id} from ${d.map((v) => v.toFixed(3))}: ${visit.view.room ?? `at ${visit.walker.d.map((v) => v.toFixed(3))}, up against ${JSON.stringify(visit.walker.hit)}`}`);
    }
    expect(stuck).toEqual([]);
  });

  test("balls and robots shake what they hit, and robots find their way round a fence", () => {
    const tree = TREES.findIndex((t) => facing(t.d, 0.09)), { visit, run } = facing(TREES[tree].d, 0.09)!;
    visit.balls = [{ ...new Stroll(0).balls[0], d: step(TREES[tree].d, towards(TREES[tree].d, visit.walker.d), 0.05) }];
    const [ball] = visit.balls, way = towards(ball.d, TREES[tree].d);
    ball.high = height(ball.d);
    ball.vel = [way[0] * 0.5, way[1] * 0.5, way[2] * 0.5];
    run(1, () => visit.shakes.length > 0);
    expect(visit.shakes[0]).toMatchObject({ kind: "tree", i: tree });

    for (const f of FENCES) {
      const walk = new Stroll(1), [n] = walk.neighbours;
      walk.start();
      walk.walker.d = at(lonOf(f.d) + 120, ROAD_LAT);
      n.d = step(f.d, flat(f.d, [0, 0, 1]), 0.03);
      n.wait = 0.1;
      for (let i = 0; i < 60 * 60; i++) walk.tick(DT);
      expect(Math.abs(latOf(n.d) - ROAD_LAT)).toBeLessThan(3);
    }
  });

  test("with less motion, things are solid but nothing shakes or falls", () => {
    const { visit, run } = some("rock").map((o) => facing(o.d, 0.09)).find(Boolean)!;
    visit.calm = true;
    visit.push(SPRINT);
    run(2, () => {
      expect(visit.shakes).toEqual([]);
      expect(visit.knock).toBeNull();
      expect(sunk(visit.walker.d)).toBeLessThan(1e-6);
      return false;
    });
  });

  test("a click on something solid doesn't leave the robot running on the spot", () => {
    for (const kind of ["bench", "log", "rock"] as const) {
      const o = some(kind).find((s) => facing(s.d, 0.12))!, { visit, run } = facing(o.d, 0.12)!;
      visit.walkTo(o.d);
      run(6);
      expect(visit.walker.route, kind).toEqual([]);
      expect(visit.walker.speed, kind).toBe(0);
    }
  });

  // ---------------------------------------------------------------- up on things

  const TALL = 0.036;
  for (const kind of ["bench", "log", "rock"] as const)
    test(`a ${kind} can be stood on, and stepped off again`, () => {
      let tried = 0;
      for (const o of SOLID.filter((s) => s.kind === kind)) {
        const it = facing(o.d, 0.09);
        // Not when something else is in the way of getting there.
        if (!it || SOLID.some((s) => s !== o && angle(s.d, o.d) < 0.09 && angle(s.d, it.visit.walker.d) < 0.09)) continue;
        tried++;
        const { visit, run } = it, w = visit.walker;
        visit.push(FORWARD);
        run(3, () => angle(w.d, o.d) < 0.05);
        visit.jump();
        run(1, () => angle(w.d, o.d) < 0.013); // it takes a moment to stop
        visit.push(STILL);
        run(1.5);
        expect(visit.hop.count, `${kind} ${o.i}`).toBe(0);
        expect(visit.hop.high * TALL, `${kind} ${o.i}`).toBeGreaterThan(o.top! * 0.6);
        expect(visit.hop.high * TALL).toBeLessThan(o.top! + 1e-6);
        const { high } = visit.hop;
        run(1);
        expect(visit.hop.high, "it stays up there").toBeCloseTo(high, 6);
        // Another jump works from up here, and so does walking off.
        visit.jump();
        run(0.2);
        expect(visit.hop.high).toBeGreaterThan(high + 0.4);
        visit.push(FORWARD);
        run(3, () => angle(w.d, o.d) > 0.07);
        visit.push(STILL);
        run(1.5);
        if (!SOLID.some((s) => s !== o && angle(s.d, w.d) < 0.03)) expect(visit.hop).toEqual({ high: 0, speed: 0, count: 0, flip: 0 });
      }
      expect(tried).toBeGreaterThan(3);
    });

  test("a click on a bench walks there and gets up on it", () => {
    for (const kind of ["bench", "log", "rock", "mushroom"] as const) {
      const o = SOLID.filter((s) => s.kind === kind).find((s) => facing(s.d, 0.12))!, { visit, heard, run } = facing(o.d, 0.12)!;
      visit.walkTo(o.d);
      run(12);
      expect(visit.walker.route, kind).toEqual([]);
      expect(visit.hop.count, kind).toBe(0);
      expect(visit.hop.high * TALL, kind).toBeGreaterThan(o.top! * 0.6);
      expect(heard.includes("boing"), kind).toBe(kind === "mushroom");
      expect(visit.knock).toBeNull();
    }
  });

  test("a big mushroom launches whoever runs into it or lands on it, higher every time, and calms down by itself", () => {
    expect(BOUNCERS.length).toBeGreaterThan(5);
    for (const o of SOLID.filter((s) => s.kind === "mushroom")) {
      expect(TREES.every((t) => angle(t.d, o.d) > 0.03)).toBe(true);
      expect(SOLID.every((s) => s === o || angle(s.d, o.d) > s.r + s.half + o.r + 0.012), `${o.i} has room`).toBe(true);
      const it = facing(o.d, 0.09);
      if (!it) continue;
      const { visit, heard, run } = it, w = visit.walker, tops: number[] = [];
      visit.push(SPRINT);
      run(2, () => heard.includes("boing"));
      expect(heard).toContain("boing");
      expect(heard).not.toContain("bonk");
      // Steers to stay over it, so it keeps going up.
      let top = 0, was = 1;
      run(12, () => {
        visit.push(angle(w.d, o.d) > 0.003 ? { x: 0, y: 0.5, run: false } : { x: 0, y: 0.11, run: false });
        w.look = angle(w.d, o.d) > 1e-4 ? towards(w.d, o.d) : w.look;
        top = Math.max(top, visit.hop.high);
        if (visit.hop.speed > 0 && was <= 0) {
          tops.push(top);
          top = 0;
        }
        was = visit.hop.speed;
        return tops.length === 4;
      });
      expect(tops[0]).toBeGreaterThan(2.1);
      expect(tops[2]).toBeGreaterThan(tops[0] + 1);
      expect(Math.max(...tops)).toBeLessThan(5.5);
      visit.push(STILL);
      run(20);
      expect(visit.hop.count).toBe(0);
      const boings = heard.filter((m) => m === "boing").length;
      run(5);
      expect(heard.filter((m) => m === "boing")).toHaveLength(boings);
    }
  });

  test("the walk up to a bench goes straight at it, not sideways round it", () => {
    const o = SOLID.find((s) => s.kind === "bench" && facing(s.d, 0.12))!, { visit, run } = facing(o.d, 0.12)!, w = visit.walker;
    visit.walkTo(o.d);
    let far = 1;
    run(6, () => {
      const now = angle(w.d, o.d);
      expect(now).toBeLessThan(far + 1e-4);
      far = Math.min(far, now);
      return false;
    });
    expect(far).toBeLessThan(0.013);
  });

  test("asked for less motion, a mushroom is just something to stand on", () => {
    const o = SOLID.find((s) => s.kind === "mushroom" && facing(s.d, 0.12))!, { visit, heard, run } = facing(o.d, 0.12)!;
    visit.calm = true;
    visit.walkTo(o.d);
    run(8);
    expect(heard).not.toContain("boing");
    expect(visit.hop.count).toBe(0);
    expect(visit.hop.high * TALL).toBeGreaterThan(o.top! * 0.6);
  });

  test("a ball in the back up on a bench knocks the visitor off it, not through it", () => {
    const o = SOLID.find((s) => s.kind === "bench" && facing(s.d, 0.12))!, { visit, run } = facing(o.d, 0.12)!, w = visit.walker;
    visit.walkTo(o.d);
    run(8);
    expect(visit.hop.high).toBeGreaterThan(0.2);
    const ball = new Stroll(0).balls[0];
    ball.d = step(w.d, turned(w.d, w.face, Math.PI), 0.3);
    ball.high = floor(ball.d) + 0.02;
    ball.lap = { gone: Math.PI * 2 - 0.3, way: towards(ball.d, w.d), told: true };
    visit.balls.push(ball);
    let was = visit.hop.high, hit = false;
    run(8, () => {
      hit ||= !!visit.knock;
      expect(was - visit.hop.high, "no sudden drop").toBeLessThan(0.2);
      was = visit.hop.high;
      return false;
    });
    expect(hit).toBe(true);
    expect(visit.knock).toBeNull();
    expect(sunk(w.d) < 1e-6 || visit.hop.high > 0).toBe(true);
  });

  test("a small mushroom under a tree does it too, but not to someone on their way to a place", () => {
    const i = MUSHROOMS.findIndex((m) => facing(m.d, 0.05)), m = MUSHROOMS[i];
    for (const byHand of [true, false]) {
      const { visit, heard, run } = facing(m.d, 0.05)!;
      if (byHand) visit.push(FORWARD);
      else visit.walkTo(step(m.d, towards(m.d, visit.walker.d).map((v) => -v) as unknown as V3, 0.03));
      run(1);
      expect(heard.includes("boing")).toBe(byHand);
    }
  });

  test("jumping about anywhere never ends inside something or hanging in the air", () => {
    let a = 31;
    const random = () => (a = (a * 16807) % 2147483647) / 2147483647;
    for (let n = 0; n < 40; n++) {
      const visit = new Stroll(4), from = [...SOLID.filter((s) => s.kind !== "lamp")][Math.floor(random() * SOLID.length * 0.9)] ?? SOLID[0];
      visit.start();
      visit.walker.d = tread(step(from.d, flat(from.d, [0, 0, 1]), 0.05)).d;
      for (let i = 0; i < 60 * 25; i++) {
        if (i % 40 === 0) visit.push({ x: random() * 2 - 1, y: random() * 2 - 1, run: random() < 0.6 });
        if (random() < 0.04) visit.jump();
        visit.tick(i % 5 ? DT : 0.1);
        const { hop, walker: w } = visit;
        if (visit.view.room) break;
        if (!(hop.high >= 0 && hop.high < 6)) throw new Error(`${hop.high} heights up`);
        if (inWall(w.d)) throw new Error("in a wall");
      }
      if (visit.view.room) continue;
      visit.push(STILL);
      for (let i = 0; i < 60 * 20; i++) visit.tick(DT);
      const { hop, walker: w } = visit;
      expect(hop.count).toBe(0);
      expect(hop.high * TALL).toBeCloseTo(topAt(w.d, hop.high * TALL).high, 6);
      expect(angle(tread(w.d, hop.high * TALL).d, w.d)).toBeLessThan(0.0045);
    }
  });
});

/** How far inside something. */
const sunk = (d: V3) => Math.hypot(...clear(d).d.map((v, k) => v - d[k]));
const lonOf = (d: V3) => (Math.atan2(d[0], d[1]) * 180) / Math.PI;

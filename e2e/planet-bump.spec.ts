import { expect, test } from "@playwright/test";
import { BALL, type Ball } from "../lib/planet/balls";
import { LAKE, ROAD_LAT, angle, at, cross, dot, latOf, step, type V3 } from "../lib/planet/ground";
import { flat, local } from "../lib/planet/land";
import { PLACES } from "../lib/planet/places";
import { Stroll } from "../lib/planet/stroll";
import { floor } from "../lib/planet/walk";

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
});

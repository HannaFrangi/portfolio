import { expect, test, type Page } from "@playwright/test";
import { featured, person } from "../lib/content";

const start = async (page: Page) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Start walking" }).click({ timeout: 30_000 });
  await expect(page.locator(".planet-walk")).toHaveAttribute("data-state", "walking");
};
/** On a computer the walk starts with the mouse as the camera. This is what Esc does. */
const freeMouse = (page: Page) => page.evaluate(() => document.exitPointerLock());
/** Sends the robot to a place and takes the shortcut in. */
const visit = async (page: Page, name: string, phone: boolean) => {
  if (phone) await page.getByRole("button", { name: "Places", exact: true }).click();
  else await freeMouse(page);
  await page.getByRole("navigation", { name: "Places" }).getByRole("button", { name }).click();
  await page.getByRole("button", { name: "Skip the walk" }).click();
};

test.describe("the planet", () => {
  test("walks into a project, past every stop and out the back", async ({ page }, testInfo) => {
    // A whole hall on foot. Below ten frames a second (software 3D on a busy machine) the robot walks slower too.
    test.slow();
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    // Three.js reports a broken shader or model here and carries on without it.
    page.on("console", (m) => m.type() === "error" && /THREE|WebGL|GLSL/.test(m.text()) && errors.push(m.text()));
    await start(page);
    await visit(page, "RoboStars", testInfo.project.name === "phone");
    const card = page.locator(".planet-card");
    for (const heading of [featured.name, "The dashboard", "Who gets in where"]) {
      await page.getByRole("button", { name: "Keep walking" }).click({ timeout: 20_000 });
      await expect(card.getByRole("heading", { name: heading })).toBeVisible({ timeout: 20_000 });
    }
    await expect(card.getByRole("link", { name: `Open ${featured.hrefLabel}` })).toHaveAttribute("href", featured.href!);
    await page.getByRole("button", { name: "Out the back" }).click();
    await expect(page.getByRole("button", { name: "Back outside" })).toBeHidden({ timeout: 40_000 });
    expect(errors).toEqual([]);
  });

  test("is light by day and dark at night by the visitor's clock, outside and in", async ({ page }, testInfo) => {
    test.slow();
    // A tiny copy taken right after a frame is drawn. A screenshot takes over a minute without a graphics chip.
    const brightness = () =>
      page.locator(".planet-canvas").evaluate(async (canvas: HTMLCanvasElement) => {
        const g = Object.assign(document.createElement("canvas"), { width: 40, height: 40 }).getContext("2d")!;
        for (;;) {
          await new Promise(requestAnimationFrame);
          g.drawImage(canvas, 0, 0, 40, 40);
          const light = g.getImageData(0, 0, 40, 40).data.reduce((sum, v, i) => sum + (i % 4 < 3 ? v : 0), 0) / 4800;
          if (light) return light; // nothing yet: the frame was already handed over
        }
      });
    // The same view at both hours: the planet reads the clock all the time, so it can change on the way.
    const at = async (hour: number) => {
      await page.clock.setFixedTime(new Date(2026, 5, 1, hour));
      return brightness();
    };
    const phone = testInfo.project.name === "phone";
    if (!phone) await page.setViewportSize({ width: 960, height: 640 }); // fewer pixels to draw, same layout
    await page.clock.setFixedTime(new Date(2026, 5, 1, 10));
    await page.goto("/");
    const go = page.getByRole("button", { name: "Start walking" });
    await expect(go).toBeEnabled({ timeout: 30_000 });
    const morning = await at(10);
    expect(await at(2), "outside").toBeLessThan(morning * 0.9);
    await go.press("Enter"); // with a click the mouse becomes the camera, a moment later
    await visit(page, "RoboStars", phone);
    await expect(page.getByRole("button", { name: "Keep walking" })).toBeVisible({ timeout: 60_000 });
    const night = await at(2);
    expect(night, "in a hall").toBeLessThan((await at(10)) * 0.8);
  });

  test("walks with the keyboard, and with a finger on a phone", async ({ page }, testInfo) => {
    await start(page);
    const hint = page.getByText(/^(Walk with WASD|Drag to walk)/);
    await expect(hint).toBeVisible();
    if (testInfo.project.name === "phone") {
      const { width, height } = page.viewportSize()!;
      const touch = await page.context().newCDPSession(page);
      const at = (y: number) => [{ x: width / 2, y }];
      await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: at(height * 0.6) });
      await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: at(height * 0.6 - 30) });
      await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: at(height * 0.6 - 60) });
      await expect(page.locator(".planet-stick")).toBeVisible();
      await expect(hint).toBeHidden({ timeout: 15_000 });
      await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await expect(page.locator(".planet-stick")).toBeHidden();
    } else {
      await page.keyboard.down("ArrowUp");
      await expect(hint).toBeHidden({ timeout: 15_000 });
      await page.keyboard.up("ArrowUp");
    }
  });

  test("the mouse is the camera on a computer, until Esc", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === "phone", "there's no mouse on a phone");
    test.slow();
    await start(page);
    const held = () => page.evaluate(() => document.pointerLockElement?.className ?? null);
    await expect.poll(held).toBe("planet-canvas");
    const tag = page.locator('.planet-tags [data-id="robostars"]');
    // Shown once it has landed: 34 frames at the least, and software 3D draws a few a second.
    await expect(tag).toBeVisible({ timeout: 45_000 });
    // Looking away takes the building out of view, and it stays that way: nothing turns the camera back.
    await page.mouse.move(400, 400);
    await page.mouse.move(400, 100, { steps: 6 });
    await page.mouse.move(1200, 100, { steps: 12 });
    await expect(tag).toBeHidden();
    // The keys do what can't be clicked now.
    await page.keyboard.press("1");
    await expect(page.getByText("Walking to RoboStars")).toBeVisible();
    await page.keyboard.press("e");
    await expect(page.getByRole("button", { name: "Back outside" })).toBeVisible({ timeout: 20_000 });
    // In some browsers the Esc that frees the mouse reaches the page as well. It isn't meant for the room.
    await page.evaluate(
      () =>
        new Promise<void>((done) => {
          const esc = () => {
            window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
            done();
          };
          document.addEventListener("pointerlockchange", esc, { once: true });
          document.exitPointerLock();
        }),
    );
    await expect.poll(held).toBeNull();
    await page.waitForTimeout(1000);
    await expect(page.getByRole("button", { name: "Back outside" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("button", { name: "Back outside" })).toBeHidden({ timeout: 20_000 });
  });

  test("something is out there on the dark side", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === "phone", "it's a long way to drag a finger");
    test.slow();
    await start(page);
    await page.keyboard.down("Shift");
    await page.keyboard.down("a");
    const down = page.getByRole("button", { name: "Beam me down" });
    await expect(down).toBeVisible({ timeout: 80_000 });
    await page.keyboard.up("a");
    await page.keyboard.up("Shift");
    await page.keyboard.press("e");
    await expect(down).toBeHidden({ timeout: 20_000 });
  });

  test("the rocket is where you write to Hanna", async ({ page }, testInfo) => {
    await start(page);
    await visit(page, "Say hi", testInfo.project.name === "phone");
    const card = page.locator(".planet-card");
    await expect(card.getByRole("link", { name: "Email me" })).toHaveAttribute("href", new RegExp(`^mailto:${person.email}`), { timeout: 20_000 });
    await expect(card.getByRole("link", { name: "Open my CV" })).toHaveAttribute("href", person.cv);
    await card.getByRole("button", { name: "Launch the rocket" }).click();
  });

  test("the regular site is one click away", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("link", { name: "Just show me the site" }).click();
    // Software 3D keeps the machine busy, so the page change can take a while here.
    await expect(page).toHaveURL(/\/site$/, { timeout: 20_000 });
    await expect(page.locator("#work")).toBeAttached();
  });

  test("old links to a section still find it", async ({ page }) => {
    await page.goto("/#work");
    await expect(page).toHaveURL(/\/site#work$/);
  });

  test("without WebGL the regular site opens instead", async ({ page }) => {
    await page.addInitScript(() => {
      const real = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
        return type.startsWith("webgl") ? null : Reflect.apply(real, this, [type, ...rest]);
      } as typeof real;
    });
    await page.goto("/");
    await expect(page).toHaveURL(/\/site$/, { timeout: 30_000 });
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  });
});

import { expect, test, type Page } from "@playwright/test";
import { featured, person } from "../lib/content";

const start = async (page: Page) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Start walking" }).click({ timeout: 30_000 });
  await expect(page.locator(".planet-walk")).toHaveAttribute("data-state", "walking");
};
/** Sends the robot to a place and takes the shortcut in. */
const visit = async (page: Page, name: string, phone: boolean) => {
  if (phone) await page.getByRole("button", { name: "Places", exact: true }).click();
  await page.getByRole("navigation", { name: "Places" }).getByRole("button", { name }).click();
  await page.getByRole("button", { name: "Skip the walk" }).click();
};

test.describe("the planet", () => {
  test("walks into a project, past every stop and out the back", async ({ page }, testInfo) => {
    // A whole hall on foot. Below ten frames a second (software 3D on a busy machine) the robot walks slower too.
    test.slow();
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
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

  test("walks with the keyboard, and with a finger on a phone", async ({ page }, testInfo) => {
    await start(page);
    const hint = page.getByText(/^(Walk with the arrow keys|Drag to walk)/);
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

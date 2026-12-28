import { expect, test, type Page } from "@playwright/test";

/** Scroll the whole page in steps so every section mounts, reveals and plays its 3D. */
async function scrollThrough(page: Page) {
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y < height; y += 700) {
    await page.evaluate((top) => window.scrollTo(0, top), y);
    await page.waitForTimeout(120);
  }
}

/**
 * Blocks WebGL, so the page falls back to flat images. For tests of that fallback, and for tests
 * that aren't about the 3D: a software GPU can freeze the page for seconds while it compiles a
 * scene, longer than an ordinary check waits.
 */
async function without3D(page: Page) {
  await page.addInitScript(() => {
    const real = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      return type.startsWith("webgl") ? null : Reflect.apply(real, this, [type, ...rest]);
    } as typeof real;
  });
}

// The regular page. The planet at "/" has its own tests in planet.spec.ts and planet-walk.spec.ts.
test.describe("page", () => {
  test("loads without errors and starts the 3D", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
      // Vercel Analytics and Speed Insights only exist on Vercel; under `next start` their
      // scripts (under /_vercel/) 404. Chrome leaves the URL out of the 404 message, so check
      // where it came from too.
      const vercel = `${m.text()} ${m.location().url}`.includes("/_vercel/");
      if (m.type() === "error" && !vercel) errors.push(m.text());
    });

    await page.goto("/site");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Hi, I'm Hanna");
    // The shared WebGL canvas marks the page once the 3D portrait has taken over.
    await expect(page.locator("html")).toHaveAttribute("data-portrait", "3d", { timeout: 30_000 });
    await scrollThrough(page);
    expect(errors).toEqual([]);
  });

  test("never scrolls sideways", async ({ page }) => {
    await page.goto("/site");
    await scrollThrough(page);
    // Give the closing robot time to walk in; its speech bubble once widened the page.
    await page.waitForTimeout(2000);
    const { scrollWidth, innerWidth } = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(scrollWidth).toBeLessThanOrEqual(innerWidth);
  });

  test("Night shift switches the theme and remembers it", async ({ page }) => {
    await page.goto("/site");
    const html = page.locator("html");
    const toggle = page.getByRole("button", { name: "Night shift (dark mode)" });
    const before = await html.getAttribute("data-theme");
    await toggle.click();
    const after = before === "dark" ? "light" : "dark";
    await expect(html).toHaveAttribute("data-theme", after);
    await page.reload();
    await expect(html).toHaveAttribute("data-theme", after);
  });

  test("build-a-bot assembles itself", async ({ page }) => {
    await page.goto("/site");
    await page.locator("#build").scrollIntoViewIfNeeded();
    await page.getByRole("button", { name: "Build it for me" }).click();
    await expect(page.locator("#build [aria-live]")).toContainText("Built!", { timeout: 15_000 });
    await expect(page.getByRole("button", { name: "Build it again" })).toBeVisible();
  });

  test("Copy email puts the address on the clipboard", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await without3D(page);
    await page.goto("/site");
    await page.locator("#closing").scrollIntoViewIfNeeded();
    await page.getByRole("button", { name: "Copy email" }).click();
    await expect(page.getByRole("button", { name: "Email copied" })).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("hannafrangi.hf@gmail.com");
  });

  test("the CV downloads", async ({ request }) => {
    const res = await request.get("/HannaAlFrangi-CV.pdf");
    expect(res.ok()).toBe(true);
    expect(res.headers()["content-type"]).toContain("pdf");
  });
});

test.describe("reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("every Works card is on screen", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "Phones stack the cards vertically anyway");
    await page.goto("/site");
    const cards = page.locator("#works article");
    await expect(cards).toHaveCount(4);
    for (const card of await cards.all()) {
      await card.scrollIntoViewIfNeeded();
      const box = await card.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(page.viewportSize()!.width);
    }
  });
});

test.describe("without WebGL", () => {
  test("the page still works, with flat screens in place of the 3D", async ({ page }) => {
    await without3D(page);
    await page.goto("/site");
    await expect(page.locator("html")).toHaveAttribute("data-gl", "none", { timeout: 30_000 });
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.locator(".portrait-fallback").first()).toHaveCSS("opacity", "1");

    const flat = page.locator("#work .flat-screens img").first();
    await flat.scrollIntoViewIfNeeded();
    await expect(flat).toBeVisible();
    await expect.poll(() => flat.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);

    // A drag game with nothing to drag would be a dead end.
    await expect(page.locator("#build")).toBeHidden();
    await expect(page.getByRole("button", { name: "Copy email" })).toBeVisible();
  });
});

test.describe("layout between phone and desktop", () => {
  test.beforeEach(({}, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "Sets its own window sizes");
  });

  for (const [name, width, height] of [
    ["tablet", 820, 1180],
    ["landscape tablet", 1024, 768],
    ["small laptop", 1366, 650],
    ["very short window", 1280, 520],
  ] as const) {
    test(`nothing hides under the nav on a ${name}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await without3D(page);
      await page.goto("/site");
      const nav = (await page.locator("header nav").boundingBox())!;
      const navBottom = nav.y + nav.height;

      // The pitch shows once: beside the portrait, or under the title.
      await expect(page.getByText("I build web and mobile apps").filter({ visible: true })).toHaveCount(1);

      const pinned = await page.evaluate(() => getComputedStyle(document.querySelector("#work > div")!).position === "sticky");
      expect(pinned).toBe(width >= 1024 && height >= 600);
      if (!pinned) return;

      // While pinned there's no scrolling to what doesn't fit, so all of it has to.
      for (const [section, parts] of [
        ["#work", "#featured-title, #work .clay"],
        ["#works", "#works article"],
      ]) {
        await page.locator(section).evaluate((el) =>
          window.scrollTo({ top: el.getBoundingClientRect().top + scrollY + (el.clientHeight - innerHeight) / 2, behavior: "instant" }),
        );
        for (const part of await page.locator(parts).all()) {
          // Even without WebGL, a machine with no GPU can take seconds to draw a new section, and
          // the page answers nothing until it has.
          await expect
            .poll(async () => (await part.boundingBox())!.y, { message: `${section} clears the nav`, timeout: 30_000 })
            .toBeGreaterThanOrEqual(navBottom);
          const box = (await part.boundingBox())!;
          expect(box.y + box.height).toBeLessThanOrEqual(height);
        }
      }
    });
  }
});

test.describe("finding your way", () => {
  test("the nav marks the section you're in", async ({ page }, testInfo) => {
    await page.goto("/site");
    const phone = testInfo.project.name === "phone";
    const current = page.locator("header [aria-current]");
    for (const [id, label] of [["work", "Work"], ["works", "Work"], ["toolkit", "Toolkit"]]) {
      await page.locator(`#${id}`).evaluate((el) =>
        window.scrollTo({ top: el.getBoundingClientRect().top + scrollY, behavior: "instant" }),
      );
      if (phone) await page.getByRole("button", { name: /menu/i }).click();
      // It updates with the next frame, which a software GPU can hold up while a scene compiles.
      await expect(current.filter({ visible: true })).toHaveText(label, { timeout: 30_000 });
      if (phone) await page.keyboard.press("Escape");
    }
  });

  test("a wrong address gets a 404 with a way back", async ({ page }) => {
    const res = await page.goto("/no-such-page");
    expect(res?.status()).toBe(404);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Lost in orbit");
    await page.getByRole("link", { name: "Go to the homepage" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Hi, I'm Hanna");
  });

  test("project captures wait until you scroll towards them", async ({ page }) => {
    const captures: string[] = [];
    page.on("request", (r) => {
      if (/textures\/(thebooker|sms-cleaning|homeroots)/.test(r.url())) captures.push(r.url());
    });
    await page.goto("/site");
    await expect(page.locator("html")).toHaveAttribute("data-portrait", "3d", { timeout: 30_000 });
    await page.waitForTimeout(500);
    expect(captures).toEqual([]);
    await page.locator("#works").scrollIntoViewIfNeeded();
    await expect.poll(() => captures.length).toBeGreaterThan(0);
  });
});

test.describe("after midnight", () => {
  test("shows the late-night badge, and it can be dismissed", async ({ page }) => {
    await page.clock.setFixedTime(new Date(2026, 9, 7, 1, 30));
    await page.goto("/site");
    const badge = page.getByRole("complementary", { name: "Late-night note" });
    await expect(badge).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("data-midnight", "");
    await badge.getByRole("button", { name: "Dismiss" }).click();
    await expect(badge).toBeHidden();
  });

  test("stays hidden in the daytime", async ({ page }) => {
    await page.clock.setFixedTime(new Date(2026, 9, 7, 14, 0));
    await page.goto("/site");
    await page.waitForTimeout(1000);
    await expect(page.getByRole("complementary", { name: "Late-night note" })).toHaveCount(0);
  });
});

test.describe("SEO and security", () => {
  test("robots, sitemap and llms.txt are served", async ({ request }) => {
    const robots = await request.get("/robots.txt");
    expect(robots.ok()).toBe(true);
    expect(await robots.text()).toMatch(/Sitemap:/i);

    const sitemap = await request.get("/sitemap.xml");
    expect(sitemap.ok()).toBe(true);
    expect(await sitemap.text()).toContain("<urlset");

    const llms = await request.get("/llms.txt");
    expect(llms.ok()).toBe(true);
    expect(await llms.text()).toContain("# Hanna Al Frangi");
  });

  for (const path of ["/", "/site"]) {
    test(`JSON-LD on ${path} is valid and describes Hanna`, async ({ request }) => {
      const html = await (await request.get(path)).text();
      const raw = /<script type="application\/ld\+json">(.*?)<\/script>/.exec(html)?.[1];
      const data = JSON.parse(raw ?? "{}");
      const person = data["@graph"].find((n: { "@type": string }) => n["@type"] === "Person");
      expect(person.name).toBe("Hanna Al Frangi");
      expect(html).toContain(`<link rel="canonical" href="`);
    });
  }

  test("security headers are sent", async ({ request }) => {
    const headers = (await request.get("/")).headers();
    expect(headers["content-security-policy"]).toContain("object-src 'none'");
    expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");
    expect(headers["x-frame-options"]).toBe("DENY");
    expect(headers["x-content-type-options"]).toBe("nosniff");
  });
});

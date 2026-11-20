import { expect, test } from "@playwright/test";

test("digging advances beyond the old limit and still swings at the edge", async ({ page }) => {
  await page.goto("/login");
  await page.evaluate(async () => {
    const path = "/tests/e2e/fixtures/minigame.tsx";
    const fixture: typeof import("./fixtures/minigame") = await import(/* @vite-ignore */ path);
    fixture.mount("digging");
  });
  const tunnel = page.locator('.jamboreeDigTunnel[data-player="1"]');
  const tool = tunnel.locator(".jamboreeSceneDigTool");
  await expect(page.locator("body")).toHaveAttribute("data-fixture-dig-ready", "true");
  const advance = async (count: number) => {
    await page.evaluate((clicks) => {
      for (let i = 0; i < clicks; i += 1) {
        window.dispatchEvent(new CustomEvent("fixture-dig-score", { detail: 0 }));
      }
    }, count);
  };
  await advance(70);
  await expect(tunnel.locator(".jamboreeDigTunnelDepth")).toHaveAttribute("width", "296.75");
  await advance(12);
  const widthAt82 = Number(await tunnel.locator(".jamboreeDigTunnelDepth").getAttribute("width"));
  expect(widthAt82).toBeCloseTo(275 + (87 * 22) / 52);
  await tool.evaluate((element) => element.setAttribute("data-before-click", "yes"));
  await advance(1);
  await expect(tool).not.toHaveAttribute("data-before-click");
  await expect(page.getByLabel("Player minigame scores").locator("strong").first()).toHaveText(
    "83",
  );
  await advance(3);
  const widthAt86 = Number(await tunnel.locator(".jamboreeDigTunnelDepth").getAttribute("width"));
  expect(widthAt86).toBeGreaterThan(widthAt82);
  expect(widthAt86).toBeLessThan(362);
  await tool.evaluate((element) => {
    const animation = element.getAnimations()[0];
    animation.pause();
    animation.currentTime = 80;
  });
  const bounds = await tool.evaluate((element) => {
    if (!(element instanceof SVGElement) || !element.ownerSVGElement)
      throw new Error("Missing SVG");
    const matrix = element.ownerSVGElement.getScreenCTM();
    if (!matrix) throw new Error("Missing SVG transform");
    const box = element.getBoundingClientRect();
    return {
      rotate: getComputedStyle(element).rotate,
      inside:
        box.left >= matrix.e &&
        box.right <= matrix.e + 400 * matrix.a &&
        box.top >= matrix.f &&
        box.bottom <= matrix.f + 180 * matrix.d,
    };
  });
  expect(bounds).toEqual({ rotate: "-12deg", inside: true });
});

test("lumber moves left while the cylinder's bark rolls", async ({ page }) => {
  await page.goto("/login");
  await page.evaluate(async () => {
    const path = "/tests/e2e/fixtures/minigame.tsx";
    const fixture: typeof import("./fixtures/minigame") = await import(/* @vite-ignore */ path);
    fixture.mount("lumber-tumble");
  });

  const log = page.locator(".jamboreeRollingLog");
  const bark = log.locator(".jamboreeLogBark");
  await expect(log.locator("ellipse")).toHaveCount(3);
  await expect(bark).toHaveCSS("animation-name", "jamboreeLogRoll");
  const start = await log.getAttribute("transform");
  const barkStart = await bark.evaluate((element) => getComputedStyle(element).transform);
  await expect.poll(() => log.getAttribute("transform")).not.toBe(start);
  await expect
    .poll(() => bark.evaluate((element) => getComputedStyle(element).transform))
    .not.toBe(barkStart);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(bark).toHaveCSS("animation-name", "none");
});

test("the log disappears after a delayed wave and returns with the next update", async ({
  page,
}) => {
  const now = new Date("2025-01-01T00:00:00Z");
  await page.clock.install({ time: now });
  await page.clock.pauseAt(now);
  await page.goto("/login");
  await page.evaluate(async () => {
    const path = "/tests/e2e/fixtures/minigame.tsx";
    const fixture: typeof import("./fixtures/minigame") = await import(/* @vite-ignore */ path);
    fixture.mount("lumber-tumble");
  });
  const log = page.locator(".jamboreeRollingLog");
  await expect(log).toBeVisible();
  await page.clock.runFor(3000);
  await expect(log).toBeHidden();
  await page.evaluate(() => window.dispatchEvent(new Event("fixture-lumber-wave")));
  await expect(log).toHaveAttribute("data-wave", "1");
  await expect(log).toBeVisible();
  await page.clock.runFor(500);
  const stalledPosition = await log.getAttribute("transform");
  await page.clock.runFor(500);
  await expect(log).toHaveAttribute("transform", stalledPosition!);
});

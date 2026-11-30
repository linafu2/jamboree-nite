import { expect, test } from "@playwright/test";

test("host reveals both bonuses, final rankings, and superstar stats", async ({ page }) => {
  await page.goto("/login");
  await page.evaluate(async () => {
    const path = "/tests/e2e/fixtures/finale.tsx";
    const fixture: typeof import("./fixtures/finale") = await import(/* @vite-ignore */ path);
    fixture.mount();
  });
  await page.getByRole("button", { name: "Start playing" }).click();
  await expect(page.getByRole("heading", { name: "Pre-Bonus Standings" })).toBeVisible();
  const rows = page.getByLabel("Pre-bonus standings").locator("li");
  await expect(rows.nth(0)).toContainText("Bot 1");
  await expect(rows.nth(1)).toContainText("Bot 2");
  await page.getByRole("button", { name: "Reveal first bonus star" }).click();
  await expect(page.getByText("Minigame Star", { exact: true })).toBeVisible();
  await expect(page.getByText("+1 star: Bot 2, Bot 3", { exact: false })).toBeVisible();
  await expect(page.getByLabel("Current standings").locator("li").first()).toContainText("Bot 2");
  await page.getByRole("button", { name: "Reveal second bonus star" }).click();
  await expect(page.getByText("Eventful Star", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Show final standings" }).click();
  await expect(page.getByLabel("Current standings").locator("li").first()).toContainText("Bot 3");
  await page.getByRole("button", { name: "Show superstar podium" }).click();
  await expect(page.getByRole("heading", { name: "Superstar Podium" })).toBeVisible();
  await expect(page.locator(".jamboreePodium")).toContainText("Bot 3");
  await page.getByRole("button", { name: "Show match stats" }).click();
  await expect(page.getByLabel("Match stats")).toContainText(
    "2 minigame wins, 30 spaces traveled, 3 blue, 2 red",
  );
});

test("non-hosts can watch but cannot advance", async ({ page }) => {
  await page.goto("/login");
  await page.evaluate(async () => {
    const path = "/tests/e2e/fixtures/finale.tsx";
    const fixture: typeof import("./fixtures/finale") = await import(/* @vite-ignore */ path);
    fixture.mount(false);
  });
  await page.getByRole("button", { name: "Start playing" }).click();

  await expect(page.getByText("Waiting for the host to continue.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Reveal first bonus star" })).toHaveCount(0);
});

test("players tied on stars and coins share the superstar podium", async ({ page }) => {
  await page.goto("/login");
  await page.evaluate(async () => {
    const path = "/tests/e2e/fixtures/finale.tsx";
    const fixture: typeof import("./fixtures/finale") = await import(/* @vite-ignore */ path);
    fixture.mount(true, true);
  });
  await page.getByRole("button", { name: "Start playing" }).click();
  await page.getByRole("button", { name: "Reveal first bonus star" }).click();
  await page.getByRole("button", { name: "Reveal second bonus star" }).click();
  await page.getByRole("button", { name: "Show final standings" }).click();
  await page.getByRole("button", { name: "Show superstar podium" }).click();
  await expect(page.locator(".jamboreePodium")).toContainText("Shared Superstars");
  await expect(page.locator(".jamboreePodium")).toContainText("Bot 2 & Bot 3");
  await expect(page.locator(".jamboreeFinaleStandings .is-champion")).toHaveCount(2);
});

test("finale controls remain usable on a compact screen with reduced motion", async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 600 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/login");
  await page.evaluate(async () => {
    const path = "/tests/e2e/fixtures/finale.tsx";
    const fixture: typeof import("./fixtures/finale") = await import(/* @vite-ignore */ path);
    fixture.mount();
  });
  await page.getByRole("button", { name: "Start playing" }).click();
  await page.getByRole("button", { name: "Reveal first bonus star" }).click();
  const card = page.locator(".jamboreeBonusCard");
  await expect(card).toHaveCSS("animation-name", "none");
  const button = page.getByRole("button", { name: "Reveal second bonus star" });
  await expect(button).toBeInViewport();
  await button.click();
  await page.getByRole("button", { name: "Show final standings" }).click();
  await page.getByRole("button", { name: "Show superstar podium" }).click();
  await expect(page.getByRole("button", { name: "Show match stats" })).toBeInViewport();
});

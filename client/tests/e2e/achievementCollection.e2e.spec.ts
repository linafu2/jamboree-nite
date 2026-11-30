import { test, expect, type Page } from "@playwright/test";
import { logInUser } from "./testUtils.ts";

/** Logs in and opens the player's own achievement collection from their profile */
async function openCollection(page: Page, username: string, password: string) {
  await logInUser(page, username, password);
  await page.getByRole("button", { name: "View Profile" }).click();
  await page.waitForURL(`/profile/${username}`);
  await page.getByRole("link", { name: "View full collection" }).click();
  await page.waitForURL(`/profile/${username}/achievements`);
}

/** The collection's card for one achievement */
const card = (page: Page, name: string) =>
  page
    .getByRole("list", { name: "Achievement collection" })
    .getByRole("listitem")
    .filter({ has: page.getByRole("heading", { name, exact: true }) });

// user0 has unlocked First Win, Hot Streak, and Social Butterfly, and has played 11 matches
test.describe("The achievement collection page", () => {
  test.beforeEach(async ({ page }) => {
    await openCollection(page, "user0", "pwd0000");
  });

  test("should be reachable from the profile, and link back to it", async ({ page }) => {
    await expect(
      page.getByRole("heading", { name: "Achievements for The Knight Of Games" }),
    ).toBeVisible();
    await page.getByRole("link", { name: "Back to profile" }).click();
    await page.waitForURL("/profile/user0");
  });

  test("should show overall progress", async ({ page }) => {
    await expect(page.getByText("3 of 6 unlocked")).toBeVisible();
    await expect(page.getByRole("progressbar", { name: "Achievements unlocked" })).toHaveJSProperty(
      "value",
      3,
    );
  });

  test("should show every achievement in the catalog, in order", async ({ page }) => {
    await expect(
      page.getByRole("list", { name: "Achievement collection" }).getByRole("listitem"),
    ).toHaveText([
      /First Win/,
      /Hot Streak/,
      /Veteran/,
      /Social Butterfly/,
      /Winner/,
      /Customizer/,
    ]);
  });

  test("should show an unlocked achievement with its date, requirement, and progress", async ({
    page,
  }) => {
    const firstWin = card(page, "First Win");
    await expect(firstWin).toContainText(/Unlocked [A-Z][a-z]{2} \d{1,2}, \d{4}/);
    await expect(firstWin).not.toContainText("Locked");
    await expect(firstWin).toContainText("Requirement: Win 1 match.");
    await expect(firstWin).toContainText("1 / 1 wins · 100%");
    await expect(firstWin).toContainText("Reward: Confetti decoration");

    await expect(card(page, "Hot Streak")).toContainText("3 / 3 wins in a row · 100%");
    await expect(card(page, "Social Butterfly")).toContainText("5 / 5 friends · 100%");
  });

  test("should show a locked achievement with its requirement and progress so far", async ({
    page,
  }) => {
    const veteran = card(page, "Veteran");
    await expect(veteran).toContainText("Locked");
    await expect(veteran).not.toContainText("Unlocked");
    await expect(veteran).toContainText("Requirement: Complete 25 matches.");
    await expect(veteran).toContainText("11 / 25 matches played · 44%");
    await expect(
      veteran.getByRole("progressbar", { name: "Veteran progress: 11 of 25" }),
    ).toHaveJSProperty("value", 11);
    await expect(veteran).toContainText('Reward: "Veteran" title, Snowfall decoration');

    const winner = card(page, "Winner");
    await expect(winner).toContainText("Locked");
    await expect(winner).toContainText("0 / 1 tournaments won · 0%");
    await expect(winner).toContainText(
      'Reward: "Winner" title, a profile badge, Bubbles decoration',
    );
  });

  test("should mark locked and unlocked cards differently", async ({ page }) => {
    await expect(card(page, "First Win")).toHaveClass(/unlocked/);
    await expect(card(page, "Veteran")).toHaveClass(/locked/);
    await expect(card(page, "Veteran")).not.toHaveClass(/unlocked/);
  });

  test("should filter to unlocked or locked achievements", async ({ page }) => {
    const items = page.getByRole("list", { name: "Achievement collection" }).getByRole("listitem");
    const filter = (name: string) => page.getByRole("button", { name, exact: true });

    await filter("Unlocked (3)").click();
    await expect(filter("Unlocked (3)")).toHaveAttribute("aria-pressed", "true");
    await expect(items).toHaveText([/First Win/, /Hot Streak/, /Social Butterfly/]);

    await filter("Locked (3)").click();
    await expect(filter("Locked (3)")).toHaveAttribute("aria-pressed", "true");
    await expect(items).toHaveText([/Veteran/, /Winner/, /Customizer/]);

    await filter("All (6)").click();
    await expect(items).toHaveCount(6);
  });
});

// user3 has not unlocked anything
test.describe("An empty achievement collection", () => {
  test("should say so when filtering to unlocked achievements", async ({ page }) => {
    await openCollection(page, "user3", "pwd3333");
    await expect(page.getByText("0 of 6 unlocked")).toBeVisible();

    await page.getByRole("button", { name: "Unlocked (0)", exact: true }).click();
    await expect(page.getByText("No achievements unlocked yet.")).toBeVisible();
    await expect(page.getByRole("list", { name: "Achievement collection" })).toHaveCount(0);
  });
});

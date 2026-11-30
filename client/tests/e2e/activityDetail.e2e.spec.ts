import { test, expect, type Page } from "@playwright/test";
import { logInUser } from "./testUtils.ts";

// user0's newest seeded game is a Nim win against Sénior Dos: their 11th game and 9th win

/** Logs in as user0 and opens their profile */
async function openProfile(page: Page) {
  await logInUser(page, "user0", "pwd0000");
  await page.getByRole("button", { name: "View Profile" }).click();
  await page.waitForURL("/profile/user0");
}

/** Opens user0's newest game from the profile's recent activity */
async function openNewestGame(page: Page) {
  await openProfile(page);
  await page
    .getByRole("region", { name: "Recent activity" })
    .getByRole("listitem")
    .first()
    .getByRole("link", { name: /^Details for / })
    .click();
  await page.waitForURL(/\/profile\/user0\/activity\//);
}

test.describe("A game's details page", () => {
  test("should show the game's result, opponent, and place in the player's history", async ({
    page,
  }) => {
    await openNewestGame(page);
    await expect(
      page.getByRole("heading", { name: "Game details for The Knight Of Games" }),
    ).toBeVisible();

    const header = page.locator(".activityHeader");
    await expect(header.locator(".resultBadge")).toHaveText("Win");
    await expect(header.locator(".activityHeaderTitle")).toHaveText("Nim vs Sénior Dos");
    await expect(header.getByRole("link", { name: "Sénior Dos" })).toBeVisible();
    await expect(header.locator(".positionChip").first()).toHaveText("11th game");
    await expect(header.locator(".positionChip").last()).toContainText("Nim game");
  });

  test("should chart the game's results against the player's averages", async ({ page }) => {
    await openNewestGame(page);
    const results = page.getByRole("region", { name: "Results" });
    await expect(
      results.getByRole("group", { name: "This game's results and your averages" }),
    ).toBeVisible();
    await expect(results).toContainText("Your average over");
    await expect(results).toContainText("Nim");
  });

  test("should show how the game changed the player's statistics", async ({ page }) => {
    await openNewestGame(page);
    const impact = page.getByRole("region", { name: "How this game changed your statistics" });

    // "Overall" comes first, so the first tile with each name is the overall one
    const played = impact.getByRole("group", { name: "Games played" });
    await expect(played.locator(".statValue")).toHaveText("11");
    await expect(played).toContainText("from 10");
    await expect(played.locator(".changeBadge")).toContainText("+1");

    const wins = impact.getByRole("group", { name: "Wins" }).first();
    await expect(wins.locator(".statValue")).toHaveText("9");
    await expect(wins).toContainText("from 8");
    await expect(wins.locator(".changeBadge")).toHaveClass(/good/);

    const losses = impact.getByRole("group", { name: "Losses" });
    await expect(losses.locator(".changeBadge")).toHaveText("No change");

    // And the Nim tiles
    await expect(impact.getByRole("heading", { name: "Nim", exact: true })).toBeVisible();
  });

  test("should link back to the activity history", async ({ page }) => {
    await openNewestGame(page);
    await page.getByRole("link", { name: "Back to activity history" }).click();
    await page.waitForURL("/profile/user0/history");
  });

  test("should open from the Statistics page's activity results", async ({ page }) => {
    await openProfile(page);
    await page.getByRole("link", { name: "View charts and comparisons" }).click();
    await page.waitForURL("/profile/user0/statistics");

    await page
      .getByRole("region", { name: "Activity results" })
      .getByRole("link", { name: "Open this game's page →" })
      .click();
    await page.waitForURL(/\/profile\/user0\/activity\//);
    await expect(page.locator(".activityHeader")).toBeVisible();
  });
});

import { test, expect, type Locator, type Page } from "@playwright/test";
import { logInUser } from "./testUtils.ts";

const DAY_MS = 24 * 60 * 60 * 1000;

/** The UTC date, like "2026-01-31", of the given number of days ago */
function dateDaysAgo(days: number): string {
  return new Date(Date.now() - days * DAY_MS).toISOString().slice(0, 10);
}

/** Log in, open your profile, and follow its link to the statistics page */
async function openStatistics(page: Page, username: string, password: string) {
  await logInUser(page, username, password);
  await page.getByRole("link", { name: "Profile", exact: true }).click();
  await page.waitForURL(`/profile/${username}`);
  await page.getByRole("link", { name: "View charts and comparisons" }).click();
  await page.waitForURL(`/profile/${username}/statistics`);
}

/** The three cells of a comparison table row: period A, period B, and the change */
function comparisonRow(section: Locator, label: string): Locator {
  return section.getByRole("row").filter({ hasText: new RegExp(`^${label}`) });
}

test.describe("The statistics page", () => {
  test.beforeEach(async ({ page }) => {
    await openStatistics(page, "user0", "pwd0000");
  });

  test("should be reachable from the profile and have all three sections", async ({ page }) => {
    await expect(
      page.getByRole("heading", { name: "Statistics for The Knight Of Games" }),
    ).toBeVisible();
    await expect(page.getByRole("heading", { name: "Statistic over time" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Compare time periods" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Activity results" })).toBeVisible();

    await page.getByRole("link", { name: "Back to profile" }).click();
    await page.waitForURL("/profile/user0");
  });
});

test.describe("The statistic over time chart", () => {
  let trend: Locator;

  test.beforeEach(async ({ page }) => {
    await openStatistics(page, "user0", "pwd0000");
    trend = page.getByRole("region", { name: "Statistic over time" });
  });

  test("should chart wins per day and describe a point when it is hovered", async ({ page }) => {
    const points = trend.getByRole("group", { name: "wins per day" }).getByRole("button");
    // The seeded matches span 12 days, and days with no games are still points
    await expect(points.first()).toBeVisible();
    expect(await points.count()).toBeGreaterThanOrEqual(12);

    await expect(trend.getByRole("status")).toContainText("Hover over");
    await points.first().hover();
    await expect(trend.getByRole("status")).toContainText(
      "Wins 1. 1 game (1 win, 0 losses, 0 draws) in this period.",
    );

    // Tabbing to a point shows its details too
    await points.nth(1).focus();
    await expect(trend.getByRole("status")).toContainText("Wins 1.");
    await page.keyboard.press("Tab");
    await expect(trend.getByRole("status")).toContainText("Wins");
  });

  test("should change the statistic, the grouping, and keep a running total", async () => {
    await trend.getByLabel("Statistic", { exact: true }).selectOption("winRate");
    await trend.getByLabel("Group by", { exact: true }).selectOption("week");
    await trend.getByRole("checkbox", { name: "Running total" }).check();

    const chart = trend.getByRole("group", { name: "Running total of win rate per week" });
    const points = chart.getByRole("button");
    expect(await points.count()).toBeLessThanOrEqual(4);
    // 9 wins in 11 games
    await expect(points.last()).toHaveAttribute("aria-label", /Win rate 82% so far/);

    // Each point still says how many games its own week had
    await points.last().click();
    await expect(trend.getByRole("status")).toContainText("Win rate 82% so far");
    await expect(trend.getByRole("status")).toContainText("0 games (0 wins, 0 losses, 0 draws)");
  });

  test("should chart a single game", async () => {
    await trend.getByLabel("Game", { exact: true }).selectOption("guess");
    await trend.getByRole("checkbox", { name: "Running total" }).check();

    // Of the 2 games of Number Guesser, user0 won 1
    const points = trend.getByRole("group", { name: "Running total of wins per day" });
    await expect(points.getByRole("button").last()).toHaveAttribute(
      "aria-label",
      /Wins 1 so far\./,
    );
  });

  test("should limit the chart to a recent time range", async () => {
    await trend.getByLabel("Time range", { exact: true }).selectOption("7");
    const points = trend.getByRole("group", { name: "wins per day" }).getByRole("button");
    await expect(points.first()).toBeVisible();
    // The seeded matches are all more than a week old, so nothing was won, but each day is a point
    expect(await points.count()).toBeGreaterThanOrEqual(7);
    expect(await points.count()).toBeLessThanOrEqual(8);
    await points.last().hover();
    await expect(trend.getByRole("status")).toContainText("0 games");
  });
});

test.describe("The time period comparison", () => {
  let comparison: Locator;

  test.beforeEach(async ({ page }) => {
    await openStatistics(page, "user0", "pwd0000");
    comparison = page.getByRole("region", { name: "Compare time periods" });
  });

  test("should compare the last 7 days with the 7 days before", async () => {
    // Period A holds the seeded matches from 13 to 9 days ago; period B is empty
    const played = comparisonRow(comparison, "Games played").getByRole("cell");
    await expect(played.nth(0)).toHaveText("5");
    await expect(played.nth(1)).toHaveText("0");
    await expect(played.nth(2)).toHaveText("-5");

    const wins = comparisonRow(comparison, "Wins").getByRole("cell");
    await expect(wins.nth(0)).toHaveText("4");
    await expect(wins.nth(1)).toHaveText("0");

    const rate = comparisonRow(comparison, "Win rate").getByRole("cell");
    await expect(rate.nth(0)).toHaveText("80%");
    await expect(rate.nth(1)).toHaveText("—");
    await expect(rate.nth(2)).toHaveText("—");

    // The moves and duration that the seeded matches report are averaged too
    await expect(comparison.getByRole("rowheader", { name: "Moves (average)" })).toBeVisible();
  });

  test("should compare the last 30 days with the 30 days before", async () => {
    await comparison.getByLabel("Comparison", { exact: true }).selectOption("30");
    const played = comparisonRow(comparison, "Games played").getByRole("cell");
    await expect(played.nth(0)).toHaveText("0");
    await expect(played.nth(1)).toHaveText("11");
    await expect(played.nth(2)).toHaveText("+11");
    await expect(comparisonRow(comparison, "Win rate").getByRole("cell").nth(1)).toHaveText("82%");

    await comparison.getByLabel("Game to compare", { exact: true }).selectOption("guess");
    await expect(played.nth(1)).toHaveText("2");
    await expect(comparisonRow(comparison, "Wins").getByRole("cell").nth(1)).toHaveText("1");
  });

  test("should compare two custom periods", async () => {
    await comparison.getByLabel("Comparison", { exact: true }).selectOption("custom");
    await expect(comparison.getByText("Choose a start and end date")).toBeVisible();

    // Period A covers the matches from 20 to 16 days ago, period B those from 15 to 9 days ago
    await comparison.getByLabel("Period A start").fill(dateDaysAgo(20));
    await comparison.getByLabel("Period A end").fill(dateDaysAgo(16));
    await comparison.getByLabel("Period B start").fill(dateDaysAgo(15));
    await expect(comparison.getByText("Choose a start and end date")).toBeVisible();
    await comparison.getByLabel("Period B end").fill(dateDaysAgo(9));

    const played = comparisonRow(comparison, "Games played").getByRole("cell");
    await expect(played.nth(0)).toHaveText("5");
    await expect(played.nth(1)).toHaveText("6");
    await expect(played.nth(2)).toHaveText("+1");
    const wins = comparisonRow(comparison, "Wins").getByRole("cell");
    await expect(wins.nth(0)).toHaveText("4");
    await expect(wins.nth(1)).toHaveText("5");
  });

  test("should show the two periods side by side and describe a row when it is hovered", async () => {
    await comparison.getByLabel("Comparison", { exact: true }).selectOption("30");
    const bars = comparison.getByRole("group", { name: "Period A and period B side by side" });
    await bars.getByRole("listitem").filter({ hasText: "Wins" }).hover();
    await expect(comparison.getByRole("status")).toContainText("Wins: Period A 0, Period B 9");
  });
});

test.describe("The activity results chart", () => {
  test("should chart one activity's results against the player's averages", async ({ page }) => {
    await openStatistics(page, "user0", "pwd0000");
    const results = page.getByRole("region", { name: "Activity results" });
    const bars = results.getByRole("group", { name: "This game's results and your averages" });

    // The most recent activity is chosen at first: the seeded Nim match with 15 moves
    await expect(bars.getByRole("listitem", { name: /^Moves:/ })).toBeVisible();
    await expect(bars.getByRole("listitem", { name: /^Duration seconds:/ })).toBeVisible();
    await bars.getByRole("listitem", { name: /^Moves:/ }).hover();
    await expect(results.getByRole("status")).toContainText(
      "Moves: This game 15, Your average over 9 Nim games",
    );

    // The one before it had 14 moves
    await results.getByLabel("Activity", { exact: true }).selectOption({ index: 1 });
    await bars.getByRole("listitem", { name: /^Moves:/ }).hover();
    await expect(results.getByRole("status")).toContainText("Moves: This game 14,");
  });
});

test.describe("A player with no activity", () => {
  test("should see empty states instead of charts", async ({ page }) => {
    await openStatistics(page, "user3", "pwd3333");
    await expect(page.getByText("No games to chart in this time range.")).toBeVisible();
    await expect(page.getByText("No games in either period.")).toBeVisible();
    await expect(page.getByText("No activity yet.")).toBeVisible();
  });
});

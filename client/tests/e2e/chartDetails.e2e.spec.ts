import { test, expect, type Locator, type Page } from "@playwright/test";
import { logInUser } from "./testUtils.ts";

/** Log in, open your profile, and follow its link to the statistics page */
async function openStatistics(page: Page, username: string, password: string) {
  await logInUser(page, username, password);
  await page.getByRole("link", { name: "Profile", exact: true }).click();
  await page.waitForURL(`/profile/${username}`);
  await page.getByRole("link", { name: "View charts and comparisons" }).click();
  await page.waitForURL(`/profile/${username}/statistics`);
}

test.describe("The statistic over time chart's drawing", () => {
  let trend: Locator;

  test.beforeEach(async ({ page }) => {
    await openStatistics(page, "user0", "pwd0000");
    trend = page.getByRole("region", { name: "Statistic over time" });
  });

  test("should skip days with no games on a win rate chart and break the line there", async () => {
    await trend.getByLabel("Statistic", { exact: true }).selectOption("winRate");
    const chart = trend.getByRole("group", { name: "win rate per day" });

    // user0 played on 11 different days, with a gap 14 days ago and none since 9 days ago.
    // A win rate does not exist on a day with no games, so those days have no point
    await expect(chart.getByRole("button")).toHaveCount(11);
    // The gap splits the line into the days before it and the days after it
    await expect(chart.locator("path.chartLine")).toHaveCount(2);
  });

  test("should draw one connected line when every day has a value", async () => {
    // Wins per day are 0 on days with no wins, not missing
    const chart = trend.getByRole("group", { name: "wins per day" });
    await expect(chart.getByRole("button").first()).toBeVisible();
    await expect(chart.locator("path.chartLine")).toHaveCount(1);
  });

  test("should label the win rate axis from 0% to 100%", async () => {
    await trend.getByLabel("Statistic", { exact: true }).selectOption("winRate");
    const chart = trend.getByRole("group", { name: "win rate per day" });
    const labels = chart.locator("text.axisLabel").filter({ hasText: /%$/ });
    await expect(labels).toHaveText(["0%", "25%", "50%", "75%", "100%"]);
  });

  test("should label the axis of a small count chart with whole numbers", async () => {
    // user0 never won more than once on a day
    const chart = trend.getByRole("group", { name: "wins per day" });
    const labels = chart.locator("text.axisLabel").filter({ hasText: /^\d+$/ });
    await expect(labels).toHaveText(["0", "1"]);
  });

  test("should make the largest point on a games played chart reach the top of the axis", async () => {
    await trend.getByLabel("Statistic", { exact: true }).selectOption("played");
    await trend.getByLabel("Group by", { exact: true }).selectOption("week");
    await trend.getByRole("checkbox", { name: "Running total" }).check();

    const chart = trend.getByRole("group", { name: "Running total of games played per week" });
    const labels = chart.locator("text.axisLabel").filter({ hasText: /^\d+$/ });
    // 11 games is rounded up to the next multiple of four so the gridlines are whole numbers
    await expect(labels).toHaveText(["0", "3", "6", "9", "12"]);
    await expect(chart.getByRole("button").last()).toHaveAttribute(
      "aria-label",
      /Games played 11 so far/,
    );
  });

  test("should show the same details on a point's tooltip and its label", async () => {
    const point = trend.getByRole("group", { name: "wins per day" }).getByRole("button").first();
    const label = await point.getAttribute("aria-label");
    expect(label).toMatch(/^[A-Z][a-z]{2} \d{1,2}: Wins 1\. 1 game \(1 win, 0 losses, 0 draws\)/);
    await expect(point.locator("title")).toHaveText(label ?? "");
  });

  test("should keep the readout on the last point that was chosen", async ({ page }) => {
    const points = trend.getByRole("group", { name: "wins per day" }).getByRole("button");
    await points.nth(2).click();
    const chosen = await trend.getByRole("status").innerText();
    expect(chosen).not.toContain("Hover over");

    // Moving the mouse away from the chart does not clear it
    await page.getByRole("heading", { name: /^Statistics for/ }).hover();
    await expect(trend.getByRole("status")).toHaveText(chosen);
  });
});

test.describe("The comparison bars", () => {
  test("should draw bars to scale and not divide by zero", async ({ page }) => {
    await openStatistics(page, "user0", "pwd0000");
    const comparison = page.getByRole("region", { name: "Compare time periods" });
    // The last 30 days hold all 11 seeded matches, and the 30 days before hold none
    await comparison.getByLabel("Comparison", { exact: true }).selectOption("30");
    const bars = comparison.getByRole("group", { name: "Period A and period B side by side" });

    // Each bar is as wide as its value is large compared with the larger of the two in its row
    const wins = bars.getByRole("listitem").filter({ hasText: "Wins" });
    await expect(wins.locator(".bar.first")).toHaveAttribute("style", /width: 0%/);
    await expect(wins.locator(".bar.second")).toHaveAttribute("style", /width: 100%/);

    // A row where both values are 0 has two empty bars rather than broken ones
    const draws = bars.getByRole("listitem").filter({ hasText: "Draws" });
    await expect(draws.locator(".bar.first")).toHaveAttribute("style", /width: 0%/);
    await expect(draws.locator(".bar.second")).toHaveAttribute("style", /width: 0%/);
    await expect(draws.locator(".barValue")).toHaveText(["0", "0"]);
  });

  test("should keep the readout on the last row that was chosen", async ({ page }) => {
    await openStatistics(page, "user0", "pwd0000");
    const comparison = page.getByRole("region", { name: "Compare time periods" });
    await comparison.getByLabel("Comparison", { exact: true }).selectOption("30");
    const bars = comparison.getByRole("group", { name: "Period A and period B side by side" });

    await expect(comparison.getByRole("status")).toContainText("Hover over");
    await bars.getByRole("listitem").filter({ hasText: "Losses" }).click();
    await expect(comparison.getByRole("status")).toContainText("Losses: Period A 0, Period B 2");
    await bars.getByRole("listitem").filter({ hasText: "Games played" }).click();
    await expect(comparison.getByRole("status")).toContainText(
      "Games played: Period A 0, Period B 11",
    );
  });
});

test.describe("The activity results chart's choices", () => {
  test("should offer every activity, newest first, with its game, outcome and opponent", async ({
    page,
  }) => {
    await openStatistics(page, "user0", "pwd0000");
    const results = page.getByRole("region", { name: "Activity results" });
    const options = results.getByLabel("Activity", { exact: true }).locator("option");

    await expect(options).toHaveCount(11);
    // The newest seeded match is a Nim win against user2; the oldest a Nim win against user1
    await expect(options.first()).toHaveText(/ · Nim · Win vs /);
    await expect(options.last()).toHaveText(/ · Nim · Win vs /);
    // The loss to user1 in Number Guesser
    await expect(options.filter({ hasText: " · Number Guesser · Loss vs " })).toHaveCount(1);
  });

  test("should chart a game that has different results than a Nim game", async ({ page }) => {
    await openStatistics(page, "user0", "pwd0000");
    const results = page.getByRole("region", { name: "Activity results" });
    await results
      .getByLabel("Activity", { exact: true })
      .selectOption({ label: await guessLoss(results) });

    const bars = results.getByRole("group", { name: "This game's results and your averages" });
    await expect(bars).toBeVisible();
    await bars.getByRole("listitem").first().hover();
    await expect(results.getByRole("status")).toContainText("Your average over 2 Number Guesser");
  });
});

/** The text of the option for user0's loss in Number Guesser */
async function guessLoss(results: Locator): Promise<string> {
  const text = await results
    .getByLabel("Activity", { exact: true })
    .locator("option")
    .filter({ hasText: " · Number Guesser · Loss vs " })
    .innerText();
  return text;
}

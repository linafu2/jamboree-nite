import { test, expect } from "@playwright/test";
import type { StatisticTrend } from "@gamenite/shared";
import { befriend, newPlayer, openDirectChat, sendMessage } from "./testUtils.ts";
import {
  changeJson,
  flushCoverage,
  flushCoverageAfterEach,
  goTo,
  openAs,
} from "./covProfileHelpers.ts";

flushCoverageAfterEach();

test.describe("Signing up with a username that is taken", () => {
  test("should say the user already exists", async ({ page }) => {
    await page.goto("/login");
    await page.getByRole("button", { name: "Create New Account" }).click();
    await page.getByLabel("Username").fill("user0");
    await page.getByLabel("Password", { exact: true }).fill("a-password");
    await page.getByLabel("Confirm Password").fill("a-password");
    await page.getByRole("button", { name: "Sign Up" }).click();
    await expect(page.getByText("User already exists")).toBeVisible();
    await expect(page).toHaveURL(/\/login/);
  });
});

test.describe("The activity history page with nothing to show", () => {
  test("should say when a player has no activity, or none matches the filters", async ({
    page,
  }) => {
    await openAs(page, "user3", "pwd3333", "/profile/user3/history");
    await expect(page.getByText("No activity yet.")).toBeVisible();

    await openAs(page, "user0", "pwd0000", "/profile/user0/history?game=guess");
    await page.getByLabel("Opponent", { exact: true }).fill("nobody");
    await expect(page.getByText("No activities match these filters.")).toBeVisible();
  });

  test("should not search when the dates are the wrong way around", async ({ page }) => {
    await openAs(page, "user0", "pwd0000", "/profile/user0/history");
    await page.getByLabel("From date").fill("2026-05-02");
    await page.getByLabel("To date").fill("2026-05-01");
    await expect(page.getByText("The end date must not be before the start date.")).toBeVisible();
    await expect(page.locator("li.activityItem")).toHaveCount(0);
  });
});

test.describe("The statistic over time chart with a missing value", () => {
  test("should leave a gap in a chart of counts, not plot a zero", async ({ page }) => {
    await openAs(page, "user0", "pwd0000", "/");
    await changeJson<StatisticTrend>(page, "**/api/profile/user0/trend*", (trend) => {
      trend.points[1].value = null;
    });
    await goTo(page, "/profile/user0/statistics");
    const chart = page
      .getByRole("region", { name: "Statistic over time" })
      .getByRole("group", { name: "wins per day" });
    await expect(chart.locator("path.chartLine")).toHaveCount(1);
    await expect(chart.getByRole("button").first()).toBeVisible();
    expect(await chart.locator("g.chartPoint").count()).toBeGreaterThan(2);
  });
});

test.describe("The time that chat messages were sent", () => {
  test("should show when a message was sent", async ({ browser }) => {
    const first = await newPlayer(browser);
    const second = await newPlayer(browser);
    await befriend(first, second);
    await openDirectChat(first.page, second.username);
    await sendMessage(first.page, "hello at some time");
    await expect(first.page.getByText("hello at some time", { exact: true })).toBeVisible();
    await flushCoverage(first.page);
    await first.context.close();
    await second.context.close();
  });
});

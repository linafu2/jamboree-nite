import { test, expect, type Locator, type Page } from "@playwright/test";
import { logInUser } from "./testUtils.ts";

const DAY_MS = 24 * 60 * 60 * 1000;

/** The UTC date, like "2026-01-31", of the given number of days ago */
function dateDaysAgo(days: number): string {
  return new Date(Date.now() - days * DAY_MS).toISOString().slice(0, 10);
}

/** Log in, open your profile, and follow its link to the full activity history */
async function openHistory(page: Page, username: string, password: string) {
  await logInUser(page, username, password);
  await page.getByRole("link", { name: "Profile", exact: true }).click();
  await page.waitForURL(`/profile/${username}`);
  await page.getByRole("link", { name: "View full activity history" }).click();
  await page.waitForURL(`/profile/${username}/history`);
}

test.describe("The activity history page", () => {
  let items: Locator;

  test.beforeEach(async ({ page }) => {
    await openHistory(page, "user0", "pwd0000");
    items = page.locator("li.activityItem");
  });

  test("should show the first page of the whole history, newest first", async ({ page }) => {
    await expect(
      page.getByRole("heading", { name: "Activity history for The Knight Of Games" }),
    ).toBeVisible();
    await expect(page.getByText("Showing 1 to 10 of 11 activities")).toBeVisible();
    await expect(items).toHaveCount(10);
    // The most recent seeded match was a win at Nim against Sénior Dos
    await expect(items.first()).toContainText("Win");
    await expect(items.first()).toContainText("Nim vs Sénior Dos");

    await page.getByRole("link", { name: "Back to profile" }).click();
    await page.waitForURL("/profile/user0");
  });

  test("should move between pages", async ({ page }) => {
    await expect(page.getByText("Page 1 of 2")).toBeVisible();
    await expect(page.getByRole("button", { name: "Previous" })).toBeDisabled();

    await page.getByRole("button", { name: "Next" }).click();
    await expect(page.getByText("Showing 11 to 11 of 11 activities")).toBeVisible();
    await expect(page.getByText("Page 2 of 2")).toBeVisible();
    await expect(items).toHaveCount(1);
    await expect(items.first()).toContainText("Nim vs Yāo");
    await expect(page.getByRole("button", { name: "Next" })).toBeDisabled();
    expect(page.url()).toContain("page=2");

    await page.getByRole("button", { name: "Previous" }).click();
    await expect(page.getByText("Page 1 of 2")).toBeVisible();
  });

  test("should filter by game", async ({ page }) => {
    await page.getByLabel("Game", { exact: true }).selectOption("guess");
    await expect(page.getByText("Showing 1 to 2 of 2 activities")).toBeVisible();
    await expect(items).toHaveCount(2);
    for (const item of await items.all()) await expect(item).toContainText("Number Guesser");
    expect(page.url()).toContain("game=guess");
  });

  test("should filter by result", async ({ page }) => {
    await page.getByLabel("Result", { exact: true }).selectOption("loss");
    await expect(page.getByText("Showing 1 to 2 of 2 activities")).toBeVisible();
    for (const item of await items.all()) await expect(item).toContainText("Loss");
  });

  test("should filter by opponent", async ({ page }) => {
    await page.getByLabel("Opponent", { exact: true }).fill("dos");
    await expect(page.getByText("Showing 1 to 5 of 5 activities")).toBeVisible();
    for (const item of await items.all()) await expect(item).toContainText("Sénior Dos");

    await page.getByLabel("Opponent", { exact: true }).fill("user1");
    await expect(page.getByText("Showing 1 to 6 of 6 activities")).toBeVisible();
    for (const item of await items.all()) await expect(item).toContainText("Yāo");
  });

  test("should filter by a range of dates", async ({ page }) => {
    // The seeded matches that were 12, 11, and 10 days ago
    await page.getByLabel("From date").fill(dateDaysAgo(12));
    await page.getByLabel("To date").fill(dateDaysAgo(10));
    await expect(page.getByText("Showing 1 to 3 of 3 activities")).toBeVisible();
    await expect(items).toHaveCount(3);

    // A range that ends before it starts has no results to show
    await page.getByLabel("From date").fill(dateDaysAgo(5));
    await expect(page.getByText("The end date must not be before the start date.")).toBeVisible();
    await expect(items).toHaveCount(0);
  });

  test("should sort by date, game, and result", async ({ page }) => {
    await page.getByLabel("Order", { exact: true }).selectOption("asc");
    await expect(items.first()).toContainText("Nim vs Yāo");

    await page.getByLabel("Sort by", { exact: true }).selectOption("outcome");
    // Wins come first, so the last of the 10 on the first page is the first loss
    await expect(items.first()).toContainText("Win");
    await expect(items.nth(9)).toContainText("Loss");

    await page.getByLabel("Sort by", { exact: true }).selectOption("game");
    await expect(items.first()).toContainText("Nim");
    await expect(items.nth(9)).toContainText("Number Guesser");

    await page.getByLabel("Order", { exact: true }).selectOption("desc");
    await expect(items.first()).toContainText("Number Guesser");
  });

  test("should go back to the first page when a filter changes", async ({ page }) => {
    await page.getByRole("button", { name: "Next" }).click();
    await expect(page.getByText("Page 2 of 2")).toBeVisible();

    await page.getByLabel("Result", { exact: true }).selectOption("win");
    await expect(page.getByText("Page 1 of 1")).toBeVisible();
    await expect(page.getByText("Showing 1 to 9 of 9 activities")).toBeVisible();
    expect(page.url()).not.toContain("page=");
  });

  test("should clear the filters", async ({ page }) => {
    await expect(page.getByRole("button", { name: "Clear filters" })).toHaveCount(0);

    await page.getByLabel("Game", { exact: true }).selectOption("guess");
    await page.getByLabel("Opponent", { exact: true }).fill("dos");
    await expect(page.getByText("Showing 1 to 1 of 1 activity")).toBeVisible();

    await page.getByRole("button", { name: "Clear filters" }).click();
    await expect(page.getByText("Showing 1 to 10 of 11 activities")).toBeVisible();
    await expect(page.getByRole("button", { name: "Clear filters" })).toHaveCount(0);
    await expect(page.getByLabel("Opponent", { exact: true })).toHaveValue("");
  });

  test("should say when no activities match", async ({ page }) => {
    await page.getByLabel("Opponent", { exact: true }).fill("nobody");
    await expect(page.getByText("No activities match these filters.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Next" })).toHaveCount(0);
  });
});

test.describe("A player with no activity", () => {
  test("should see an empty history", async ({ page }) => {
    await openHistory(page, "user3", "pwd3333");
    await expect(page.getByText("No activity yet.")).toBeVisible();
    await expect(page.locator("li.activityItem")).toHaveCount(0);
  });
});

import { test, expect, type Page } from "@playwright/test";
import type {
  ActivityMetricsInfo,
  ProfileInfo,
  StatisticTrend,
  StatisticsInfo,
} from "@gamenite/shared";
import { changeJson, flushCoverageAfterEach, goTo, openAs } from "./covProfileHelpers.ts";

flushCoverageAfterEach();

const user0 = { username: "user0", password: "pwd0000" };

// The API sends dates as text, which is how the client really receives them
const createdAt = "2026-01-01T00:00:00.000Z" as unknown as Date;
const alpha = { username: "user1", display: "Alpha", createdAt };
const beta = { username: "user2", display: "Beta", createdAt };

/** The id of user0's newest activity, which the seeded data makes a Nim win */
async function newestActivityId(page: Page): Promise<string> {
  const response = await page.request.get("/api/profile/user0/activities");
  const [newest] = (await response.json()) as { activityId: string }[];
  return newest.activityId;
}

/** Opens user0's newest game's page after changing what the server says about it */
async function openGame(page: Page, change: (info: ActivityMetricsInfo) => void) {
  await changeJson<ActivityMetricsInfo>(page, "**/api/profile/user0/activities/*", change);
  await logIn(page);
  await goTo(page, `/profile/user0/activity/${encodeURIComponent(await newestActivityId(page))}`);
}

async function logIn(page: Page) {
  await openAs(page, user0.username, user0.password, "/");
}

/** Statistics with only the numbers a test cares about */
function stats(
  played: number,
  wins: number,
  currentWinStreak: number,
  bestWinStreak: number,
): StatisticsInfo {
  return {
    overall: { played, wins, losses: played - wins, draws: 0 },
    byGame: { nim: { played, wins, losses: played - wins, draws: 0 } },
    currentWinStreak,
    bestWinStreak,
    xp: 0,
    lastActivityAt: null,
  };
}

test.describe("The recent activity and the game header with unusual opponents", () => {
  test("should list every opponent of a game, or none for a game against nobody", async ({
    page,
  }) => {
    await logIn(page);
    await changeJson<ProfileInfo>(page, "**/api/profile/user0", (profile) => {
      profile.recentActivity[0].opponents = [alpha, beta];
      profile.recentActivity[1].opponents = [];
    });
    await goTo(page, "/profile/user0");
    const items = page.getByRole("region", { name: "Recent activity" }).getByRole("listitem");
    await expect(items.first()).toContainText("Nim vs Alpha, Beta");
    await expect(items.first().getByRole("link", { name: "Beta" })).toHaveAttribute(
      "href",
      "/profile/user2",
    );
    await expect(items.nth(1)).not.toContainText("Alpha");
  });

  test("should name every opponent in the header of a game's page", async ({ page }) => {
    await openGame(page, (info) => {
      info.activity.opponents = [alpha, beta];
    });
    await expect(page.locator(".activityHeaderTitle")).toHaveText("Nim vs Alpha, Beta");
    await expect(page.locator(".activityHeader").getByRole("link", { name: "Beta" })).toBeVisible();
  });

  test("should not say 'vs' in the header of a game that had no opponents", async ({ page }) => {
    await openGame(page, (info) => {
      info.activity.opponents = [];
    });
    await expect(page.locator(".activityHeaderTitle")).toHaveText("Nim");
  });
});

test.describe("A game's page with unusual results", () => {
  test("should list the achievements that the game unlocked", async ({ page }) => {
    await openGame(page, (info) => {
      info.contribution.unlocked = [
        {
          id: "made-up",
          name: "Made Up Medal",
          description: "Only exists in this test.",
          icon: "🎖️",
          condition: { metric: "wins", target: 9 },
        },
      ];
    });
    const impact = page.getByRole("region", { name: "How this game changed your statistics" });
    await expect(impact.getByText("Achievements unlocked by this game")).toBeVisible();
    await expect(impact.getByRole("listitem").filter({ hasText: "Made Up Medal" })).toContainText(
      "Only exists in this test.",
    );
  });

  test("should say when the game has no detailed results", async ({ page }) => {
    await openGame(page, (info) => {
      info.metrics = [];
    });
    await expect(page.getByText("This activity has no detailed results.")).toBeVisible();
    await expect(page.getByRole("region", { name: "Results" })).toHaveCount(0);
  });

  test("should call a single game 'game' when comparing it with the averages", async ({ page }) => {
    await openGame(page, (info) => {
      info.sampleSize = 1;
    });
    await expect(page.getByRole("region", { name: "Results" })).toContainText(
      "Your average over 1 Nim game",
    );
    await expect(page.getByRole("region", { name: "Results" })).not.toContainText("Nim games");
  });

  test("should count the game as a first one, even when it has no statistics of its own", async ({
    page,
  }) => {
    await openGame(page, (info) => {
      info.contribution.gamePosition = 1;
      info.contribution.before.byGame = {};
      info.contribution.after.byGame = {};
    });
    await expect(page.getByText("Your first Nim game!")).toBeVisible();
  });

  const highlights: {
    name: string;
    change: (info: ActivityMetricsInfo) => void;
    text: string | RegExp;
  }[] = [
    {
      name: "a new best win streak",
      change: (info) => {
        info.activity.outcome = "win";
        info.contribution.before = stats(10, 6, 2, 2);
        info.contribution.after = stats(11, 7, 3, 3);
      },
      text: "New best win streak: 3 in a row!",
    },
    {
      name: "a longer win streak that is not a record",
      change: (info) => {
        info.activity.outcome = "win";
        info.contribution.before = stats(10, 6, 2, 5);
        info.contribution.after = stats(11, 7, 3, 5);
      },
      text: "Extended your win streak to 3.",
    },
    {
      name: "the start of a win streak",
      change: (info) => {
        info.activity.outcome = "win";
        info.contribution.before = stats(10, 6, 0, 5);
        info.contribution.after = stats(11, 7, 1, 5);
      },
      text: "Started a new win streak.",
    },
    {
      name: "the end of a win streak",
      change: (info) => {
        info.activity.outcome = "loss";
        info.contribution.before = stats(10, 6, 4, 5);
        info.contribution.after = stats(11, 6, 0, 5);
      },
      text: "Ended a 4-game win streak.",
    },
    {
      name: "a win rate that went up",
      change: (info) => {
        info.activity.outcome = "win";
        info.contribution.before = stats(10, 5, 1, 5);
        info.contribution.after = stats(11, 7, 2, 5);
      },
      text: "Raised your win rate from 50% to 64%.",
    },
    {
      name: "a win rate that went down",
      change: (info) => {
        info.activity.outcome = "loss";
        info.contribution.before = stats(10, 5, 0, 5);
        info.contribution.after = stats(11, 5, 0, 5);
      },
      text: "Lowered your win rate from 50% to 45%.",
    },
  ];
  for (const { name, change, text } of highlights) {
    test(`should point out ${name}`, async ({ page }) => {
      await openGame(page, change);
      await expect(page.locator(".highlight").filter({ hasText: text })).toBeVisible();
    });
  }

  test("should say nothing about a game that changed no records", async ({ page }) => {
    await openGame(page, (info) => {
      info.activity.outcome = "loss";
      info.contribution.gamePosition = 3;
      // The win rate rounds to 50% both before and after
      info.contribution.before = stats(200, 100, 0, 5);
      info.contribution.after = stats(201, 100, 0, 5);
    });
    await expect(page.getByRole("group", { name: "Games played" })).toContainText("201");
    await expect(page.locator(".highlights")).toHaveCount(0);
  });
});

test.describe("The activity results chart with unusual results", () => {
  test("should call a single game 'game' on the statistics page", async ({ page }) => {
    await logIn(page);
    await changeJson<ActivityMetricsInfo>(page, "**/api/profile/user0/activities/*", (info) => {
      info.sampleSize = 1;
    });
    await goTo(page, "/profile/user0/statistics");
    await expect(page.getByRole("region", { name: "Activity results" })).toContainText(
      "Your average over 1 Nim game",
    );
  });

  test("should say when the chosen activity has no detailed results", async ({ page }) => {
    await logIn(page);
    await changeJson<ActivityMetricsInfo>(page, "**/api/profile/user0/activities/*", (info) => {
      info.metrics = [];
    });
    await goTo(page, "/profile/user0/statistics");
    await expect(
      page
        .getByRole("region", { name: "Activity results" })
        .getByText("This activity has no detailed results."),
    ).toBeVisible();
  });
});

test.describe("The statistic over time chart with unusual data", () => {
  test("should draw a chart of a single point and read it out from the keyboard", async ({
    page,
  }) => {
    await logIn(page);
    await changeJson<StatisticTrend>(page, "**/api/profile/user0/trend*", (trend) => {
      trend.points = trend.points.slice(-1);
    });
    await goTo(page, "/profile/user0/statistics");
    const trend = page.getByRole("region", { name: "Statistic over time" });
    const points = trend.getByRole("group", { name: "wins per day" }).getByRole("button");
    await expect(points).toHaveCount(1);

    await points.press("Enter");
    await expect(trend.getByRole("status")).toContainText("Wins");
    await expect(points).toHaveClass(/active/);
  });

  test("should choose a point with the space bar, but not with other keys", async ({ page }) => {
    await logIn(page);
    await goTo(page, "/profile/user0/statistics");
    const trend = page.getByRole("region", { name: "Statistic over time" });
    const points = trend.getByRole("group", { name: "wins per day" }).getByRole("button");
    await expect(points.first()).toBeVisible();
    await points.nth(2).press("a");
    await expect(trend.getByRole("status")).toContainText("Wins");
    await points.nth(4).press(" ");
    await expect(points.nth(4)).toHaveClass(/active/);
    await expect(points.nth(2)).not.toHaveClass(/active/);
  });

  test("should look back 30 days or 90 days with the time range", async ({ page }) => {
    await logIn(page);
    await goTo(page, "/profile/user0/statistics");
    const trend = page.getByRole("region", { name: "Statistic over time" });
    const points = trend.getByRole("group", { name: "wins per day" }).getByRole("button");
    await trend.getByLabel("Time range", { exact: true }).selectOption("30");
    await expect(points.first()).toBeVisible();
    expect(await points.count()).toBeGreaterThanOrEqual(30);
    await trend.getByLabel("Time range", { exact: true }).selectOption("90");
    await expect.poll(() => points.count()).toBeGreaterThanOrEqual(90);
    await trend.getByLabel("Time range", { exact: true }).selectOption("all");
    await expect(points.first()).toBeVisible();
    expect(await points.count()).toBeLessThan(30);
  });
});

test.describe("The activity pages when the server has no data", () => {
  test("should say when a player's statistics can't be loaded", async ({ page }) => {
    await openAs(page, user0.username, user0.password, "/profile/nobody_by_this_name/statistics");
    await expect(page.getByText(/^Error: .*User not found/).first()).toBeVisible();
  });

  test("should say when a game does not exist", async ({ page }) => {
    await openAs(page, user0.username, user0.password, "/profile/user0/activity/not-a-real-game");
    await expect(page.getByText(/^Error: .*Activity not found/)).toBeVisible();
  });

  test("should say when the history can't be loaded", async ({ page }) => {
    await openAs(page, user0.username, user0.password, "/profile/nobody_by_this_name/history");
    await expect(page.getByText(/^Error: .*User not found/)).toBeVisible();
  });
});

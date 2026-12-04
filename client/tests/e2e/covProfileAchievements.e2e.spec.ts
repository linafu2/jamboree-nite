import { test, expect, type Page } from "@playwright/test";
import type { LeaderboardAchievement, ProfileInfo } from "@gamenite/shared";
import { changeJson, flushCoverageAfterEach, goTo, openAs, signUp } from "./covProfileHelpers.ts";

flushCoverageAfterEach();

const user1 = { username: "user1", password: "pwd1111" };
const user2 = { username: "user2", password: "pwd2222" };

test.describe("The achievement collection with unusual achievements", () => {
  test("should say when nothing is unlocked yet", async ({ page }) => {
    const { username } = await signUp(page);
    await goTo(page, `/profile/${username}/achievements`);
    await page.getByRole("button", { name: /^Unlocked \(0\)/ }).click();
    await expect(page.getByText("No achievements unlocked yet.")).toBeVisible();
    await expect(page.getByRole("list", { name: "Achievement collection" })).toHaveCount(0);
  });

  test("should say when everything is unlocked", async ({ page }) => {
    await openAs(page, user1.username, user1.password, "/");
    await changeJson<ProfileInfo>(page, "**/api/profile/user1", (profile) => {
      for (const { progress } of profile.achievements) {
        progress.unlockedAt = "2026-02-03T04:05:06.000Z" as unknown as Date;
      }
    });
    await goTo(page, "/profile/user1/achievements");
    await page.getByRole("button", { name: /^Locked \(0\)/ }).click();
    await expect(page.getByText("Every achievement is unlocked!")).toBeVisible();
  });

  test("should count only one game's matches and list every kind of reward", async ({ page }) => {
    await openAs(page, user1.username, user1.password, "/");
    await changeJson<ProfileInfo>(page, "**/api/profile/user1", (profile) => {
      const [first, second, third, fourth] = profile.achievements;
      first.definition.condition = { metric: "wins", game: "nim", target: 5 };
      first.definition.reward = { title: "Nim Master", badge: "flame", decoration: "confetti" };
      second.definition.reward = { badge: "flame" };
      third.definition.reward = {};
      fourth.definition.reward = { decoration: "not-a-decoration" };
      profile.achievements[4].definition.reward = undefined;
    });
    await goTo(page, "/profile/user1/achievements");
    const cards = page.getByRole("list", { name: "Achievement collection" }).getByRole("listitem");

    await expect(cards.nth(0)).toContainText("wins in Nim");
    await expect(cards.nth(0)).toContainText(
      'Reward: "Nim Master" title, a profile badge, Confetti decoration',
    );
    await expect(cards.nth(1)).toContainText("Reward: a profile badge");
    await expect(cards.nth(2)).not.toContainText("Reward:");
    await expect(cards.nth(3)).not.toContainText("Reward:");
    await expect(cards.nth(4)).not.toContainText("Reward:");
  });
});

test.describe("The edit profile page with unusual saved choices", () => {
  test("should list a showcased achievement that this version does not know by its id", async ({
    page,
  }) => {
    await openAs(page, user1.username, user1.password, "/");
    await changeJson<ProfileInfo>(page, "**/api/profile/user1", (profile) => {
      profile.details.customization.showcase = ["a-removed-achievement"];
      profile.eligible.titles = ["Mystery Title"];
    });
    await goTo(page, "/profile/user1/edit");
    const titles = page.getByRole("group", { name: "Title", exact: true });
    await expect(titles.getByRole("radio", { name: "Mystery Title" })).toBeVisible();
    await expect(titles.getByRole("radio", { name: "Mystery Title" })).toHaveAccessibleDescription(
      "Unlocked",
    );
    await expect(page.getByText("a-removed-achievement")).toBeVisible();
    // Leaving the page with the back button does not save the draft
    await page.getByRole("button", { name: "Back to profile" }).click();
    await page.waitForURL("/profile/user1");
  });

  test("should leave out a showcased achievement that is not unlocked or not known", async ({
    page,
  }) => {
    await openAs(page, user1.username, user1.password, "/");
    await changeJson<ProfileInfo>(page, "**/api/profile/user1", (profile) => {
      const locked = profile.achievements.find(({ progress }) => progress.unlockedAt === null);
      profile.details.customization.showcase = [
        "a-removed-achievement",
        locked?.definition.id ?? "",
      ];
    });
    await goTo(page, "/profile/user1");
    await expect(page.getByRole("heading", { name: "Yāo" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Showcase" })).toHaveCount(0);
  });

  test("should show a showcased achievement whose date was lost", async ({ page }) => {
    await openAs(page, "user0", "pwd0000", "/");
    await changeJson<ProfileInfo>(page, "**/api/profile/user0", (profile) => {
      const unlocked = profile.achievements.find(({ progress }) => progress.unlockedAt !== null);
      if (!unlocked) throw new Error("user0 has unlocked achievements");
      unlocked.progress.unlockedAt = "" as unknown as Date;
      profile.details.customization.showcase = [unlocked.definition.id];
    });
    await goTo(page, "/profile/user0");
    const tiles = page.getByRole("list", { name: "Featured achievements" }).getByRole("listitem");
    await expect(tiles).toHaveCount(1);
    await expect(tiles.first()).toContainText("Unlocked");
  });
});

/** A made-up achievement, for stubbed leaderboards */
const achievement = (id: string, unlockedBy: number): LeaderboardAchievement => ({
  achievementId: id,
  name: `Name of ${id}`,
  description: `How to get ${id}`,
  icon: "🎖️",
  unlockedAt: "2026-11-01T00:00:00.000Z" as unknown as Date,
  unlockedBy,
});

test.describe("The achievements on a leaderboard row", () => {
  test.beforeEach(async ({ page }) => {
    await page.route("**/api/leaderboard?**", (route) =>
      route.fulfill({
        json: {
          rows: [
            {
              rank: 1,
              user: { username: "ada", display: "Ada", createdAt: "" },
              name: "Ada",
              wins: 9,
              played: 12,
              winRate: 75,
              achievements: [
                achievement("rare", 1),
                achievement("odd", 2),
                achievement("uncommon", 3),
                achievement("common", 7),
                achievement("everyone", 20),
              ],
            },
            {
              rank: 2,
              user: { username: "robo", display: "Robo", createdAt: "" },
              name: "Robo",
              wins: 5,
              played: 12,
              winRate: 41,
              achievements: [],
            },
          ],
          total: 2,
          page: 1,
          pageSize: 20,
          you: null,
        },
      }),
    );
    await openAs(page, user2.username, user2.password, "/tournament/any/leaderboard?view=global");
  });

  test("should show a tooltip while the mouse is over an icon, or the icon has focus", async ({
    page,
  }) => {
    const icon = page.getByRole("button", { name: "Name of rare", exact: true });
    const tip = page.getByRole("tooltip").filter({ hasText: "Name of rare" });
    await expect(icon).toBeVisible({ timeout: 15_000 });
    await expect(tip).toBeHidden();

    await icon.hover();
    await expect(tip).toBeVisible();
    await page.getByRole("heading", { level: 1 }).hover();
    await expect(tip).toBeHidden();

    await icon.focus();
    await expect(tip).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(tip).toBeHidden();
    await page.keyboard.press("a");
    await icon.blur();
    await expect(tip).toBeHidden();
    await icon.focus();
    await expect(tip).toBeVisible();
    await page.getByRole("button", { name: "Name of odd", exact: true }).focus();
    await expect(tip).toBeHidden();
  });

  test("should list the achievements in a pop-up that Escape closes", async ({ page }) => {
    await page
      .getByRole("button", { name: "Name of rare", exact: true })
      .click({ timeout: 15_000 });
    const dialog = page.getByRole("dialog", { name: "Ada's achievements" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("listitem")).toHaveCount(5);
    await expect(dialog.getByRole("listitem").first()).toContainText("1 player has it");
    await expect(dialog.getByRole("listitem").last()).toContainText("20 players have it");

    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(page.getByRole("button", { name: "Name of rare", exact: true })).toBeVisible();
  });

  test("should open the same pop-up from the button for the rest of the achievements", async ({
    page,
  }) => {
    const more = page.getByRole("button", { name: "Show all 5 of Ada's achievements" });
    await expect(more).toHaveText("+2", { timeout: 15_000 });
    await expect(page.getByRole("button", { name: "Name of common", exact: true })).toHaveCount(0);
    await more.click();
    const dialog = page.getByRole("dialog", { name: "Ada's achievements" });
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Close" }).click();
    await expect(dialog).toBeHidden();
  });

  test("should say when a player has no achievements", async ({ page }) => {
    await expect(page.getByRole("group", { name: "Ada's achievements" })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByRole("group", { name: "Robo's achievements" })).toHaveCount(0);
    await expect(page.getByText("No achievements yet")).toBeVisible();
  });
});

test.describe("Choosing players for a tournament", () => {
  test("should choose a cohost from the search results", async ({ page }) => {
    await openAs(page, "user0", "pwd0000", "/tournament/new");
    await page.getByRole("group", { name: "Cohost?" }).getByLabel("Y").check();
    const search = page.getByLabel("Search for a cohost by username");
    await search.fill("nobody_by_this_name");
    await search.press("Enter");
    await expect(
      page.getByText('No player found with username "nobody_by_this_name"'),
    ).toBeVisible();

    await search.fill("user1");
    await search.press("Enter");
    await page.getByRole("button", { name: "Choose" }).click();
    await expect(page.getByText("Cohost: Yāo")).toBeVisible();
    await page.getByRole("button", { name: "Remove cohost" }).click();
    await expect(page.getByLabel("Search for a cohost by username")).toBeVisible();
  });

  test("should show who is already invited in the search results", async ({ page }) => {
    await openAs(page, "user0", "pwd0000", "/tournament/new");
    const search = page.getByLabel("Invite by username");
    await search.fill("user2");
    await search.press("Enter");
    const result = page.locator(".playerResults li").filter({ hasText: "@user2" });
    await result.getByRole("button", { name: "Invite" }).click();
    await expect(result.getByRole("button", { name: "Invited ✓" })).toBeDisabled();
    await expect(page.getByRole("button", { name: "Uninvite Sénior Dos" })).toBeVisible();
  });
});

test.describe("The award ceremony's opening animation", () => {
  const tournamentId = "stub-ceremony";
  const ceremony = `/tournament/${tournamentId}/ceremony`;
  const ceremonyApi = `**/api/tournament/${tournamentId}/ceremony`;
  // What the server sends for a finished tournament (dates arrive as strings)
  const champion = { user: { username: "user2", display: "Sénior Dos" }, name: "Sénior Dos" };
  const finished = {
    tournamentId,
    tournamentName: "Stub Cup",
    date: "2026-11-14T19:00:00.000Z",
    winner: champion,
    standings: [{ ...champion, rank: 1, stars: 3, coins: 40, minigamesWon: 2, gamesPlayed: 3 }],
    badges: [],
  };

  /** Answers the ceremony's request with `body`, or never answers it */
  async function stubCeremony(page: Page, body: object | "never") {
    await page.route(ceremonyApi, async (route) => {
      if (body !== "never") await route.fulfill({ json: body });
    });
  }

  test("should end by itself", async ({ page }) => {
    await stubCeremony(page, finished);
    await openAs(page, user2.username, user2.password, ceremony);
    await expect(page.getByRole("button", { name: "Skip animation" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Skip animation" })).toBeHidden({
      timeout: 10_000,
    });
  });

  test("should end when skipped", async ({ page }) => {
    await stubCeremony(page, finished);
    await openAs(page, user2.username, user2.password, ceremony);
    await page.getByRole("button", { name: "Skip animation" }).click();
    await expect(page.getByRole("button", { name: "Skip animation" })).toHaveCount(0);
    await expect(page.locator(".ceremony")).not.toHaveClass(/ceremonyAnimating/);
  });

  test("should say when it is loading", async ({ page }) => {
    await stubCeremony(page, "never");
    await openAs(page, user2.username, user2.password, ceremony);
    await expect(page.getByRole("status").filter({ hasText: "Loading..." })).toBeVisible();
  });

  test("should say when it failed", async ({ page }) => {
    await stubCeremony(page, { error: "Couldn't load the award ceremony" });
    await openAs(page, user2.username, user2.password, ceremony);
    await expect(page.getByRole("alert")).toContainText("Couldn't load the award ceremony");
  });

  test("should say when it has no results", async ({ page }) => {
    await stubCeremony(page, { ...finished, winner: null, standings: [] });
    await openAs(page, user2.username, user2.password, ceremony);
    await expect(page.getByText("There are no results yet")).toBeVisible();
  });
});

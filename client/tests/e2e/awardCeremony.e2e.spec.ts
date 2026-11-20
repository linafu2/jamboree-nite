import { test, expect, type APIRequestContext, type Page } from "@playwright/test";
import { deleteTournaments, logInUser } from "./testUtils.ts";

/*
 * The award ceremony runs on dummy data (`client/src/mocks/awardCeremonyMock.ts`)
 * until the server provides it. The logged-in user always finishes second in
 * the mock, behind Avery, with a bot tied for 4th.
 */

const host = { username: "user0", password: "pwd0000" };
const me = { username: "user2", password: "pwd2222" };
const CEREMONY = "/tournament/mock-ceremony/ceremony";

/** What the current test made, deleted after it finishes */
let created: string[] = [];

test.afterEach(async ({ request }) => {
  await deleteTournaments(request, host, created);
  created = [];
});

/** Moves to a page inside the app without reloading (which would log the user out) */
async function goTo(page: Page, to: string) {
  await page.evaluate((path) => {
    window.history.pushState({}, "", path);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, to);
}

/** Logs in as user2 and opens the ceremony, optionally with a mock scenario */
async function openCeremony(page: Page, query = "") {
  await logInUser(page, me.username, me.password);
  await goTo(page, `${CEREMONY}${query}`);
}

/** The settings for a tournament starting at `date` */
function settings(name: string, date: Date) {
  return {
    tournamentName: name,
    description: "",
    rules: "",
    roundRobin: true,
    bracket: false,
    bannedWords: [],
    kickOut: false,
    roundCount: 3,
    gameRoundCount: 5,
    capacity: 4,
    date: date.toISOString(),
  };
}

/**
 * Creates a tournament hosted by user0, a week from now; or, if `started`,
 * moves its start a few seconds ahead and waits for it to start
 */
async function createTournament(request: APIRequestContext, started = false) {
  const name = `Ceremony ${Math.floor(Math.random() * 1_000_000_000)}`;
  const week = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  const res = await request.post("/api/tournament/create", {
    data: { auth: host, payload: { ...settings(name, week), invited: [] } },
  });
  expect(res.ok(), await res.text()).toBe(true);
  const { tournamentId } = (await res.json()) as { tournamentId: string };
  created.push(tournamentId);
  if (started) {
    const edit = await request.post(`/api/tournament/${tournamentId}/edit`, {
      data: { auth: host, payload: settings(name, new Date(Date.now() + 3000)) },
    });
    expect(edit.ok(), await edit.text()).toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 3500));
  }
  return { tournamentId, name };
}

const winner = (page: Page) => page.getByRole("region", { name: "Champion" });
const podium = (page: Page) => page.getByRole("region", { name: "Podium" });
const standings = (page: Page) => page.getByRole("table", { name: "Final standings" });
const badges = (page: Page) => page.getByRole("region", { name: "Badges awarded" });

test.describe("The award ceremony", () => {
  test("shows the tournament and its winner", async ({ page }) => {
    await openCeremony(page);
    await expect(
      page.getByRole("heading", { name: "Autumn Jamboree Cup: Award Ceremony" }),
    ).toBeVisible();
    await expect(page.getByText("November 14, 2026")).toBeVisible();
    await expect(winner(page)).toContainText("Avery");
    await expect(winner(page)).toContainText("14 stars · 210 coins");
    await expect(winner(page).getByRole("img", { name: "Trophy" })).toBeVisible();
  });

  test("puts the top three on the podium, in order", async ({ page }) => {
    await openCeremony(page);
    const places = podium(page).getByRole("listitem");
    await expect(places).toHaveCount(3);
    await expect(places.nth(0)).toContainText("Avery");
    await expect(places.nth(0).getByRole("img", { name: "1st place" })).toBeVisible();
    await expect(places.nth(1)).toContainText("(you)");
    await expect(places.nth(1).getByRole("img", { name: "2nd place" })).toBeVisible();
    await expect(places.nth(2)).toContainText("Blake");
    await expect(places.nth(2).getByRole("img", { name: "3rd place" })).toBeVisible();
  });

  test("lists the final standings, with the tie, the bot, and the current user", async ({
    page,
  }) => {
    await openCeremony(page);
    const rows = standings(page).getByRole("row");
    await expect(rows).toHaveCount(9); // the header, then 8 players
    await expect(rows.nth(1)).toContainText("Avery");
    await expect(rows.nth(2)).toContainText("(you)");

    // Devon and the bot tie for 4th
    const tied = standings(page).getByRole("row", { name: /\(tie\)/ });
    await expect(tied).toHaveCount(2);
    await expect(tied.nth(0)).toContainText("Devon");
    await expect(tied.nth(1)).toContainText("Bot 1");
    await expect(tied.nth(1)).toContainText("AI bot");

    // The bot is a name, not a link to a profile
    await expect(standings(page).getByRole("link", { name: "Bot 1" })).toHaveCount(0);
    await expect(standings(page).getByRole("link", { name: "Avery" })).toHaveAttribute(
      "href",
      "/profile/user0",
    );
  });

  test("shows every badge, its icon, and who earned it", async ({ page }) => {
    await openCeremony(page);
    const all = badges(page).getByRole("listitem");
    await expect(all).toHaveCount(7);

    const champion = all.filter({ hasText: "Champion" });
    await expect(champion).toContainText("Won the tournament.");
    await expect(champion).toContainText("Awarded to Avery");
    await expect(champion.getByRole("img", { name: "Champion badge" })).toBeVisible();

    await expect(all.filter({ hasText: "Finalist" })).toHaveCount(2);
    await expect(all.filter({ hasText: "First Win" })).toContainText("Awarded to Finley");
    // Bots don't earn badges
    await expect(all.filter({ hasText: "Bot 1" })).toHaveCount(0);
  });

  test("highlights the current user's badges as added to their profile", async ({ page }) => {
    await openCeremony(page);
    await expect(page.getByText("You earned 2 badges: Runner-up, Hot Streak.")).toBeVisible();
    const mine = badges(page).getByRole("listitem").filter({ hasText: "Added to your profile" });
    await expect(mine).toHaveCount(2);
    await expect(mine.nth(0)).toContainText("Runner-up");
    await expect(mine.nth(1)).toContainText("Hot Streak");
  });

  test("plays a short animation that can be skipped", async ({ page }) => {
    await openCeremony(page);
    const skip = page.getByRole("button", { name: "Skip animation" });
    await expect(skip).toBeVisible();
    // Everything is already on the page while it plays
    await expect(standings(page)).toBeAttached();
    await skip.click();
    await expect(skip).toBeHidden();
    await expect(winner(page)).toBeVisible();
  });

  test("ends the animation by itself", async ({ page }) => {
    await openCeremony(page);
    await expect(page.getByRole("button", { name: "Skip animation" })).toBeHidden({
      timeout: 5000,
    });
  });

  test("doesn't animate for someone who prefers reduced motion", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openCeremony(page);
    await expect(winner(page)).toBeVisible();
    await expect(page.getByRole("button", { name: "Skip animation" })).toHaveCount(0);
  });

  test("fits a narrow screen", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await openCeremony(page);
    await page.getByRole("button", { name: "Skip animation" }).click();
    await expect(standings(page)).toBeVisible();
    // Nothing in the ceremony sticks out of its column (the app's own header
    // and sidebar don't shrink for narrow screens, so the page as a whole may)
    const overflowing = await page.evaluate(() => {
      const ceremony = document.querySelector(".ceremony")!;
      const { right } = ceremony.getBoundingClientRect();
      return [...ceremony.querySelectorAll("*")].filter(
        (element) => element.getBoundingClientRect().right > right + 1,
      ).length;
    });
    expect(overflowing).toBe(0);
    // The podium becomes a list, first place on top
    const [first, second] = await podium(page).getByRole("listitem").all();
    expect((await first.boundingBox())!.y).toBeLessThan((await second.boundingBox())!.y);
  });

  test("says when it is loading", async ({ page }) => {
    await openCeremony(page, "?mock=loading");
    await expect(page.getByRole("status").filter({ hasText: "Loading..." })).toBeVisible();
  });

  test("says when it couldn't load", async ({ page }) => {
    await openCeremony(page, "?mock=error");
    await expect(page.getByRole("alert")).toContainText("Couldn't load the award ceremony");
  });

  test("says when there are no results yet", async ({ page }) => {
    await openCeremony(page, "?mock=empty");
    await expect(
      page.getByRole("status").filter({ hasText: "There are no results yet" }),
    ).toBeVisible();
    await expect(standings(page)).toHaveCount(0);
  });
});

test.describe("Getting to the award ceremony", () => {
  test("has a development preview link on the tournaments page", async ({ page }) => {
    await logInUser(page, me.username, me.password);
    await page.getByRole("link", { name: "Tournaments", exact: true }).click();
    await page.getByRole("link", { name: "Preview award ceremony (dev only)" }).click();
    await expect(page).toHaveURL(CEREMONY);
    await expect(winner(page)).toBeVisible();
  });

  test("has a button on the tournament page", async ({ page, request }) => {
    const { tournamentId, name } = await createTournament(request);
    await logInUser(page, me.username, me.password);
    await goTo(page, `/tournament/${tournamentId}`);
    await page.getByRole("button", { name: `View award ceremony for ${name}` }).click();
    await expect(page).toHaveURL(`/tournament/${tournamentId}/ceremony`);
    await expect(winner(page)).toBeVisible();
  });

  test("has a button in the live lobby", async ({ page, request }) => {
    const { tournamentId, name } = await createTournament(request, true);
    await logInUser(page, me.username, me.password);
    await goTo(page, `/tournament/${tournamentId}/live`);
    await page.getByRole("button", { name: `View award ceremony for ${name}` }).click();
    await expect(page).toHaveURL(`/tournament/${tournamentId}/ceremony`);
    await expect(page.getByRole("link", { name: "Back to the live lobby" })).toBeVisible();
  });
});

test.describe("Tournament badges on the profile", () => {
  test("show on the current user's own profile, linking to the ceremony", async ({ page }) => {
    await logInUser(page, me.username, me.password);
    await goTo(page, `/profile/${me.username}`);
    const achievements = page.getByRole("region", { name: "Achievements" });
    const list = achievements.getByRole("list", { name: "Tournament badges" });
    // Profiles can be slow to load from the development database
    await expect(list.getByRole("listitem")).toHaveCount(2, { timeout: 20_000 });
    await expect(list.getByRole("img", { name: "Runner-up badge" })).toBeVisible();
    await expect(list.getByRole("img", { name: "Hot Streak badge" })).toBeVisible();

    // The real achievements are still there
    await expect(achievements.getByText(/of \d+ unlocked/)).toBeVisible();

    await list.getByRole("link", { name: "Autumn Jamboree Cup" }).first().click();
    await expect(page).toHaveURL(CEREMONY);
  });

  test("don't show on someone else's profile", async ({ page }) => {
    await logInUser(page, me.username, me.password);
    await goTo(page, `/profile/${host.username}`);
    await expect(page.getByRole("heading", { name: "The Knight Of Games" })).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByRole("list", { name: "Tournament badges" })).toHaveCount(0);
  });
});

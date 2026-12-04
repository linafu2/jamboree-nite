import { test, expect, type APIRequestContext, type Page } from "@playwright/test";
import type { AwardCeremony, SafeUserInfo } from "@gamenite/shared";
import { deleteTournaments, logInUser } from "./testUtils.ts";
import {
  byUsername,
  goTo,
  HOST,
  PLAYERS,
  playOut,
  startedTournament,
  startRounds,
} from "./tournamentPlay.ts";

/*
 * The award ceremony of a real tournament: user2-user5 and four bots play a
 * bracket through by hand, where user5 always scores most, so user5 wins.
 */

const [user2, , , user5] = PLAYERS;

/** The finished tournament the ceremony tests share, and its ceremony */
let finished: { tournamentId: string; name: string; ceremony: AwardCeremony };
let api: APIRequestContext;
/** What the tests made, deleted once they're done */
const CREATED: string[] = [];

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({ playwright }) => {
  test.setTimeout(120_000);
  api = await playwright.request.newContext({ baseURL: "http://localhost:4530" });
  const { tournamentId, name } = await startedTournament(api, { prefix: "Ceremony" });
  CREATED.push(tournamentId);
  await startRounds(api, tournamentId);
  await playOut(api, tournamentId, byUsername);
  const res = await api.get(`/api/tournament/${tournamentId}/ceremony`);
  expect(res.ok(), await res.text()).toBe(true);
  finished = { tournamentId, name, ceremony: (await res.json()) as AwardCeremony };
});

test.afterAll(async () => {
  await deleteTournaments(api, HOST, CREATED);
  await api.dispose();
});

/** A player's display name */
async function displayOf(username: string) {
  return ((await (await api.get(`/api/user/${username}`)).json()) as SafeUserInfo).display;
}

/**
 * Logs in and opens a tournament's ceremony, waiting for it to load (the
 * development database can be slow just after logging in)
 */
async function openCeremony(
  page: Page,
  tournamentId = finished.tournamentId,
  user = user2,
  { wait = true } = {},
) {
  await logInUser(page, user.username, user.password);
  const loaded =
    wait && page.waitForResponse(`**/api/tournament/${tournamentId}/ceremony`, { timeout: 30_000 });
  await goTo(page, `/tournament/${tournamentId}/ceremony`);
  if (loaded) await loaded;
}

const winner = (page: Page) => page.getByRole("region", { name: "Champion" });
const podium = (page: Page) => page.getByRole("region", { name: "Podium" });
const standings = (page: Page) => page.getByRole("table", { name: "Final standings" });
const badges = (page: Page) => page.getByRole("region", { name: "Badges awarded" });

test.describe("The award ceremony", () => {
  test("shows the tournament and its winner", async ({ page }) => {
    await openCeremony(page);
    await expect(
      page.getByRole("heading", { name: `${finished.name}: Award Ceremony` }),
    ).toBeVisible();
    await expect(winner(page)).toContainText(await displayOf(user5.username));
    const [first] = finished.ceremony.standings;
    await expect(winner(page)).toContainText(`${first.stars} stars · ${first.coins} coins`);
    await expect(winner(page).getByRole("img", { name: "Trophy" })).toBeVisible();
  });

  test("puts the top three on the podium, in order", async ({ page }) => {
    await openCeremony(page);
    const places = podium(page).getByRole("listitem");
    await expect(places).toHaveCount(3);
    for (const [index, place] of ["1st place", "2nd place", "3rd place"].entries()) {
      await expect(places.nth(index)).toContainText(finished.ceremony.standings[index].name);
      await expect(places.nth(index).getByRole("img", { name: place })).toBeVisible();
    }
  });

  test("lists every contestant's final standing, bots included", async ({ page }) => {
    await openCeremony(page);
    const rows = standings(page).getByRole("row");
    await expect(rows).toHaveCount(1 + finished.ceremony.standings.length);
    await expect(rows.nth(1)).toContainText(await displayOf(user5.username));
    // The current user is marked
    await expect(standings(page).getByRole("row").filter({ hasText: "(you)" })).toHaveCount(1);
    // Bots are names, not links to profiles
    const bots = standings(page).getByRole("row").filter({ hasText: "AI bot" });
    await expect(bots).toHaveCount(4);
    await expect(standings(page).getByRole("link", { name: /^Bot \d/ })).toHaveCount(0);
    await expect(
      standings(page).getByRole("link", { name: await displayOf(user5.username) }),
    ).toHaveAttribute("href", `/profile/${user5.username}`);
  });

  test("shows every badge, its icon, and who earned it", async ({ page }) => {
    await openCeremony(page);
    const all = badges(page).getByRole("listitem");
    await expect(all).toHaveCount(finished.ceremony.badges.length);
    const champion = all.filter({ hasText: "Champion" });
    await expect(champion).toContainText("Won the tournament.");
    await expect(champion).toContainText(`Awarded to ${await displayOf(user5.username)}`);
    await expect(champion.getByRole("img", { name: "Champion badge" })).toBeVisible();
    await expect(all.filter({ hasText: "Runner-up" })).toHaveCount(1);
    await expect(all.filter({ hasText: "Finalist" })).toHaveCount(
      finished.ceremony.badges.filter(({ name }) => name === "Finalist").length,
    );
  });

  test("highlights the winner's own badges as added to their profile", async ({ page }) => {
    await openCeremony(page, finished.tournamentId, user5);
    await expect(page.getByText(/^You earned \d+ badges?: Champion/)).toBeVisible();
    const mine = badges(page).getByRole("listitem").filter({ hasText: "Added to your profile" });
    await expect(mine.first()).toContainText("Champion");
  });

  test("plays a short animation that can be skipped", async ({ page }) => {
    await openCeremony(page);
    const skip = page.getByRole("button", { name: "Skip animation" });
    await expect(skip).toBeVisible();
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
    // The ceremony never arrives
    await page.route("**/api/tournament/*/ceremony", () => {});
    await openCeremony(page, finished.tournamentId, user2, { wait: false });
    await expect(page.getByRole("status").filter({ hasText: "Loading..." })).toBeVisible();
  });

  test("says when there's no such tournament", async ({ page }) => {
    await openCeremony(page, "no-such-tournament");
    await expect(page.getByRole("alert")).toContainText("Tournament not found");
  });

  test("says when the tournament hasn't finished", async ({ page, request }) => {
    const { tournamentId } = await startedTournament(request, { prefix: "Ceremony" });
    CREATED.push(tournamentId);
    await startRounds(request, tournamentId);
    await openCeremony(page, tournamentId);
    await expect(page.getByRole("alert")).toContainText("This tournament hasn't finished yet");
  });

  test("says when there are no results", async ({ page }) => {
    await page.route("**/api/tournament/*/ceremony", (route) =>
      route.fulfill({
        json: { ...finished.ceremony, winner: null, standings: [], badges: [] },
      }),
    );
    await openCeremony(page);
    await expect(
      page.getByRole("status").filter({ hasText: "There are no results yet" }),
    ).toBeVisible();
    await expect(standings(page)).toHaveCount(0);
  });
});

test.describe("Getting to the award ceremony", () => {
  test("has a button in a finished tournament's live lobby", async ({ page }) => {
    await logInUser(page, user2.username, user2.password);
    await goTo(page, `/tournament/${finished.tournamentId}/live`);
    await page.getByRole("button", { name: `View award ceremony for ${finished.name}` }).click();
    await expect(page).toHaveURL(`/tournament/${finished.tournamentId}/ceremony`);
    await expect(page.getByRole("link", { name: "Back to the live lobby" })).toBeVisible();
  });

  test("has no button while the tournament is still being played", async ({ page, request }) => {
    const { tournamentId, name } = await startedTournament(request, { prefix: "Ceremony" });
    CREATED.push(tournamentId);
    await startRounds(request, tournamentId);
    await logInUser(page, user2.username, user2.password);
    await goTo(page, `/tournament/${tournamentId}/live`);
    await expect(page.getByRole("region", { name: "Tournament rounds" })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByRole("button", { name: `View award ceremony for ${name}` })).toHaveCount(
      0,
    );
  });
});

test.describe("Tournament badges on profiles", () => {
  test("show on the winner's profile, to anyone, linking to the ceremony", async ({ page }) => {
    await logInUser(page, user2.username, user2.password);
    await goTo(page, `/profile/${user5.username}`);
    const achievements = page.getByRole("region", { name: "Achievements" });
    const list = achievements.getByRole("list", { name: "Tournament badges" });
    // Profiles can be slow to load from the development database
    const fromThis = list.getByRole("listitem").filter({ hasText: finished.name });
    await expect(fromThis.first()).toBeVisible({ timeout: 20_000 });
    await expect(fromThis.getByRole("img", { name: "Champion badge" })).toBeVisible();
    // The real achievements are still there
    await expect(achievements.getByText(/of \d+ unlocked/)).toBeVisible();

    await fromThis.first().getByRole("link", { name: finished.name }).click();
    await expect(page).toHaveURL(`/tournament/${finished.tournamentId}/ceremony`);
  });

  test("don't show for a player who has earned none", async ({ page }) => {
    await logInUser(page, user2.username, user2.password);
    await goTo(page, `/profile/${HOST.username}`);
    await expect(page.getByRole("heading", { name: "The Knight Of Games" })).toBeVisible({
      timeout: 20_000,
    });
    await expect(
      page
        .getByRole("list", { name: "Tournament badges" })
        .getByRole("listitem")
        .filter({ hasText: finished.name }),
    ).toHaveCount(0);
  });
});

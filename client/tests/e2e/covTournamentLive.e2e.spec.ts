import { test, expect, type APIRequestContext, type Browser, type Page } from "@playwright/test";
import {
  type Made,
  type Player,
  type SocketTap,
  cleanUp,
  closePlayers,
  createTournament,
  failRoute,
  inviteAndJoin,
  moveStart,
  open,
  patchTournament,
  post,
  signUp,
  tapSocket,
  unique,
} from "./covTournamentHelpers.ts";

let made: Made = { tournaments: [], groups: [] };
let players: Player[] = [];

test.afterEach(async ({ request }) => {
  await cleanUp(request, made);
  made = { tournaments: [], groups: [] };
  await closePlayers(players);
  players = [];
});

/** Signs up a player and remembers to close them */
async function newUser(browser: Browser, prepare?: (page: Page) => Promise<void>) {
  const player = await signUp(browser, {}, prepare);
  players.push(player);
  return player;
}

/** Signs up a player whose live socket can be sent made-up events */
async function newTappedUser(browser: Browser) {
  const held: { tap?: SocketTap } = {};
  const player = await newUser(browser, async (page) => {
    held.tap = await tapSocket(page);
  });
  return { player, tap: held.tap! };
}

const side = (page: Page) => page.getByRole("complementary", { name: "Contestants and waitlist" });
const contestants = (page: Page) => page.getByRole("region", { name: /^Contestants/ });
const waitlistCard = (page: Page) => side(page).getByRole("region", { name: "Waitlist" });
const openSpots = (page: Page) => page.getByRole("region", { name: "Open spots" });
const preview = (page: Page) => page.getByRole("region", { name: "Tournament preview" });
const leaderboard = (page: Page) => page.getByRole("region", { name: "Leaderboard preview" });

/** Opens a started tournament's live lobby, and waits for it to load */
async function openLive(page: Page, tournamentId: string) {
  await open(page, `/tournament/${tournamentId}/live`);
  await expect(side(page)).toBeVisible({ timeout: 15_000 });
}

/**
 * Makes a started tournament for two players, with the given contestants and
 * waitlisted players, hosted by `host`
 */
async function liveTournament(
  request: APIRequestContext,
  host: Player,
  contestantList: Player[],
  waitlisted: Player[] = [],
  capacity = 2,
) {
  const { tournamentId, name } = await createTournament(request, made, host, undefined, {
    capacity,
    roundCount: 3,
  });
  for (const player of contestantList) await inviteAndJoin(request, host, tournamentId, player);
  for (const player of waitlisted) {
    await post(request, `tournament/${tournamentId}/waitlist`, player.auth);
  }
  await moveStart(request, host, tournamentId, name, { capacity, roundCount: 3 });
  return { tournamentId, name };
}

/** A person, as the server describes one */
const person = (username: string, display: string) => ({ username, display, createdAt: "" });

/** A made-up board game for the tournament preview */
function game(gameId: string, changes: object = {}) {
  return {
    gameId,
    type: "jamboree",
    round: 2,
    totalRounds: 5,
    done: false,
    spaces: Array.from({ length: 12 }, (_, index) => ({ index, kind: "blue" })),
    starSpaceIndex: 4,
    seats: [
      {
        user: person("ada", "Ada"),
        characterId: "mario",
        position: 3,
        stars: 1,
        coins: 5,
        minigamesWon: 0,
      },
      { user: null, characterId: null, position: 7, stars: 2, coins: 3, minigamesWon: 1 },
    ],
    ...changes,
  };
}

/** A made-up standing for the leaderboard preview */
const standing = (name: string, rank: number, user: object | null) => ({
  name,
  user,
  rank,
  stars: 5 - rank,
  coins: 10 * rank,
  minigamesWon: rank,
  gamesPlayed: 1,
});

test.describe("The live lobby", () => {
  test("lets a contestant ask to leave, change their mind, and a host pick the replacement", async ({
    browser,
    request,
  }) => {
    const host = await newUser(browser);
    const leaver = await newUser(browser);
    const stayer = await newUser(browser);
    const waiting = await newUser(browser);
    const { tournamentId, name } = await liveTournament(request, host, [leaver, stayer], [waiting]);
    await openLive(leaver.page, tournamentId);
    await openLive(waiting.page, tournamentId);
    await openLive(host.page, tournamentId);

    // Asking to leave asks first, and the answer can be no
    const ask = side(leaver.page).getByRole("button", { name: `Request to leave ${name}` });
    await ask.click();
    await leaver.page.getByRole("dialog").getByRole("button", { name: "Cancel" }).click();
    await expect(leaver.page.getByRole("dialog")).toHaveCount(0);
    await expect(ask).toBeVisible();

    // A request can be taken back
    await ask.click();
    await leaver.page.getByRole("dialog").getByRole("button", { name: "Request to Leave" }).click();
    await expect(side(leaver.page).getByText("You asked to leave.")).toBeVisible();
    await side(leaver.page).getByRole("button", { name: "Cancel your request to leave" }).click();
    await expect(ask).toBeVisible();
    await expect(openSpots(host.page)).toHaveCount(0);

    // Asking again opens a spot for the waitlisted player to want
    await ask.click();
    await leaver.page.getByRole("dialog").getByRole("button", { name: "Request to Leave" }).click();
    const interested = openSpots(waiting.page).getByRole("button", { name: /^I'm interested/ });
    await interested.click();
    await expect(interested).toHaveText("You're interested ✓");
    await expect(interested).toBeDisabled();
    await expect(openSpots(host.page).getByText("interested", { exact: true })).toBeVisible({
      timeout: 15_000,
    });

    // The host can decline to choose them, and gives the spot to a bot instead
    await openSpots(host.page)
      .getByRole("button", { name: /^Elect .* to replace / })
      .click();
    await host.page.getByRole("dialog").getByRole("button", { name: "Cancel" }).click();
    await expect(host.page.getByRole("dialog")).toHaveCount(0);
    await expect(openSpots(host.page)).toBeVisible();

    await openSpots(host.page)
      .getByRole("button", { name: /with an AI bot$/ })
      .click();
    await host.page.getByRole("dialog").getByRole("button", { name: "Replace with bot" }).click();
    await expect(openSpots(host.page)).toHaveCount(0);
    await expect(contestants(host.page).getByText("Bot 1")).toBeVisible();
    await expect(contestants(host.page).getByText(`@${leaver.username}`)).toHaveCount(0);
    await expect(contestants(leaver.page).getByText(`@${leaver.username}`)).toHaveCount(0, {
      timeout: 15_000,
    });
  });

  test("says when nobody is waiting, and why a leave failed", async ({ browser, request }) => {
    const host = await newUser(browser);
    const leaver = await newUser(browser);
    const stayer = await newUser(browser);
    const waiting = await newUser(browser);
    const { tournamentId, name } = await liveTournament(request, host, [leaver, stayer], [waiting]);
    await openLive(leaver.page, tournamentId);
    await openLive(waiting.page, tournamentId);
    await openLive(host.page, tournamentId);

    // The request is refused, with the server's reason
    await failRoute(leaver.page, `**/api/tournament/${tournamentId}/leave-request`, "Not today");
    await side(leaver.page)
      .getByRole("button", { name: `Request to leave ${name}` })
      .click();
    await leaver.page.getByRole("dialog").getByRole("button", { name: "Request to Leave" }).click();
    await expect(leaver.page.getByRole("alert")).toHaveText("Not today");
    await leaver.page.unroute(`**/api/tournament/${tournamentId}/leave-request`);
    await side(leaver.page)
      .getByRole("button", { name: `Request to leave ${name}` })
      .click();
    await leaver.page.getByRole("dialog").getByRole("button", { name: "Request to Leave" }).click();
    await expect(openSpots(host.page)).toBeVisible({ timeout: 15_000 });

    // The waitlisted player gives up their place, but the leave fails first
    await failRoute(waiting.page, `**/api/tournament/${tournamentId}/leave`, "Stay a while");
    await waitlistCard(waiting.page).getByRole("button", { name: "Leave Waitlist" }).click();
    await expect(waitlistCard(waiting.page).getByRole("alert")).toHaveText("Stay a while");
    await waiting.page.unroute(`**/api/tournament/${tournamentId}/leave`);
    await waitlistCard(waiting.page).getByRole("button", { name: "Leave Waitlist" }).click();
    await expect(waitlistCard(waiting.page).getByText("Nobody is waiting.")).toBeVisible();
    await expect(waitlistCard(waiting.page).getByRole("alert")).toHaveCount(0);

    await expect(openSpots(host.page).getByText("Nobody is on the waitlist.")).toBeVisible({
      timeout: 15_000,
    });
    await expect(openSpots(host.page).getByRole("button", { name: /^Elect / })).toHaveCount(0);
  });

  test("says when the tournament is missing, or has not started", async ({ browser, request }) => {
    const host = await newUser(browser);
    const { tournamentId } = await createTournament(request, made, host);

    await open(host.page, `/tournament/not-a-tournament-${unique()}/live`);
    await expect(host.page.getByText("Error: Tournament not found")).toBeVisible();

    await open(host.page, "/");
    await open(host.page, `/tournament/${tournamentId}/live`);
    await expect(host.page).toHaveURL(`/tournament/${tournamentId}`, { timeout: 15_000 });
  });

  test("shows an empty lobby when nobody is playing", async ({ browser, request }) => {
    const host = await newUser(browser);
    const { tournamentId } = await liveTournament(request, host, []);
    await patchTournament(host.page, tournamentId, (tournament) => ({
      ...tournament,
      participants: [],
      botCount: 0,
    }));
    await openLive(host.page, tournamentId);
    await expect(contestants(host.page).getByText("No contestants.")).toBeVisible();
  });

  test("shows why the games and the leaderboard could not be loaded", async ({
    browser,
    request,
  }) => {
    const host = await newUser(browser);
    const { tournamentId } = await liveTournament(request, host, []);
    await failRoute(host.page, `**/api/tournament/${tournamentId}/games`, "No games for you");
    await failRoute(host.page, `**/api/tournament/${tournamentId}/leaderboard`, "No board for you");
    await openLive(host.page, tournamentId);
    await expect(preview(host.page).getByRole("alert")).toHaveText("No games for you");
    await expect(leaderboard(host.page).getByRole("alert")).toHaveText("No board for you");
  });

  test("follows the games and standings as the server reports them", async ({
    browser,
    request,
  }) => {
    const host = await newUser(browser);
    const { player, tap } = await newTappedUser(browser);
    const { tournamentId } = await liveTournament(request, host, [player]);
    const page = player.page;

    // Two games are under way when the page opens: one without a board
    const first = game("game-1");
    const second = game("game-2", {
      done: true,
      spaces: null,
      starSpaceIndex: null,
      seats: [
        {
          user: person("bob", "Bob"),
          characterId: null,
          position: null,
          stars: 0,
          coins: 0,
          minigamesWon: 0,
        },
        { user: null, characterId: null, position: null, stars: 0, coins: 0, minigamesWon: 0 },
      ],
    });
    await page.route(`**/api/tournament/${tournamentId}/games`, (route) =>
      route.fulfill({ json: [first, second] }),
    );
    await page.route(`**/api/tournament/${tournamentId}/leaderboard`, (route) =>
      route.fulfill({
        json: { tournamentId, standings: [standing("Ada", 1, person("ada", "Ada"))] },
      }),
    );
    await openLive(page, tournamentId);

    const gameOne = preview(page).getByRole("article", { name: /^Game 1/ });
    const gameTwo = preview(page).getByRole("article", { name: /^Game 2/ });
    await expect(gameOne).toContainText("Round 2 of 5");
    await expect(gameTwo).toContainText("Finished");
    await expect(gameTwo.locator(".previewBoard")).toHaveCount(0);
    await expect(gameOne.locator(".previewBoard")).toHaveCount(1);
    await expect(leaderboard(page)).toContainText("Ada");

    // A game's new state replaces it, and a new game is added
    await tap.emit("tournamentGameUpdated", {
      tournamentId,
      game: { ...first, round: 4 },
    });
    await expect(gameOne).toContainText("Round 4 of 5");
    await tap.emit("tournamentGameUpdated", { tournamentId, game: game("game-3") });
    await expect(preview(page).getByRole("article", { name: /^Game 3/ })).toBeVisible();
    // Another tournament's games are none of its business
    await tap.emit("tournamentGameUpdated", {
      tournamentId: "someone-else",
      game: game("game-4"),
    });
    await tap.emit("tournamentLeaderboardUpdated", {
      tournamentId: "someone-else",
      standings: [standing("Zed", 1, person("zed", "Zed"))],
    });
    await tap.emit("tournamentLeaderboardUpdated", {
      tournamentId,
      standings: [standing("Bot 1", 1, null), standing("Ada", 2, person("ada", "Ada"))],
    });
    await expect(leaderboard(page).getByText("Bot 1").first()).toBeVisible();
    await expect(preview(page).getByRole("article")).toHaveCount(3);
    await expect(leaderboard(page)).not.toContainText("Zed");

    // The tournament's own changes show up too; another tournament's don't
    await tap.emit("tournamentUpdated", {
      ...(await (await request.get(`/api/tournament/${tournamentId}`)).json()),
      tournamentId: "someone-else",
      tournamentName: "Not this one",
    });
    await tap.emit("tournamentUpdated", {
      ...(await (await request.get(`/api/tournament/${tournamentId}`)).json()),
      tournamentName: "Renamed live",
    });
    await expect(page.getByRole("heading", { name: "Renamed live: Live Lobby" })).toBeVisible();

    // After the connection drops and comes back, the page loads everything again
    let loads = 0;
    await page.route(`**/api/tournament/${tournamentId}/games`, (route) => {
      loads++;
      return route.fulfill({ json: [first] });
    });
    await tap.drop();
    await expect(preview(page).getByRole("article")).toHaveCount(1, { timeout: 20_000 });
    expect(loads).toBeGreaterThan(0);
  });
});

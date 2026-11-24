import { test, expect, type APIRequestContext, type Browser, type Page } from "@playwright/test";
import { deleteGroup, deleteTournaments, logInUser } from "./testUtils.ts";

const host = { username: "user0", password: "pwd0000" };
const coHost = { username: "user1", password: "pwd1111" };
const player = { username: "user2", password: "pwd2222" };
const other = { username: "user3", password: "pwd3333" };
const waiting = { username: "user4", password: "pwd4444" };
const EVERYONE = [host, coHost, player, other, waiting];

/** What the current test made, deleted after it finishes */
let created: { tournamentId: string; name: string }[] = [];

test.afterEach(async ({ request }) => {
  // The waitlist chats the server made for these tournaments
  const chats = await request.post("/api/friend/chats", { data: { auth: host, payload: {} } });
  const names = new Set(created.map(({ name }) => `${name}: waitlist`));
  for (const { chatId, title } of (await chats.json()) as { chatId: string; title: string }[]) {
    if (names.has(title)) await deleteGroup(request, chatId, EVERYONE);
  }
  await deleteTournaments(
    request,
    host,
    created.map(({ tournamentId }) => tournamentId),
  );
  created = [];
  for (const auth of EVERYONE) {
    await request.post("/api/notification/clear", { data: { auth, payload: {} } });
  }
});

/** The settings for a tournament hosted by user0 with user1 as cohost */
function settings(name: string, capacity: number, date: Date) {
  return {
    tournamentName: name,
    description: "A live lobby test",
    rules: "",
    roundRobin: true,
    bracket: false,
    bannedWords: [],
    kickOut: false,
    roundCount: 3,
    gameRoundCount: 10,
    capacity,
    date: date.toISOString(),
  };
}

/** Posts to a tournament route through the API, as a user */
async function api(request: APIRequestContext, path: string, auth: object, payload: object = {}) {
  const res = await request.post(`/api/tournament/${path}`, { data: { auth, payload } });
  expect(res.ok(), await res.text()).toBe(true);
  return res;
}

/**
 * Makes a tournament for `capacity` players with the given contestants and
 * waitlisted players, then moves its start a few seconds into the future and
 * waits for it to start
 */
async function startedTournament(
  request: APIRequestContext,
  capacity: number,
  contestants: { username: string; password: string }[],
  waitlisted: { username: string; password: string }[] = [],
) {
  const name = `Live ${Math.floor(Math.random() * 1_000_000_000)}`;
  const week = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  const res = await api(request, "create", host, {
    ...settings(name, capacity, week),
    coHost: coHost.username,
    invited: [],
  });
  const { tournamentId } = (await res.json()) as { tournamentId: string };
  created.push({ tournamentId, name });

  for (const user of contestants) {
    await api(request, "invite/create", host, {
      tournamentId,
      audience: { kind: "user", username: user.username },
    });
    await api(request, `${tournamentId}/join`, user);
  }
  for (const user of waitlisted) await api(request, `${tournamentId}/waitlist`, user);

  await api(
    request,
    `${tournamentId}/edit`,
    host,
    settings(name, capacity, new Date(Date.now() + 3000)),
  );
  await new Promise((resolve) => setTimeout(resolve, 3500));
  return { tournamentId, name };
}

/** Logs in on a new page and opens a tournament's live lobby */
async function openLive(browser: Browser, user: typeof host, tournamentId: string) {
  const page = await browser.newPage();
  await logInUser(page, user.username, user.password);
  await page.evaluate((to) => {
    window.history.pushState({}, "", to);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, `/tournament/${tournamentId}/live`);
  await expect(side(page)).toBeVisible({ timeout: 15_000 });
  return page;
}

const side = (page: Page) => page.getByRole("complementary", { name: "Contestants and waitlist" });
const contestants = (page: Page) => page.getByRole("region", { name: /^Contestants/ });
const openSpots = (page: Page) => page.getByRole("region", { name: "Open spots" });
const preview = (page: Page) => page.getByRole("region", { name: "Tournament preview" });
const leaderboard = (page: Page) => page.getByRole("region", { name: "Leaderboard preview" });

/** A player in the stubbed game data below */
const person = (username: string, display: string) => ({ username, display, createdAt: "" });

/**
 * Answers the live lobby's requests for a tournament's games and leaderboard
 * with made-up data, since tournaments don't launch games yet
 */
async function stubGames(page: Page, tournamentId: string) {
  const seats = [
    { user: person("user2", "Ada"), stars: 2, coins: 9, minigamesWon: 1, position: 3 },
    { user: null, stars: 3, coins: 1, minigamesWon: 0, position: 3 },
    { user: person("user3", "Grace"), stars: 0, coins: 20, minigamesWon: 2, position: 10 },
    { user: null, stars: 1, coins: 4, minigamesWon: 0, position: 17 },
  ];
  await page.route(`**/api/tournament/${tournamentId}/games`, (route) =>
    route.fulfill({
      json: [
        {
          gameId: "game-1",
          type: "jamboree",
          round: 2,
          totalRounds: 10,
          done: false,
          spaces: Array.from({ length: 24 }, (_, index) => ({
            index,
            kind: index % 4 === 3 ? "red" : "blue",
          })),
          starSpaceIndex: 5,
          seats: seats.map((seat, index) => ({
            ...seat,
            characterId: ["mario", "luigi", "peach", "toad"][index],
          })),
        },
      ],
    }),
  );
  const standing = (name: string, user: object | null, rest: object) => ({
    name,
    user,
    gamesPlayed: 1,
    ...rest,
  });
  await page.route(`**/api/tournament/${tournamentId}/leaderboard`, (route) =>
    route.fulfill({
      json: {
        tournamentId,
        standings: [
          standing("Bot 1", null, { stars: 3, coins: 1, minigamesWon: 0, rank: 1 }),
          standing("Ada", person("user2", "Ada"), { stars: 2, coins: 9, minigamesWon: 1, rank: 2 }),
          standing("Bot 2", null, { stars: 1, coins: 4, minigamesWon: 0, rank: 3 }),
          standing("Grace", person("user3", "Grace"), {
            stars: 0,
            coins: 20,
            minigamesWon: 2,
            rank: 4,
          }),
        ],
      },
    }),
  );
}

test.describe("The live lobby", () => {
  test("replaces the waiting room once the tournament starts, with bots labelled", async ({
    browser,
    request,
  }) => {
    const { tournamentId, name } = await startedTournament(request, 4, [player]);
    const page = await browser.newPage();
    await logInUser(page, player.username, player.password);
    await page.getByRole("link", { name: "Tournaments" }).click();
    await page.getByRole("link", { name: `A tournament: ${name}` }).click({ timeout: 15_000 });

    await expect(page).toHaveURL(`/tournament/${tournamentId}/live`);
    await expect(page.getByRole("heading", { name: `${name}: Live Lobby` })).toBeVisible({
      timeout: 15_000,
    });
    await expect(contestants(page)).toContainText("4/4");
    for (const bot of ["Bot 1", "Bot 2", "Bot 3"]) {
      await expect(contestants(page).getByText(bot)).toBeVisible();
    }
    await expect(contestants(page).getByText("AI player")).toHaveCount(3);
    await page.close();
  });

  test("shows the tournament preview on the left, and the contestants beside it", async ({
    browser,
    request,
  }) => {
    const { tournamentId } = await startedTournament(request, 2, [player]);
    const page = await openLive(browser, player, tournamentId);

    // The tournament's date has passed and it has no games, so they have concluded
    await expect(preview(page)).toContainText("Games have concluded.");
    await expect(side(page).getByRole("region", { name: /^Contestants/ })).toBeVisible();
    await expect(side(page).getByRole("region", { name: "Waitlist" })).toBeVisible();
    await expect(side(page).getByRole("region", { name: "Tournament preview" })).toHaveCount(0);

    // The preview comes first, with the contestants to its right
    const previewBox = (await preview(page).boundingBox())!;
    const contestantsBox = (await contestants(page).boundingBox())!;
    expect(contestantsBox.x).toBeGreaterThan(previewBox.x + previewBox.width - 1);

    // The leaderboard preview is under the tournament preview, empty until games begin
    await expect(leaderboard(page)).toContainText("The leaderboard will fill in once games begin");
    const leaderboardBox = (await leaderboard(page).boundingBox())!;
    expect(leaderboardBox.y).toBeGreaterThan(previewBox.y + previewBox.height - 1);
    await page.close();
  });

  test("maps each game, with where every player is", async ({ browser, request }) => {
    const { tournamentId } = await startedTournament(request, 2, [player]);
    const page = await browser.newPage();
    await stubGames(page, tournamentId);
    await logInUser(page, player.username, player.password);
    await page.evaluate((to) => {
      window.history.pushState({}, "", to);
      window.dispatchEvent(new PopStateEvent("popstate"));
    }, `/tournament/${tournamentId}/live`);

    const game = preview(page).getByRole("article", { name: /^Game 1/ });
    await expect(game).toContainText("Round 2 of 10", { timeout: 15_000 });
    const seats = game.getByRole("list", { name: "Players in game 1" }).getByRole("listitem");
    await expect(seats).toHaveCount(4);
    await expect(seats.nth(0)).toContainText("Ada");
    await expect(seats.nth(0)).toContainText("Space 4");
    await expect(seats.nth(1)).toContainText("Bot 1");
    await expect(seats.nth(1)).toContainText("AI player");
    await expect(seats.nth(2)).toContainText("Space 11");
    // Two players share space 4, so it holds two tokens
    await expect(page.locator(".previewSpace").nth(3).locator(".previewToken")).toHaveCount(2);
    await page.close();
  });

  test("shows the top players in each category, and overall", async ({ browser, request }) => {
    const { tournamentId } = await startedTournament(request, 2, [player]);
    const page = await browser.newPage();
    await stubGames(page, tournamentId);
    await logInUser(page, player.username, player.password);
    await page.evaluate((to) => {
      window.history.pushState({}, "", to);
      window.dispatchEvent(new PopStateEvent("popstate"));
    }, `/tournament/${tournamentId}/live`);

    const category = (name: string) =>
      leaderboard(page).getByRole("region", { name }).getByRole("listitem");
    await expect(category("Most Stars")).toHaveCount(3, { timeout: 15_000 });
    await expect(category("Most Stars").first()).toContainText("Bot 1");
    await expect(category("Most Coins").first()).toContainText("Grace");
    await expect(category("Most Coins").first()).toContainText("20 coins");
    await expect(category("Most Mini-games").first()).toContainText("Grace");
    await expect(category("Most Mini-games").first()).toContainText("2 won");
    await expect(category("Overall Leaderboard")).toHaveCount(4);
    await expect(category("Overall Leaderboard").nth(1)).toContainText("2.");
    await expect(category("Overall Leaderboard").nth(1)).toContainText("Ada");
    await page.close();
  });

  test("lets a contestant ask to leave, and a host elect a replacement", async ({
    browser,
    request,
  }) => {
    const { tournamentId, name } = await startedTournament(request, 2, [player, other], [waiting]);
    const playerPage = await openLive(browser, player, tournamentId);
    const hostPage = await openLive(browser, coHost, tournamentId);

    // Asking to leave asks first
    await side(playerPage)
      .getByRole("button", { name: `Request to leave ${name}` })
      .click();
    await playerPage.getByRole("dialog").getByRole("button", { name: "Request to Leave" }).click();
    await expect(side(playerPage).getByText("You asked to leave.")).toBeVisible();
    await expect(
      side(playerPage).getByRole("button", { name: "Cancel your request to leave" }),
    ).toBeVisible();

    // The host sees it live, and elects the waitlisted player after confirming
    await expect(openSpots(hostPage)).toBeVisible({ timeout: 15_000 });
    await expect(contestants(hostPage).getByText("asked to leave")).toBeVisible();
    await openSpots(hostPage)
      .getByRole("button", { name: /^Elect .* to replace / })
      .click();
    await hostPage.getByRole("dialog").getByRole("button", { name: "Elect" }).click();
    await expect(openSpots(hostPage)).toHaveCount(0);
    await expect(contestants(hostPage).getByText(`@${waiting.username}`)).toBeVisible();
    await expect(contestants(hostPage).getByText(`@${player.username}`)).toHaveCount(0);

    // The player who left sees it live too
    await expect(contestants(playerPage).getByText(`@${player.username}`)).toHaveCount(0, {
      timeout: 15_000,
    });
    await expect(side(playerPage).getByRole("button", { name: /Request to leave/ })).toHaveCount(0);
    await playerPage.close();
    await hostPage.close();
  });

  test("shows election controls only to the hosts", async ({ browser, request }) => {
    const { tournamentId } = await startedTournament(request, 2, [player, other], [waiting]);
    await api(request, `${tournamentId}/leave-request`, player);

    const waitingPage = await openLive(browser, waiting, tournamentId);
    await expect(
      openSpots(waitingPage).getByRole("button", { name: /^I'm interested/ }),
    ).toBeVisible();
    await expect(openSpots(waitingPage).getByRole("button", { name: /^Elect / })).toHaveCount(0);
    await expect(
      openSpots(waitingPage).getByRole("button", { name: /with an AI bot$/ }),
    ).toHaveCount(0);

    const otherPage = await openLive(browser, other, tournamentId);
    await expect(openSpots(otherPage).getByRole("button")).toHaveCount(0);
    await expect(side(otherPage).getByRole("button", { name: /^Request to leave/ })).toBeVisible();

    const hostPage = await openLive(browser, host, tournamentId);
    await expect(openSpots(hostPage).getByRole("button", { name: /^Elect / })).toHaveCount(1);
    await expect(
      openSpots(hostPage).getByRole("button", { name: /with an AI bot$/ }),
    ).toBeVisible();
    await expect(side(hostPage).getByRole("button", { name: /^Request to leave/ })).toHaveCount(0);
    for (const page of [waitingPage, otherPage, hostPage]) await page.close();
  });

  test("offers the spot in a chat, where the waitlisted player can say they're interested", async ({
    browser,
    request,
  }) => {
    const { tournamentId, name } = await startedTournament(request, 2, [player, other], [waiting]);
    await api(request, `${tournamentId}/leave-request`, player);
    const chats = await request.post("/api/friend/chats", {
      data: { auth: waiting, payload: {} },
    });
    const chat = ((await chats.json()) as { chatId: string; title: string }[]).find(
      ({ title }) => title === `${name}: waitlist`,
    )!;

    const page = await browser.newPage();
    await logInUser(page, waiting.username, waiting.password);
    await page.evaluate((to) => {
      window.history.pushState({}, "", to);
      window.dispatchEvent(new PopStateEvent("popstate"));
    }, `/chats/group/${chat.chatId}`);
    await expect(page.getByText("asked to leave").first()).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText("· Automated").first()).toBeVisible();
    await page.getByRole("button", { name: "I'm interested in this tournament spot" }).click();
    await expect(page.getByText("The hosts can see you're interested.")).toBeVisible();

    const hostPage = await openLive(browser, host, tournamentId);
    await expect(openSpots(hostPage).getByText("interested", { exact: true })).toBeVisible();
    await page.close();
    await hostPage.close();
  });

  test("gives the spot to a bot at once when nobody is waiting", async ({ browser, request }) => {
    const { tournamentId, name } = await startedTournament(request, 2, [player, other]);
    const page = await openLive(browser, player, tournamentId);
    await side(page)
      .getByRole("button", { name: `Request to leave ${name}` })
      .click();
    await expect(page.getByRole("dialog")).toContainText("an AI bot will take your spot");
    await page.getByRole("dialog").getByRole("button", { name: "Request to Leave" }).click();
    await expect(side(page).getByText("An AI bot took your spot")).toBeVisible();
    await expect(contestants(page).getByText("Bot 1")).toBeVisible();
    await expect(contestants(page).getByText(`@${player.username}`)).toHaveCount(0);
    await page.close();
  });
});

import { test, expect, type APIRequestContext, type Browser, type Page } from "@playwright/test";
import type { TournamentInfo } from "@gamenite/shared";
import { deleteTournaments, logInUser } from "./testUtils.ts";
import {
  api,
  byUsername,
  goTo,
  HOST,
  PLAYERS,
  reportRound,
  scheduleOf,
  startedTournament,
  startRounds,
} from "./tournamentPlay.ts";

/*
 * Running a tournament from its live lobby: the host starts it, players go
 * from the lobby (or a notification) to their board games, and the host
 * completes rounds and abandons games that won't finish. Also the official
 * standings on the leaderboards, and picking a format when hosting.
 */

const [user2] = PLAYERS;

/** What the current test made, deleted after it finishes */
let created: string[] = [];

test.afterEach(async ({ request }) => {
  await deleteTournaments(request, HOST, created);
  created = [];
  for (const auth of [HOST, ...PLAYERS]) {
    await request.post("/api/notification/clear", { data: { auth, payload: {} } });
  }
});

/** A tournament whose start time has passed, remembered for cleanup */
async function tournament(request: APIRequestContext, options = {}) {
  const made = await startedTournament(request, { prefix: "Hosting", ...options });
  created.push(made.tournamentId);
  return made;
}

/** Logs in on a new page and opens a tournament's live lobby */
async function openLive(browser: Browser, user: typeof HOST, tournamentId: string) {
  const page = await browser.newPage();
  await logInUser(page, user.username, user.password);
  await goTo(page, `/tournament/${tournamentId}/live`);
  await expect(page.getByRole("region", { name: "Tournament preview" })).toBeVisible({
    timeout: 15_000,
  });
  return page;
}

const rounds = (page: Page) => page.getByRole("region", { name: "Tournament rounds" });
const round = (page: Page, number: number) =>
  rounds(page).getByRole("region", { name: new RegExp(`^Round ${number}\\b`) });

test.describe("Starting a tournament", () => {
  test("lets the host start it from the live lobby, making its board games", async ({
    browser,
    request,
  }) => {
    const { tournamentId } = await tournament(request);
    const hostPage = await openLive(browser, HOST, tournamentId);
    const playerPage = await openLive(browser, user2, tournamentId);

    // Players wait for the host
    await expect(
      playerPage.getByText("Rounds begin when the host starts the tournament."),
    ).toBeVisible();
    await expect(playerPage.getByRole("button", { name: "Start tournament" })).toHaveCount(0);

    await hostPage.getByRole("button", { name: "Start tournament" }).click();
    // Starting makes the first round's board games, which can take a moment
    await expect(round(hostPage, 1)).toHaveAttribute("aria-current", "step", { timeout: 15_000 });
    // Everyone watching sees it start
    await expect(round(playerPage, 1)).toContainText("In progress", { timeout: 15_000 });
    const schedule = await scheduleOf(request, tournamentId);
    expect(schedule.rounds[0].games.every(({ gameId }) => gameId)).toBe(true);
    await hostPage.close();
    await playerPage.close();
  });
});

test.describe("Getting to your game", () => {
  test("links each game to its board game, and yours says Play", async ({ browser, request }) => {
    const { tournamentId } = await tournament(request);
    const schedule = await startRounds(request, tournamentId);
    const page = await openLive(browser, user2, tournamentId);
    const mySlot = schedule.slots.find(({ user }) => user?.username === user2.username)!.slot;
    const myGame = schedule.rounds[0].games.findIndex(({ slots }) => slots.includes(mySlot));
    const { gameId } = schedule.rounds[0].games[myGame];

    await expect(rounds(page).getByRole("link", { name: /^Watch: / })).toHaveCount(
      schedule.rounds[0].games.length - 1,
    );
    await rounds(page)
      .getByRole("link", { name: `Play your game: Round 1, Game ${myGame + 1}` })
      .click();
    await expect(page).toHaveURL(`/game/${gameId}`);
    // A seated player can start their tournament game
    await expect(page.getByRole("button", { name: "Start Game" })).toBeEnabled({
      timeout: 15_000,
    });
    await page.close();
  });

  test("offers your game from Next, too", async ({ browser, request }) => {
    const { tournamentId } = await tournament(request);
    const schedule = await startRounds(request, tournamentId);
    const page = await openLive(browser, user2, tournamentId);
    await page.getByRole("button", { name: /^Next/ }).click();
    await page.getByRole("link", { name: "Open your game" }).click();
    const games = schedule.rounds[0].games.map(({ gameId }) => `/game/${gameId}`);
    expect(games).toContain(new URL(page.url()).pathname);
    await page.close();
  });

  test("tells players their game is ready, linking to it", async ({ browser, request }) => {
    const { tournamentId, name } = await tournament(request);
    const page = await browser.newPage();
    await logInUser(page, user2.username, user2.password);
    await expect(page.getByRole("button", { name: /^Open notifications/ })).toBeVisible();

    const schedule = await startRounds(request, tournamentId);
    const mySlot = schedule.slots.find(({ user }) => user?.username === user2.username)!.slot;
    const { gameId } = schedule.rounds[0].games.find(({ slots }) => slots.includes(mySlot))!;
    // It is in the notifications panel, and opening it goes to the game
    await page.getByRole("button", { name: /^Open notifications/ }).click();
    const notification = page
      .getByRole("region", { name: "Notifications", exact: true })
      .getByText(`Your next game in ${name} is ready to play`);
    await expect(notification).toBeVisible({ timeout: 15_000 });
    await notification.click();
    await expect(page).toHaveURL(`/game/${gameId}`);
    await page.close();
  });
});

test.describe("Running rounds as the host", () => {
  test("completes a round once its results are in", async ({ browser, request }) => {
    const { tournamentId } = await tournament(request);
    await startRounds(request, tournamentId);
    const page = await openLive(browser, HOST, tournamentId);
    await expect(page.getByRole("button", { name: /^Complete round/ })).toHaveCount(0);

    await reportRound(request, tournamentId, byUsername);
    await page.getByRole("button", { name: "Complete round 1" }).click();
    await expect(round(page, 2)).toHaveAttribute("aria-current", "step");
    await expect(round(page, 1)).toContainText("Complete");
    await page.close();
  });

  test("abandons a game that won't finish, after asking", async ({ browser, request }) => {
    const { tournamentId } = await tournament(request);
    await startRounds(request, tournamentId);
    const page = await openLive(browser, HOST, tournamentId);
    const firstGame = round(page, 1).getByRole("article", { name: /^Game 1\b/ });

    await firstGame.getByRole("button", { name: "Abandon Round 1, Game 1" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText("Abandon Round 1, Game 1? It ends now");
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(firstGame).toContainText("Playing");

    await firstGame.getByRole("button", { name: "Abandon Round 1, Game 1" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Abandon game" }).click();
    await expect(firstGame.getByRole("heading")).toContainText("Finished");
    const schedule = await scheduleOf(request, tournamentId);
    expect(schedule.rounds[0].games[0].result?.status).toBe("abandoned");
    await page.close();
  });

  test("doesn't give players the host's buttons", async ({ browser, request }) => {
    const { tournamentId } = await tournament(request);
    await startRounds(request, tournamentId);
    await reportRound(request, tournamentId, byUsername);
    const page = await openLive(browser, user2, tournamentId);
    await expect(rounds(page)).toBeVisible();
    await expect(page.getByRole("button", { name: /^Abandon/ })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^Complete round/ })).toHaveCount(0);
    await page.close();
  });

  test("shows the host an error the server gives", async ({ browser, request }) => {
    const { tournamentId } = await tournament(request);
    const page = await openLive(browser, HOST, tournamentId);
    await page.route("**/schedule/start", (route) =>
      route.fulfill({ status: 400, json: { error: "The lineup isn't final yet" } }),
    );
    await page.getByRole("button", { name: "Start tournament" }).click();
    await expect(page.getByRole("alert")).toContainText("The lineup isn't final yet");
    // Nothing started, so the host can try again
    await expect(page.getByRole("button", { name: "Start tournament" })).toBeEnabled();
    await page.close();
  });
});

test.describe("The leaderboards, once the rounds have started", () => {
  test("rank by the official standings, with points", async ({ browser, request }) => {
    const { tournamentId } = await tournament(request);
    await startRounds(request, tournamentId);
    await reportRound(request, tournamentId, byUsername);
    const page = await openLive(browser, user2, tournamentId);

    const overall = page.getByRole("region", { name: "Overall Leaderboard" });
    await expect(overall.getByRole("listitem").first()).toContainText(/\d+ pts/, {
      timeout: 15_000,
    });

    await page.getByRole("button", { name: /^Full leaderboard for/ }).click();
    await expect(page.getByText(/^The official standings: ranked by placement points/)).toBeVisible(
      {
        timeout: 15_000,
      },
    );
    await expect(page.getByRole("columnheader", { name: "Points" })).toBeVisible();
    await page.close();
  });
});

test.describe("Picking a format when hosting", () => {
  test("explains each format, and asks a partial round robin for its rotations", async ({
    page,
  }) => {
    await logInUser(page, HOST.username, HOST.password);
    await goTo(page, "/tournament/new");
    const format = page.getByLabel("Format:");
    await expect(page.getByText("The tournament can't start until it has a format.")).toBeVisible();
    await expect(page.getByLabel("Rotations:")).toHaveCount(0);

    await format.selectOption({ label: "Bracket" });
    await expect(page.getByText("The top two in each game advance")).toBeVisible();
    await format.selectOption({ label: "Partial round robin" });
    await expect(page.getByLabel("Rotations:")).toHaveValue("1");

    // Zero rotations isn't allowed: the browser won't submit it
    await page.getByLabel("Rotations:").fill("0");
    await page.getByRole("button", { name: "Create Tournament" }).click();
    const valid = await page
      .getByLabel("Rotations:")
      .evaluate((input) => (input as HTMLInputElement).validity.valid);
    expect(valid).toBe(false);
    await expect(page).toHaveURL("/tournament/new");
  });

  test("saves the format, and shows it when editing", async ({ page, request }) => {
    const name = `Hosting ${Math.floor(Math.random() * 1_000_000_000)}`;
    const week = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    const res = await api(request, "create", HOST, {
      tournamentName: name,
      description: "",
      rules: "",
      roundRobin: true,
      bracket: false,
      format: "partialRoundRobin",
      rotations: 2,
      bannedWords: [],
      kickOut: false,
      roundCount: 2,
      gameRoundCount: 5,
      capacity: 8,
      date: week.toISOString(),
      invited: [],
    });
    const { tournamentId } = (await res.json()) as TournamentInfo;
    created.push(tournamentId);

    await logInUser(page, HOST.username, HOST.password);
    await goTo(page, `/tournament/${tournamentId}/edit`);
    await expect(page.getByLabel("Format:")).toHaveValue("partialRoundRobin", { timeout: 15_000 });
    await expect(page.getByLabel("Rotations:")).toHaveValue("2");

    await page.getByLabel("Format:").selectOption({ label: "Round robin, then bracket" });
    await page.getByLabel("Number of rounds:").fill("4");
    await page.getByRole("button", { name: "Save Changes" }).click();
    await expect(page.getByText("Changes saved")).toBeVisible();
    const saved = (await (
      await request.get(`/api/tournament/${tournamentId}`)
    ).json()) as TournamentInfo;
    expect(saved).toMatchObject({ format: "combination", roundRobin: true, bracket: true });
  });
});

import { test, expect, type Browser, type Page } from "@playwright/test";
import {
  type Made,
  type Player,
  type SocketTap,
  cleanUp,
  closePlayers,
  createTournament,
  failRoute,
  open,
  signUp,
  tapSocket,
} from "./covTournamentHelpers.ts";

let made: Made = { tournaments: [], groups: [] };
let players: Player[] = [];

test.afterEach(async ({ request }) => {
  await cleanUp(request, made);
  made = { tournaments: [], groups: [] };
  await closePlayers(players);
  players = [];
});

/** Signs up a player whose live socket can be sent made-up events */
async function newTappedUser(browser: Browser) {
  const held: { tap?: SocketTap } = {};
  const player = await signUp(browser, {}, async (page) => {
    held.tap = await tapSocket(page);
  });
  players.push(player);
  return { player, tap: held.tap! };
}

/** Signs up a player and remembers to close them */
async function newUser(browser: Browser) {
  const player = await signUp(browser);
  players.push(player);
  return player;
}

const tab = (page: Page, name: "Local" | "Global") => page.getByRole("tab", { name });
const panel = (page: Page) => page.getByRole("tabpanel");

/** A made-up leaderboard row */
function row(rank: number, name: string, username: string | null, extra: object = {}) {
  return {
    rank,
    user: username ? { username, display: name, createdAt: "" } : null,
    name,
    wins: 10 - rank,
    played: 12,
    winRate: 50,
    achievements: [],
    ...extra,
  };
}

/** A made-up tournament leaderboard, answered for any tournament id */
function fullBoard(tournamentId: string, changes: object = {}) {
  return {
    tournamentId,
    tournamentName: "Stubbed",
    started: true,
    metric: "stars",
    hasResults: true,
    rows: [],
    you: null,
    ...changes,
  };
}

test.describe("The tournament leaderboard page", () => {
  test("ranks by stars and coins once games are played, and reloads on updates", async ({
    browser,
    request,
  }) => {
    const host = await newUser(browser);
    const { player: viewer, tap } = await newTappedUser(browser);
    const { tournamentId } = await createTournament(request, made, host);
    const { page } = viewer;

    let loads = 0;
    await page.route(`**/api/tournament/${tournamentId}/leaderboard/full**`, (route) => {
      loads++;
      return route.fulfill({
        json: fullBoard(tournamentId, {
          rows: [
            row(1, "Ada", "ada", {
              tournament: { stars: 4, coins: 30, minigamesWon: 2, gamesPlayed: 3 },
            }),
            row(2, "Bot 1", null, {
              tournament: { stars: 2, coins: 12, minigamesWon: 1, gamesPlayed: 3 },
            }),
            // A player who hasn't played yet has no totals
            row(3, "Cy", "cy", { winRate: null }),
          ],
          you: row(7, "Me", viewer.username, {
            tournament: { stars: 0, coins: 1, minigamesWon: 0, gamesPlayed: 1 },
          }),
        }),
      });
    });
    await open(page, `/tournament/${tournamentId}/leaderboard`);

    const table = panel(page).getByRole("table", { name: "Stubbed leaderboard" });
    for (const heading of ["Stars", "Coins", "Mini-games", "Games"]) {
      await expect(table.getByRole("columnheader", { name: heading, exact: true })).toBeVisible();
    }
    await expect(page.getByText("Ranked by stars, then coins")).toBeVisible();
    const ada = table.getByRole("row", { name: /Ada/ });
    await expect(ada.getByRole("cell").nth(1)).toHaveText("4");
    await expect(ada.getByRole("cell").nth(2)).toHaveText("30");
    const bot = table.getByRole("row", { name: /Bot 1/ });
    await expect(bot).toContainText("AI player");
    await expect(bot.getByRole("cell").last()).toHaveText("–");
    // Nothing played yet counts as zero
    await expect(table.getByRole("row", { name: /Cy/ }).getByRole("cell").nth(1)).toHaveText("0");
    // The viewer is pinned under the table, with a You tag
    await expect(table.getByRole("rowgroup", { name: "Your rank" })).toContainText("You");

    // Updates to the tournament, or its games, reload it; other tournaments' don't
    const before = loads;
    await tap.emit("tournamentLeaderboardUpdated", { tournamentId: "someone-else", standings: [] });
    await tap.emit("tournamentLeaderboardUpdated", { tournamentId, standings: [] });
    await expect.poll(() => loads).toBeGreaterThan(before);
    expect(loads).toBe(before + 1);

    // The arrow, Home, and End keys move between the tabs
    await page.route("**/api/leaderboard?**", (route) =>
      route.fulfill({
        json: {
          rows: [row(1, "Dee", "dee", { winRate: null }), row(2, "Eve", "eve")],
          total: 2,
          page: 1,
          pageSize: 20,
          you: null,
        },
      }),
    );
    await tab(page, "Local").focus();
    await page.keyboard.press("ArrowRight");
    await expect(tab(page, "Global")).toHaveAttribute("aria-selected", "true");
    await expect(tab(page, "Global")).toBeFocused();
    await expect(panel(page).getByRole("row", { name: /Dee/ })).toContainText("–");
    await page.keyboard.press("Home");
    await expect(tab(page, "Local")).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("End");
    await expect(tab(page, "Global")).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("ArrowLeft");
    await expect(tab(page, "Local")).toHaveAttribute("aria-selected", "true");
    // Other keys leave the tabs alone
    await page.keyboard.press("x");
    await expect(tab(page, "Local")).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("ArrowLeft");
    await expect(tab(page, "Global")).toHaveAttribute("aria-selected", "true");
  });

  test("says when there is nobody to rank, or the board can't be loaded", async ({
    browser,
    request,
  }) => {
    const host = await newUser(browser);
    const { tournamentId } = await createTournament(request, made, host);
    const { page } = host;
    const url = `**/api/tournament/${tournamentId}/leaderboard/full**`;

    await page.route(url, (route) => route.fulfill({ json: fullBoard(tournamentId) }));
    await open(page, `/tournament/${tournamentId}/leaderboard`);
    await expect(panel(page).getByText("No players yet.")).toBeVisible();

    await page.unroute(url);
    await failRoute(page, url, "The board is broken");
    await open(page, "/");
    await open(page, `/tournament/${tournamentId}/leaderboard`);
    await expect(panel(page).getByRole("alert")).toHaveText("The board is broken");
    await expect(page.getByText("doesn't exist")).toHaveCount(0);
  });

  test("pages through the global board, and says when a page or the board is empty", async ({
    browser,
    request,
  }) => {
    const host = await newUser(browser);
    const { tournamentId } = await createTournament(request, made, host);
    const { page } = host;
    const global = `/tournament/${tournamentId}/leaderboard?view=global`;

    await page.route("**/api/leaderboard?**", (route) => {
      const pageNumber = Number(new URL(route.request().url()).searchParams.get("page"));
      return route.fulfill({
        json: {
          rows: pageNumber === 3 ? [] : [row(pageNumber, `Page ${pageNumber}`, `p${pageNumber}`)],
          total: 45,
          page: pageNumber,
          pageSize: 20,
          you: null,
        },
      });
    });
    await open(page, global);
    await expect(panel(page).getByRole("row", { name: /Page 1/ })).toBeVisible();
    await panel(page).getByRole("button", { name: "Next" }).click();
    await expect(panel(page).getByRole("row", { name: /Page 2/ })).toBeVisible();
    await expect(page).toHaveURL(/page=2/);
    await panel(page).getByRole("button", { name: "Previous" }).click();
    await expect(panel(page).getByRole("row", { name: /Page 1/ })).toBeVisible();
    await panel(page).getByRole("button", { name: "Next" }).click();
    await panel(page).getByRole("button", { name: "Next" }).click();
    await expect(panel(page).getByText("No players on this page.")).toBeVisible();

    // A made-up page number counts as the first page
    await open(page, `${global}&page=abc`);
    await expect(panel(page).getByText("Page 1 of 3")).toBeVisible();
    await expect(panel(page).getByRole("button", { name: "Previous" })).toBeDisabled();

    await page.unroute("**/api/leaderboard?**");
    await failRoute(page, "**/api/leaderboard?**", "No global board");
    await open(page, "/");
    await open(page, global);
    await expect(panel(page).getByRole("alert")).toHaveText("No global board");
  });
});

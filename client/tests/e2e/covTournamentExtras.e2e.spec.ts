import { test, expect, type Browser } from "@playwright/test";
import {
  type Made,
  type Player,
  cleanUp,
  closePlayers,
  createTournament,
  open,
  post,
  signUp,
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
async function newUser(browser: Browser) {
  const player = await signUp(browser);
  players.push(player);
  return player;
}

test.describe("Around the tournament lobby", () => {
  test("opens the full leaderboard from the lobby and returns to it", async ({
    browser,
    request,
  }) => {
    const host = await newUser(browser);
    const player = await newUser(browser);
    const { tournamentId, name } = await createTournament(request, made, host);
    await open(player.page, `/tournament/${tournamentId}`);
    await player.page.getByRole("button", { name: `Full leaderboard for ${name}` }).click();
    await expect(player.page).toHaveURL(`/tournament/${tournamentId}/leaderboard`);
    await expect(player.page.getByRole("heading", { name: "Leaderboard" })).toBeVisible();
    await player.page.getByRole("link", { name: "← Back to the tournament" }).click();
    await expect(player.page).toHaveURL(`/tournament/${tournamentId}`);
  });

  test("counts contestants in the tournament list, and welcomes a joiner by link", async ({
    browser,
    request,
  }) => {
    const host = await newUser(browser);
    const player = await newUser(browser);
    const { tournamentId, name } = await createTournament(request, made, host);
    const res = await post(request, "tournament/invite/create", host.auth, {
      tournamentId,
      audience: { kind: "user", username: player.username },
    });
    const { inviteId } = (await res.json()) as { inviteId: string };

    await open(player.page, `/tournament/invite/${inviteId}`);
    await expect(player.page).toHaveURL(`/tournament/${tournamentId}`, { timeout: 15_000 });
    await expect(player.page.getByRole("status")).toHaveText(
      "You're in! See you at the tournament.",
    );

    await open(player.page, "/tournaments");
    const item = player.page.getByRole("listitem").filter({ hasText: `A tournament: ${name}` });
    await expect(item).toContainText("1/4 players");
    await item.getByRole("link").click();
    await expect(player.page).toHaveURL(`/tournament/${tournamentId}`);
  });
});

test.describe("Profiles", () => {
  test("show tournament badges on the player's own profile only", async ({ browser }) => {
    const me = await newUser(browser);
    const other = await newUser(browser);
    await open(me.page, `/profile/${me.username}`);
    await expect(me.page.getByRole("heading", { name: "Tournament badges" })).toBeVisible();
    await me.page.locator('a[href$="/ceremony"]').first().click();
    await expect(me.page).toHaveURL(/\/ceremony$/);

    await open(me.page, `/profile/${other.username}`);
    await expect(me.page).toHaveURL(`/profile/${other.username}`);
    await expect(me.page.getByRole("heading", { name: "Tournament badges" })).toHaveCount(0);
  });
});

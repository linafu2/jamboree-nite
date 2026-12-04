import { test, expect, type Browser } from "@playwright/test";
import {
  type Made,
  type Player,
  cleanUp,
  closePlayers,
  createTournament,
  inviteAndJoin,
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

test.describe("Using a tournament invite link", () => {
  test("waitlists a player when the tournament is full, and still opens it for them later", async ({
    browser,
    request,
  }) => {
    const host = await newUser(browser);
    const first = await newUser(browser);
    const second = await newUser(browser);
    const late = await newUser(browser);
    const { tournamentId } = await createTournament(request, made, host, undefined, {
      capacity: 2,
    });
    await inviteAndJoin(request, host, tournamentId, first);
    await inviteAndJoin(request, host, tournamentId, second);

    const res = await post(request, "tournament/invite/create", host.auth, {
      tournamentId,
      audience: { kind: "user", username: late.username },
    });
    const { inviteId } = (await res.json()) as { inviteId: string };

    await open(late.page, `/tournament/invite/${inviteId}`);
    await expect(late.page).toHaveURL(`/tournament/${tournamentId}`, { timeout: 15_000 });
    await expect(late.page.getByRole("status").filter({ hasText: "waitlist" })).toHaveText(
      "The tournament is full, so you're on the waitlist.",
    );

    // The link has been used, but the player is already on the waitlist, so it still leads there
    await open(late.page, "/");
    await open(late.page, `/tournament/invite/${inviteId}`);
    await expect(late.page).toHaveURL(`/tournament/${tournamentId}`, { timeout: 15_000 });
  });

  test("explains why the link does not work for a player who is banned", async ({
    browser,
    request,
  }) => {
    const host = await newUser(browser);
    const banned = await newUser(browser);
    const { tournamentId } = await createTournament(request, made, host);
    const res = await post(request, "tournament/invite/create", host.auth, {
      tournamentId,
      audience: { kind: "user", username: banned.username },
    });
    const { inviteId } = (await res.json()) as { inviteId: string };
    await post(request, `tournament/${tournamentId}/ban`, host.auth, {
      username: banned.username,
    });

    await open(banned.page, `/tournament/invite/${inviteId}`);
    await expect(banned.page.getByRole("heading", { name: "Tournament invite" })).toBeVisible();
    await expect(banned.page.getByText("You are banned from this tournament")).toBeVisible();
    await expect(banned.page).toHaveURL(`/tournament/invite/${inviteId}`);
  });
});

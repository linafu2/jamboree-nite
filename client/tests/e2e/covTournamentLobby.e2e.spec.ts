import { test, expect, type Browser, type Page } from "@playwright/test";
import { befriend } from "./testUtils.ts";
import {
  type Made,
  type Player,
  cleanUp,
  closePlayers,
  createGroup,
  createTournament,
  failRoute,
  inviteAndJoin,
  open,
  patchTournament,
  post,
  signUp,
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
async function newUser(browser: Browser) {
  const player = await signUp(browser);
  players.push(player);
  return player;
}

const MINUTE = 60 * 1000;
const side = (page: Page) => page.getByRole("complementary", { name: "Contestants and waitlist" });
const card = (page: Page, name: string) => side(page).getByRole("region", { name });

/** Opens a tournament's lobby, and waits for it to load */
async function openLobby(page: Page, tournamentId: string) {
  await open(page, `/tournament/${tournamentId}`);
  await expect(side(page)).toBeVisible({ timeout: 15_000 });
}

test.describe("The tournament lobby, as time passes", () => {
  test("locks the lineup, with one AI bot, when the start gets close", async ({
    browser,
    request,
  }) => {
    const host = await newUser(browser);
    const player = await newUser(browser);
    // Locks 15 minutes before it starts, a few seconds from now
    const { tournamentId } = await createTournament(request, made, host, 15 * MINUTE + 5000, {
      capacity: 2,
      roundRobin: false,
      bracket: true,
      roundCount: 1,
      bannedWords: ["darn"],
      bannedWordLimit: 2,
      kickOut: false,
    });
    await inviteAndJoin(request, host, tournamentId, player);

    await openLobby(player.page, tournamentId);
    await expect(player.page.getByText("Format: Bracket")).toBeVisible();
    await expect(player.page.getByText("Banned word limit: 2")).toBeVisible();
    await expect(player.page.getByText("then players are kicked out")).toHaveCount(0);
    await expect(player.page.getByText("Players: 1/2")).toBeVisible();
    await expect(side(player.page).getByRole("button", { name: /^Leave / })).toBeVisible();

    // Once it locks, the page reloads by itself: the bot takes the open spot
    await expect(player.page.getByText("Players: 2/2 (1 AI bot)")).toBeVisible({ timeout: 20_000 });
    await expect(
      side(player.page).getByText("This tournament is about to begin, so the lineup is final."),
    ).toBeVisible();
    await expect(card(player.page, "Contestants").getByText("Bot 1")).toBeVisible();
    // Contestants now ask to leave instead
    await expect(
      side(player.page).getByRole("button", { name: /^Request to leave / }),
    ).toBeVisible();
  });

  test("moves everyone to the live lobby when the start time comes", async ({
    browser,
    request,
  }) => {
    const host = await newUser(browser);
    const player = await newUser(browser);
    const { tournamentId, name } = await createTournament(request, made, host, 6500, {
      capacity: 4,
    });
    await openLobby(player.page, tournamentId);
    await expect(player.page).toHaveURL(`/tournament/${tournamentId}/live`, { timeout: 25_000 });
    await expect(player.page.getByRole("heading", { name: `${name}: Live Lobby` })).toBeVisible();
  });

  test("keeps what it has when reloading at the start fails", async ({ browser, request }) => {
    const host = await newUser(browser);
    const player = await newUser(browser);
    const { tournamentId, name } = await createTournament(request, made, host, 15 * MINUTE + 5000);
    await openLobby(player.page, tournamentId);

    // The reload that comes with locking is refused
    await player.page.route(`**/api/tournament/${tournamentId}`, (route) => route.abort());
    await player.page.waitForTimeout(7500);
    await expect(player.page.getByRole("heading", { name, level: 1 })).toBeVisible();
    await expect(side(player.page).getByText("This tournament is about to begin")).toHaveCount(0);
  });
});

test.describe("The tournament lobby, when things go wrong", () => {
  test("says when the tournament, or its invites, cannot be loaded", async ({
    browser,
    request,
  }) => {
    const host = await newUser(browser);
    const player = await newUser(browser);
    const { tournamentId } = await createTournament(request, made, host);

    await open(player.page, `/tournament/not-a-tournament-${unique()}`);
    await expect(player.page.getByText("Error: Tournament not found")).toBeVisible();

    await failRoute(player.page, `**/api/tournament/${tournamentId}/invited`, "Invites are down");
    await open(player.page, "/");
    await open(player.page, `/tournament/${tournamentId}`);
    await expect(player.page.getByText("Error: Invites are down")).toBeVisible();
  });

  test("shows why joining or asking to join failed", async ({ browser, request }) => {
    const host = await newUser(browser);
    const player = await newUser(browser);
    const { tournamentId } = await createTournament(request, made, host);
    await openLobby(player.page, tournamentId);

    await failRoute(
      player.page,
      `**/api/tournament/${tournamentId}/request`,
      "Requests are closed",
    );
    await card(player.page, "Contestants").getByRole("button", { name: "Request to Join" }).click();
    await expect(player.page.getByRole("alert")).toHaveText("Requests are closed");
    await expect(
      card(player.page, "Contestants").getByRole("button", { name: "Request to Join" }),
    ).toBeEnabled();
  });

  test("says when a tournament has no format set", async ({ browser, request }) => {
    const host = await newUser(browser);
    const player = await newUser(browser);
    const { tournamentId } = await createTournament(request, made, host);
    await patchTournament(player.page, tournamentId, (tournament) => ({
      ...tournament,
      roundRobin: false,
      bracket: false,
    }));
    await openLobby(player.page, tournamentId);

    await expect(player.page.getByText("Format: Not set")).toBeVisible();
  });

  test("shows a banned player only the tournament's name and hosts", async ({
    browser,
    request,
  }) => {
    const host = await newUser(browser);
    const player = await newUser(browser);
    const { tournamentId, name } = await createTournament(request, made, host);
    await patchTournament(player.page, tournamentId, (tournament) => ({
      ...tournament,
      participants: [
        {
          user: { username: player.username, display: player.username, createdAt: "" },
          status: "banned",
        },
      ],
    }));
    await open(player.page, `/tournament/${tournamentId}`);

    await expect(player.page.getByRole("heading", { name })).toBeVisible();
    await expect(player.page.getByText("You have been banned from this tournament")).toBeVisible();
    await expect(player.page.getByText(`Hosted by ${host.username}`)).toBeVisible();
    // A banned player has no way in
    await expect(side(player.page)).toHaveCount(0);
  });

  test("offers to accept a request onto the waitlist once the tournament is full", async ({
    browser,
    request,
  }) => {
    const host = await newUser(browser);
    const asker = await newUser(browser);
    const first = await newUser(browser);
    const second = await newUser(browser);
    const { tournamentId } = await createTournament(request, made, host, undefined, {
      capacity: 2,
    });
    // The request comes in before the tournament fills up
    await post(request, `tournament/${tournamentId}/request`, asker.auth);
    await inviteAndJoin(request, host, tournamentId, first);
    await inviteAndJoin(request, host, tournamentId, second);

    await openLobby(host.page, tournamentId);
    const accept = card(host.page, "Requests to join").getByRole("button", {
      name: /^Accept .*'s request$/,
    });
    await expect(accept).toHaveAttribute("title", "Accept onto the waitlist");
    await accept.click();
    await expect(card(host.page, "Waitlist").getByText(`@${asker.username}`)).toBeVisible();
  });

  test("catches up with other players, even when its invite check fails", async ({
    browser,
    request,
  }) => {
    const host = await newUser(browser);
    const player = await newUser(browser);
    const asker = await newUser(browser);
    const { tournamentId } = await createTournament(request, made, host);
    await openLobby(player.page, tournamentId);

    // From now on the check for an invite fails, as it would after a hiccup
    await failRoute(player.page, `**/api/tournament/${tournamentId}/invited`, "Hiccup");
    await post(request, `tournament/${tournamentId}/request`, asker.auth);
    await expect(player.page.getByRole("heading", { name: "Asked to join" })).toBeVisible({
      timeout: 15_000,
    });
    await expect(player.page.getByText(`@${asker.username}`)).toBeVisible();
  });
});

test.describe("Inviting from the lobby", () => {
  test("says who could not be messaged, and carries on if the refresh fails", async ({
    browser,
    request,
  }) => {
    const host = await newUser(browser);
    const stranger = await newUser(browser);
    const mate = await newUser(browser);
    await befriend(host, mate);
    const group = await createGroup(request, made, host, [mate]);
    const { tournamentId } = await createTournament(request, made, host);
    await openLobby(host.page, tournamentId);
    const invites = host.page.getByRole("region", { name: "Invite players" });
    const sendInvites = invites.getByRole("button", { name: /^Send invites|Sending/ });

    // A stranger can't be messaged, so nothing at all is sent
    await host.page.getByLabel("Invite by username").fill(stranger.username);
    await invites
      .locator(".inviteRow")
      .getByRole("button", { name: "Invite", exact: true })
      .click();
    await expect(sendInvites).toBeEnabled();
    await sendInvites.click();
    await expect(invites.getByRole("status")).toContainText(
      `Couldn't message ${stranger.username}, since you aren't friends.`,
    );
    await expect(invites.getByRole("status")).not.toContainText("Invites were sent");
    await expect(sendInvites).toBeDisabled();

    // A group whose link can't be made, and a tournament that can't be reloaded afterwards
    await invites.getByRole("button", { name: "Groups", exact: true }).click();
    await invites
      .getByRole("listitem")
      .filter({ hasText: group.name })
      .getByRole("button", { name: "Invite" })
      .click();
    await failRoute(host.page, "**/api/tournament/invite/create", "No links today");
    await host.page.route(`**/api/tournament/${tournamentId}`, (route) => route.abort());
    await sendInvites.click();
    await expect(invites.getByRole("status")).toContainText(
      `Couldn't send an invite to ${group.name}.`,
    );
    await expect(sendInvites).toBeDisabled();
    await expect(invites.getByText("No players invited yet.")).toBeVisible();
  });

  test("explains why friends and groups could not be listed", async ({ browser, request }) => {
    const host = await newUser(browser);
    const { tournamentId } = await createTournament(request, made, host);
    await openLobby(host.page, tournamentId);
    const invites = host.page.getByRole("region", { name: "Invite players" });

    await failRoute(host.page, "**/api/friend/info", "Friends are away");
    await invites.getByRole("button", { name: "Friends" }).click();
    await expect(invites.locator("p.error-message")).toHaveText("Error: Friends are away");

    await failRoute(host.page, "**/api/friend/chats", "Chats are away");
    await invites.getByRole("button", { name: "Groups", exact: true }).click();
    await expect(invites.locator("p.error-message")).toHaveText("Error: Chats are away");
  });

  test("blocks a group whose members are already reached, until they are taken back", async ({
    browser,
    request,
  }) => {
    const host = await newUser(browser);
    const mate = await newUser(browser);
    await befriend(host, mate);
    const first = await createGroup(request, made, host, [mate]);
    const second = await createGroup(request, made, host, [mate]);
    const other = await newUser(browser);
    await befriend(host, other);
    const third = await createGroup(request, made, host, [other]);
    const { tournamentId } = await createTournament(request, made, host);
    await openLobby(host.page, tournamentId);
    const invites = host.page.getByRole("region", { name: "Invite players" });
    const row = (name: string) => invites.getByRole("listitem").filter({ hasText: name });

    await invites.getByRole("button", { name: "Groups", exact: true }).click();
    await row(first.name).getByRole("button", { name: "Invite" }).click();
    // The other group has the same members, so it would reach nobody new
    await row(second.name).getByRole("button", { name: "Invite" }).click({ force: true });
    await expect(row(second.name).getByRole("status")).toHaveText(
      "All members of this group have been invited.",
    );
    await expect(invites.getByLabel("invited")).toHaveCount(1);

    // Taking the first back frees the second
    await invites.getByRole("button", { name: `Uninvite ${first.name}` }).click();
    await row(second.name).getByRole("button", { name: "Invite" }).click();
    await expect(row(second.name).getByRole("button", { name: "Invited ✓" })).toBeDisabled();
    await expect(row(second.name).getByRole("status")).toHaveCount(0);

    // A group with different members is invited alongside it
    await row(third.name).getByRole("button", { name: "Invite" }).click();
    await expect(invites.getByRole("button", { name: /^Uninvite Group/ })).toHaveCount(2);
  });
});

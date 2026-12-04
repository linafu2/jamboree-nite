import { test, expect, type Browser, type Page } from "@playwright/test";
import {
  type Made,
  type Player,
  cleanUp,
  closePlayers,
  createTournament,
  open,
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
async function newUser(browser: Browser, prepare?: (page: Page) => Promise<void>): Promise<Player> {
  const player = await signUp(browser, {}, prepare);
  players.push(player);
  return player;
}

type Chat = Record<string, unknown>;

/**
 * Changes what the page is told about a tournament's chat. The changes can be
 * replaced from one visit to the lobby to the next, through the returned function.
 */
async function patchChat(page: Page, tournamentId: string, first: Chat) {
  let changes = first;
  await page.route(`**/api/tournament/${tournamentId}/chat`, async (route) => {
    try {
      const response = await route.fetch();
      const chat = (await response.json()) as Chat;
      await route.fulfill({ response, json: { ...chat, ...changes } });
    } catch (err) {
      // A request that was still in flight when the test finished and closed the page is not a failure
      if (!page.isClosed()) throw err;
    }
  });
  return (next: Chat) => {
    changes = next;
  };
}

/** Visits the lobby again, so that the chat is asked for again */
async function revisit(page: Page, tournamentId: string) {
  await open(page, "/");
  await open(page, `/tournament/${tournamentId}`);
}

const chat = (page: Page) => page.getByRole("region", { name: "Chat" });
const moderation = (page: Page) => page.getByRole("group", { name: "Moderate chat" });

test.describe("A tournament's chat, in each standing a player can have", () => {
  test("counts the banned words a player has used", async ({ browser, request }) => {
    const host = await newUser(browser);
    const player = await newUser(browser);
    const { tournamentId } = await createTournament(request, made, host);
    const change = await patchChat(player.page, tournamentId, { strikes: 0 });
    await open(player.page, `/tournament/${tournamentId}`);
    await expect(chat(player.page).getByRole("textbox")).toBeVisible();
    await expect(player.page.getByText(/Banned words used/)).toHaveCount(0);

    // Without a limit, there is only a count
    change({ strikes: 2, bannedWordLimit: undefined, exempt: false });
    await revisit(player.page, tournamentId);
    await expect(player.page.getByText("Banned words used: 2", { exact: true })).toBeVisible();

    // With a limit, what is left of it
    change({ strikes: 1, bannedWordLimit: 3, exempt: false });
    await revisit(player.page, tournamentId);
    await expect(player.page.getByText("Banned words used: 1/3", { exact: true })).toBeVisible();

    // The limit does not apply to those who are exempt from it
    change({ strikes: 1, bannedWordLimit: 3, exempt: true });
    await revisit(player.page, tournamentId);
    await expect(player.page.getByText("Banned words used: 1", { exact: true })).toBeVisible();
  });

  test("tells a player who can only read the chat why", async ({ browser, request }) => {
    const host = await newUser(browser);
    const player = await newUser(browser);
    const { tournamentId } = await createTournament(request, made, host);
    const change = await patchChat(player.page, tournamentId, {
      chatBanned: true,
      strikes: 3,
      bannedWordLimit: 3,
    });
    await open(player.page, `/tournament/${tournamentId}`);
    await expect(player.page.getByText("You have been banned from chat")).toBeVisible();
    // The count is only for those who can still talk
    await expect(player.page.getByText(/Banned words used/)).toHaveCount(0);

    change({ muted: true, chatBanned: false, strikes: 0 });
    await revisit(player.page, tournamentId);
    await expect(player.page.getByText("You have been muted in chat")).toBeVisible();
    await expect(player.page.getByText("You have been banned from chat")).toHaveCount(0);
  });

  test("says when the chat is loading, and when it cannot be loaded", async ({
    browser,
    request,
  }) => {
    const host = await newUser(browser);
    const player = await newUser(browser);
    const { tournamentId } = await createTournament(request, made, host);
    await player.page.route(`**/api/tournament/${tournamentId}/chat`, async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      await route.fulfill({ status: 400, json: { error: "The chat is closed" } });
    });
    await open(player.page, `/tournament/${tournamentId}`);
    await expect(player.page.getByText("Loading chat…")).toBeVisible();
    await expect(
      player.page.getByRole("alert").filter({ hasText: "The chat is closed" }),
    ).toBeVisible();
    await expect(player.page.getByText("Loading chat…")).toHaveCount(0);
  });
});

test.describe("Moderating a tournament's chat", () => {
  test("lists who is muted, if the server says", async ({ browser, request }) => {
    const host = await newUser(browser);
    const { tournamentId } = await createTournament(request, made, host);
    const muted = { username: "quiet_one", display: "Quiet One", createdAt: "" };
    const change = await patchChat(host.page, tournamentId, { exempt: true });
    await open(host.page, `/tournament/${tournamentId}`);
    await expect(moderation(host.page)).toBeVisible();
    // Nobody is muted, whether the server leaves the list out or sends it empty
    await expect(moderation(host.page).getByText("Muted", { exact: true })).toHaveCount(0);

    change({ exempt: true, mutedUsers: [] });
    await revisit(host.page, tournamentId);
    await expect(moderation(host.page)).toBeVisible();
    await expect(moderation(host.page).getByText("Muted", { exact: true })).toHaveCount(0);

    change({ exempt: true, mutedUsers: [muted] });
    await revisit(host.page, tournamentId);
    await expect(moderation(host.page).getByText("Muted", { exact: true })).toBeVisible();
    await expect(moderation(host.page).getByText("@quiet_one")).toBeVisible();
    await expect(host.page.getByRole("button", { name: "Unmute Quiet One" })).toBeVisible();
  });

  test("reports a refusal that is not an error object", async ({ browser, request }) => {
    const host = await newUser(browser, async (page) => {
      // Makes the app's tournament requests fail with the server's message itself, not an Error
      await page.route(/\/src\/services\/tournamentService\.ts(\?.*)?$/, async (route) => {
        const response = await route.fetch();
        const body = (await response.text()).replace(
          /throw new Error\(res\.data\.error\)/g,
          "throw res.data.error",
        );
        expect(body).toContain("throw res.data.error");
        await route.fulfill({ response, body });
      });
    });
    const { tournamentId } = await createTournament(request, made, host);
    await patchChat(host.page, tournamentId, { exempt: true });
    await host.page.route(`**/api/tournament/${tournamentId}/chat/mute`, (route) =>
      route.fulfill({ status: 400, json: { error: "Nobody by that name" } }),
    );
    await open(host.page, `/tournament/${tournamentId}`);

    await moderation(host.page).getByLabel("Username to mute or ban").fill("@nobody");
    await moderation(host.page).getByRole("button", { name: "Mute" }).click();
    await expect(moderation(host.page).getByRole("alert")).toHaveText("Nobody by that name");

    // The chat itself can be refused the same way
    await host.page.unroute(`**/api/tournament/${tournamentId}/chat`);
    await host.page.route(`**/api/tournament/${tournamentId}/chat`, (route) =>
      route.fulfill({ status: 400, json: { error: "The chat is down" } }),
    );
    await revisit(host.page, tournamentId);
    await expect(
      host.page.getByRole("alert").filter({ hasText: "The chat is down" }),
    ).toBeVisible();
  });
});

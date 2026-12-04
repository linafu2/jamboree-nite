import { test, expect, type APIRequestContext, type Browser, type Page } from "@playwright/test";
import { deleteTournaments, logInUser } from "./testUtils.ts";

type Auth = { username: string; password: string };

const host = { username: "user0", password: "pwd0000" };
const coHost = { username: "user1", password: "pwd1111" };
const player = { username: "user2", password: "pwd2222" };
const viewer = { username: "user3", password: "pwd3333" };

/** Tournaments made by the current test, deleted after it finishes */
let createdTournaments: string[] = [];

test.afterEach(async ({ request }) => {
  await deleteTournaments(request, host, createdTournaments);
  createdTournaments = [];
  for (const auth of [player, viewer]) {
    await request.post("/api/notification/clear", { data: { auth, payload: {} } });
  }
});

/**
 * Creates a tournament hosted by user0 with user1 as cohost, whose banned
 * word is "boo" with a limit of 2, through the API
 *
 * @param startsInMs - How long from now it starts (default: a week)
 */
async function createTournament(request: APIRequestContext, startsInMs = 7 * 24 * 60 * 60 * 1000) {
  const name = `Chat ${Math.floor(Math.random() * 1_000_000_000)}`;
  const res = await request.post("/api/tournament/create", {
    data: {
      auth: host,
      payload: {
        tournamentName: name,
        description: "A chat test",
        rules: "Be nice",
        coHost: coHost.username,
        invited: [],
        roundRobin: true,
        bracket: false,
        bannedWords: ["boo"],
        bannedWordLimit: 2,
        kickOut: false,
        roundCount: 3,
        gameRoundCount: 10,
        capacity: 8,
        date: new Date(Date.now() + startsInMs).toISOString(),
      },
    },
  });
  expect(res.ok()).toBe(true);
  const { tournamentId } = (await res.json()) as { tournamentId: string };
  createdTournaments.push(tournamentId);
  return { tournamentId, name };
}

/** Logs in on a new page and opens a tournament's lobby, without reloading the app */
async function openLobby(browser: Browser, user: Auth, path: string): Promise<Page> {
  const page = await browser.newPage();
  await logInUser(page, user.username, user.password);
  await page.evaluate((to) => {
    window.history.pushState({}, "", to);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, path);
  return page;
}

const chat = (page: Page) => page.getByRole("region", { name: "Chat", exact: true });
const messageBox = (page: Page) => chat(page).getByPlaceholder("Send a message to chat");
const moderation = (page: Page) => chat(page).getByRole("group", { name: "Moderate chat" });

/** Sends a chat message, once the chat has loaded */
async function say(page: Page, text: string) {
  await expect(messageBox(page)).toBeVisible({ timeout: 15_000 });
  await messageBox(page).fill(text);
  await messageBox(page).press("Enter");
}

/** Mutes, unmutes, or bans someone from the Moderate section, as the host or cohost */
async function moderate(page: Page, username: string, action: "Mute" | "Ban") {
  await moderation(page).getByLabel("Username to mute or ban").fill(username);
  await moderation(page).getByRole("button", { name: action, exact: true }).click();
}

test.describe("A tournament's chat", () => {
  test("is shared by the waiting room's players and viewers, with banned words hidden", async ({
    browser,
    request,
  }) => {
    const { tournamentId } = await createTournament(request);
    const sender = await openLobby(browser, player, `/tournament/${tournamentId}`);
    const reader = await openLobby(browser, viewer, `/tournament/${tournamentId}`);
    // The chat sits in the side, with the contestants and waitlist
    await expect(
      sender
        .getByRole("complementary", { name: "Contestants and waitlist" })
        .getByRole("region", { name: "Chat", exact: true }),
    ).toHaveCount(1);

    await say(sender, "hello boo");
    await expect(chat(reader).getByText("hello ***")).toBeVisible({ timeout: 15_000 });
    await expect(chat(sender).getByText("Banned words used: 1/2")).toBeVisible();
    await expect(chat(reader).getByText("hello boo")).toHaveCount(0);
    // Only the host and cohost can moderate
    await expect(moderation(sender)).toHaveCount(0);
  });

  test("bans a player from chat once they reach the banned word limit", async ({
    browser,
    request,
  }) => {
    const { tournamentId } = await createTournament(request);
    const page = await openLobby(browser, player, `/tournament/${tournamentId}`);

    await say(page, "boo boo");
    await expect(chat(page).getByText("You have been banned from chat")).toBeVisible();
    await expect(messageBox(page)).toHaveCount(0);
    // They can still read what they and others said
    await expect(chat(page).getByText("*** ***")).toBeVisible();
  });

  test("never bans the host or cohost from chat", async ({ browser, request }) => {
    const { tournamentId } = await createTournament(request);
    for (const organizer of [host, coHost]) {
      const page = await openLobby(browser, organizer, `/tournament/${tournamentId}`);
      await say(page, "boo boo boo");
      await expect(chat(page).getByText("Banned words used: 3")).toBeVisible();
      await expect(messageBox(page)).toBeVisible();
      await expect(chat(page).getByText("You have been banned from chat")).toHaveCount(0);
      await page.close();
    }
  });

  test("is also in the live lobby, with the same messages", async ({ browser, request }) => {
    const { tournamentId } = await createTournament(request, 2000);
    await new Promise((resolve) => setTimeout(resolve, 2500));
    const sender = await openLobby(browser, player, `/tournament/${tournamentId}/live`);
    await say(sender, "good luck everyone");
    const reader = await openLobby(browser, host, `/tournament/${tournamentId}/live`);
    await expect(chat(reader).getByText("good luck everyone")).toBeVisible({ timeout: 15_000 });
  });
});

test.describe("Moderating a tournament's chat", () => {
  test("lets the host mute a player, who is told and notified, and unmute them", async ({
    browser,
    request,
  }) => {
    const { tournamentId, name } = await createTournament(request);
    const organizer = await openLobby(browser, host, `/tournament/${tournamentId}`);
    const muted = await openLobby(browser, player, `/tournament/${tournamentId}`);
    await expect(messageBox(muted)).toBeVisible({ timeout: 15_000 });

    await moderate(organizer, player.username, "Mute");
    await expect(
      moderation(organizer).getByText(`${player.username} has been muted.`),
    ).toBeVisible();
    await expect(moderation(organizer).getByRole("button", { name: /^Unmute / })).toBeVisible();

    // The muted player's chat changes right away, without reloading
    await expect(chat(muted).getByText("You have been muted in chat")).toBeVisible();
    await expect(messageBox(muted)).toHaveCount(0);
    await muted.getByRole("button", { name: /^Open notifications/ }).click();
    await expect(
      muted
        .getByRole("region", { name: "Notifications", exact: true })
        .getByText(`${host.username} has muted you in ${name}`),
    ).toBeVisible();
    const notifications = await request.post("/api/notification/list", {
      data: { auth: player, payload: {} },
    });
    expect(await notifications.json()).toEqual([
      expect.objectContaining({ kind: "tournamentMuted", tournamentName: name }),
    ]);

    await moderation(organizer)
      .getByRole("button", { name: /^Unmute / })
      .click();
    await expect(
      moderation(organizer).getByText(`${player.username} has been unmuted.`),
    ).toBeVisible();
    await expect(messageBox(muted)).toBeVisible();
    await say(muted, "thanks");
    await expect(chat(organizer).getByText("thanks")).toBeVisible({ timeout: 15_000 });
  });

  test("lets the cohost ban a viewer, who then only sees the title and hosts", async ({
    browser,
    request,
  }) => {
    const { tournamentId, name } = await createTournament(request);
    const organizer = await openLobby(browser, coHost, `/tournament/${tournamentId}`);
    const banned = await openLobby(browser, viewer, `/tournament/${tournamentId}`);
    await expect(messageBox(banned)).toBeVisible({ timeout: 15_000 });

    await moderate(organizer, viewer.username, "Ban");
    await expect(
      moderation(organizer).getByText(`${viewer.username} has been banned from this tournament.`),
    ).toBeVisible();

    // The banned viewer's lobby changes right away
    await expect(banned.getByText("You have been banned from this tournament")).toBeVisible({
      timeout: 15_000,
    });
    await expect(banned.getByRole("heading", { name, level: 1 })).toBeVisible();
    await expect(banned.getByText(/^Hosted by /)).toBeVisible();
    await expect(chat(banned)).toHaveCount(0);
    await expect(
      banned.getByRole("complementary", { name: "Contestants and waitlist" }),
    ).toHaveCount(0);
    await expect(banned.getByRole("heading", { name: "Details" })).toHaveCount(0);
  });

  test("shows a banned player only the title and hosts in the live lobby", async ({
    browser,
    request,
  }) => {
    const { tournamentId, name } = await createTournament(request, 2000);
    const res = await request.post(`/api/tournament/${tournamentId}/ban`, {
      data: { auth: host, payload: { username: viewer.username } },
    });
    expect(res.ok()).toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 2500));

    const page = await openLobby(browser, viewer, `/tournament/${tournamentId}/live`);
    await expect(page.getByText("You have been banned from this tournament")).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByRole("heading", { name: `${name}: Live Lobby` })).toBeVisible();
    await expect(page.getByText(/^Hosted by /)).toBeVisible();
    await expect(page.getByRole("button", { name: /^View award ceremony/ })).toHaveCount(0);
    await expect(page.getByRole("complementary", { name: "Contestants and waitlist" })).toHaveCount(
      0,
    );
    await expect(chat(page)).toHaveCount(0);
  });

  test("won't let the host mute or ban the cohost", async ({ browser, request }) => {
    const { tournamentId } = await createTournament(request);
    const organizer = await openLobby(browser, host, `/tournament/${tournamentId}`);
    await expect(moderation(organizer)).toBeVisible({ timeout: 15_000 });

    await moderate(organizer, coHost.username, "Mute");
    await expect(moderation(organizer).getByRole("alert")).toHaveText(
      "The host and cohost can't be muted",
    );
    await moderate(organizer, coHost.username, "Ban");
    await expect(moderation(organizer).getByRole("alert")).toHaveText(
      "The host and cohost can't be banned",
    );
  });
});

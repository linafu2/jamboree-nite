import { test, expect, type BrowserContext, type Page } from "@playwright/test";
import { deleteGroup, deleteTournaments, logInUser } from "./testUtils.ts";

// user0 and user2 are friends in the seed data, so they have a direct chat
const host = { username: "user0", password: "pwd0000" };
const coHost = { username: "user1", password: "pwd1111" };
const player = { username: "user2", password: "pwd2222" };

let hostContext: BrowserContext;
let playerContext: BrowserContext;
let hostPage: Page;
let playerPage: Page;

/** What the current test made, deleted after it finishes */
let createdTournaments: string[] = [];
let createdGroups: string[] = [];

/**
 * Creates a tournament hosted by user0 with user1 as cohost, through the API
 * @returns the new tournament's id and its unique name
 */
async function createTournament(page: Page) {
  const name = `Notify ${Math.floor(Math.random() * 1_000_000_000)}`;
  const res = await page.request.post("/api/tournament/create", {
    data: {
      auth: host,
      payload: {
        tournamentName: name,
        description: name,
        rules: "",
        coHost: coHost.username,
        invited: [],
        roundRobin: true,
        bracket: false,
        bannedWords: [],
        kickOut: false,
        roundCount: 3,
        gameRoundCount: 10,
        capacity: 8,
        date: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
      },
    },
  });
  expect(res.ok()).toBe(true);
  const { tournamentId } = (await res.json()) as { tournamentId: string };
  createdTournaments.push(tournamentId);
  return { tournamentId, name };
}

/** Sends an invite as the host, through the API */
async function sendInvite(page: Page, tournamentId: string, audience: object) {
  const res = await page.request.post("/api/tournament/invite/create", {
    data: { auth: host, payload: { tournamentId, audience } },
  });
  expect(res.ok()).toBe(true);
}

/** Creates a group chat of the host and the player, through the API */
async function createGroup(page: Page): Promise<string> {
  const res = await page.request.post("/api/group/create", {
    data: { auth: host, payload: { name: "Notify squad", usernames: [player.username] } },
  });
  expect(res.ok()).toBe(true);
  const { chatId } = (await res.json()) as { chatId: string };
  createdGroups.push(chatId);
  return chatId;
}

/** A user's stored notifications, through the API */
async function storedNotifications(page: Page, auth: object): Promise<unknown[]> {
  const res = await page.request.post("/api/notification/list", { data: { auth, payload: {} } });
  return (await res.json()) as unknown[];
}

/**
 * Logs in the player with no notifications left over from earlier runs, and
 * waits until their page is listening for new ones
 */
async function logInPlayer() {
  await playerPage.request.post("/api/notification/clear", {
    data: { auth: player, payload: {} },
  });
  const loaded = playerPage.waitForResponse("**/api/notification/list");
  await logInUser(playerPage, player.username, player.password);
  await loaded;
  await expect(playerPage.getByRole("button", { name: "Open notifications" })).toBeVisible();
}

/**
 * Goes to a page without reloading, so the user stays logged in (`page.goto`
 * reloads the app, which logs the user out)
 */
async function navigateInApp(page: Page, path: string) {
  await page.evaluate((to) => {
    window.history.pushState({}, "", to);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, path);
}

/** Waits for the player's page to finish a notification request */
const finished = (route: "delete" | "clear") =>
  playerPage.waitForResponse(`**/api/notification/${route}`);

const toasts = () => playerPage.getByRole("region", { name: "New notifications" });
const panel = () => playerPage.getByRole("region", { name: "Notifications", exact: true });
const bell = () => playerPage.getByRole("button", { name: /^Open notifications/ });
const INVITE_TEXT = `${host.username} has sent you a tournament invite`;

test.beforeEach(async ({ browser }) => {
  hostContext = await browser.newContext();
  playerContext = await browser.newContext();
  hostPage = await hostContext.newPage();
  playerPage = await playerContext.newPage();
  await logInPlayer();
});

test.afterEach(async ({ request }) => {
  await hostContext.close();
  await playerContext.close();

  // Deleting a tournament also deletes its invites
  await deleteTournaments(request, host, createdTournaments);
  for (const chatId of createdGroups) await deleteGroup(request, chatId, [player, host]);
  await request.post("/api/notification/clear", { data: { auth: player, payload: {} } });
  createdTournaments = [];
  createdGroups = [];
});

test.describe("Tournament invite notifications", () => {
  test("an invite sent in a chat pops up for the invited player and opens that chat", async () => {
    const { tournamentId } = await createTournament(hostPage);

    // The host sends the invite the usual way, from their chat with the player
    await logInUser(hostPage, host.username, host.password);
    await navigateInApp(hostPage, `/chats/${player.username}`);
    await hostPage.getByRole("button", { name: "🏆 Invite" }).click();
    await hostPage.getByLabel("Tournament to invite to").selectOption(tournamentId);
    await hostPage.getByRole("button", { name: "Send invite" }).click();
    await expect(hostPage.getByText("Invite sent")).toBeVisible();

    // Only the player is notified, with the host's name
    await expect(toasts().getByRole("button", { name: INVITE_TEXT })).toBeVisible();
    await expect(bell()).toHaveAccessibleName("Open notifications (1)");
    await expect(
      hostPage.getByRole("button", { name: /has sent you a tournament invite/ }),
    ).toHaveCount(0);

    // Clicking it opens the chat with the host, where the invite still shows as usual
    const deleted = finished("delete");
    await toasts().getByRole("button", { name: INVITE_TEXT }).click();
    await expect(playerPage).toHaveURL(`/chats/${host.username}`);
    await expect(
      playerPage.getByRole("link", { name: "View tournament invite →" }).last(),
    ).toBeVisible();

    // Opening it removes it
    await expect(bell()).toHaveAccessibleName("Open notifications");
    await deleted;
    expect(await storedNotifications(playerPage, player)).toEqual([]);
  });

  test("the x dismisses a toast without leaving the page", async () => {
    const { tournamentId } = await createTournament(hostPage);
    await sendInvite(hostPage, tournamentId, { kind: "user", username: player.username });

    await expect(toasts().getByRole("button", { name: INVITE_TEXT })).toBeVisible();
    const deleted = finished("delete");
    await toasts().getByRole("button", { name: "Dismiss notification" }).click();
    await deleted;

    await expect(playerPage).toHaveURL("/");
    await expect(toasts().getByRole("button", { name: INVITE_TEXT })).toHaveCount(0);
    await bell().click();
    await expect(panel().getByText("No notifications")).toBeVisible();
    expect(await storedNotifications(playerPage, player)).toEqual([]);
  });

  test("the panel lists notifications newest first, and each opens its chat", async () => {
    const { tournamentId } = await createTournament(hostPage);
    const chatId = await createGroup(hostPage);
    await sendInvite(hostPage, tournamentId, { kind: "user", username: player.username });
    await expect(bell()).toHaveAccessibleName("Open notifications (1)");
    await sendInvite(hostPage, tournamentId, { kind: "group", chatId });
    await expect(bell()).toHaveAccessibleName("Open notifications (2)");

    await bell().click();
    await expect(bell()).toHaveAttribute("aria-expanded", "true");
    await expect(panel().getByRole("listitem")).toHaveCount(2);

    // Each item has its own x; deleting one keeps the other
    await panel()
      .getByRole("listitem")
      .last()
      .getByRole("button", { name: "Dismiss notification" })
      .click();
    await expect(panel().getByRole("listitem")).toHaveCount(1);

    // The one left is the newest: the group invite
    await panel().getByRole("button", { name: INVITE_TEXT }).click();
    await expect(playerPage).toHaveURL(`/chats/group/${chatId}`);
    await expect(panel()).toHaveCount(0);
  });

  test("clear all empties the list, and clicking outside closes the panel", async () => {
    const { tournamentId } = await createTournament(hostPage);
    await sendInvite(hostPage, tournamentId, { kind: "user", username: player.username });
    await sendInvite(hostPage, tournamentId, { kind: "user", username: player.username });
    await expect(bell()).toHaveAccessibleName("Open notifications (2)");

    await bell().click();
    await expect(panel().getByRole("listitem")).toHaveCount(2);
    const cleared = finished("clear");
    await panel().getByRole("button", { name: "Clear all notifications" }).click();
    await cleared;

    await expect(panel().getByText("No notifications")).toBeVisible();
    await expect(bell()).toHaveAccessibleName("Open notifications");
    expect(await storedNotifications(playerPage, player)).toEqual([]);

    await playerPage.mouse.click(700, 300);
    await expect(panel()).toHaveCount(0);
  });

  test("notifications sent while logged out are there after logging in", async () => {
    await playerContext.close();
    playerContext = await hostContext.browser()!.newContext();
    playerPage = await playerContext.newPage();
    await playerPage.request.post("/api/notification/clear", {
      data: { auth: player, payload: {} },
    });

    const { tournamentId } = await createTournament(hostPage);
    await sendInvite(hostPage, tournamentId, { kind: "user", username: player.username });

    await logInUser(playerPage, player.username, player.password);
    await expect(bell()).toHaveAccessibleName("Open notifications (1)");
    await bell().click();
    await expect(panel().getByRole("button", { name: INVITE_TEXT })).toBeVisible();
  });
});

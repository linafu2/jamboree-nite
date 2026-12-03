import { test, expect, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { flushCoverage, SocketTap } from "./covSocketTap.ts";
import { befriend, newPlayer, openFriends } from "./testUtils.ts";

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

type Player = { page: Page; context: BrowserContext; username: string };

/** A player as the API describes them */
const person = (username: string, display: string = username) => ({
  username,
  display,
  createdAt: new Date().toISOString(),
});

/** A friend request as the API describes it */
const request = (
  requestID: string,
  sentBy: ReturnType<typeof person>,
  sentTo: ReturnType<typeof person>,
) => ({
  requestID,
  sentBy,
  sentTo,
  status: "pending",
  createdAt: new Date().toISOString(),
});

/** A player's presence as the API describes it, active this long ago (or never) */
const presence = (username: string, connected: boolean, activeAgo: number | null) => ({
  username,
  connected,
  lastActiveAt: activeAgo === null ? null : new Date(Date.now() - activeAgo).toISOString(),
});

/** Signs up a brand-new player whose clock a test controls and whose socket it can watch */
async function clockedPlayer(browser: Browser) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.clock.install();
  const tap = new SocketTap(page);
  await tap.install();
  const username = "user" + Math.floor(Math.random() * 2_000_000_000);
  await page.goto("/login");
  await page.getByRole("button", { name: "Create New Account" }).click();
  await page.getByLabel("Username").fill(username);
  await page.getByLabel("Password", { exact: true }).fill("pwd_for_" + username);
  await page.getByLabel("Confirm Password").fill("pwd_for_" + username);
  await page.getByRole("button", { name: "Sign Up" }).click();
  await page.waitForURL("/");
  return { page, context, username, tap };
}

/** A friend's row on the Friends page */
const row = (page: Page, username: string) =>
  page.getByRole("listitem").filter({ hasText: `@${username}` });

test.describe("The Friends page's requests", () => {
  let alice: Player;
  let bob: Player;

  test.beforeEach(async ({ browser }) => {
    alice = await newPlayer(browser);
    bob = await newPlayer(browser);
  });

  test.afterEach(async () => {
    await flushCoverage(alice.context, bob.context);
    await alice.context.close();
    await bob.context.close();
  });

  test("should send a request when Enter is pressed, but not an empty one", async () => {
    await openFriends(alice.page);
    const input = alice.page.getByLabel("Username to add");

    await input.press("Enter");
    await input.fill("   ");
    await input.press("Enter");
    await expect(alice.page.getByRole("tab", { name: /^Outgoing/ })).toContainText("0");
    await expect(alice.page.locator(".friendError")).toHaveCount(0);

    await input.fill(` ${bob.username} `);
    await input.press("Enter");
    await expect(alice.page.getByRole("tab", { name: /^Outgoing/ })).toContainText("1");
    await expect(input).toHaveValue("");
    await expect(alice.page.locator(".friendError")).toHaveCount(0);
  });

  test("should say it is loading, then explain when friends can't be loaded", async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    await alice.page.route("**/api/friend/info", async (route) => {
      await gate;
      await route.fulfill({ status: 400, json: { error: "Friends are unavailable" } });
    });
    // The page it starts from may have its own Loading... messages, so let them finish
    await expect(alice.page.getByText("Loading...")).toHaveCount(0);
    await alice.page.getByRole("link", { name: "Friends", exact: true }).click();
    await expect(alice.page.getByText("Loading...")).toBeVisible();

    release();
    await expect(alice.page.getByText("Error: Friends are unavailable")).toBeVisible();
    await expect(alice.page.getByRole("heading", { name: "Friends" })).toHaveCount(0);
  });

  test("should explain why a request can't be answered, cancelled or removed", async () => {
    const ghost = person("ghost1", "Ghost One");
    const me = person(alice.username);
    await alice.page.route("**/api/friend/info", (route) =>
      route.fulfill({
        json: {
          friends: [ghost],
          incomingRequests: [request("incoming-1", person("ghost2", "Ghost Two"), me)],
          outgoingRequests: [request("outgoing-1", me, person("ghost3", "Ghost Three"))],
        },
      }),
    );
    for (const action of ["accept", "decline", "revoke", "remove"]) {
      await alice.page.route(`**/api/friend/${action}`, (route) =>
        route.fulfill({ status: 400, json: { error: `Cannot ${action} that` } }),
      );
    }
    await openFriends(alice.page);
    const error = alice.page.locator(".friendError");

    await row(alice.page, "ghost1").getByRole("button", { name: "Remove" }).click();
    await expect(error).toHaveText("Error: Cannot remove that");

    await alice.page.getByRole("tab", { name: /^Incoming/ }).click();
    await row(alice.page, "ghost2").getByRole("button", { name: "Accept" }).click();
    await expect(error).toHaveText("Error: Cannot accept that");
    await row(alice.page, "ghost2").getByRole("button", { name: "Decline" }).click();
    await expect(error).toHaveText("Error: Cannot decline that");

    await alice.page.getByRole("tab", { name: /^Outgoing/ }).click();
    await row(alice.page, "ghost3").getByRole("button", { name: "Cancel" }).click();
    await expect(error).toHaveText("Error: Cannot revoke that");

    // Nothing changed
    await expect(row(alice.page, "ghost3")).toBeVisible();
  });

  test("should clear an error once something works", async () => {
    await befriend(alice, bob);
    await openFriends(alice.page);
    await alice.page.getByLabel("Username to add").fill("nobody_" + alice.username);
    await alice.page.getByRole("button", { name: "Send request" }).click();
    await expect(alice.page.locator(".friendError")).toBeVisible();

    await row(alice.page, bob.username).getByRole("button", { name: "Remove" }).click();
    await expect(row(alice.page, bob.username)).toHaveCount(0);
    await expect(alice.page.locator(".friendError")).toHaveCount(0);
  });
});

test.describe("Friends' online status", () => {
  let alice: Awaited<ReturnType<typeof clockedPlayer>>;

  test.beforeEach(async ({ browser }) => {
    alice = await clockedPlayer(browser);
  });

  test.afterEach(async () => {
    await flushCoverage(alice.context);
    await alice.context.close();
  });

  /** Gives the player these friends, with no one else around */
  async function haveFriends(usernames: string[]) {
    await alice.page.route("**/api/friend/info", (route) =>
      route.fulfill({
        json: {
          friends: usernames.map((username) => person(username, username.toUpperCase())),
          incomingRequests: [],
          outgoingRequests: [],
        },
      }),
    );
  }

  test("should say how long each friend has been away", async () => {
    await haveFriends([
      "friendA",
      "friendB",
      "friendC",
      "friendD",
      "friendE",
      "friendF",
      "friendG",
      "friendH",
    ]);
    await alice.page.route("**/api/friend/presence", (route) =>
      route.fulfill({
        json: [
          presence("friendA", true, 0),
          presence("friendB", true, null),
          presence("friendC", true, 17 * MINUTE),
          presence("friendD", true, HOUR + 5 * MINUTE),
          presence("friendE", true, 5 * HOUR + 30 * MINUTE),
          presence("friendF", false, 3 * DAY),
          presence("friendG", false, null),
        ],
      }),
    );
    await openFriends(alice.page);

    const status = (username: string) => row(alice.page, username).locator(".presenceStatus");
    await expect(status("friendA")).toHaveText("Online");
    await expect(status("friendA")).toHaveClass(/online/);
    await expect(status("friendB")).toHaveText("Inactive for 1 minute");
    await expect(status("friendC")).toHaveText(/^Inactive for 1[67] minutes$/);
    await expect(status("friendC")).toHaveClass(/idle/);
    await expect(status("friendD")).toHaveText("Inactive for 1 hour");
    await expect(status("friendE")).toHaveText("Inactive for 5 hours");
    await expect(status("friendF")).toHaveText("Last online 3 days ago");
    await expect(status("friendF")).toHaveClass(/offline/);
    await expect(status("friendG")).toHaveText("Offline");
    // Someone the server has no status for shows none
    await expect(status("friendH")).toHaveCount(0);
  });

  test("should keep showing the friends when their status can't be loaded", async () => {
    await haveFriends(["steady"]);
    let asked = 0;
    await alice.page.route("**/api/friend/presence", (route) => {
      asked += 1;
      return route.fulfill({ status: 400, json: { error: "No status today" } });
    });
    await openFriends(alice.page);
    await expect(row(alice.page, "steady")).toBeVisible();
    await expect.poll(() => asked).toBeGreaterThan(0);
    await expect(row(alice.page, "steady").locator(".presenceStatus")).toHaveCount(0);

    // It tries again later, and shows the status once it can
    await alice.page.unroute("**/api/friend/presence");
    await alice.page.route("**/api/friend/presence", (route) =>
      route.fulfill({ json: [presence("steady", true, 0)] }),
    );
    await alice.page.clock.runFor(31_000);
    await expect(row(alice.page, "steady").locator(".presenceStatus")).toHaveText("Online");
  });

  test("should become inactive as time passes without the friend doing anything", async () => {
    await haveFriends(["watched"]);
    const lastActive = Date.now();
    await alice.page.route("**/api/friend/presence", (route) =>
      route.fulfill({
        json: [
          {
            username: "watched",
            connected: true,
            lastActiveAt: new Date(lastActive).toISOString(),
          },
        ],
      }),
    );
    await openFriends(alice.page);
    await expect(row(alice.page, "watched").locator(".presenceStatus")).toHaveText("Online");

    await alice.page.clock.fastForward(8 * MINUTE);
    await expect(row(alice.page, "watched").locator(".presenceStatus")).toHaveText(
      /^Inactive for [789] minutes$/,
    );
  });

  test("should refresh the status of everyone in your chats every so often", async () => {
    await alice.page.route("**/api/friend/chats", (route) =>
      route.fulfill({
        json: [
          {
            chatId: "chat-1",
            kind: "direct",
            title: "Ghost",
            members: [person("ghost")],
            lastMessage: null,
            unread: 0,
            isOwner: false,
          },
        ],
      }),
    );
    let asked = 0;
    let working = false;
    await alice.page.route("**/api/friend/chats/presence", (route) => {
      asked += 1;
      return working
        ? route.fulfill({ json: [presence("ghost", true, 0)] })
        : route.fulfill({ status: 400, json: { error: "Not yet" } });
    });
    await alice.page.getByRole("link", { name: /^Chats/ }).click();
    const item = alice.page
      .getByRole("complementary", { name: "Conversations" })
      .locator('a[href="/chats/ghost"]');
    await expect(item).toContainText("Ghost");
    await expect.poll(() => asked).toBeGreaterThan(0);
    await expect(item.getByRole("img")).toHaveCount(0);

    // The next reload, 30 seconds later, goes better
    working = true;
    await alice.page.clock.runFor(31_000);
    await expect(item.getByRole("img", { name: "Online" })).toBeVisible();
  });
});

test.describe("A player's own activity", () => {
  let alice: Player & { tap: SocketTap };

  test.beforeEach(async ({ browser }) => {
    const context = await browser.newContext();
    const page = await context.newPage();
    const tap = new SocketTap(page);
    await tap.install();
    const username = "user" + Math.floor(Math.random() * 2_000_000_000);
    await page.goto("/login");
    await page.getByRole("button", { name: "Create New Account" }).click();
    await page.getByLabel("Username").fill(username);
    await page.getByLabel("Password", { exact: true }).fill("pwd_for_" + username);
    await page.getByLabel("Confirm Password").fill("pwd_for_" + username);
    await page.getByRole("button", { name: "Sign Up" }).click();
    await page.waitForURL("/");
    alice = { page, context, username, tap };
  });

  test.afterEach(async () => {
    await flushCoverage(alice.context);
    await alice.context.close();
  });

  test("should tell the server the player is active when they come back to the tab", async () => {
    const active = () => alice.tap.sentCount("presenceActive");
    await expect.poll(active).toBeGreaterThan(0);
    const before = active();

    // Switching away from the tab is not activity
    await alice.page.evaluate(() => {
      Object.defineProperty(document, "visibilityState", {
        configurable: true,
        get: () => "hidden",
      });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    // Coming back is
    await alice.page.evaluate(() => {
      delete (document as unknown as Record<string, unknown>).visibilityState;
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await expect.poll(active).toBe(before + 1);
  });
});

import { test, expect, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { flushCoverage, SocketTap } from "./covSocketTap.ts";
import { befriend, newPlayer, openDirectChat, openFriends } from "./testUtils.ts";

type Player = { page: Page; context: BrowserContext; username: string };
type TappedPlayer = Player & { tap: SocketTap };

const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;

/** Signs up a brand-new player whose socket a test can add events to */
async function tappedPlayer(browser: Browser): Promise<TappedPlayer> {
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
  return { page, context, username, tap };
}

/** A player as the API describes them */
const person = (username: string, display: string = username) => ({
  username,
  display,
  createdAt: new Date().toISOString(),
});

/** A message as the server sends it over the socket */
function message(from: ReturnType<typeof person>, text: string, extra: object = {}) {
  return {
    messageId: `fake-${Math.random()}`,
    text,
    createdBy: from,
    createdAt: new Date().toISOString(),
    ...extra,
  };
}

/** The sidebar's Chats link */
const chatsLink = (page: Page) => page.getByRole("link", { name: /^Chats/ });

/** The conversation list */
const list = (page: Page) => page.getByRole("complementary", { name: "Conversations" });

/** Opens the chats page without reloading the app */
async function openChats(page: Page) {
  await chatsLink(page).click();
  await page.waitForURL("/chats");
}

test.describe("Messages in a direct chat", () => {
  let alice: TappedPlayer;
  let bob: Player;

  test.beforeEach(async ({ browser }) => {
    alice = await tappedPlayer(browser);
    bob = await newPlayer(browser);
    await befriend(alice, bob);
  });

  test.afterEach(async () => {
    await flushCoverage(alice.context, bob.context);
    await alice.context.close();
    await bob.context.close();
  });

  test("should send with Enter or the form's submit button, and keep a line break from Shift+Enter", async () => {
    await openDirectChat(alice.page, bob.username);
    const box = alice.page.getByPlaceholder("Send a message to chat");

    await box.fill("first line");
    await box.press("Shift+Enter");
    await box.pressSequentially("second line");
    await expect(box).toHaveValue("first line\nsecond line");
    await expect(alice.page.locator(".chatMe")).toHaveCount(0);

    await box.press("Enter");
    await expect(alice.page.locator(".chatMe")).toContainText("second line");
    await expect(box).toHaveValue("");

    // The form's hidden button is how a keyboard user who tabs past the box submits
    await box.fill("sent with the button");
    await box.press("Tab");
    await expect(alice.page.getByRole("button", { name: "Submit" })).toBeFocused();
    await alice.page.keyboard.press("Enter");
    await expect(
      alice.page.locator(".chatMe").filter({ hasText: "sent with the button" }),
    ).toBeVisible();
    await expect(box).toHaveValue("");

    await openDirectChat(bob.page, alice.username);
    await expect(bob.page.locator(".chatOther")).toHaveCount(2);
  });

  test("should show automated offers, old messages and ignore events about other chats", async () => {
    // A chat that isn't this one is joined first, which the page has to ignore
    alice.tap.sayBeforeNextJoin("chatJoined", { chatId: "some-other-chat", messages: [] });
    await openDirectChat(alice.page, bob.username);
    const chat = (
      await (
        await alice.page.request.post("/api/friend/chat", {
          data: {
            auth: { username: alice.username, password: `pwd_for_${alice.username}` },
            payload: { username: bob.username },
          },
        })
      ).json()
    ).chatId as string;

    const fromBob = person(bob.username, "Bobby");
    const fromAlice = person(alice.username);
    const spot = (forUsername: string) => ({
      tournamentId: "tournament-1",
      requestId: "request-1",
      forUsername,
    });

    await alice.tap.say("chatNewMessage", {
      chatId: "some-other-chat",
      message: message(fromBob, "Nothing to see here"),
    });
    const say = (text: string, from: ReturnType<typeof person>, extra: object = {}) =>
      alice.tap.say("chatNewMessage", { chatId: chat, message: message(from, text, extra) });
    await say("Spot for Alice", fromBob, { automated: true, tournamentSpot: spot(alice.username) });
    await say("Spot for Bob", fromBob, { automated: true, tournamentSpot: spot(bob.username) });
    await say("My note", fromAlice, { automated: true });
    await say("Spot for someone else, from me", fromAlice, { tournamentSpot: spot(bob.username) });
    await say("Yesterday news", fromBob, { createdAt: new Date(Date.now() - DAY).toISOString() });
    await say("Ancient news", fromBob, {
      createdAt: new Date(Date.now() - 40 * DAY).toISOString(),
    });

    const other = alice.page.locator(".chatOther");
    const mine = alice.page.locator(".chatMe");
    await expect(other.filter({ hasText: "Ancient news" })).toBeVisible();
    await expect(alice.page.getByText("Nothing to see here")).toHaveCount(0);

    // Dates: yesterday's message says so, and an older one has its full date
    await expect(other.filter({ hasText: "Yesterday news" }).locator(".chatSender")).toContainText(
      /Yesterday, \d+:\d\d (AM|PM)/,
    );
    await expect(other.filter({ hasText: "Ancient news" }).locator(".chatSender")).toContainText(
      /\d\d\/\d\d\/\d{4} \d+:\d\d (AM|PM)/,
    );

    // Automated messages say so, on either side
    await expect(other.filter({ hasText: "Spot for Alice" }).locator(".chatSender")).toContainText(
      "Bobby · Automated",
    );
    await expect(mine.filter({ hasText: "My note" }).locator(".chatSender")).toContainText(
      "Automated ·",
    );

    // Only the offer meant for Alice has a button
    const interested = alice.page.getByRole("button", {
      name: "I'm interested in this tournament spot",
    });
    await expect(interested).toHaveCount(1);
    await expect(
      other
        .filter({ hasText: "Spot for Alice" })
        .getByRole("link", { name: "View the tournament →" }),
    ).toHaveAttribute("href", "/tournament/tournament-1");

    // A failure is explained, and the player can try again
    await alice.page.route("**/api/tournament/tournament-1/leave-request/interest", (route) =>
      route.fulfill({ status: 400, json: { error: "That spot was already taken" } }),
    );
    await interested.click();
    await expect(alice.page.getByRole("status")).toHaveText("That spot was already taken");
    await expect(alice.page.getByRole("status")).toHaveClass(/chatError/);
    await expect(interested).toBeVisible();

    await alice.page.unroute("**/api/tournament/tournament-1/leave-request/interest");
    await alice.page.route("**/api/tournament/tournament-1/leave-request/interest", (route) =>
      route.fulfill({ json: {} }),
    );
    await interested.click();
    await expect(alice.page.getByRole("status")).toHaveText("The hosts can see you're interested.");
    await expect(interested).toHaveCount(0);
  });

  test("should explain when the chat can't be opened, and say it is loading meanwhile", async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    await alice.page.route("**/api/friend/chat", async (route) => {
      await gate;
      await route.fulfill({ status: 400, json: { error: "Chats are closed today" } });
    });
    await openFriends(alice.page);
    await alice.page
      .getByRole("listitem")
      .filter({ hasText: `@${bob.username}` })
      .getByRole("link", { name: "Message" })
      .click();
    await alice.page.waitForURL(`/chats/${bob.username}`);
    const header = alice.page.getByRole("region", { name: `Chat with ${bob.username}` });
    await expect(header.getByText("Loading...")).toBeVisible();

    release();
    await expect(header.getByText("Error: Chats are closed today")).toBeVisible();
    await expect(header.getByText("Loading...")).toHaveCount(0);
    await expect(alice.page.getByPlaceholder("Send a message to chat")).toHaveCount(0);
  });
});

test.describe("The conversation list", () => {
  let alice: TappedPlayer;

  test.beforeEach(async ({ browser }) => {
    alice = await tappedPlayer(browser);
  });

  test.afterEach(async () => {
    await flushCoverage(alice.context);
    await alice.context.close();
  });

  test("should explain a failure to load, and recover when a newer load succeeds", async () => {
    let mode: "slowFailure" | "empty" = "slowFailure";
    await alice.page.route("**/api/friend/chats", async (route) => {
      if (mode === "empty") return route.fulfill({ json: [] });
      await new Promise((resolve) => setTimeout(resolve, 1500));
      return route.fulfill({ status: 400, json: { error: "The list is unavailable" } });
    });
    const firstLoad = alice.page.waitForRequest("**/api/friend/chats");
    await chatsLink(alice.page).click();
    await firstLoad;
    await expect(list(alice.page).getByText("Loading...")).toBeVisible();

    // Something changes while the first load is still out; its late failure is ignored
    mode = "empty";
    await alice.tap.say("conversationUpdated", { chatId: "any" });
    await expect(list(alice.page).getByText(/No conversations yet/)).toBeVisible();
    await expect(list(alice.page).getByText("The list is unavailable")).toHaveCount(0, {
      timeout: 3000,
    });
    await expect(list(alice.page).getByText(/No conversations yet/)).toBeVisible();
  });

  test("should show the failure when the list can't be loaded", async () => {
    await alice.page.route("**/api/friend/chats", (route) =>
      route.fulfill({ status: 400, json: { error: "The list is unavailable" } }),
    );
    await chatsLink(alice.page).click();
    await expect(list(alice.page).getByText("The list is unavailable")).toBeVisible();
    await expect(list(alice.page).getByText("Loading...")).toHaveCount(0);

    // A server error is explained too
    await alice.page.route("**/api/friend/chats", (route) =>
      route.fulfill({ status: 500, body: "" }),
    );
    await alice.tap.say("conversationUpdated", { chatId: "any" });
    await expect(list(alice.page).getByText("Request failed with status code 500")).toBeVisible();
  });

  test("should summarize each conversation and show its members' status", async () => {
    const now = Date.now();
    const sent = (offset: number) => new Date(now - offset).toISOString();
    const ghosts = [1, 2, 3, 4].map((n) => person(`ghost${n}`, `Ghost ${n}`));
    const [ghost1, ghost2, ghost3, ghost4] = ghosts;
    const conversation = (
      chatId: string,
      kind: "direct" | "group",
      title: string,
      members: ReturnType<typeof person>[],
      lastMessage: object | null,
      unread = 0,
    ) => ({ chatId, kind, title, members, lastMessage, unread, isOwner: kind === "group" });
    await alice.page.route("**/api/friend/chats", (route) =>
      route.fulfill({
        json: [
          conversation(
            "c1",
            "direct",
            "Ghost 1",
            [ghost1],
            {
              text: "hello there",
              fromMe: false,
              senderName: "Ghost 1",
              createdAt: sent(0),
            },
            2,
          ),
          conversation("c2", "group", "The Gang", [ghost1, ghost2], {
            text: "see you soon",
            fromMe: false,
            senderName: "Ghost 2",
            createdAt: sent(DAY),
          }),
          conversation("c3", "group", "Echo", [ghost2], {
            text: "anyone here?",
            fromMe: true,
            senderName: "Me",
            createdAt: sent(3 * DAY),
          }),
          conversation("c4", "direct", "Ghost 3", [ghost3], {
            text: "Come play http://localhost:4530/tournament/invite/abc123",
            fromMe: true,
            senderName: "Me",
            createdAt: sent(MINUTE),
          }),
          conversation("c5", "direct", "Ghost 4", [ghost4], null),
        ],
      }),
    );
    const status = (username: string, connected: boolean, lastActiveAt: number | null) => ({
      username,
      connected,
      lastActiveAt: lastActiveAt === null ? null : sent(lastActiveAt),
    });
    await alice.page.route("**/api/friend/chats/presence", (route) =>
      route.fulfill({
        json: [
          status("ghost1", true, 0),
          status("ghost2", true, 2 * 60 * MINUTE),
          status("ghost3", false, 2 * DAY),
          status("ghost4", false, null),
        ],
      }),
    );
    await openChats(alice.page);

    const item = (path: string) => list(alice.page).locator(`a[href="${path}"]`);
    await expect(item("/chats/ghost1")).toContainText("hello there");
    await expect(item("/chats/ghost1").getByLabel("2 unread")).toBeVisible();
    await expect(item("/chats/ghost1").getByRole("img", { name: "Online" })).toBeVisible();
    await expect(item("/chats/group/c2")).toContainText("Ghost 2: see you soon");
    await expect(item("/chats/group/c2")).toContainText("Yesterday, ");
    await expect(item("/chats/group/c3")).toContainText("You: anyone here?");
    await expect(item("/chats/ghost3")).toContainText("You: 🏆 Tournament invite");
    await expect(
      item("/chats/ghost3").getByRole("img", { name: /^Last online 2 days ago/ }),
    ).toBeVisible();
    await expect(item("/chats/ghost4")).toContainText("No messages yet");
    await expect(item("/chats/ghost4").getByRole("img", { name: "Offline" })).toBeVisible();
    // Groups have no status of their own
    await expect(item("/chats/group/c2").getByRole("img")).toHaveCount(0);

    // Opening a group lists its members with their status, and shows what the owner can do
    await item("/chats/group/c2").click();
    const group = alice.page.getByRole("region", { name: "Group chat The Gang" });
    await expect(group.getByRole("button", { name: "3 members · 2 online" })).toBeVisible();
    await group.getByRole("button", { name: /members/ }).click();
    const members = group.locator(".groupMemberList");
    await expect(members.getByRole("listitem").filter({ hasText: "Ghost 1" })).toContainText(
      "Online",
    );
    await expect(members.getByRole("listitem").filter({ hasText: "Ghost 2" })).toContainText(
      "Inactive for 2 hours",
    );
    await expect(members.getByRole("button", { name: "Remove" })).toHaveCount(2);

    // A group the player isn't in (or that doesn't exist)
    await alice.page.evaluate(() => {
      window.history.pushState({}, "", "/chats/group/nowhere");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    await expect(
      alice.page.getByText("This group doesn't exist or you're no longer in it."),
    ).toBeVisible();
  });
});

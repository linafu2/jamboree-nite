import { test, expect, type BrowserContext, type Page } from "@playwright/test";
import {
  befriend,
  createAndLoadGame,
  newPlayer,
  openDirectChat,
  sendMessage,
} from "./testUtils.ts";

type Player = { page: Page; context: BrowserContext; username: string };

/** The sidebar's Chats link, with its unread badge */
const chatsLink = (page: Page) => page.getByRole("link", { name: /^Chats/ });

/** The button in a group's header that shows how many members it has */
const membersButton = (page: Page) => page.getByRole("button", { name: /\d+ members/ });

test.describe("Chat in the context of a Nim game", () => {
  let userContext1: BrowserContext;
  let userContext2: BrowserContext;
  let page1: Page;
  let page2: Page;
  let username1: string;

  test.beforeEach(async ({ browser }) => {
    userContext1 = await browser.newContext();
    userContext2 = await browser.newContext();
    page1 = await userContext1.newPage();
    page2 = await userContext2.newPage();
    username1 = await createAndLoadGame(page1, page2, "nim", true, false);
  });

  test.afterEach(async () => {
    await userContext1.close();
    await userContext2.close();
  });

  test("avoids race conditions", async () => {
    await page1.getByPlaceholder("Send a message to chat").focus();
    await page2.getByPlaceholder("Send a message to chat").focus();

    // Simultaneously send messages from both players
    for (let i = 0; i < 10; i += 1) {
      await page1.keyboard.type(`message ${i} A`);
      await page2.keyboard.type(`message ${i} B`);
      await Promise.all([page1.keyboard.press("Enter"), page2.keyboard.press("Enter")]);
    }

    // We expect that these tests will **succeed**
    // Even if both chats don't get stored in the database due to the race condition in chat.service.ts,
    // the websockets will ensure that both active users see both chats
    for (let i = 0; i < 10; i += 1) {
      await expect(page1.getByText(new RegExp(`^message ${i} [AB]$`)).first()).toBeVisible();
      await expect(page1.getByText(`message ${i} A`)).toBeVisible();
      await expect(page1.getByText(`message ${i} B`)).toBeVisible();
    }

    // By leaving the page and coming back, we erase the messages delivered via websockets, and
    // have to go back to the database to ask what messages exist
    await page2.getByRole("link", { name: "Games" }).click();
    await expect(page2.getByRole("listitem").filter({ hasText: username1 })).toHaveCount(1);
    await page2
      .getByRole("listitem")
      .filter({ hasText: username1 })
      .getByRole("link", { name: /^A game of.+/ })
      .click();

    for (let i = 0; i < 10; i += 1) {
      // Based on how we expect the race condition in chat.service.ts to work, *one* of the messages
      // that was sent simultaneously should get stored
      await expect(page2.getByText(new RegExp(`^message ${i} [AB]$`)).first()).toBeVisible();

      // If these are uncommented, we expect they will generally **fail** due to race conditions in the chat controller:
      // when two messages are sent at the same time, some fraction of the time only some of the messages will be stored
      // correctly
      // await expect(page2.getByText(`message ${i} A`)).toBeVisible();
      // await expect(page2.getByText(`message ${i} B`)).toBeVisible();
    }
  });
});

test.describe("Direct chats", () => {
  let alice: Player;
  let bob: Player;

  test.beforeEach(async ({ browser }) => {
    alice = await newPlayer(browser);
    bob = await newPlayer(browser);
    await befriend(alice, bob);
  });

  test.afterEach(async () => {
    await alice.context.close();
    await bob.context.close();
  });

  test("should say there are no conversations before the first message", async () => {
    await chatsLink(alice.page).click();
    await alice.page.waitForURL("/chats");
    await expect(alice.page.getByText(/No conversations yet/)).toBeVisible();
  });

  test("should deliver messages both ways while both players have the chat open", async () => {
    await openDirectChat(alice.page, bob.username);
    await openDirectChat(bob.page, alice.username);

    await sendMessage(alice.page, "Hi Bob!");
    await expect(bob.page.locator(".chatOther")).toContainText("Hi Bob!");
    await expect(alice.page.locator(".chatMe")).toContainText("Hi Bob!");

    await sendMessage(bob.page, "Hi Alice!");
    await expect(alice.page.locator(".chatOther")).toContainText("Hi Alice!");
  });

  test("should show the latest message in the conversation list", async () => {
    await openDirectChat(alice.page, bob.username);
    await sendMessage(alice.page, "Want to play Nim?");

    const list = alice.page.getByRole("complementary", { name: "Conversations" });
    await expect(list.locator(`a[href="/chats/${bob.username}"]`)).toContainText(
      "You: Want to play Nim?",
    );
  });

  test("should mark a new message unread until it is opened", async () => {
    await openDirectChat(alice.page, bob.username);
    await sendMessage(alice.page, "Are you there?");

    // Bob isn't in the chat, so it's unread in his sidebar and his conversation list
    await expect(bob.page.getByLabel("1 unread messages")).toBeVisible();
    await chatsLink(bob.page).click();
    await bob.page.waitForURL("/chats");
    const item = bob.page
      .getByRole("complementary", { name: "Conversations" })
      .locator(`a[href="/chats/${alice.username}"]`);
    await expect(item.getByLabel("1 unread")).toBeVisible();

    // Opening it marks it read
    await item.click();
    await bob.page.waitForURL(`/chats/${alice.username}`);
    await expect(bob.page.getByLabel("1 unread messages")).toHaveCount(0);
    await expect(item.getByLabel("1 unread")).toHaveCount(0);
  });

  test("should tell the sender when their message has been read", async () => {
    await openDirectChat(alice.page, bob.username);
    await sendMessage(alice.page, "Did you see this?");
    await expect(alice.page.locator(".chatStatus")).toHaveText("Sent");

    await openDirectChat(bob.page, alice.username);
    await expect(alice.page.locator(".chatStatus")).toHaveText("Read");
  });

  test("should keep messages after leaving the chat and coming back", async () => {
    await openDirectChat(alice.page, bob.username);
    await sendMessage(alice.page, "Remember this");
    await expect(alice.page.locator(".chatMe")).toContainText("Remember this");

    await openDirectChat(alice.page, bob.username);
    await expect(alice.page.locator(".chatMe")).toContainText("Remember this");
  });
});

test.describe("Group chats", () => {
  // Alice owns every group. Bob and Carol are her friends, but not each other's
  let alice: Player;
  let bob: Player;
  let carol: Player;
  let groupName: string;

  /** Creates a group as Alice with the given friends, and opens it */
  async function createGroup(members: Player[]) {
    await chatsLink(alice.page).click();
    await alice.page.getByRole("link", { name: "+ New Group" }).click();
    await alice.page.waitForURL("/chats/new-group");
    await alice.page.getByLabel("Group name").fill(groupName);
    for (const member of members) {
      await alice.page.getByRole("checkbox", { name: `@${member.username}` }).check();
    }
    await alice.page.getByRole("button", { name: "Create group" }).click();
    await alice.page.waitForURL(/\/chats\/group\//);
  }

  /** Opens the group from a player's conversation list */
  async function openGroup(player: Player) {
    await chatsLink(player.page).click();
    await player.page.waitForURL("/chats");
    await player.page
      .getByRole("complementary", { name: "Conversations" })
      .getByRole("link")
      .filter({ hasText: groupName })
      .click();
    await player.page.waitForURL(/\/chats\/group\//);
  }

  test.beforeEach(async ({ browser }) => {
    alice = await newPlayer(browser);
    bob = await newPlayer(browser);
    carol = await newPlayer(browser);
    await befriend(alice, bob);
    await befriend(alice, carol);
    groupName = `Game night ${Date.now()}`;
  });

  test.afterEach(async () => {
    await alice.context.close();
    await bob.context.close();
    await carol.context.close();
  });

  test("should not create a group without a name and at least one friend", async () => {
    await chatsLink(alice.page).click();
    await alice.page.getByRole("link", { name: "+ New Group" }).click();
    const create = alice.page.getByRole("button", { name: "Create group" });
    await expect(create).toBeDisabled();

    await alice.page.getByLabel("Group name").fill("Lonely group");
    await expect(create).toBeDisabled();
    await alice.page.getByRole("checkbox", { name: `@${bob.username}` }).check();
    await expect(create).toBeEnabled();
  });

  test("should create a group and show it to every member", async () => {
    await createGroup([bob, carol]);
    await expect(alice.page.locator(".openChatName")).toHaveText(groupName);
    await expect(membersButton(alice.page)).toContainText("3 members");

    await openGroup(bob);
    await expect(bob.page.locator(".openChatName")).toHaveText(groupName);
  });

  test("should deliver messages to every member, with the sender's name", async () => {
    await createGroup([bob, carol]);
    await openGroup(bob);
    await openGroup(carol);

    await sendMessage(alice.page, "Who's in tonight?");
    await expect(bob.page.locator(".chatOther")).toContainText("Who's in tonight?");
    await expect(carol.page.locator(".chatOther")).toContainText("Who's in tonight?");

    // Bob and Carol aren't friends, but they can still talk in the group
    await sendMessage(bob.page, "Me!");
    await expect(carol.page.locator(".chatOther").filter({ hasText: "Me!" })).toContainText(
      bob.username,
    );
  });

  test("should list every member, with the owner's controls only for the owner", async () => {
    await createGroup([bob, carol]);
    await membersButton(alice.page).click();
    const members = alice.page.locator(".groupMemberList");
    await expect(members).toContainText("owner");
    await expect(members.getByRole("button", { name: "Remove" })).toHaveCount(2);

    await openGroup(bob);
    await membersButton(bob.page).click();
    await expect(
      bob.page.locator(".groupMemberList").getByRole("button", { name: "Remove" }),
    ).toHaveCount(0);
    await expect(bob.page.getByLabel("Friend to add")).toHaveCount(0);
  });

  test("should let the owner add a friend to the group", async () => {
    await createGroup([bob]);
    await expect(membersButton(alice.page)).toContainText("2 members");

    await membersButton(alice.page).click();
    await alice.page.getByLabel("Friend to add").selectOption({ label: carol.username });
    await alice.page.getByRole("button", { name: "Add", exact: true }).click();
    await expect(membersButton(alice.page)).toContainText("3 members");

    await openGroup(carol);
    await expect(carol.page.locator(".openChatName")).toHaveText(groupName);
  });

  test("should take a removed member out of the group right away", async () => {
    await createGroup([bob, carol]);
    await openGroup(carol);

    await membersButton(alice.page).click();
    await alice.page
      .locator(".groupMemberList li")
      .filter({ hasText: carol.username })
      .getByRole("button", { name: "Remove" })
      .click();
    await expect(membersButton(alice.page)).toContainText("2 members");

    await expect(
      carol.page.getByText("This group doesn't exist or you're no longer in it."),
    ).toBeVisible();
  });

  test("should let a member leave the group", async () => {
    await createGroup([bob, carol]);
    await openGroup(bob);

    // Leaving asks for confirmation first
    bob.page.once("dialog", (dialog) => void dialog.accept());
    await bob.page.getByRole("button", { name: "Leave" }).click();
    await bob.page.waitForURL("/chats");
    await expect(
      bob.page.getByRole("complementary", { name: "Conversations" }).getByText(groupName),
    ).toHaveCount(0);

    await openGroup(alice);
    await expect(membersButton(alice.page)).toContainText("2 members");
  });
});

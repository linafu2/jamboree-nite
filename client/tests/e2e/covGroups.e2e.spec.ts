import { test, expect, type BrowserContext, type Page } from "@playwright/test";
import { flushCoverage } from "./covSocketTap.ts";
import { befriend, deleteGroup, newPlayer } from "./testUtils.ts";

type Player = { page: Page; context: BrowserContext; username: string };

/** The sidebar's Chats link, with its unread badge */
const chatsLink = (page: Page) => page.getByRole("link", { name: /^Chats/ });

/** The button in a group's header that shows how many members it has */
const membersButton = (page: Page) => page.getByRole("button", { name: /\d+ members/ });

/** The password the test helpers give a new player */
const auth = ({ username }: Player) => ({ username, password: `pwd_for_${username}` });

test.describe("The new group form", () => {
  let alice: Player;
  let bob: Player;
  let createdGroup: string | undefined;

  test.beforeEach(async ({ browser }) => {
    alice = await newPlayer(browser);
    bob = await newPlayer(browser);
  });

  test.afterEach(async ({ request }) => {
    if (createdGroup) await deleteGroup(request, createdGroup, [auth(alice), auth(bob)]);
    createdGroup = undefined;
    await flushCoverage(alice.context, bob.context);
    await alice.context.close();
    await bob.context.close();
  });

  test("should say there are no friends to add yet", async () => {
    await chatsLink(alice.page).click();
    await alice.page.getByRole("link", { name: "+ New Group" }).click();
    await alice.page.waitForURL("/chats/new-group");
    await expect(alice.page.getByText("Add some friends first to start a group.")).toBeVisible();
    await alice.page.getByLabel("Group name").fill("Nobody's group");
    await expect(alice.page.getByRole("button", { name: "Create group" })).toBeDisabled();
  });

  test("should say it is loading friends", async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    await alice.page.route("**/api/friend/info", async (route) => {
      await gate;
      await route.fallback();
    });
    await chatsLink(alice.page).click();
    await alice.page.getByRole("link", { name: "+ New Group" }).click();
    await expect(alice.page.getByText("Loading friends...")).toBeVisible();

    release();
    await expect(alice.page.getByText("Add some friends first to start a group.")).toBeVisible();
    await expect(alice.page.getByText("Loading friends...")).toHaveCount(0);
  });

  test("should let friends be unticked, and explain why a group can't be made", async () => {
    await befriend(alice, bob);
    await chatsLink(alice.page).click();
    await alice.page.getByRole("link", { name: "+ New Group" }).click();
    const create = alice.page.getByRole("button", { name: "Create group" });
    const friend = alice.page.getByRole("checkbox", { name: `@${bob.username}` });

    await alice.page.getByLabel("Group name").fill("  Study buddies  ");
    await friend.check();
    await expect(create).toBeEnabled();
    await friend.uncheck();
    await expect(friend).not.toBeChecked();
    await expect(create).toBeDisabled();
    await friend.check();

    await alice.page.route("**/api/group/create", (route) =>
      route.fulfill({ status: 400, json: { error: "You can't make more groups today" } }),
    );
    await create.click();
    await expect(alice.page.getByText("You can't make more groups today")).toBeVisible();
    await expect(alice.page).toHaveURL("/chats/new-group");

    // The form keeps what was typed, so the player can try again when the problem is fixed
    await alice.page.unroute("**/api/group/create");
    await create.click();
    await alice.page.waitForURL(/\/chats\/group\//);
    await expect(alice.page.locator(".openChatName")).toHaveText("Study buddies");
    await expect(membersButton(alice.page)).toContainText("2 members");

    createdGroup = new URL(alice.page.url()).pathname.split("/").pop();
  });
});

test.describe("An open group chat", () => {
  // Alice owns the group. Bob is in it; Carol is Alice's friend but not in it
  let alice: Player;
  let bob: Player;
  let carol: Player;
  let groupName: string;
  let chatId: string;

  test.beforeEach(async ({ browser }) => {
    alice = await newPlayer(browser);
    bob = await newPlayer(browser);
    carol = await newPlayer(browser);
    await befriend(alice, bob);
    await befriend(alice, carol);
    groupName = `Cov group ${Date.now()}`;

    await chatsLink(alice.page).click();
    await alice.page.getByRole("link", { name: "+ New Group" }).click();
    await alice.page.getByLabel("Group name").fill(groupName);
    await alice.page.getByRole("checkbox", { name: `@${bob.username}` }).check();
    await alice.page.getByRole("button", { name: "Create group" }).click();
    await alice.page.waitForURL(/\/chats\/group\//);
    chatId = new URL(alice.page.url()).pathname.split("/").pop()!;
  });

  test.afterEach(async ({ request }) => {
    await deleteGroup(request, chatId, [auth(alice), auth(bob), auth(carol)]);
    await flushCoverage(alice.context, bob.context, carol.context);
    await alice.context.close();
    await bob.context.close();
    await carol.context.close();
  });

  test("should count the members who are online, and explain why the owner's changes failed", async () => {
    // Bob has the site open, so he is online; Alice counts herself
    await expect(membersButton(alice.page)).toHaveText("2 members · 2 online");
    await membersButton(alice.page).click();
    const members = alice.page.locator(".groupMemberList");
    await expect(members.getByRole("listitem").filter({ hasText: bob.username })).toContainText(
      "Online",
    );

    for (const action of ["add", "remove"]) {
      await alice.page.route(`**/api/group/${action}`, (route) =>
        route.fulfill({ status: 400, json: { error: `Cannot ${action} that member` } }),
      );
    }
    const error = alice.page.locator(".chatError");

    // Carol can be added, but the server says no. The owner can't add anyone until one is picked
    const add = alice.page.getByRole("button", { name: "Add", exact: true });
    await expect(add).toBeDisabled();
    await alice.page.getByLabel("Friend to add").selectOption({ label: carol.username });
    await expect(add).toBeEnabled();
    await add.click();
    await expect(error).toHaveText("Cannot add that member");
    await expect(add).toBeDisabled();
    await expect(membersButton(alice.page)).toContainText("2 members");

    await members
      .getByRole("listitem")
      .filter({ hasText: bob.username })
      .getByRole("button", { name: "Remove" })
      .click();
    await expect(error).toHaveText("Cannot remove that member");
    await expect(members.getByRole("listitem").filter({ hasText: bob.username })).toBeVisible();

    // The error goes away when something works
    await alice.page.unroute("**/api/group/add");
    await alice.page.getByLabel("Friend to add").selectOption({ label: carol.username });
    await add.click();
    await expect(membersButton(alice.page)).toContainText("3 members");
    await expect(error).toHaveCount(0);
  });

  test("should only leave once confirmed, and take the player to the chat list either way", async () => {
    // Saying no keeps the player in the group
    alice.page.once("dialog", (dialog) => void dialog.dismiss());
    await alice.page.getByRole("button", { name: "Leave" }).click();
    await expect(alice.page.locator(".openChatName")).toHaveText(groupName);
    await expect(alice.page).toHaveURL(/\/chats\/group\//);

    // A failure to leave is reported, and the player still goes to the list
    await alice.page.route("**/api/group/leave", (route) =>
      route.fulfill({ status: 400, json: { error: "Cannot leave right now" } }),
    );
    alice.page.once("dialog", (dialog) => {
      expect(dialog.message()).toBe(`Leave ${groupName}?`);
      void dialog.accept();
    });
    await alice.page.getByRole("button", { name: "Leave" }).click();
    await alice.page.waitForURL("/chats");

    // Really leave, so the group doesn't linger
    await alice.page.unroute("**/api/group/leave");
    await alice.page
      .getByRole("complementary", { name: "Conversations" })
      .getByRole("link")
      .filter({ hasText: groupName })
      .click();
    alice.page.once("dialog", (dialog) => void dialog.accept());
    await alice.page.getByRole("button", { name: "Leave" }).click();
    await expect(
      alice.page.getByRole("complementary", { name: "Conversations" }).getByText(groupName),
    ).toHaveCount(0);
  });
});

import { test, expect, type BrowserContext, type Page } from "@playwright/test";
import { befriend, newPlayer, openFriends } from "./testUtils.ts";

type Player = { page: Page; context: BrowserContext; username: string };
let alice: Player;
let bob: Player;

/** A player's row on the Friends page's current tab */
const row = (page: Page, username: string) =>
  page.getByRole("listitem").filter({ hasText: `@${username}` });

test.beforeEach(async ({ browser }) => {
  alice = await newPlayer(browser);
  bob = await newPlayer(browser);
});

test.afterEach(async () => {
  await alice.context.close();
  await bob.context.close();
});

test.describe("Friend requests", () => {
  test("should show a new player an empty friends list", async () => {
    await openFriends(alice.page);
    await expect(
      alice.page.getByText("No friends yet. Add someone by their username above!"),
    ).toBeVisible();
    await expect(alice.page.getByRole("button", { name: "Send request" })).toBeDisabled();
  });

  test("should show a sent request to both players", async () => {
    await openFriends(alice.page);
    await alice.page.getByLabel("Username to add").fill(bob.username);
    await alice.page.getByRole("button", { name: "Send request" }).click();

    await alice.page.getByRole("tab", { name: /^Outgoing/ }).click();
    await expect(row(alice.page, bob.username)).toBeVisible();
    await expect(
      row(alice.page, bob.username).getByRole("button", { name: "Cancel" }),
    ).toBeVisible();

    await openFriends(bob.page);
    const incoming = bob.page.getByRole("tab", { name: /^Incoming/ });
    await expect(incoming).toContainText("1");
    await expect(incoming.locator(".tabCount")).toHaveClass(/highlight/);
    await incoming.click();
    await expect(row(bob.page, alice.username)).toBeVisible();
  });

  test("should make both players friends when a request is accepted", async () => {
    await befriend(alice, bob);

    await openFriends(alice.page);
    await expect(row(alice.page, bob.username)).toBeVisible();
    await expect(
      row(alice.page, bob.username).getByRole("link", { name: "Message" }),
    ).toBeVisible();
    await expect(alice.page.getByRole("tab", { name: /^Outgoing/ })).toContainText("0");
  });

  test("should not make friends when a request is declined", async () => {
    await openFriends(alice.page);
    await alice.page.getByLabel("Username to add").fill(bob.username);
    await alice.page.getByRole("button", { name: "Send request" }).click();

    await openFriends(bob.page);
    await bob.page.getByRole("tab", { name: /^Incoming/ }).click();
    await row(bob.page, alice.username).getByRole("button", { name: "Decline" }).click();
    await expect(bob.page.getByText("No incoming requests right now.")).toBeVisible();

    await openFriends(alice.page);
    await expect(alice.page.getByText("No friends yet.", { exact: false })).toBeVisible();
    await alice.page.getByRole("tab", { name: /^Outgoing/ }).click();
    await expect(alice.page.getByText("You haven't sent any pending requests.")).toBeVisible();
  });

  test("should take back a request when the sender cancels it", async () => {
    await openFriends(alice.page);
    await alice.page.getByLabel("Username to add").fill(bob.username);
    await alice.page.getByRole("button", { name: "Send request" }).click();
    await alice.page.getByRole("tab", { name: /^Outgoing/ }).click();
    await row(alice.page, bob.username).getByRole("button", { name: "Cancel" }).click();
    await expect(alice.page.getByText("You haven't sent any pending requests.")).toBeVisible();

    await openFriends(bob.page);
    await bob.page.getByRole("tab", { name: /^Incoming/ }).click();
    await expect(bob.page.getByText("No incoming requests right now.")).toBeVisible();
  });

  test("should remove a friend for both players", async () => {
    await befriend(alice, bob);
    await openFriends(alice.page);
    await row(alice.page, bob.username).getByRole("button", { name: "Remove" }).click();
    await expect(row(alice.page, bob.username)).toHaveCount(0);

    await openFriends(bob.page);
    await expect(row(bob.page, alice.username)).toHaveCount(0);
  });

  test("should explain why a request can't be sent", async () => {
    await openFriends(alice.page);
    await alice.page.getByLabel("Username to add").fill(alice.username);
    await alice.page.getByRole("button", { name: "Send request" }).click();
    await expect(alice.page.locator(".friendError")).toContainText(
      "Cannot send friend request to yourself",
    );

    await alice.page.getByLabel("Username to add").fill("nobody_" + alice.username);
    await alice.page.getByRole("button", { name: "Send request" }).click();
    await expect(alice.page.locator(".friendError")).toBeVisible();
  });
});

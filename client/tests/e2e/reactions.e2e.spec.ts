import { test, expect, type BrowserContext, type Page } from "@playwright/test";
import { logInUser } from "./testUtils.ts";

// user0 and user1 are friends in the seed data, so they can message each other
let context0: BrowserContext;
let context1: BrowserContext;
let page0: Page;
let page1: Page;
let text: string;

/** Logs in and opens the direct chat with a friend from the Friends page */
async function openChatWith(page: Page, username: string, password: string, friend: string) {
  await logInUser(page, username, password);
  await page.getByRole("link", { name: "Friends", exact: true }).click();
  await page.waitForURL("/friends");
  await page
    .getByRole("listitem")
    .filter({ hasText: `@${friend}` })
    .getByRole("link", { name: "Message" })
    .click();
  await page.waitForURL(`/chats/${friend}`);
  await expect(page.getByPlaceholder("Send a message to chat")).toBeVisible();
}

/** One message in the open chat, with its reactions */
const messageRow = (page: Page, message: string) =>
  page.locator(".chatMe, .chatOther").filter({ hasText: message });

/** Opens the emoji picker on a message and picks one */
async function react(page: Page, message: string, emoji: string) {
  await messageRow(page, message).getByRole("button", { name: "Add a reaction" }).click();
  await messageRow(page, message)
    .getByRole("button", { name: `React with ${emoji}` })
    .click();
}

test.beforeEach(async ({ browser }) => {
  context0 = await browser.newContext();
  context1 = await browser.newContext();
  page0 = await context0.newPage();
  page1 = await context1.newPage();
  await openChatWith(page0, "user0", "pwd0000", "user1");
  await openChatWith(page1, "user1", "pwd1111", "user0");

  // user0 sends a message that only this test uses
  text = `React to me ${Date.now()}`;
  await page0.getByPlaceholder("Send a message to chat").fill(text);
  await page0.keyboard.press("Enter");
  await expect(messageRow(page1, text)).toBeVisible();
});

test.afterEach(async () => {
  await context0.close();
  await context1.close();
});

test.describe("Reacting to a message", () => {
  test("should show a reaction to both players right away", async () => {
    await react(page1, text, "👍");

    await expect(messageRow(page1, text).getByRole("button", { name: /^👍 1/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(messageRow(page0, text).getByRole("button", { name: /^👍 1/ })).toHaveAttribute(
      "aria-pressed",
      "false",
    );

    // The picker closes once an emoji is picked
    await expect(
      messageRow(page1, text).getByRole("group", { name: "Pick a reaction" }),
    ).toHaveCount(0);
  });

  test("should count both players' reactions and say who reacted", async () => {
    await react(page1, text, "👍");
    await messageRow(page0, text).getByRole("button", { name: /^👍 1/ }).click();

    const chip0 = messageRow(page0, text).getByRole("button", { name: /^👍 2/ });
    await expect(chip0).toHaveAttribute("aria-pressed", "true");
    await expect(chip0).toHaveAttribute("title", /^.+, You$/);
    await expect(messageRow(page1, text).getByRole("button", { name: /^👍 2/ })).toBeVisible();
  });

  test("should take a reaction away when it is clicked again", async () => {
    await react(page1, text, "😂");
    await messageRow(page1, text).getByRole("button", { name: /^😂 1/ }).click();

    await expect(messageRow(page1, text).locator(".reactionChip")).toHaveCount(0);
    await expect(messageRow(page0, text).locator(".reactionChip")).toHaveCount(0);
  });

  test("should show different emoji as separate chips, in the picker's order", async () => {
    await react(page1, text, "🎉");
    await react(page1, text, "👍");

    await expect(messageRow(page0, text).locator(".reactionChip")).toHaveText([/👍 1/, /🎉 1/]);
  });

  test("should keep reactions after leaving the chat and coming back", async () => {
    await react(page1, text, "❤️");
    await expect(messageRow(page0, text).getByRole("button", { name: /^❤️ 1/ })).toBeVisible();

    await page0.getByRole("link", { name: "Friends", exact: true }).click();
    await page0.waitForURL("/friends");
    await page0
      .getByRole("listitem")
      .filter({ hasText: "@user1" })
      .getByRole("link", { name: "Message" })
      .click();
    await page0.waitForURL("/chats/user1");
    await expect(messageRow(page0, text).getByRole("button", { name: /^❤️ 1/ })).toBeVisible();
  });
});

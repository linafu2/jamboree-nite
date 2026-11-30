import { test, expect, type BrowserContext, type Page } from "@playwright/test";
import { logInUser } from "./testUtils.ts";

// user0 and user1 are friends in the seed data. user1 watches user0's status
let viewerContext: BrowserContext;
let friendContext: BrowserContext;
let viewer: Page;
let friend: Page;

/** user0's status on the viewer's Friends page */
const status = (page: Page) =>
  page.getByRole("listitem").filter({ hasText: "@user0" }).locator(".presenceStatus");

/** Opens the Friends page, which loads friends' statuses as soon as it opens */
async function openFriends(page: Page) {
  await page.getByRole("link", { name: "Home", exact: true }).click();
  await page.getByRole("link", { name: "Friends", exact: true }).click();
  await page.waitForURL("/friends");
}

test.beforeEach(async ({ browser }) => {
  viewerContext = await browser.newContext();
  friendContext = await browser.newContext();
  viewer = await viewerContext.newPage();
  friend = await friendContext.newPage();
});

test.afterEach(async () => {
  await viewerContext.close();
  await friendContext.close();
});

test.describe("A friend's online status", () => {
  test("should show a friend who has the site open as online", async () => {
    await logInUser(friend, "user0", "pwd0000");
    await logInUser(viewer, "user1", "pwd1111");
    await openFriends(viewer);

    await expect(status(viewer)).toHaveText("Online");
    await expect(status(viewer)).toHaveClass(/online/);
  });

  test("should show a friend who logged out as last online", async () => {
    await logInUser(friend, "user0", "pwd0000");
    await friend.getByRole("button", { name: "Log Out" }).click();
    await friend.waitForURL("/login");

    await logInUser(viewer, "user1", "pwd1111");
    await openFriends(viewer);
    await expect(status(viewer)).toHaveText(/^Last online /);
    await expect(status(viewer)).toHaveClass(/offline/);
  });

  test("should show a friend who closed the site as last online", async () => {
    await logInUser(friend, "user0", "pwd0000");
    await friendContext.close();

    await logInUser(viewer, "user1", "pwd1111");
    await openFriends(viewer);
    await expect(status(viewer)).toHaveText(/^Last online /);
  });

  test("should update by itself while the Friends page stays open", async () => {
    test.setTimeout(90_000);
    await logInUser(viewer, "user1", "pwd1111");
    await openFriends(viewer);
    await expect(status(viewer)).toBeVisible();
    await expect(status(viewer)).not.toHaveText("Online");

    // The page reloads statuses every 30 seconds
    await logInUser(friend, "user0", "pwd0000");
    await expect(status(viewer)).toHaveText("Online", { timeout: 40_000 });
  });

  test("should show a friend who stopped using the site as inactive", async () => {
    // Only the viewer's clock is fake, so it can jump ahead while the friend does nothing
    await viewer.clock.install();
    await logInUser(friend, "user0", "pwd0000");
    await logInUser(viewer, "user1", "pwd1111");
    await openFriends(viewer);
    await expect(status(viewer)).toHaveText("Online");

    await viewer.clock.fastForward("06:00");
    await expect(status(viewer)).toHaveText(/^Inactive for \d+ minutes$/);
    await expect(status(viewer)).toHaveClass(/idle/);
  });
});

test.describe("Online status in chats", () => {
  test("should show a friend's status in the direct chat and the chat list", async () => {
    await logInUser(friend, "user0", "pwd0000");
    await logInUser(viewer, "user1", "pwd1111");

    // The first visit makes sure the chat exists; the second loads its members' statuses
    for (let visit = 0; visit < 2; visit += 1) {
      await openFriends(viewer);
      await viewer
        .getByRole("listitem")
        .filter({ hasText: "@user0" })
        .getByRole("link", { name: "Message" })
        .click();
      await viewer.waitForURL("/chats/user0");
    }

    const header = viewer.getByRole("region", { name: "Chat with user0" });
    await expect(header.locator(".presenceStatus")).toHaveText("Online");

    const listItem = viewer
      .getByRole("complementary", { name: "Conversations" })
      .locator('a[href="/chats/user0"]');
    await expect(listItem.getByRole("img", { name: "Online" })).toBeVisible();
  });
});

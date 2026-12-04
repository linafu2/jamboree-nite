import { expect, type APIRequestContext, type Page, type Browser } from "@playwright/test";

/**
 * Log a user in with a username and password, and wait for successful
 * post-login redirect to the home page
 *
 * @param page
 * @param username
 * @param password
 */
export async function logInUser(page: Page, username: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("Username").fill(username);
  // { exact: true } is necessary here to avoid capturing the "Show Password" checkbox and "Confirm Password" button
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Log In" }).click();
  await page.waitForURL("/");
}

/**
 * Set up a test of two users joining and starting a 2+ player game
 *
 * @param page1 - A Page where we will attempt to create a *new* user. That user will initiate the game.
 * @param page2 - A Page where the preexisting user2 will log in
 * @param gameId - The game id shared by the frontend and backend
 * @param gameStartsAutomatically - true if the game has a maximum of two players
 * @param doAssess - `true` adds extra expectations
 * @returns
 */
export async function createAndLoadGame(
  page1: Page,
  page2: Page,
  gameId: string,
  gameStartsAutomatically: boolean,
  doAssess: boolean,
) {
  // Create a random new user and username to give this test unique identity
  const username1 = "user" + Math.floor(Math.random() * 2_000_000);
  const password1 = "pwd_for_" + username1;
  const username2 = "user2";
  const password2 = "pwd2222";

  // Create a user for user1
  await page1.goto("/login");
  await page1.getByRole("button", { name: "Create New Account" }).click();
  await page1.getByLabel("Username").fill(username1);
  await page1.getByLabel("Password", { exact: true }).fill(password1);
  await page1.getByLabel("Confirm Password").fill(password1);
  await page1.getByRole("button", { name: "Sign Up" }).click();
  await page1.waitForURL("/");

  // User 1 creates a new game
  await page1.getByRole("button", { name: "Create New Game" }).click();
  await page1.waitForURL("/game/new");
  await page1.getByLabel("Game selection").selectOption(gameId);
  await page1.getByRole("button", { name: "Create New Game" }).click();

  // Causes Playwright to auto-wait for for game to be enabled
  await page1.getByPlaceholder("Send a message to chat").click();

  if (doAssess) {
    await expect(page1.getByText("you are player #1")).toBeVisible();

    // This is the only expectation that insists the game cannot start with one player
    await expect(page1.getByRole("button", { name: "Start Game" })).not.toBeVisible();
  }

  // Log in user2
  await logInUser(page2, username2, password2);

  // The always-on expectation here gives the page a chance to load
  await expect(page2.getByRole("listitem").filter({ hasText: username1 })).toHaveCount(1);

  if (doAssess) {
    await expect(
      page2
        .getByRole("listitem")
        .filter({ hasText: username1 })
        .getByRole("link", { name: /^A game of .+/ }),
    ).toHaveCount(1);
  }

  await page2
    .getByRole("listitem")
    .filter({ hasText: username1 })
    .getByRole("link", { name: /^A game of .+/ })
    .click();

  if (doAssess) {
    await expect(page1.getByText("waiting for game to begin")).toBeVisible();
    await expect(page2.getByText("waiting for game to begin")).toBeVisible();
  }

  await page2.getByRole("button", { name: "Join Game" }).click();

  if (doAssess) {
    await expect(page1.getByText("you are player #1")).toBeVisible();
    await expect(page2.getByText("you are player #2")).toBeVisible();

    await expect(page1.getByText("Sénior Dos entered chat")).toHaveCount(1);
  }

  if (gameStartsAutomatically) {
    if (doAssess) {
      await expect(page1.getByRole("button", { name: "Start Game" })).not.toBeVisible();
      await expect(page2.getByRole("button", { name: "Start Game" })).not.toBeVisible();
    }
  } else {
    if (doAssess) {
      await expect(page1.getByRole("button", { name: "Start Game" })).toBeVisible();
      await expect(page2.getByRole("button", { name: "Start Game" })).toBeVisible();
    }

    await page1.getByRole("button", { name: "Start Game" }).click();
  }

  if (doAssess) {
    await expect(page1.getByText("waiting for game to begin")).not.toBeVisible();
    await expect(page2.getByText("waiting for game to begin")).not.toBeVisible();
  }

  return username1;
}

/** A username/password pair, as sent to the API */
interface TestAuth {
  username: string;
  password: string;
}

/**
 * Deletes tournaments a test created, so they don't pile up in the database
 * the dev server uses. A tournament the test already deleted is skipped.
 *
 * @param request - Any API request context, such as Playwright's `request` fixture
 * @param auth - The tournaments' host or cohost
 * @param tournamentIds - The tournaments to delete
 */
export async function deleteTournaments(
  request: APIRequestContext,
  auth: TestAuth,
  tournamentIds: string[],
) {
  for (const tournamentId of tournamentIds) {
    const res = await request.post(`/api/tournament/${tournamentId}/delete`, {
      data: { auth, payload: {} },
    });
    expect([200, 404]).toContain(res.status());
  }
}

/**
 * Deletes a group chat a test created, by having every member leave it (a
 * group with no members is deleted).
 *
 * @param request - Any API request context, such as Playwright's `request` fixture
 * @param chatId - The group's chat id
 * @param members - Everyone in the group, including its owner
 */
export async function deleteGroup(request: APIRequestContext, chatId: string, members: TestAuth[]) {
  for (const auth of members) {
    await request.post("/api/group/leave", { data: { auth, payload: { chatId } } });
  }
}

/**
 * Signs up a brand-new player in its own browser context, so tests don't depend on the seed
 * data or on each other. They are left on the home page.
 * @returns the player's page, its context (close it after the test), and their username
 */
export async function newPlayer(browser: Browser) {
  const context = await browser.newContext();
  const page = await context.newPage();
  const username = "user" + Math.floor(Math.random() * 2_000_000_000);
  await page.goto("/login");
  await page.getByRole("button", { name: "Create New Account" }).click();
  await page.getByLabel("Username").fill(username);
  await page.getByLabel("Password", { exact: true }).fill("pwd_for_" + username);
  await page.getByLabel("Confirm Password").fill("pwd_for_" + username);
  await page.getByRole("button", { name: "Sign Up" }).click();
  await page.waitForURL("/");
  return { page, context, username };
}

/** Opens the Friends page fresh, so it loads the latest friends and requests */
export async function openFriends(page: Page) {
  await page.getByRole("link", { name: "Home", exact: true }).click();
  await page.getByRole("link", { name: "Friends", exact: true }).click();
  await page.waitForURL("/friends");
}

/** Makes two players friends: the first sends a request and the second accepts it */
export async function befriend(
  sender: { page: Page; username: string },
  receiver: { page: Page; username: string },
) {
  await openFriends(sender.page);
  await sender.page.getByLabel("Username to add").fill(receiver.username);
  await sender.page.getByRole("button", { name: "Send request" }).click();
  await expect(sender.page.getByRole("tab", { name: /^Outgoing/ })).toContainText("1");

  await openFriends(receiver.page);
  await receiver.page.getByRole("tab", { name: /^Incoming/ }).click();
  await receiver.page
    .getByRole("listitem")
    .filter({ hasText: `@${sender.username}` })
    .getByRole("button", { name: "Accept" })
    .click();
  await receiver.page.getByRole("tab", { name: /^Friends/ }).click();
  await expect(
    receiver.page.getByRole("listitem").filter({ hasText: `@${sender.username}` }),
  ).toBeVisible();
}

/** Opens the direct chat with a friend from the Friends page */
export async function openDirectChat(page: Page, friend: string) {
  await openFriends(page);
  await page
    .getByRole("listitem")
    .filter({ hasText: `@${friend}` })
    .getByRole("link", { name: "Message" })
    .click();
  await page.waitForURL(`/chats/${friend}`);
  await expect(page.getByPlaceholder("Send a message to chat")).toBeVisible();
}

/** Types a message in the open chat and sends it */
export async function sendMessage(page: Page, text: string) {
  await page.getByPlaceholder("Send a message to chat").fill(text);
  await page.keyboard.press("Enter");
}

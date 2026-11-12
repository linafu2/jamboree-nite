import { expect, test, type Page } from "@playwright/test";

async function signUpUser(page: Page, username: string) {
  const password = `pwd-for-${username}`;
  await page.goto("/login");
  await page.getByRole("button", { name: "Create New Account" }).click();
  await page.getByLabel("Username").fill(username);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByLabel("Confirm Password").fill(password);
  await page.getByRole("button", { name: "Sign Up" }).click();
  await page.waitForURL("/");
}

async function continueIfAtStar(page: Page) {
  const continueButton = page.getByRole("button", { name: "Continue", exact: true });
  if (await continueButton.isVisible()) await continueButton.click();
}

test("four players join a Jamboree lobby and only the host can start", async ({ browser }) => {
  const usernamePrefix = `jamboree-e2e-${Math.floor(Math.random() * 1_000_000_000)}`;
  const usernames = Array.from({ length: 4 }, (_, index) => `${usernamePrefix}-${index}`);
  const contexts = await Promise.all(usernames.map(() => browser.newContext()));
  const pages = await Promise.all(contexts.map((context) => context.newPage()));

  try {
    await signUpUser(pages[0], usernames[0]);

    await pages[0].getByRole("button", { name: "Create New Game" }).click();
    await pages[0].waitForURL("/game/new");
    await pages[0].getByLabel("Game selection").selectOption("jamboree");
    await pages[0].getByLabel("Number of rounds").selectOption("5");
    await pages[0].getByRole("button", { name: "Create New Game" }).click();
    await pages[0].waitForURL(/\/game\//);

    for (const [index, page] of pages.slice(1).entries()) {
      await signUpUser(page, usernames[index + 1]);
      await page
        .getByRole("listitem")
        .filter({ hasText: "Jamboree Board Game" })
        .first()
        .getByRole("link", { name: /^A game of .+/ })
        .click();
    }
    await expect(pages[0].getByText("Rounds: 5")).toBeVisible();
    await expect(pages[0].getByRole("status")).toHaveText("Waiting for 3 more players to join.");
    await expect(pages[0].getByRole("button", { name: "Start Game" })).toBeDisabled();

    for (const [index, page] of pages.slice(1).entries()) {
      await page.getByRole("button", { name: "Join Game" }).click();
      const remainingPlayers = 2 - index;
      if (remainingPlayers > 0) {
        const label = remainingPlayers === 1 ? "player" : "players";
        await expect(pages[0].getByRole("status")).toHaveText(
          `Waiting for ${remainingPlayers} more ${label} to join.`,
        );
      }
    }

    await expect(pages[0].getByRole("status")).toHaveText(
      "All 4 seats are filled. Waiting for the host to start.",
    );
    await expect(pages[0].getByRole("button", { name: "Start Game" })).toBeEnabled();
    await expect(pages[1].getByRole("button", { name: "Host starts game" })).toBeDisabled();
    await expect(pages[0].getByText("waiting for game to begin")).toBeVisible();

    await pages[0].getByRole("button", { name: "Start Game" }).click();
    await Promise.all(pages.map((page) => expect(page.getByText("Round 1 of 5")).toBeVisible()));

    await expect(pages[0].getByRole("button", { name: "Roll Dice" })).toBeEnabled();
    for (const page of pages.slice(1)) {
      await expect(page.getByRole("button", { name: /^Waiting for / })).toBeDisabled();
    }

    await pages[0].getByRole("button", { name: "Roll Dice" }).click();
    const rollResults = await Promise.all(
      pages.map(async (page) => {
        const result = page.locator(".jamboreeRollResult");
        await expect(result).toBeVisible();
        return result.textContent();
      }),
    );
    expect(new Set(rollResults).size).toBe(1);
    await continueIfAtStar(pages[0]);
    await expect(pages[0].getByRole("button", { name: /^Waiting for / })).toBeDisabled();
    await expect(pages[1].getByRole("button", { name: "Roll Dice" })).toBeEnabled();
    await pages[1].getByRole("button", { name: "Roll Dice" }).click();
    const secondRollResults = await Promise.all(
      pages.map(async (page) => {
        const result = page.locator(".jamboreeRollResult");
        await expect(result).toContainText(`${usernames[1]} rolled`);
        return result.textContent();
      }),
    );
    expect(new Set(secondRollResults).size).toBe(1);
    await continueIfAtStar(pages[1]);
    await expect(pages[1].getByRole("button", { name: /^Waiting for / })).toBeDisabled();
    await expect(pages[2].getByRole("button", { name: "Roll Dice" })).toBeEnabled();
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
  }
});

test("the host can add bots that take server-controlled turns", async ({ browser }) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  const username = `jamboree-bot-e2e-${Math.floor(Math.random() * 1_000_000_000)}`;

  try {
    await signUpUser(page, username);
    await page.getByRole("button", { name: "Create New Game" }).click();
    await page.waitForURL("/game/new");
    await page.getByLabel("Game selection").selectOption("jamboree");
    await page.getByLabel("Number of rounds").selectOption("5");
    await page.getByLabel("Number of AI bots").selectOption("3");
    await page.getByRole("button", { name: "Create New Game" }).click();
    await page.waitForURL(/\/game\//);

    const lobbySeats = page.getByRole("list", { name: "Lobby seats" });
    for (const botNumber of [1, 2, 3]) {
      await expect(
        lobbySeats.getByRole("listitem").filter({ hasText: `Bot ${botNumber}` }),
      ).toBeVisible();
    }
    await expect(page.getByRole("button", { name: "Start Game" })).toBeEnabled();
    await page.getByRole("button", { name: "Start Game" }).click();
    await expect(page.getByText("Round 1 of 5")).toBeVisible();

    await page.getByRole("button", { name: "Roll Dice" }).click();
    await continueIfAtStar(page);
    await expect(page.locator(".jamboreeRollResult")).toContainText("Bot 3 rolled");
    await expect(page.getByText("Round complete")).toBeVisible();
  } finally {
    await context.close();
  }
});

import { expect, test } from "@playwright/test";
import { logInUser } from "./testUtils.ts";

test("four players join a Jamboree lobby and only the host can start", async ({ browser }) => {
  const credentials = [
    ["user0", "pwd0000"],
    ["user1", "pwd1111"],
    ["user2", "pwd2222"],
    ["user3", "pwd3333"],
  ] as const;
  const contexts = await Promise.all(credentials.map(() => browser.newContext()));
  const pages = await Promise.all(contexts.map((context) => context.newPage()));

  try {
    await logInUser(pages[0], credentials[0][0], credentials[0][1]);

    await pages[0].getByRole("button", { name: "Create New Game" }).click();
    await pages[0].waitForURL("/game/new");
    await pages[0].getByLabel("Game selection").selectOption("jamboree");
    await pages[0].getByLabel("Number of rounds").selectOption("5");
    await pages[0].getByRole("button", { name: "Create New Game" }).click();
    await pages[0].waitForURL(/\/game\//);

    // Login only lives in memory, so reloading a page would log that player out. The other
    // players log in after the game exists and open it from the home page's game list instead.
    await Promise.all(
      pages
        .slice(1)
        .map((page, index) =>
          logInUser(page, credentials[index + 1][0], credentials[index + 1][1]),
        ),
    );
    await Promise.all(
      pages.slice(1).map((page) =>
        page
          .getByRole("listitem")
          .filter({ hasText: "Jamboree Board Game" })
          .first()
          .getByRole("link", { name: /^A game of .+/ })
          .click(),
      ),
    );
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
      await expect(
        page.getByRole("button", { name: "Waiting for The Knight Of Games" }),
      ).toBeDisabled();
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
    await expect(pages[0].getByRole("button", { name: "Waiting for Yāo" })).toBeDisabled();
    await expect(pages[1].getByRole("button", { name: "Roll Dice" })).toBeEnabled();
    await pages[1].getByRole("button", { name: "Roll Dice" }).click();
    const secondRollResults = await Promise.all(
      pages.map(async (page) => {
        const result = page.locator(".jamboreeRollResult");
        await expect(result).toContainText("Yāo rolled");
        return result.textContent();
      }),
    );
    expect(new Set(secondRollResults).size).toBe(1);
    await expect(pages[1].getByRole("button", { name: "Waiting for Sénior Dos" })).toBeDisabled();
    await expect(pages[2].getByRole("button", { name: "Roll Dice" })).toBeEnabled();
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
  }
});

test("the host can add bots that take server-controlled turns", async ({ browser }) => {
  const context = await browser.newContext();
  const page = await context.newPage();

  try {
    await logInUser(page, "user0", "pwd0000");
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
    await expect(page.locator(".jamboreeRollResult")).toContainText("Bot 3 rolled");
    await expect(page.getByText("Round complete")).toBeVisible();
  } finally {
    await context.close();
  }
});

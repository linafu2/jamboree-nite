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
    await Promise.all(
      pages.map((page, index) => logInUser(page, credentials[index][0], credentials[index][1])),
    );

    await pages[0].goto("/game/new");
    await pages[0].getByLabel("Game selection").selectOption("jamboree");
    await pages[0].getByLabel("Number of rounds").selectOption("5");
    await pages[0].getByRole("button", { name: "Create New Game" }).click();
    await pages[0].waitForURL(/\/game\//);
    const lobbyUrl = pages[0].url();

    await Promise.all(pages.slice(1).map((page) => page.goto(lobbyUrl)));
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
      "All 4 players are here. Waiting for the host to start.",
    );
    await expect(pages[0].getByRole("button", { name: "Start Game" })).toBeEnabled();
    await expect(pages[1].getByRole("button", { name: "Host starts game" })).toBeDisabled();
    await expect(pages[0].getByText("waiting for game to begin")).toBeVisible();

    await pages[0].getByRole("button", { name: "Start Game" }).click();
    await Promise.all(pages.map((page) => expect(page.getByText("Round 1 of 5")).toBeVisible()));
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
  }
});

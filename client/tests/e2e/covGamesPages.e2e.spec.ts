import { expect, test, type Page } from "@playwright/test";
import { newPlayer } from "./testUtils.ts";
import { settle } from "./covGamesUtils.ts";

/** Moves within the single-page app without reloading, which would log the player out */
async function clientNavigate(page: Page, path: string) {
  await page.evaluate((to) => {
    window.history.pushState({}, "", to);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, path);
}

/** A game as the list endpoint sends it */
function listedGame(
  gameId: string,
  status: "waiting" | "active" | "done",
  players: number,
  creator: string,
) {
  const user = (username: string) => ({
    username,
    display: `Display ${username}`,
    createdAt: new Date().toISOString(),
  });
  return {
    gameId,
    type: "nim",
    status,
    chat: `chat-${gameId}`,
    players: Array.from({ length: players }, (_, index) => user(`p${index}`)),
    createdAt: new Date().toISOString(),
    createdBy: user(creator),
    minPlayers: 2,
    maxPlayers: 2,
  };
}

async function openGameList(page: Page) {
  await page.getByRole("link", { name: "Games", exact: true }).click();
  await expect(page.getByRole("heading", { name: "All games" })).toBeVisible();
}

async function openNewGameForm(page: Page) {
  await page.getByRole("button", { name: "Create New Game" }).click();
  await page.waitForURL("/game/new");
}

test.describe("The game list", () => {
  test("explains when the list cannot be loaded or is empty", async ({ browser }) => {
    const { page, context } = await newPlayer(browser);
    try {
      await page.route("**/api/game/list", (route) => route.fulfill({ status: 500, body: "{}" }));
      await openGameList(page);
      await expect(page.getByText(/Error: AxiosError.*status code 500/)).toBeVisible();

      await page.getByRole("link", { name: "Home", exact: true }).click();
      await page.unroute("**/api/game/list");
      await page.route("**/api/game/list", (route) =>
        route.fulfill({ status: 200, json: { error: "The games are on break" } }),
      );
      await openGameList(page);
      await expect(page.getByText("Error: Error: The games are on break")).toBeVisible();

      await page.getByRole("link", { name: "Home", exact: true }).click();
      await page.unroute("**/api/game/list");
      await page.route("**/api/game/list", (route) => route.fulfill({ status: 200, json: [] }));
      await openGameList(page);
      await expect(page.getByText("No games found...")).toBeVisible();
    } finally {
      await settle(page);
      await context.close();
    }
  });

  test("summarizes games by status and opens one by clicking its status", async ({ browser }) => {
    const { page, context, username } = await newPlayer(browser);
    try {
      await page.route("**/api/game/list", (route) =>
        route.fulfill({
          status: 200,
          json: [
            listedGame("covdone", "done", 2, username),
            listedGame("covwaiting", "waiting", 1, username),
            listedGame("covactive", "active", 2, username),
          ],
        }),
      );
      await openGameList(page);
      const items = page.getByRole("listitem");
      await expect(items).toHaveCount(3);
      await expect(items.nth(0).locator(".stats")).toHaveText("done");
      await expect(items.nth(1).locator(".stats")).toHaveText("waiting, 1 player");
      await expect(items.nth(2).locator(".stats")).toHaveText("active, 2 players");
      await expect(items.nth(0)).toContainText(`Display ${username} created`);
      await expect(items.nth(0).getByRole("link", { name: "A game of Nim" })).toHaveAttribute(
        "href",
        "/game/covdone",
      );

      await items.nth(1).locator(".stats").click();
      await page.waitForURL("/game/covwaiting");
    } finally {
      await settle(page);
      await context.close();
    }
  });

  test("lists a game just created and sends the player to the creation form", async ({
    browser,
  }) => {
    const { page, context, username } = await newPlayer(browser);
    try {
      await openNewGameForm(page);
      await page.getByLabel("Game selection").selectOption("guess");
      await page.getByRole("button", { name: "Create New Game" }).click();
      await expect(page.getByText("you are player #1")).toBeVisible();

      await openGameList(page);
      const mine = page.getByRole("listitem").filter({ hasText: username });
      await expect(mine).toHaveCount(1);
      await expect(mine.locator(".stats")).toHaveText("waiting, 1 player");
      await page.getByRole("button", { name: "Create New Game" }).click();
      await page.waitForURL("/game/new");
    } finally {
      await settle(page);
      await context.close();
    }
  });
});

test.describe("The new game form", () => {
  test("asks for a game before creating one", async ({ browser }) => {
    const { page, context } = await newPlayer(browser);
    try {
      await openNewGameForm(page);
      await expect(page.getByLabel("Number of rounds")).toHaveCount(0);
      await page.getByRole("button", { name: "Create New Game" }).click();
      await expect(page.getByText("Please select a game")).toBeVisible();
      await expect(page).toHaveURL(/\/game\/new$/);

      await page.getByLabel("Game selection").selectOption("nim");
      await expect(page.getByText("Please select a game")).toHaveCount(0);
    } finally {
      await settle(page);
      await context.close();
    }
  });

  test("shows why a game could not be created", async ({ browser }) => {
    const { page, context } = await newPlayer(browser);
    try {
      await openNewGameForm(page);
      await page.getByLabel("Game selection").selectOption("nim");

      await page.route("**/api/game/create", (route) =>
        route.fulfill({ status: 200, json: { error: "No room for another game" } }),
      );
      await page.getByRole("button", { name: "Create New Game" }).click();
      await expect(page.getByText("Error: No room for another game")).toBeVisible();

      await page.unroute("**/api/game/create");
      await page.route("**/api/game/create", (route) => route.fulfill({ status: 500, body: "{}" }));
      await page.getByRole("button", { name: "Create New Game" }).click();
      await expect(page.getByText(/^AxiosError: .*status code 500/)).toBeVisible();
      await expect(page).toHaveURL(/\/game\/new$/);
    } finally {
      await settle(page);
      await context.close();
    }
  });

  test("creates a Jamboree room with the chosen rounds and bots", async ({ browser }) => {
    const { page, context } = await newPlayer(browser);
    try {
      await openNewGameForm(page);
      await page.getByLabel("Game selection").selectOption("jamboree");
      await page.getByLabel("Number of rounds").selectOption("10");
      await page.getByLabel("Number of bots").selectOption("2");
      await expect(page.getByLabel("Number of rounds")).toHaveValue("10");
      await expect(page.getByLabel("Number of bots")).toHaveValue("2");
      await page.getByRole("button", { name: "Create New Game" }).click();

      await expect(page.getByText("Rounds: 10")).toBeVisible();
      const seats = page.getByRole("list", { name: "Lobby seats" }).getByRole("listitem");
      await expect(seats.nth(2)).toContainText("Bot 1");
      await expect(seats.nth(3)).toContainText("Bot 2");
      await expect(page.locator("p[role='status']")).toHaveText(
        "Waiting for 1 more player to join.",
      );
    } finally {
      await settle(page);
      await context.close();
    }
  });
});

test.describe("The game page", () => {
  test("folds the chat away and back", async ({ browser }) => {
    const { page, context } = await newPlayer(browser);
    try {
      await openNewGameForm(page);
      await page.getByLabel("Game selection").selectOption("nim");
      await page.getByRole("button", { name: "Create New Game" }).click();
      const chatBox = page.getByPlaceholder("Send a message to chat");
      await expect(chatBox).toBeVisible();

      await page.getByRole("button", { name: "Hide chat ›" }).click();
      await expect(chatBox).toBeHidden();
      await expect(page.locator(".gameContainer")).toHaveClass(/chatCollapsed/);
      await page.getByRole("button", { name: "‹ Chat" }).click();
      await expect(chatBox).toBeVisible();
      await expect(page.locator(".gameContainer")).not.toHaveClass(/chatCollapsed/);
    } finally {
      await settle(page);
      await context.close();
    }
  });

  test("shows nothing for a game that cannot be loaded", async ({ browser }) => {
    const { page, context } = await newPlayer(browser);
    try {
      const missing = page.waitForResponse("**/api/game/covmissing");
      await clientNavigate(page, "/game/covmissing");
      await missing;
      await expect(page.locator(".gameContainer")).toHaveCount(0);

      await page.route("**/api/game/covbroken", (route) =>
        route.fulfill({ status: 200, json: { error: "Game exploded" } }),
      );
      const broken = page.waitForResponse("**/api/game/covbroken");
      await clientNavigate(page, "/game/covbroken");
      await broken;
      await expect(page.locator(".gameContainer")).toHaveCount(0);
    } finally {
      await settle(page);
      await context.close();
    }
  });
});

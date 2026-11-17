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

async function expectMinigameFits(page: Page, selector: string) {
  const layout = await page.locator(".jamboreeMiniGame").evaluate((container, contentSelector) => {
    const bounds = container.getBoundingClientRect();
    const elements = [
      container.querySelector(".jamboreeMiniGameHeader")!,
      container.querySelector(contentSelector)!,
      ...container.querySelectorAll(`${contentSelector} button, ${contentSelector} li`),
    ];
    return {
      title: container.getAttribute("aria-label"),
      width: bounds.width,
      scrollHeight: container.scrollHeight,
      clientHeight: container.clientHeight,
      scrollWidth: container.scrollWidth,
      clientWidth: container.clientWidth,
      clipped: elements
        .filter((element) => {
          const rect = element.getBoundingClientRect();
          return (
            rect.top < bounds.top - 1 ||
            rect.bottom > bounds.bottom + 1 ||
            rect.left < bounds.left - 1 ||
            rect.right > bounds.right + 1
          );
        })
        .map((element) => element.className || element.tagName),
    };
  }, selector);
  expect(layout.scrollHeight, JSON.stringify(layout)).toBeLessThanOrEqual(layout.clientHeight);
  expect(layout.scrollWidth).toBeLessThanOrEqual(layout.clientWidth);
  expect(layout.clipped).toEqual([]);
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
    await pages[0].waitForURL(/\/game\/(?!new$)[^/]+$/);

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
  test.setTimeout(60_000);
  const context = await browser.newContext();
  const page = await context.newPage();
  const username = `jb${Math.floor(Math.random() * 1_000_000_000)}`;
  const viewports = [
    { width: 1440, height: 900 },
    { width: 768, height: 850 },
    { width: 390, height: 844 },
  ];

  try {
    await page.setViewportSize(viewports[0]);
    await signUpUser(page, username);
    await page.getByRole("button", { name: "Create New Game" }).click();
    await page.waitForURL("/game/new");
    await page.getByLabel("Game selection").selectOption("jamboree");
    await page.getByLabel("Number of rounds").selectOption("5");
    await page.getByLabel("Number of AI bots").selectOption("3");
    await page.getByRole("button", { name: "Create New Game" }).click();
    await page.waitForURL(/\/game\/(?!new$)[^/]+$/);

    const lobbySeats = page.getByRole("list", { name: "Lobby seats" });
    for (const botNumber of [1, 2, 3]) {
      await expect(
        lobbySeats.getByRole("listitem").filter({ hasText: `Bot ${botNumber}` }),
      ).toBeVisible();
    }
    await expect(page.getByRole("button", { name: "Start Game" })).toBeEnabled();
    await page.getByRole("button", { name: "Start Game" }).click();
    await expect(page.getByText("Round 1 of 5")).toBeVisible();
    const board = page.getByRole("grid", { name: "24-space board" });
    await expect(board.locator(".jamboreePlayerMarker")).toHaveCount(4);
    const boardScores = page.getByLabel("Player scores");
    await expect(boardScores.locator(".jamboreeScore")).toHaveCount(4);
    await expect(boardScores.locator(".jamboreeScore").first().locator("strong")).toHaveText(
      username,
    );
    await expect(boardScores.locator(".jamboreeScore").nth(1).locator("strong")).toHaveText(
      "Bot 1",
    );
    await expect(boardScores.locator(".jamboreeCoinIcon")).toHaveCount(4);
    await expect(boardScores.locator(".jamboreeStarIcon")).toHaveCount(4);
    await expect(boardScores.locator(".jamboreeCoinIcon").first()).toHaveCSS(
      "color",
      "rgb(211, 145, 26)",
    );
    await expect(boardScores.locator(".jamboreeStarIcon").first()).toHaveCSS(
      "color",
      "rgb(187, 130, 21)",
    );
    const boardCard = boardScores.locator(".jamboreeScore").first();
    const boardCardWidth = (await boardCard.boundingBox())!.width;
    expect(
      await boardCard.locator("strong").evaluate((name) => name.scrollWidth <= name.clientWidth),
    ).toBe(true);

    await page.getByRole("button", { name: "Roll Dice" }).click();
    await expect(
      page
        .getByRole("button", { name: "Continue", exact: true })
        .or(page.locator(".jamboreeMiniGame")),
    ).toBeVisible();
    await continueIfAtStar(page);
    await expect(page.locator(".jamboreeMiniGame")).toBeVisible();
    await expect(boardScores.locator(".jamboreeScore")).toHaveCount(4);
    await expect(boardCard.locator("strong")).toHaveText(username);
    expect(Math.abs((await boardCard.boundingBox())!.width - boardCardWidth)).toBeLessThan(1);
    for (let index = 0; index < 4; index += 1) {
      const card = boardScores.locator(".jamboreeScore").nth(index);
      await expect(card.locator(".jamboreePlayerMarker")).toHaveText(String(index + 1));
      await expect(card.locator(".jamboreeCoinIcon")).toBeVisible();
      await expect(card.locator(".jamboreeStarIcon")).toBeVisible();
      await expect(card.locator(".jamboreeScoreCharacter")).toBeVisible();
    }
    await expect(page.getByRole("heading", { name: "How to play" })).toBeVisible();
    await expect(
      page.getByText("Highest score wins 10 coins. You have 15 seconds to play."),
    ).toBeVisible();
    await expect(page.getByRole("timer", { name: "Tutorial time remaining" })).toBeVisible();
    for (const viewport of viewports) {
      await page.setViewportSize(viewport);
      await expectMinigameFits(page, ".jamboreeMiniGamePlay");
    }
    await expect(page.getByRole("timer", { name: "Minigame time remaining" })).toBeVisible({
      timeout: 7_000,
    });
    await expect(page.getByLabel("Player minigame scores").locator("strong")).toHaveCount(4);
    for (const viewport of viewports) {
      await page.setViewportSize(viewport);
      await expectMinigameFits(page, ".jamboreeMiniGamePlay");
    }
    const results = page.locator(".jamboreeMiniGameResults");
    await expect(results).toBeVisible({ timeout: 18_000 });

    for (const viewport of viewports) {
      await page.setViewportSize(viewport);
      const layout = await page.locator(".jamboreeMiniGame").evaluate((container) => {
        const rankings = container.querySelector(".jamboreeMiniGameRankings")!;
        const continuation = container.querySelector(".jamboreeMiniGameContinue")!;
        const scores = container.parentElement!.querySelector(".jamboreeScoreboard")!;
        const panel = container.parentElement!;
        return {
          panelHeight: panel.clientHeight,
          containerHeight: container.getBoundingClientRect().height,
          rankingsBottom: rankings.getBoundingClientRect().bottom,
          continueTop: continuation.getBoundingClientRect().top,
          continueBottom: continuation.getBoundingClientRect().bottom,
          scoresTop: scores.getBoundingClientRect().top,
        };
      });
      expect(layout.containerHeight).toBeLessThanOrEqual(layout.panelHeight);
      expect(layout.continueTop).toBeGreaterThanOrEqual(layout.rankingsBottom);
      expect(layout.scoresTop, JSON.stringify({ viewport, layout })).toBeGreaterThanOrEqual(
        layout.continueBottom,
      );
      await expectMinigameFits(page, ".jamboreeMiniGameResults");
      const cardBounds = await boardScores.locator(".jamboreeScore").evaluateAll((cards) => {
        const frame = cards[0].closest(".gameFrame")!.getBoundingClientRect();
        return cards.map((card) => {
          const rect = card.getBoundingClientRect();
          return {
            top: rect.top - frame.top,
            bottom: frame.bottom - rect.bottom,
            left: rect.left - frame.left,
            right: frame.right - rect.right,
          };
        });
      });
      for (const card of cardBounds) {
        expect(
          Math.min(card.top, card.bottom, card.left, card.right),
          JSON.stringify({ viewport, cardBounds }),
        ).toBeGreaterThanOrEqual(-1);
      }
      await expect(page.getByRole("button", { name: "Continue", exact: true })).toBeVisible();
    }
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await expect(page.getByText("Round 2 of 5")).toBeVisible();
    await expect(board.locator(".jamboreePlayerMarker")).toHaveCount(4);
  } finally {
    await context.close();
  }
});

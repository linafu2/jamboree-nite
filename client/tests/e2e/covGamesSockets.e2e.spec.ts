import { expect, test, type Page } from "@playwright/test";
import {
  boardView,
  consoleErrors,
  emitted,
  gameInfo,
  lobby,
  lumberMiniGame,
  me,
  mountPanel,
  nameless,
  other,
  settle,
  trigger,
  watched,
} from "./covGamesUtils.ts";

test.afterEach(async ({ page }) => {
  await settle(page);
});

test.describe("The game panel on a socket", () => {
  test("waits for the server to answer the watch request about its own game", async ({ page }) => {
    await mountPanel(page, { game: gameInfo(), user: me });
    await expect(page.locator(".gamePanel")).toHaveCount(0);
    expect(await emitted(page)).toEqual([
      {
        event: "gameWatch",
        payload: { auth: { username: me.username, password: "pass" }, payload: "covgame" },
      },
    ]);

    await trigger(page, "gameWatched", { gameId: "somegame", view: null, players: [me, other] });
    await expect(page.locator(".gamePanel")).toHaveCount(0);

    await watched(page, {});
    await expect(page.getByRole("heading", { name: "Nim" })).toBeVisible();
    await expect(page.getByText("you are player #1")).toBeVisible();
    await expect(page.getByText("waiting for game to begin")).toBeVisible();
    await expect(page.getByRole("button", { name: "Start Game" })).toHaveCount(0);
  });

  test("lets players join and start, and follows the roster", async ({ page }) => {
    await mountPanel(page, {
      game: gameInfo({ players: [other], createdBy: other }),
      user: me,
    });
    await watched(page, { players: [other] });
    await expect(page.getByText("Player #1 is Cov Other")).toBeVisible();
    await page.getByRole("button", { name: "Join Game" }).click();
    expect((await emitted(page)).map((entry: { event: string }) => entry.event)).toContain(
      "gameJoinAsPlayer",
    );

    await trigger(page, "gamePlayersUpdated", [other, me]);
    await expect(page.getByText("you are player #2")).toBeVisible();
    await expect(page.getByRole("button", { name: "Join Game" })).toHaveCount(0);
    await page.getByRole("button", { name: "Start Game" }).click();
    expect((await emitted(page)).map((entry: { event: string }) => entry.event)).toContain(
      "gameStart",
    );
  });

  test("shows each move that the server sends and reports rejected moves", async ({ page }) => {
    const errors = consoleErrors(page);
    await mountPanel(page, { game: gameInfo(), user: me });
    await watched(page, { players: [me, other] });
    await expect(page.getByText("Player #2 is Cov Other")).toBeVisible();

    // Nothing to show yet, and a view meant for someone else is not for this player
    await trigger(page, "gameStateUpdated", null);
    await trigger(page, "gameStateUpdated", {
      type: "nim",
      view: { remaining: 9, nextPlayer: 0 },
      forPlayer: false,
    });
    await expect(page.getByText("waiting for game to begin")).toBeVisible();

    await trigger(page, "gameStateUpdated", {
      type: "nim",
      view: { remaining: 12, nextPlayer: 0 },
      forPlayer: true,
    });
    await expect(page.getByText("There are 12 objects left in the pile.")).toBeVisible();

    await page.getByRole("button", { name: "Take two" }).click();
    expect(await emitted(page)).toContainEqual({
      event: "gameMakeMove",
      payload: {
        auth: { username: me.username, password: "pass" },
        payload: { gameId: "covgame", move: 2 },
      },
    });
    expect(errors).not.toContain("Game move was rejected by the server");

    await page.evaluate(() => window.cov!.setAckMode("reject"));
    await page.getByRole("button", { name: "Take one" }).click();
    await expect.poll(() => errors).toContain("Game move was rejected by the server");
  });

  test("shows spectators every update, whoever it was meant for", async ({ page }) => {
    await mountPanel(page, { game: gameInfo({ players: [other], createdBy: other }), user: me });
    await watched(page, { players: [other, nameless] });
    await trigger(page, "gameStateUpdated", {
      type: "nim",
      view: { remaining: 4, nextPlayer: 1 },
      forPlayer: false,
    });
    await expect(page.getByText("There are 4 objects left in the pile.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Take one" })).toHaveCount(0);
  });

  test("starts the game from watched state when a view already exists", async ({ page }) => {
    await mountPanel(page, { game: gameInfo(), user: me });
    await watched(page, {
      players: [me, other],
      view: { type: "nim", view: { remaining: 3, nextPlayer: 1 } },
    });
    await expect(page.getByText("There are 3 objects left in the pile.")).toBeVisible();
    await expect(page.getByText("Currently it is Cov Other's turn")).toBeVisible();
    await expect(page.getByRole("button", { name: "Take three" })).toBeDisabled();
    expect(await page.evaluate(() => window.cov!.socket.listenerCount("gameWatched"))).toBe(0);
  });
});

test.describe("The Jamboree lobby on a socket", () => {
  test("tolerates a room with no lobby settings yet and a player without a name", async ({
    page,
  }) => {
    await mountPanel(page, {
      game: gameInfo({ type: "jamboree", players: [nameless], createdBy: nameless, maxPlayers: 4 }),
      user: me,
    });
    await watched(page, { players: [nameless] });
    await expect(page.getByText("Rounds: Not set")).toBeVisible();
    await expect(page.getByText("waiting for game to begin")).toBeVisible();
    await expect(page.locator(".jamboreeSeatIcon").first()).toHaveText("?");
    await expect(page.locator("p[role='status']")).toHaveText(
      "Waiting for 3 more players to join.",
    );
    await expect(page.getByRole("button", { name: "Join Game" })).toBeVisible();
  });

  test("follows lobby updates for its own game only, and keeps them over the first snapshot", async ({
    page,
  }) => {
    await mountPanel(page, {
      game: gameInfo({ type: "jamboree", maxPlayers: 4, boardGameLobby: lobby }),
      user: me,
    });
    await trigger(page, "gameLobbyUpdated", {
      gameId: "elsewhere",
      lobby: { ...lobby, rounds: 15 },
    });
    await trigger(page, "gameLobbyUpdated", {
      gameId: "covgame",
      lobby: { ...lobby, rounds: 10, botCount: 1 },
    });
    // The snapshot sent when watching starts is older than the live lobby update
    await watched(page, { boardGameLobby: { ...lobby, rounds: 5 } });
    await expect(page.getByText("Rounds: 10")).toBeVisible();
    await expect(page.getByText("Bot 1")).toBeVisible();
    await expect(page.locator("p[role='status']")).toHaveText(
      "Waiting for 2 more players to join.",
    );
  });

  test("reports why a character could not be chosen", async ({ page }) => {
    await mountPanel(page, {
      game: gameInfo({ type: "jamboree", maxPlayers: 4, boardGameLobby: lobby }),
      user: me,
    });
    await watched(page, {
      players: [me, other],
      boardGameLobby: { ...lobby, characterIds: [null, "luigi", null, null] },
    });
    const choices = page.getByRole("group", { name: "Character choices" });
    await expect(choices.getByRole("button")).toHaveCount(14);
    await expect(choices.getByRole("button", { name: /^Luigi/ })).toBeDisabled();
    await expect(page.getByRole("alert")).toHaveCount(0);

    await choices.getByRole("button", { name: /^Mario/ }).click();
    expect(await emitted(page)).toContainEqual({
      event: "gameSelectCharacter",
      payload: {
        auth: { username: me.username, password: "pass" },
        payload: { gameId: "covgame", characterId: "mario" },
      },
    });
    await expect(page.getByRole("alert")).toHaveCount(0);

    await page.evaluate(() => window.cov!.setAckMode("reject"));
    await choices.getByRole("button", { name: /^Mario/ }).click();
    await expect(page.getByRole("alert")).toHaveText(
      "That character is unavailable. Please try another.",
    );

    await page.evaluate(() => window.cov!.setAckMode("timeout"));
    await choices.getByRole("button", { name: /^Mario/ }).click();
    await expect(page.getByRole("alert")).toHaveText(
      "Could not confirm your choice. Please try again.",
    );

    await page.evaluate(() => {
      window.cov!.setAckMode("ok");
      window.cov!.setConnected(false);
    });
    await choices.getByRole("button", { name: /^Mario/ }).click();
    await expect(page.getByRole("alert")).toHaveText(
      "Cannot select a character while disconnected.",
    );

    await page.evaluate(() => {
      window.cov!.setConnected(true);
      window.cov!.setAckMode("silent");
    });
    await choices.getByRole("button", { name: /^Mario/ }).click();
    await expect(page.getByRole("alert")).toHaveCount(0);
    // While the server has not answered, nothing else can be picked or started
    await expect(choices.getByRole("button", { name: /^Mario/ })).toBeDisabled();
    await expect(page.getByRole("button", { name: "Start Game" })).toBeDisabled();
  });

  test("hands the page the board once a game is playing", async ({ page }) => {
    await mountPanel(page, {
      game: gameInfo({ type: "jamboree", maxPlayers: 4, boardGameLobby: lobby }),
      user: me,
    });
    await watched(page, { players: [me, other], boardGameLobby: lobby });
    await trigger(page, "gameStateUpdated", {
      type: "jamboree",
      view: boardView(),
      forPlayer: true,
    });
    await expect(page.getByRole("grid", { name: "24-space board" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Jamboree Board Game" })).toHaveCount(0);
    expect(await page.evaluate(() => window.cov!.playing)).toEqual([false, true]);

    const errors = consoleErrors(page);
    await page.getByRole("button", { name: "Start playing" }).click();
    await page.getByRole("button", { name: "Roll Dice" }).click();
    expect(await emitted(page)).toContainEqual({
      event: "gameMakeMove",
      payload: {
        auth: { username: me.username, password: "pass" },
        payload: { gameId: "covgame", move: { type: "roll" } },
      },
    });
    await page.evaluate(() => window.cov!.setAckMode("reject"));
    await page.getByRole("button", { name: "Roll Dice" }).click();
    await expect.poll(() => errors).toContain("Game move was rejected by the server");
  });
});

test.describe("Moves that wait for the server's acknowledgement", () => {
  async function playLumber(page: Page) {
    await mountPanel(page, {
      game: gameInfo({ type: "jamboree", maxPlayers: 4, boardGameLobby: lobby }),
      user: me,
    });
    await watched(page, { players: [me, other], boardGameLobby: lobby });
    await trigger(page, "gameStateUpdated", {
      type: "jamboree",
      view: boardView({ phase: "minigame", miniGame: lumberMiniGame() }),
      forPlayer: true,
    });
    await page.getByRole("button", { name: "Start playing" }).click();
    await expect(page.getByLabel("Lumber Tumble minigame")).toBeVisible();
  }

  function lumberMoves(
    entries: { event: string; payload: { payload: { move?: { type?: string } } } }[],
  ) {
    return entries.filter(
      (entry) =>
        entry.event === "gameMakeMove" && entry.payload.payload.move?.type === "lumberMove",
    );
  }

  test("sends an accepted move and stops reporting nothing", async ({ page }) => {
    const errors = consoleErrors(page);
    await playLumber(page);
    await expect(page.getByLabel("Player survival status")).toBeVisible();
    await page.keyboard.press("ArrowLeft");
    await expect.poll(async () => lumberMoves(await emitted(page)).length).toBeGreaterThan(0);
    expect(lumberMoves(await emitted(page))[0].payload.payload.move).toMatchObject({
      type: "lumberMove",
      direction: -1,
      axis: "horizontal",
    });
    expect(errors.filter((text) => text.includes("Movement"))).toEqual([]);
  });

  test("reports a move the server rejected", async ({ page }) => {
    const errors = consoleErrors(page);
    await playLumber(page);
    await expect(page.getByLabel("Player survival status")).toBeVisible();
    await page.evaluate(() => window.cov!.setAckMode("reject"));
    await page.keyboard.press("ArrowDown");
    await expect.poll(() => errors).toContain("Movement was rejected by the server");
  });

  test("reports a move the server never acknowledged", async ({ page }) => {
    const errors = consoleErrors(page);
    await playLumber(page);
    await expect(page.getByLabel("Player survival status")).toBeVisible();
    await page.evaluate(() => window.cov!.setAckMode("timeout"));
    await page.keyboard.press("ArrowRight");
    await expect
      .poll(() => errors.some((text) => text.startsWith("Movement was not acknowledged")))
      .toBe(true);
  });

  test("does not send a move while the connection is down", async ({ page }) => {
    const errors = consoleErrors(page);
    await playLumber(page);
    await expect(page.getByLabel("Player survival status")).toBeVisible();
    await page.evaluate(() => window.cov!.setConnected(false));
    await page.keyboard.press("ArrowUp");
    await expect.poll(() => errors).toContain("Cannot send movement: game connection is offline");
    expect(lumberMoves(await emitted(page))).toHaveLength(0);
  });
});

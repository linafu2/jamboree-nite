import { expect, test, type Page } from "@playwright/test";
import {
  boardView,
  lumberMiniGame,
  me,
  miniGameState,
  mountBoard,
  moves,
  fourth,
  other,
  settle,
  third,
} from "./covGamesUtils.ts";

test.afterEach(async ({ page }) => {
  await settle(page);
});

const HUMANS = [me, other, third, fourth];

async function setView(page: Page, view: unknown) {
  await page.evaluate((next) => window.cov!.setView(next), view);
}

async function lumberMoveCount(page: Page) {
  return (await moves(page)).filter(({ action }) => action.type === "lumberMove").length;
}

async function dismissDirections(page: Page) {
  await page.getByRole("button", { name: "Start playing" }).click();
}

test.describe("The Jamboree activity log", () => {
  const events = [
    { type: "roll", round: 1, playerIndex: 0, value: 4 },
    { type: "move", round: 1, playerIndex: 0, from: 0, to: 4 },
    { type: "coins", round: 1, playerIndex: 0, change: 3, reason: "blue-space" },
    { type: "coins", round: 1, playerIndex: 1, change: -3, reason: "red-space" },
    { type: "star", round: 1, playerIndex: 1, change: 1, reason: "purchase" },
    { type: "minigame", round: 1, playerIndex: 0, kind: "digging", result: "win" },
    { type: "minigame", round: 1, playerIndex: 1, kind: "fishing", result: "tie" },
    { type: "minigame", round: 1, playerIndex: 2, kind: "lumber-tumble", result: "win" },
    { type: "minigame", round: 1, playerIndex: 3, kind: "digging", result: "loss" },
    { type: "coins", round: 1, playerIndex: 0, change: 10, reason: "minigame" },
  ];

  test("describes each kind of event, hides minigame bookkeeping and closes again", async ({
    page,
  }) => {
    await mountBoard(page, {
      view: boardView({ activityLog: events }),
      players: HUMANS,
      userPlayerIndex: 0,
    });
    await expect(page.locator(".jamboreeLastEvent")).toHaveText(
      "Last: Cov Third won Lumber Tumble and earned 10 coins",
    );
    await dismissDirections(page);

    const button = page.getByRole("button", { name: "Activity log" });
    await expect(button).toHaveAttribute("aria-expanded", "false");
    await button.click();
    await expect(button).toHaveAttribute("aria-expanded", "true");
    const log = page.getByRole("dialog", { name: "Activity log" });
    await expect(log).toContainText("Cov Me rolled 4.");
    await expect(log).toContainText("Cov Me moved from space 1 to space 5.");
    await expect(log).toContainText("Cov Me gained 3 coins (blue space).");
    await expect(log).toContainText("Cov Other lost 3 coins (red space).");
    await expect(log).toContainText("Cov Other purchased a star.");
    await expect(log).toContainText("Cov Me won Digging Dash and earned 10 coins.");
    await expect(log).toContainText("Cov Other tied Fishing Frenzy and earned 10 coins.");
    await expect(log).toContainText("Cov Third won Lumber Tumble and earned 10 coins.");
    await expect(log.getByRole("listitem")).toHaveCount(8);

    await button.click();
    await expect(log).toHaveCount(0);
    await expect(button).toHaveAttribute("aria-expanded", "false");

    await button.click();
    await expect(log).toBeVisible();
    await page.keyboard.press("Enter");
    await expect(log).toHaveCount(0);
    await button.click();
    await expect(log).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(log).toHaveCount(0);
  });

  test("says when nothing has happened yet and closes when the phase moves on", async ({
    page,
  }) => {
    await mountBoard(page, { view: boardView(), players: HUMANS });
    await dismissDirections(page);
    await page.getByRole("button", { name: "Activity log" }).click();
    await expect(page.getByText("No activity yet.")).toBeVisible();

    await setView(page, boardView({ phase: "landing" }));
    await expect(page.getByRole("dialog", { name: "Activity log" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Activity log" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
  });
});

test.describe("The Jamboree board's turn controls", () => {
  test("offers the directions even before any roll is known", async ({ page }) => {
    await mountBoard(page, {
      view: boardView({ phase: "movement-choice" }),
      players: HUMANS,
      userPlayerIndex: 0,
    });
    await dismissDirections(page);
    const forward = page.getByRole("button", { name: /^Forward to/ });
    const backward = page.getByRole("button", { name: /^Backward to/ });
    await expect(forward).toBeEnabled();
    await expect(backward).toBeEnabled();
    await expect(forward).not.toContainText("space");
    await forward.click();
    await backward.click();
    expect((await moves(page)).map(({ action }) => action)).toEqual([
      { type: "chooseDirection", direction: 1 },
      { type: "chooseDirection", direction: -1 },
    ]);
  });

  test("labels landing spaces even when the board does not say what they are", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await mountBoard(page, {
      view: boardView({
        phase: "movement-choice",
        lastRoll: 3,
        activityLog: [{ type: "roll", round: 1, playerIndex: 0, value: 3 }],
        spaces: Array.from({ length: 24 }, (_, index) => ({ index })),
      }),
      players: HUMANS,
      userPlayerIndex: 1,
    });
    await dismissDirections(page);
    const forward = page.getByRole("button", { name: /^Forward to/ });
    await expect(forward).toContainText("space 4");
    await expect(forward).toBeDisabled();
    await expect(forward).not.toHaveAttribute("title");
    await expect(page.getByRole("button", { name: /^Backward to/ })).toContainText("space 22");
    await expect(page.getByRole("button", { name: /^Backward to/ })).not.toHaveAttribute("title");
  });

  test("lets a player who cannot afford the star carry on without buying", async ({ page }) => {
    await mountBoard(page, {
      view: boardView({ phase: "star-choice" }),
      players: HUMANS,
      userPlayerIndex: 0,
    });
    await dismissDirections(page);
    await expect(page.getByText("You need 20 coins; you have 10.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Buy Star (20 coins)" })).toBeDisabled();
    await page.getByRole("button", { name: "Continue" }).click();
    expect((await moves(page)).map(({ action }) => action)).toEqual([
      { type: "buyStar", purchase: false },
    ]);
  });

  test("names a turn taker the scoreboard does not list", async ({ page }) => {
    await mountBoard(page, {
      view: boardView({ currentPlayerIndex: 7 }),
      players: HUMANS,
      userPlayerIndex: 0,
    });
    await dismissDirections(page);
    await expect(page.getByText("Player 8 is up")).toBeVisible();
    await expect(page.getByRole("button", { name: "Waiting for Player 8" })).toBeDisabled();
  });

  test("shows a move and its coins without a recorded start time", async ({ page }) => {
    const view = boardView({
      phase: "landing",
      lastRoll: 3,
      activityLog: [
        { type: "roll", round: 1, playerIndex: 0, value: 3 },
        { type: "move", round: 1, playerIndex: 0, from: 0, to: 3 },
        { type: "coins", round: 1, playerIndex: 0, change: 3, reason: "blue-space" },
      ],
    });
    view.players[0].position = 3;
    await mountBoard(page, { view, players: HUMANS, userPlayerIndex: 0 });
    await dismissDirections(page);
    await expect(page.locator(".jamboreeMovingMarker")).toHaveCount(1);
    await expect(page.getByLabel("Gained 3 coins")).toHaveText("+3 ●");
    await expect(page.getByText("Moved from space 1 to 4.")).toBeVisible();
  });
});

test.describe("Minigames on the Jamboree board", () => {
  test("shows nothing for a minigame the server has not described", async ({ page }) => {
    await mountBoard(page, {
      view: boardView({ phase: "minigame" }),
      players: HUMANS,
    });
    await dismissDirections(page);
    await expect(page.getByText("Minigame in progress")).toBeVisible();
    await expect(page.locator(".jamboreeMiniGame")).toHaveCount(0);
  });

  test("keeps asking to finish a minigame whose time is up", async ({ page }) => {
    await mountBoard(page, {
      view: boardView({
        phase: "minigame",
        miniGame: miniGameState("digging", { startedAt: { $rel: -30000 } }),
      }),
      players: HUMANS,
      userPlayerIndex: 0,
    });
    await expect
      .poll(
        async () =>
          (await moves(page)).filter(({ action }) => action.type === "minigameFinish").length,
      )
      .toBeGreaterThanOrEqual(2);
    expect((await moves(page)).some(({ action }) => action.type === "minigameTick")).toBe(false);
  });

  test("reports progress ticks for bots while a digging round is on", async ({ page }) => {
    const view = boardView({
      phase: "minigame",
      miniGame: miniGameState("digging", { scores: [0, 4, 0, 0] }),
    });
    view.players[1].isBot = true;
    await mountBoard(page, { view, players: HUMANS, userPlayerIndex: 0, miniGameOnly: true });
    await expect
      .poll(
        async () =>
          (await moves(page)).filter(({ action }) => action.type === "minigameTick").length,
      )
      .toBeGreaterThanOrEqual(2);
    await expect(page.locator('.jamboreeDigTunnel[data-player="2"]')).toHaveAttribute(
      "data-shown-score",
      "4",
    );
    // Leaving the minigame stops the bots' tunnel animation
    await setView(page, { ...view, phase: "minigame-results" });
    await expect(page.getByText("Minigame results", { exact: true }).first()).toBeVisible();
    await expect(page.locator(".jamboreeDigTunnel")).toHaveCount(0);
  });

  test("copes with scores and players that are missing from a digging view", async ({ page }) => {
    const view = boardView({
      phase: "minigame",
      miniGame: miniGameState("digging", { scores: [3], completed: [false], ready: [false] }),
    });
    view.players = view.players.slice(0, 2);
    await mountBoard(page, { view, players: HUMANS, userPlayerIndex: 0, miniGameOnly: true });
    await expect(page.locator(".jamboreeDigTunnel")).toHaveCount(4);
    await expect(page.locator('.jamboreeDigTunnel[data-player="1"]')).toHaveAttribute(
      "data-shown-score",
      "3",
    );
    await expect(page.locator('.jamboreeDigTunnel[data-player="4"]')).toHaveAttribute(
      "data-shown-score",
      "0",
    );
  });

  test("lets a spectator watch fishing", async ({ page }) => {
    await mountBoard(page, {
      view: boardView({ phase: "minigame", miniGame: miniGameState("fishing") }),
      players: HUMANS,
      userPlayerIndex: -1,
      miniGameOnly: true,
    });
    await expect(page.getByText("Watch the players fish!")).toBeVisible();
    await expect(page.getByRole("button", { name: /fish shadow/ })).toHaveCount(6);
  });

  test("tells a fisher that the shadow they chose was already hooked", async ({ page }) => {
    await mountBoard(page, {
      view: boardView({
        phase: "minigame",
        miniGame: miniGameState("fishing", {
          fishing: {
            casts: [null, null, null, null],
            feedback: [
              { fish: 1, caught: false, at: { $rel: 300 }, reason: "occupied" },
              null,
              null,
              null,
            ],
          },
        }),
      }),
      players: HUMANS,
      userPlayerIndex: 0,
      miniGameOnly: true,
    });
    await expect(page.getByText("That fish is already hooked. Try another shadow.")).toBeVisible();
    await expect(page.locator('[data-catch-player="1"]')).toContainText("P1 Taken");
  });

  test("shows fishing for a player when the server has sent no casts at all", async ({ page }) => {
    await mountBoard(page, {
      view: boardView({ phase: "minigame", miniGame: miniGameState("fishing") }),
      players: HUMANS,
      userPlayerIndex: 0,
      miniGameOnly: true,
    });
    await expect(page.getByText("Tap a fish shadow, then tap when it wiggles!")).toBeVisible();
    await expect(page.locator(".jamboreeFishShadow")).toHaveCount(6);
  });

  test("draws the log with no hazard lane given", async ({ page }) => {
    await mountBoard(page, {
      view: boardView({
        phase: "minigame",
        miniGame: lumberMiniGame({ hazardLane: null }),
      }),
      players: HUMANS,
      userPlayerIndex: 0,
      miniGameOnly: true,
    });
    await expect(page.locator(".jamboreeRollingLog")).toHaveAttribute(
      "transform",
      /translate\([\d.]+ 90\)/,
    );
  });

  test("explains results, who is still waiting, and the end of the game", async ({ page }) => {
    const waiting = lumberMiniGame({ ready: [true, false, false, false] });
    await mountBoard(page, {
      view: boardView({ phase: "minigame-results", miniGame: waiting }),
      players: HUMANS,
      userPlayerIndex: 0,
      miniGameOnly: true,
    });
    await expect(page.getByText("Waiting for the other players to continue.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Continue" })).toBeDisabled();

    const nobody = lumberMiniGame({
      lumber: {
        positions: [20, 40, 60, 80],
        alive: [false, false, false, false],
        wave: 0,
        botsMoved: false,
      },
    });
    await setView(page, boardView({ phase: "minigame-results", miniGame: nobody }));
    await expect(page.getByText("No survivors. Nobody wins.")).toBeVisible();
    await expect(page.getByText("Ready for the next round?")).toBeVisible();
    await page.getByRole("button", { name: "Continue" }).click();
    expect((await moves(page)).map(({ action }) => action)).toContainEqual({
      type: "minigameContinue",
    });

    await setView(
      page,
      boardView({
        phase: "finished",
        miniGame: miniGameState("digging", { scores: [5, 3, 0, 1] }),
      }),
    );
    await expect(page.getByText("The game is over!")).toBeVisible();
    await expect(page.getByRole("button", { name: "Continue" })).toHaveCount(0);
  });

  test("ends a game that has no finale as complete", async ({ page }) => {
    await mountBoard(page, {
      view: boardView({
        phase: "finished",
        miniGame: miniGameState("digging", { scores: [5, 3, 0, 1] }),
      }),
      players: HUMANS,
      userPlayerIndex: 0,
    });
    await expect(page.getByText("Game complete")).toBeVisible();
    await expect(page.getByText("The game is over!")).toBeVisible();
  });
});

test.describe("Lumber Tumble controls", () => {
  async function mountLumber(page: Page, over: Record<string, unknown> = {}, miniOver = {}) {
    await mountBoard(page, {
      view: boardView({ phase: "minigame", miniGame: lumberMiniGame(miniOver), ...over }),
      players: HUMANS,
      userPlayerIndex: 0,
      miniGameOnly: true,
    });
    await expect(page.getByLabel("Player survival status")).toBeVisible();
  }

  test("moves with held arrow keys and ignores everything else", async ({ page }) => {
    await mountLumber(page);

    await page.keyboard.press("a");
    expect(await lumberMoveCount(page)).toBe(0);

    await page.evaluate(() => {
      const input = document.createElement("input");
      input.id = "cov-input";
      document.body.append(input);
      input.focus();
    });
    await page.keyboard.press("ArrowLeft");
    expect(await lumberMoveCount(page)).toBe(0);
    await page.evaluate(() => document.getElementById("cov-input")!.remove());

    await page.keyboard.press("ArrowLeft");
    await expect.poll(() => lumberMoveCount(page)).toBeGreaterThan(0);
    const [first] = (await moves(page)).filter(({ action }) => action.type === "lumberMove");
    expect(first).toEqual({
      action: { type: "lumberMove", direction: -1, axis: "horizontal", round: 1 },
      acknowledged: true,
    });

    const before = await lumberMoveCount(page);
    await page.keyboard.down("ArrowUp");
    await page.keyboard.down("ArrowUp");
    await expect.poll(() => lumberMoveCount(page)).toBeGreaterThan(before);
    await page.keyboard.up("ArrowUp");

    // A move the server refuses drops the key, as does the tab being hidden
    await page.evaluate(() => {
      window.cov!.ackResult = false;
    });
    await page.keyboard.down("ArrowRight");
    const refused = await lumberMoveCount(page);
    await page.keyboard.up("ArrowRight");
    await page.evaluate(() => {
      Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
      document.dispatchEvent(new Event("visibilitychange"));
      Object.defineProperty(document, "hidden", { configurable: true, get: () => false });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(refused).toBeGreaterThan(before);
  });

  const blocked = [
    {
      name: "during the instructions",
      miniGame: { startedAt: { $rel: -1000 } },
    },
    {
      name: "after the time is up",
      miniGame: { startedAt: { $rel: -30000 } },
    },
    {
      name: "once the player is out",
      miniGame: {
        lumber: {
          positions: [20, 40, 60, 80],
          horizontalPositions: [60, 60, 60, 60],
          alive: [false, true, true, true],
          wave: 0,
          botsMoved: false,
        },
      },
    },
    {
      name: "once the player has finished",
      miniGame: { completed: [true, false, false, false] },
    },
  ];
  for (const { name, miniGame } of blocked) {
    test(`ignores arrow keys ${name}`, async ({ page }) => {
      await mountBoard(page, {
        view: boardView({ phase: "minigame", miniGame: lumberMiniGame(miniGame) }),
        players: HUMANS,
        userPlayerIndex: 0,
        miniGameOnly: true,
      });
      await expect(page.locator(".jamboreeMiniGame")).toBeVisible();
      await page.keyboard.press("ArrowLeft");
      expect(await lumberMoveCount(page)).toBe(0);

      // The same key counts once the player is allowed to move again
      await setView(page, boardView({ phase: "minigame", miniGame: lumberMiniGame() }));
      await expect(page.getByLabel("Player survival status")).toBeVisible();
      await expect
        .poll(async () => {
          await page.keyboard.press("ArrowLeft");
          return lumberMoveCount(page);
        })
        .toBeGreaterThan(0);
    });
  }

  test("swipes in the play area only while the player can play", async ({ page }) => {
    await mountBoard(page, {
      view: boardView({
        phase: "minigame",
        miniGame: lumberMiniGame({ startedAt: { $rel: -1000 } }),
      }),
      players: HUMANS,
      userPlayerIndex: 0,
      miniGameOnly: true,
    });
    const touch = (type: string, points: { x: number; y: number }[]) =>
      page.locator(".jamboreeMiniGamePlay").evaluate(
        (element, [kind, list]) => {
          const changedTouches = (list as { x: number; y: number }[]).map(
            ({ x, y }) => new Touch({ identifier: 7, target: element, clientX: x, clientY: y }),
          );
          element.dispatchEvent(new TouchEvent(kind, { bubbles: true, changedTouches }));
        },
        [type, points] as const,
      );

    // Still reading the instructions
    await touch("touchstart", [{ x: 100, y: 100 }]);
    await touch("touchend", [{ x: 100, y: 200 }]);
    expect(await lumberMoveCount(page)).toBe(0);

    await setView(page, boardView({ phase: "minigame", miniGame: lumberMiniGame() }));
    await expect(page.getByLabel("Player survival status")).toBeVisible();
    // A finger lifted without having come down here, a touch with no point and a short drag
    await touch("touchend", [{ x: 100, y: 200 }]);
    await touch("touchstart", []);
    await touch("touchend", []);
    await touch("touchstart", [{ x: 100, y: 100 }]);
    await touch("touchend", [{ x: 110, y: 100 }]);
    // A cancelled swipe is forgotten
    await touch("touchstart", [{ x: 100, y: 100 }]);
    await touch("touchcancel", []);
    await touch("touchend", [{ x: 100, y: 300 }]);
    expect(await lumberMoveCount(page)).toBe(0);

    await touch("touchstart", [{ x: 100, y: 100 }]);
    await touch("touchend", [{ x: 100, y: 195 }]);
    await touch("touchstart", [{ x: 200, y: 100 }]);
    await touch("touchend", [{ x: 139, y: 100 }]);
    const swipes = (await moves(page))
      .filter(({ action }) => action.type === "lumberMove")
      .map(({ action }) => action);
    expect(swipes).toEqual([
      { type: "lumberMove", direction: 1, axis: "vertical", round: 1 },
      { type: "lumberMove", direction: 1, axis: "vertical", round: 1 },
      { type: "lumberMove", direction: 1, axis: "vertical", round: 1 },
      { type: "lumberMove", direction: -1, axis: "horizontal", round: 1 },
      { type: "lumberMove", direction: -1, axis: "horizontal", round: 1 },
    ]);
  });

  test("does not treat swipes as moves in other minigames", async ({ page }) => {
    await mountBoard(page, {
      view: boardView({ phase: "minigame", miniGame: miniGameState("digging") }),
      players: HUMANS,
      userPlayerIndex: 0,
      miniGameOnly: true,
    });
    await expect(page.locator(".jamboreeDigTunnel")).toHaveCount(4);
    await page.locator(".jamboreeMiniGamePlay").evaluate((element) => {
      const touch = (y: number) =>
        new Touch({ identifier: 3, target: element, clientX: 100, clientY: y });
      element.dispatchEvent(
        new TouchEvent("touchstart", { bubbles: true, changedTouches: [touch(100)] }),
      );
      element.dispatchEvent(
        new TouchEvent("touchend", { bubbles: true, changedTouches: [touch(300)] }),
      );
    });
    expect((await moves(page)).filter(({ action }) => action.type === "lumberMove")).toHaveLength(
      0,
    );
  });
});

test.describe("The Jamboree finale", () => {
  const base = [
    { stars: 1, coins: 10 },
    { stars: 1, coins: 30 },
    { stars: 0, coins: 40 },
    { stars: 0, coins: 5 },
  ];
  const stats = [0, 1, 2, 3].map((index) => ({
    minigamesWon: index,
    spacesTraveled: 10 * index,
    blueLandings: index,
    redLandings: 3 - index,
    peakCoins: 40,
  }));
  const bonuses = [
    { category: "rich", winners: [2] },
    { category: "sightseer", winners: [1, 3] },
  ];

  function finaleView(stage: string, stars: number[]) {
    const view = boardView({
      phase: "finished",
      finale: { stage, basePlayers: base, stats, bonuses },
    });
    view.players.forEach((player, index) => {
      player.stars = stars[index];
      player.coins = base[index].coins;
    });
    return view;
  }

  test("walks the host through every stage and reveals the stats", async ({ page }) => {
    await mountBoard(page, {
      view: finaleView("pre-bonus", [1, 1, 0, 0]),
      players: HUMANS,
      userPlayerIndex: 0,
      isHost: true,
    });
    await dismissDirections(page);
    await expect(page.getByText("Final ceremony")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Pre-Bonus Standings" })).toBeVisible();
    await page.getByRole("button", { name: "Reveal first bonus star" }).click();
    expect((await moves(page)).map(({ action }) => action)).toEqual([
      { type: "finaleAdvance", stage: "pre-bonus" },
    ]);

    await setView(page, finaleView("bonus-1", [1, 1, 1, 0]));
    await expect(page.getByRole("heading", { name: "Bonus Star Roulette" })).toBeVisible();
    await expect(page.getByText("Rich Star", { exact: true })).toBeVisible();
    await expect(page.getByText("★ +1 star: Cov Third")).toBeVisible();

    await setView(page, finaleView("bonus-2", [1, 2, 1, 1]));
    await expect(page.getByText("Sightseer Star", { exact: true })).toBeVisible();
    await expect(page.getByText("★ +1 star: Cov Other, Cov Fourth")).toBeVisible();
    await expect(page.getByRole("button", { name: "Show final standings" })).toBeVisible();

    await setView(page, finaleView("standings", [1, 2, 1, 1]));
    await expect(page.getByRole("heading", { name: "Final Standings" })).toBeVisible();
    await expect(page.getByText(/^Stars rank first/)).toBeVisible();
    await expect(page.locator(".jamboreePodium")).toHaveCount(0);

    await setView(page, finaleView("podium", [1, 2, 1, 1]));
    await expect(page.getByText("Game complete")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Superstar Podium" })).toBeVisible();
    await expect(page.locator(".jamboreePodium strong")).toHaveText("Superstar");
    await expect(page.locator(".jamboreePodium")).toContainText("Cov Other");
    await expect(page.locator(".jamboreeFinaleStandings .is-champion")).toHaveCount(1);

    const toggle = page.getByRole("button", { name: "Show match stats" });
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await toggle.click();
    await expect(page.getByLabel("Match stats").getByRole("listitem")).toHaveCount(4);
    await expect(page.getByLabel("Match stats")).toContainText(
      "Cov Third: 2 minigame wins, 20 spaces traveled, 2 blue, 1 red",
    );
    await page.getByRole("button", { name: "Hide match stats" }).click();
    await expect(page.getByLabel("Match stats")).toHaveCount(0);
  });

  test("shares the podium between players tied on stars and coins", async ({ page }) => {
    const view = finaleView("podium", [2, 2, 1, 0]);
    view.players[1].coins = 10;
    await mountBoard(page, { view, players: HUMANS, userPlayerIndex: 2, isHost: false });
    await dismissDirections(page);
    await expect(page.locator(".jamboreePodium strong")).toHaveText("Shared Superstars");
    await expect(page.locator(".jamboreePodium")).toContainText("Cov Me & Cov Other");
    await expect(page.locator(".jamboreeFinaleStandings .is-champion")).toHaveCount(2);
    await expect(page.getByText("Waiting for the host to continue.")).toHaveCount(0);
  });
});

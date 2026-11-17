import { afterEach, describe, expect, it, vi } from "vitest";
import {
  BOARD_GAME_MINIGAME_TUTORIAL_SECONDS,
  BOARD_GAME_MINIGAME_DURATION_SECONDS,
  BOARD_GAME_MINIGAME_REWARD,
} from "@gamenite/shared";
import { jamboreeGameService, jamboreeLogic } from "../../src/games/jamboree.ts";

const PLAYER_IDS = ["player-0", "player-1", "player-2", "player-3"];
const lobby = {
  rounds: 5 as const,
  boardLayoutId: "classic",
  characterIds: [null, null, null, null],
};

function startGame() {
  return jamboreeLogic.start(4, lobby, PLAYER_IDS);
}

function startMiniGame() {
  let state = startGame();
  for (let playerIndex = 0; playerIndex < 4; playerIndex += 1) {
    const updated = jamboreeLogic.update(state, { type: "roll" }, playerIndex);
    if (!updated) throw new Error("Expected each player to finish their turn");
    state = updated;
  }
  return state;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Jamboree roll turns", () => {
  it("rejects rolls from players who do not own the active turn", () => {
    const state = startGame();

    expect(jamboreeLogic.update(state, { type: "roll" }, 1)).toBeNull();
    expect(jamboreeLogic.update(state, 1, 0)).toBeNull();
  });

  it("moves the active player and awards blue-space coins exactly once", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const state = startGame();
    const updated = jamboreeLogic.update(state, { type: "roll" }, 0);

    expect(updated).not.toBeNull();
    expect(updated?.players[0]).toMatchObject({ position: 1, coins: 13 });
    expect(updated?.lastRoll).toBe(1);
    expect(updated?.currentPlayerIndex).toBe(1);
    expect(updated?.activityLog.slice(-3)).toEqual([
      { round: 1, playerIndex: 0, type: "roll", value: 1 },
      { round: 1, playerIndex: 0, type: "move", from: 0, to: 1 },
      { round: 1, playerIndex: 0, type: "coins", change: 3, reason: "blue-space" },
    ]);
    expect(jamboreeLogic.update(updated!, { type: "roll" }, 0)).toBeNull();
  });

  it("applies red-space penalties without allowing coins below zero", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.1);
    const state = startGame();
    const updated = jamboreeLogic.update(state, { type: "roll" }, 0);

    expect(updated?.players[0]).toMatchObject({ position: 2, coins: 7 });
    expect(updated?.activityLog.at(-1)).toEqual({
      round: 1,
      playerIndex: 0,
      type: "coins",
      change: -3,
      reason: "red-space",
    });

    const brokePlayerState = {
      ...state,
      players: state.players.map((player, index) =>
        index === 0 ? { ...player, coins: 0 } : player,
      ),
    };
    const brokePlayerUpdate = jamboreeLogic.update(brokePlayerState, { type: "roll" }, 0);
    expect(brokePlayerUpdate?.players[0]?.coins).toBe(0);
  });

  it("enters the minigame phase after all four players have taken one turn", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const state = startMiniGame();

    expect(state.phase).toBe("minigame");
    expect(state.miniGame).toMatchObject({
      kind: "digging",
      round: 1,
      scores: [0, 0, 0, 0],
      completed: [false, false, false, false],
    });
    expect(jamboreeLogic.update(state, { type: "roll" }, 0)).toBeNull();
  });

  it("counts digging clicks only during the timed play window", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const now = vi.spyOn(Date, "now").mockReturnValue(100_000);
    const state = startMiniGame();

    expect(BOARD_GAME_MINIGAME_TUTORIAL_SECONDS).toBe(5);
    now.mockReturnValue(104_999);
    expect(jamboreeLogic.update(state, { type: "digClick" }, 1)).toBeNull();
    expect(jamboreeLogic.update(state, { type: "minigameFinish" }, 1)).toBeNull();

    now.mockReturnValue(105_000);
    let scored = state;
    for (let click = 0; click < 60; click += 1) {
      now.mockReturnValue(105_000 + click * 250);
      const updated = jamboreeLogic.update(scored, { type: "digClick" }, 1);
      expect(updated).not.toBeNull();
      scored = updated!;
    }
    expect(scored.miniGame?.scores[1]).toBe(60);

    now.mockReturnValue(
      100_000 +
        (BOARD_GAME_MINIGAME_TUTORIAL_SECONDS + BOARD_GAME_MINIGAME_DURATION_SECONDS) * 1000,
    );
    expect(jamboreeLogic.update(scored, { type: "digClick" }, 1)).toBeNull();
  });

  it("awards fishing points for a successful cast", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const now = vi.spyOn(Date, "now").mockReturnValue(100_000);
    const started = startMiniGame();
    const state = {
      ...started,
      miniGame: { ...started.miniGame!, kind: "fishing" as const },
    };
    now.mockReturnValue(100_000 + BOARD_GAME_MINIGAME_TUTORIAL_SECONDS * 1000);

    const scored = jamboreeLogic.update(state, { type: "fishingCast", cast: 3 }, 0);

    expect(scored?.miniGame?.scores[0]).toBe(3);
  });

  it("rewards lumber dodges and leaves the score unchanged after a collision", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const now = vi.spyOn(Date, "now").mockReturnValue(100_000);
    const started = startMiniGame();
    const state = {
      ...started,
      miniGame: {
        ...started.miniGame!,
        kind: "lumber-tumble" as const,
        hazardLane: 1,
      },
    };
    now.mockReturnValue(100_000 + BOARD_GAME_MINIGAME_TUTORIAL_SECONDS * 1000);

    const dodged = jamboreeLogic.update(state, { type: "lumberDodge", lane: 0 }, 0);
    expect(dodged?.miniGame).toMatchObject({ scores: [1, 0, 0, 0], hazardLane: 0 });

    const collided = jamboreeLogic.update(dodged!, { type: "lumberDodge", lane: 0 }, 0);
    expect(collided?.miniGame?.scores[0]).toBe(1);
  });

  it("awards tied minigame winners 10 coins and advances after everyone continues", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const now = vi.spyOn(Date, "now").mockReturnValue(100_000);
    const started = startMiniGame();
    const state = {
      ...started,
      miniGame: {
        ...started.miniGame!,
        scores: [8, 8, 5, 2],
      },
    };

    now.mockReturnValue(
      100_000 +
        (BOARD_GAME_MINIGAME_TUTORIAL_SECONDS + BOARD_GAME_MINIGAME_DURATION_SECONDS) * 1000,
    );
    const results = jamboreeLogic.update(state, { type: "minigameFinish" }, 2);

    expect(results?.phase).toBe("minigame-results");
    expect(results?.players.map(({ coins }) => coins)).toEqual([
      started.players[0].coins + BOARD_GAME_MINIGAME_REWARD,
      started.players[1].coins + BOARD_GAME_MINIGAME_REWARD,
      started.players[2].coins,
      started.players[3].coins,
    ]);
    expect(results?.activityLog.slice(-6)).toEqual([
      { round: 1, playerIndex: 0, type: "minigame", kind: "digging", result: "tie" },
      { round: 1, playerIndex: 0, type: "coins", change: 10, reason: "minigame" },
      { round: 1, playerIndex: 1, type: "minigame", kind: "digging", result: "tie" },
      { round: 1, playerIndex: 1, type: "coins", change: 10, reason: "minigame" },
      { round: 1, playerIndex: 2, type: "minigame", kind: "digging", result: "loss" },
      { round: 1, playerIndex: 3, type: "minigame", kind: "digging", result: "loss" },
    ]);

    let nextState = results!;
    for (const playerIndex of [0, 1, 2, 3]) {
      const updated = jamboreeLogic.update(nextState, { type: "minigameContinue" }, playerIndex);
      expect(updated).not.toBeNull();
      nextState = updated!;
    }
    expect(nextState).toMatchObject({ phase: "turn", round: 2, currentPlayerIndex: 0 });
    expect(nextState.miniGame).toBeNull();
  });

  it.each([
    [0, 50],
    [0.5, 60],
    [0.999, 70],
  ])("sets digging bot scores between 50 and 70 (random %s)", (random, score) => {
    const randomSpy = vi.spyOn(Math, "random").mockReturnValue(0);
    const started = jamboreeLogic.start(1, { ...lobby, botCount: 3 }, [PLAYER_IDS[0]]);
    let state = started;
    for (let playerIndex = 0; playerIndex < 3; playerIndex += 1) {
      state = jamboreeLogic.update(state, { type: "roll" }, playerIndex)!;
    }
    randomSpy.mockReturnValueOnce(0).mockReturnValueOnce(0).mockReturnValue(random);
    const result = jamboreeLogic.update(state, { type: "roll" }, 3);
    expect(result?.miniGame?.kind).toBe("digging");
    expect(result?.miniGame?.scores).toEqual([0, score, score, score]);
  });

  it("provides the same updated public roll state to each player and watchers", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const { state } = jamboreeGameService.create(PLAYER_IDS, lobby);
    const result = jamboreeGameService.update(state, { type: "roll" }, 0, PLAYER_IDS);

    expect(result).not.toBeNull();
    expect(result?.views.watchers).toMatchObject({
      type: "jamboree",
      view: {
        lastRoll: 1,
        currentPlayerIndex: 1,
        players: expect.arrayContaining([expect.objectContaining({ position: 1, coins: 13 })]),
      },
    });
    expect(result?.views.players).toHaveLength(4);
    for (const playerView of result?.views.players ?? []) {
      expect(playerView.view).toMatchObject({
        type: "jamboree",
        view: {
          lastRoll: 1,
          currentPlayerIndex: 1,
          players: expect.arrayContaining([expect.objectContaining({ position: 1, coins: 13 })]),
        },
      });
    }
  });
});

describe("Jamboree star purchases", () => {
  it("randomly places the star on any board space", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.75);

    const state = startGame();

    expect(state.starSpaceIndex).toBe(18);
    expect(state.spaces).toHaveLength(24);
    expect(state.spaces.every(({ kind }) => kind === "blue" || kind === "red")).toBe(true);
    expect(state.spaces[state.starSpaceIndex]?.kind).toBe("blue");
  });

  it("charges 20 coins, awards a star, relocates it, and advances the turn", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    const state = startGame();
    const starPosition = state.starSpaceIndex;
    const landedState = {
      ...state,
      phase: "star-choice" as const,
      players: state.players.map((player, index) =>
        index === 0 ? { ...player, position: starPosition, coins: 25 } : player,
      ),
    };

    const updated = jamboreeLogic.update(landedState, { type: "buyStar", purchase: true }, 0);

    expect(updated).not.toBeNull();
    if (!updated) throw new Error("Expected star purchase to succeed");
    expect(updated.players[0]).toMatchObject({ coins: 5, stars: 1, position: starPosition });
    expect(updated.starSpaceIndex).not.toBe(starPosition);
    expect(["blue", "red"]).toContain(updated.spaces[updated.starSpaceIndex]?.kind);
    expect(updated.phase).toBe("turn");
    expect(updated.currentPlayerIndex).toBe(1);
    expect(updated.activityLog.slice(-2)).toEqual([
      { round: 1, playerIndex: 0, type: "coins", change: -20, reason: "star-purchase" },
      { round: 1, playerIndex: 0, type: "star", change: 1, reason: "purchase" },
    ]);
  });

  it("rejects a star purchase when the player has fewer than 20 coins", () => {
    const state = startGame();
    const starPosition = state.starSpaceIndex;
    const poorPlayerState = {
      ...state,
      phase: "star-choice" as const,
      players: state.players.map((player, index) =>
        index === 0 ? { ...player, position: starPosition, coins: 19 } : player,
      ),
    };

    expect(
      jamboreeLogic.update(poorPlayerState, { type: "buyStar", purchase: true }, 0),
    ).toBeNull();
    expect(poorPlayerState.players[0]).toMatchObject({ coins: 19, stars: 0 });
  });
});

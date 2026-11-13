import { afterEach, describe, expect, it, vi } from "vitest";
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
    let state = startGame();

    for (let playerIndex = 0; playerIndex < 4; playerIndex += 1) {
      const updated = jamboreeLogic.update(state, { type: "roll" }, playerIndex);
      expect(updated).not.toBeNull();
      state = updated!;
    }

    expect(state.phase).toBe("minigame");
    expect(jamboreeLogic.update(state, { type: "roll" }, 0)).toBeNull();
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

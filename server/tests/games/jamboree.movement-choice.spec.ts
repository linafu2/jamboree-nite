import { describe, expect, it, vi } from "vitest";
import { boardGameShortestDistance } from "@gamenite/shared";
import { chooseBotDirection, jamboreeLogic } from "../../src/games/jamboree.ts";

const PLAYER_IDS = ["player-0", "player-1", "player-2", "player-3"];
const lobby = {
  rounds: 5 as const,
  boardLayoutId: "classic",
  characterIds: [null, null, null, null],
  botCount: 0 as const,
};

describe("Jamboree movement choice", () => {
  it.each([
    [0, 23, 1],
    [23, 0, 1],
    [3, 3, 0],
    [0, 12, 12],
    [4, 9, 5],
  ])("measures shortest board distance from %i to %i as %i", (from, to, expected) => {
    expect(boardGameShortestDistance(from, to, 24)).toBe(expected);
  });

  it("reveals the roll before changing position or coins", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const state = jamboreeLogic.start(4, lobby, PLAYER_IDS);
    const rolled = jamboreeLogic.update(state, { type: "roll" }, 0);

    expect(rolled).toMatchObject({
      phase: "movement-choice",
      currentPlayerIndex: 0,
      lastRoll: 1,
    });
    expect(rolled?.players[0]).toMatchObject({ position: 0, coins: 10 });
    expect(rolled?.activityLog).toEqual([{ round: 1, playerIndex: 0, type: "roll", value: 1 }]);
  });

  describe("Jamboree bot direction strategy", () => {
    const cases = [
      {
        name: "buys a backward red-space star after the penalty",
        coins: 23,
        star: 23,
        forward: "blue",
        backward: "red",
        expected: -1,
      },
      {
        name: "buys a forward blue-space star using its landing coins",
        coins: 17,
        star: 1,
        forward: "blue",
        backward: "red",
        expected: 1,
      },
      {
        name: "avoids a star it cannot afford after a red-space penalty",
        coins: 22,
        star: 23,
        forward: "blue",
        backward: "red",
        expected: 1,
      },
      {
        name: "prefers backward coins over a forward penalty",
        coins: 10,
        star: 2,
        forward: "red",
        backward: "blue",
        expected: -1,
      },
      {
        name: "prefers forward coins over a backward penalty",
        coins: 10,
        star: 22,
        forward: "blue",
        backward: "red",
        expected: 1,
      },
      {
        name: "chooses forward when the shortest distances tie",
        coins: 10,
        star: 0,
        forward: "blue",
        backward: "blue",
        expected: 1,
      },
      {
        name: "chooses the nearer forward route on equal spaces",
        coins: 10,
        star: 2,
        forward: "red",
        backward: "red",
        expected: 1,
      },
      {
        name: "chooses the nearer backward route when wrapping around",
        coins: 10,
        star: 22,
        forward: "blue",
        backward: "blue",
        expected: -1,
      },
    ] as const;

    it.each(cases)("$name", ({ coins, star, forward, backward, expected }) => {
      const state = jamboreeLogic.start(4, lobby, PLAYER_IDS);
      const view = {
        ...jamboreeLogic.viewAs(state, -1),
        phase: "movement-choice" as const,
        lastRoll: 1,
        starSpaceIndex: star,
        players: state.players.map((player, index) =>
          index === 0 ? { ...player, coins } : player,
        ),
        spaces: state.spaces.map((space) =>
          space.index === 1
            ? { ...space, kind: forward }
            : space.index === 23
              ? { ...space, kind: backward }
              : space,
        ),
      };
      expect(chooseBotDirection(view)).toBe(expected);
    });
  });
  it("commits the selected direction and applies the landing effect once", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const state = jamboreeLogic.start(4, lobby, PLAYER_IDS);
    const rolled = jamboreeLogic.update(state, { type: "roll" }, 0)!;
    expect(
      jamboreeLogic.update(rolled, { type: "botSelectDirection", direction: 1 }, 0),
    ).toBeNull();
    const selected = jamboreeLogic.update(rolled, { type: "chooseDirection", direction: -1 }, 0)!;
    expect(selected).toMatchObject({
      phase: "movement-choice",
      selectedDirection: -1,
      directionSelectedAt: expect.any(Number),
      players: expect.arrayContaining([expect.objectContaining({ position: 0, coins: 10 })]),
    });
    expect(jamboreeLogic.update(selected, { type: "chooseDirection", direction: 1 }, 0)).toBeNull();
    const moved = jamboreeLogic.update(selected, { type: "finishDirection" }, 0);

    expect(moved?.phase).toBe("landing");
    expect(moved?.currentPlayerIndex).toBe(0);
    expect(moved?.players[0]).toMatchObject({ position: 23, coins: 13 });
    expect(moved?.activityLog.slice(-2)).toEqual([
      { round: 1, playerIndex: 0, type: "move", from: 0, to: 23 },
      { round: 1, playerIndex: 0, type: "coins", change: 3, reason: "blue-space" },
    ]);
    expect(jamboreeLogic.update(rolled, { type: "chooseDirection", direction: 1 }, 1)).toBeNull();
    const next = jamboreeLogic.update(moved!, { type: "finishLanding" }, 0);
    expect(next).toMatchObject({ phase: "turn", currentPlayerIndex: 1 });
  });

  it("holds the last player's landing before starting the minigame", () => {
    const state = jamboreeLogic.start(4, lobby, PLAYER_IDS);
    const rolled = {
      ...state,
      phase: "movement-choice" as const,
      currentPlayerIndex: 3,
      lastRoll: 1,
      starSpaceIndex: 12,
    };
    const selected = jamboreeLogic.update(rolled, { type: "chooseDirection", direction: 1 }, 3)!;
    const moved = jamboreeLogic.update(selected, { type: "finishDirection" }, 3)!;
    expect(moved).toMatchObject({ phase: "landing", miniGame: null });
    const next = jamboreeLogic.update(moved, { type: "finishLanding" }, 3);
    expect(next).toMatchObject({ phase: "minigame", miniGame: { round: 1 } });
  });

  it("holds a star landing before offering the purchase", () => {
    const state = jamboreeLogic.start(4, lobby, PLAYER_IDS);
    const rolled = {
      ...state,
      phase: "movement-choice" as const,
      lastRoll: 1,
      starSpaceIndex: 1,
    };
    const selected = jamboreeLogic.update(rolled, { type: "chooseDirection", direction: 1 }, 0)!;
    const moved = jamboreeLogic.update(selected, { type: "finishDirection" }, 0)!;
    expect(moved.phase).toBe("landing");
    expect(jamboreeLogic.update(moved, { type: "buyStar", purchase: false }, 0)).toBeNull();
    expect(jamboreeLogic.update(moved, { type: "finishLanding" }, 0)).toMatchObject({
      phase: "star-choice",
      currentPlayerIndex: 0,
    });
  });
});

import { afterEach, describe, expect, it, vi } from "vitest";
import {
  BOARD_GAME_MINIGAME_TUTORIAL_SECONDS,
  BOARD_GAME_MINIGAME_DURATION_SECONDS,
  BOARD_GAME_MINIGAME_REWARD,
  BOARD_GAME_FISH_BITE_WINDOWS_MS,
  BOARD_GAME_FISH_REEL_GRACE_MS,
  type BoardGameState,
  type MiniGameTournamentRound,
  tournamentMiniGame,
  tournamentMiniGames,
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

function finishTurn(state: BoardGameState, playerIndex: number): BoardGameState {
  const rolled = jamboreeLogic.update(state, { type: "roll" }, playerIndex);
  const selected =
    rolled && jamboreeLogic.update(rolled, { type: "chooseDirection", direction: 1 }, playerIndex);
  const moved =
    selected && jamboreeLogic.update(selected, { type: "finishDirection" }, playerIndex);
  const landed = moved && jamboreeLogic.update(moved, { type: "finishLanding" }, playerIndex);
  const finished =
    landed?.phase === "star-choice"
      ? jamboreeLogic.update(landed, { type: "buyStar", purchase: false }, playerIndex)
      : landed;
  if (!finished) throw new Error("Expected each player to finish their turn");
  return finished;
}

function startMiniGame() {
  let state = startGame();
  for (let playerIndex = 0; playerIndex < 4; playerIndex += 1) {
    state = finishTurn(state, playerIndex);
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
    const updated = finishTurn(state, 0);

    expect(updated).not.toBeNull();
    expect(updated?.players[0]).toMatchObject({ position: 1, coins: 13 });
    expect(updated?.lastRoll).toBe(1);
    expect(updated?.currentPlayerIndex).toBe(1);
    expect(updated?.activityLog.slice(-3)).toEqual([
      { round: 1, playerIndex: 0, type: "roll", value: 1 },
      { round: 1, playerIndex: 0, type: "move", from: 0, to: 1 },
      { round: 1, playerIndex: 0, type: "coins", change: 3, reason: "blue-space" },
    ]);
    expect(jamboreeLogic.update(updated, { type: "roll" }, 0)).toBeNull();
  });

  it("applies red-space penalties without allowing coins below zero", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.1);
    const state = startGame();
    const updated = finishTurn(state, 0);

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
    const brokePlayerUpdate = finishTurn(brokePlayerState, 0);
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

  it.each([
    [0, 1],
    [1, 2],
    [2, 4],
  ])("awards %s fish its %s points during the bite or network grace", (fish, points) => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const now = vi.spyOn(Date, "now").mockReturnValue(100_000);
    const started = startMiniGame();
    const state = {
      ...started,
      miniGame: { ...started.miniGame!, kind: "fishing" as const },
    };
    now.mockReturnValue(100_000 + BOARD_GAME_MINIGAME_TUTORIAL_SECONDS * 1000);

    expect(jamboreeLogic.update(state, { type: "fishingReel", round: 1 }, 0)).toBeNull();
    const cast = jamboreeLogic.update(state, { type: "fishingCast", fish, round: 1 }, 0)!;
    expect(cast.miniGame?.scores[0]).toBe(0);
    expect(cast.miniGame?.fishing?.casts[0]).toEqual({
      fish,
      biteAt: 105_800,
      expiresAt: 105_800 + BOARD_GAME_FISH_BITE_WINDOWS_MS[fish],
    });
    expect(jamboreeLogic.update(cast, { type: "fishingCast", fish: 0, round: 1 }, 0)).toBeNull();
    now.mockReturnValue(105_799);
    const early = jamboreeLogic.update(cast, { type: "fishingReel", round: 1 }, 0)!;
    expect(early.miniGame?.scores[0]).toBe(0);
    expect(early.miniGame?.fishing?.feedback[0]?.caught).toBe(false);
    now.mockReturnValue(105_800);
    const caught = jamboreeLogic.update(cast, { type: "fishingReel", round: 1 }, 0)!;
    expect(caught.miniGame?.scores[0]).toBe(points);
    expect(caught.miniGame?.fishing?.feedback[0]?.caught).toBe(true);
    expect(jamboreeLogic.update(caught, { type: "fishingReel", round: 1 }, 0)).toBeNull();
    now.mockReturnValue(105_800 + BOARD_GAME_FISH_BITE_WINDOWS_MS[fish]);
    const delayed = jamboreeLogic.update(cast, { type: "fishingReel", round: 1 }, 0)!;
    expect(delayed.miniGame?.scores[0]).toBe(points);
    now.mockReturnValue(
      105_800 + BOARD_GAME_FISH_BITE_WINDOWS_MS[fish] + BOARD_GAME_FISH_REEL_GRACE_MS,
    );
    const late = jamboreeLogic.update(cast, { type: "fishingReel", round: 1 }, 0)!;
    expect(late.miniGame?.scores[0]).toBe(0);
    expect(
      jamboreeLogic.update(cast, { type: "fishingCast", fish: 0, round: 1 }, 0)?.miniGame?.fishing
        ?.casts[0]?.fish,
    ).toBe(0);
  });

  it("isolates casts between players and rejects fishing outside its round and play window", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const now = vi.spyOn(Date, "now").mockReturnValue(100_000);
    const started = startMiniGame();
    const state = { ...started, miniGame: { ...started.miniGame!, kind: "fishing" as const } };
    expect(jamboreeLogic.update(state, { type: "fishingCast", fish: 0, round: 1 }, 0)).toBeNull();
    now.mockReturnValue(105_000);
    expect(jamboreeLogic.update(state, { type: "fishingCast", fish: 6, round: 1 }, 0)).toBeNull();
    expect(jamboreeLogic.update(state, { type: "fishingCast", fish: 0, round: 2 }, 0)).toBeNull();
    const first = jamboreeLogic.update(state, { type: "fishingCast", fish: 0, round: 1 }, 0)!;
    const second = jamboreeLogic.update(first, { type: "fishingCast", fish: 2, round: 1 }, 1)!;
    now.mockReturnValue(105_800);
    const caught = jamboreeLogic.update(second, { type: "fishingReel", round: 1 }, 1)!;
    expect(caught.miniGame?.scores).toEqual([0, 4, 0, 0]);
    expect(caught.miniGame?.fishing?.casts[0]).not.toBeNull();
    expect(jamboreeLogic.viewAs(caught, -1)).toEqual(jamboreeLogic.viewAs(caught, 0));
    now.mockReturnValue(120_000);
    expect(jamboreeLogic.update(caught, { type: "fishingReel", round: 1 }, 0)).toBeNull();
    expect(jamboreeLogic.update(caught, { type: "fishingCast", fish: 0, round: 1 }, 0)).toBeNull();
    expect(jamboreeLogic.update(caught, { type: "minigameFinish" }, 0)?.players[1].coins).toBe(
      state.players[1].coins + 10,
    );
  });

  it("reserves each individual fish until it is reeled or expires", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const now = vi.spyOn(Date, "now").mockReturnValue(100_000);
    const started = startMiniGame();
    const state = { ...started, miniGame: { ...started.miniGame!, kind: "fishing" as const } };
    now.mockReturnValue(105_000);
    const first = jamboreeLogic.update(state, { type: "fishingCast", fish: 3, round: 1 }, 0)!;
    const contested = jamboreeLogic.update(first, { type: "fishingCast", fish: 3, round: 1 }, 1)!;
    expect(contested.miniGame?.fishing?.casts[1]).toBeNull();
    expect(contested.miniGame?.fishing?.feedback[1]?.reason).toBe("occupied");
    const otherFish = jamboreeLogic.update(first, { type: "fishingCast", fish: 0, round: 1 }, 1)!;
    expect(otherFish.miniGame?.fishing?.casts.map((cast) => cast?.fish ?? null)).toEqual([
      3,
      0,
      null,
      null,
    ]);
    now.mockReturnValue(105_800);
    const caught = jamboreeLogic.update(otherFish, { type: "fishingReel", round: 1 }, 0)!;
    expect(caught.miniGame?.scores[0]).toBe(1);
    expect(
      jamboreeLogic.update(caught, { type: "fishingCast", fish: 3, round: 1 }, 2)?.miniGame?.fishing
        ?.casts[2]?.fish,
    ).toBe(3);
    now.mockReturnValue(107_300);
    expect(
      jamboreeLogic.update(first, { type: "fishingCast", fish: 3, round: 1 }, 1)?.miniGame?.fishing
        ?.feedback[1]?.reason,
    ).toBe("occupied");
    now.mockReturnValue(107_300 + BOARD_GAME_FISH_REEL_GRACE_MS);
    expect(
      jamboreeLogic.update(first, { type: "fishingCast", fish: 3, round: 1 }, 1)?.miniGame?.fishing
        ?.casts[1]?.fish,
    ).toBe(3);
  });

  it("prevents bots and humans from claiming the same active fish", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    vi.spyOn(Date, "now").mockReturnValue(100_000);
    const started = jamboreeLogic.start(1, { ...lobby, botCount: 3 }, [PLAYER_IDS[0]]);
    const state = {
      ...started,
      phase: "minigame" as const,
      miniGame: {
        kind: "fishing" as const,
        round: 1,
        startedAt: 100_000,
        scores: [0, 0, 0, 0],
        completed: [false, true, true, true],
        ready: [false, true, true, true],
        hazardLane: null,
        fishing: { casts: [null, null, null, null], feedback: [null, null, null, null] },
        fishingBots: [
          null,
          { nextActionAt: 105_000 },
          { nextActionAt: 105_000 },
          { nextActionAt: 105_000 },
        ],
      },
    };
    vi.mocked(Date.now).mockReturnValue(105_000);
    const bots = jamboreeLogic.update(state, { type: "minigameTick", round: 1 }, 0)!;
    expect(bots.miniGame?.fishing?.casts.map((cast) => cast?.fish ?? null)).toEqual([
      null,
      2,
      5,
      1,
    ]);
    const contested = jamboreeLogic.update(bots, { type: "fishingCast", fish: 2, round: 1 }, 0)!;
    expect(contested.miniGame?.fishing?.casts[0]).toBeNull();
    expect(contested.miniGame?.fishing?.feedback[0]?.reason).toBe("occupied");
    const human = jamboreeLogic.update(bots, { type: "fishingCast", fish: 3, round: 1 }, 0)!;
    expect(human.miniGame?.fishing?.casts[0]?.fish).toBe(3);
  });

  it.each([
    { reserved: [], randomValue: 0, expectedFish: 2 },
    { reserved: [], randomValue: 0.8, expectedFish: 1 },
    { reserved: [], randomValue: 0.999, expectedFish: 3 },
    { reserved: [2], randomValue: 0, expectedFish: 5 },
    { reserved: [2], randomValue: 0.999, expectedFish: 3 },
    { reserved: [2, 5], randomValue: 0, expectedFish: 1 },
    { reserved: [2, 5], randomValue: 0.999, expectedFish: 3 },
  ])(
    "selects an available fish with $reserved reserved and random value $randomValue",
    ({ reserved, randomValue, expectedFish }) => {
      const random = vi.spyOn(Math, "random").mockReturnValue(0);
      vi.spyOn(Date, "now").mockReturnValue(105_000);
      const state = jamboreeLogic.start(1, { ...lobby, botCount: 3 }, [PLAYER_IDS[0]]);
      const casts = [
        reserved[0] === undefined
          ? null
          : { fish: reserved[0], biteAt: 104_000, expiresAt: 104_800 },
        null,
        reserved[1] === undefined
          ? null
          : { fish: reserved[1], biteAt: 104_900, expiresAt: 106_000 },
        null,
      ];
      const active = {
        ...state,
        phase: "minigame" as const,
        miniGame: {
          kind: "fishing" as const,
          round: 1,
          startedAt: 100_000,
          scores: [0, 0, 0, 0],
          completed: [false, true, true, true],
          ready: [false, true, true, true],
          hazardLane: null,
          fishing: { casts, feedback: [null, null, null, null] },
          fishingBots: [null, { nextActionAt: 105_000 }, null, null],
        },
      };
      random.mockReturnValueOnce(randomValue);
      const updated = jamboreeLogic.update(active, { type: "minigameTick", round: 1 }, 0)!;
      expect(updated.miniGame?.fishing?.casts[1]?.fish).toBe(expectedFish);
      expect(updated.miniGame?.scores[1]).toBe(0);
    },
  );

  it("makes bots cast, react to bites, and earn points only through actual catches", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const now = vi.spyOn(Date, "now").mockReturnValue(100_000);
    let state = jamboreeLogic.start(1, { ...lobby, botCount: 3 }, [PLAYER_IDS[0]]);
    for (let index = 0; index < 4; index += 1) state = finishTurn(state, index);
    state = {
      ...state,
      miniGame: {
        ...state.miniGame!,
        kind: "fishing",
        scores: [0, 0, 0, 0],
        fishing: { casts: [null, null, null, null], feedback: [null, null, null, null] },
        fishingBots: [
          null,
          { nextActionAt: 105_250 },
          { nextActionAt: 105_500 },
          { nextActionAt: 105_750 },
        ],
      },
    };
    now.mockReturnValue(104_999);
    expect(
      jamboreeLogic.update(state, { type: "minigameTick", round: 1 }, 0)?.miniGame?.scores,
    ).toEqual([0, 0, 0, 0]);
    now.mockReturnValue(105_250);
    const cast = jamboreeLogic.update(state, { type: "minigameTick", round: 1 }, 0)!;
    expect(cast.miniGame?.fishing?.casts[1]).toEqual({
      fish: 2,
      biteAt: 106_050,
      expiresAt: 106_650,
    });
    expect(cast.miniGame?.scores[1]).toBe(0);
    expect(jamboreeLogic.viewAs(cast, -1)).toEqual(jamboreeLogic.viewAs(cast, 0));
    expect(jamboreeLogic.viewAs(cast, 0).miniGame).not.toHaveProperty("fishingBots");
    now.mockReturnValue(106_199);
    const waiting = jamboreeLogic.update(cast, { type: "minigameTick", round: 1 }, 0)!;
    expect(waiting.miniGame?.scores[1]).toBe(0);
    now.mockReturnValue(106_200);
    const caught = jamboreeLogic.update(waiting, { type: "minigameTick", round: 1 }, 0)!;
    expect(caught.miniGame?.scores[1]).toBe(4);
    expect(caught.miniGame?.fishing?.feedback[1]).toEqual({ fish: 2, caught: true, at: 106_200 });
    expect(caught.miniGame?.fishing?.casts[1]).toBeNull();
    const repeat = jamboreeLogic.update(caught, { type: "minigameTick", round: 1 }, 0)!;
    expect(repeat.miniGame?.scores).toEqual(caught.miniGame?.scores);
    now.mockReturnValue(120_000);
    const result = jamboreeLogic.update(caught, { type: "minigameFinish" }, 0)!;
    expect(result.phase).toBe("minigame-results");
    expect(result.miniGame!.scores[1]).toBeGreaterThan(1);
    const highest = Math.max(...result.miniGame!.scores);
    expect(
      result.players.map((player, index) => player.coins - state.players[index].coins),
    ).toEqual(result.miniGame!.scores.map((score) => (score === highest ? 10 : 0)));
  });

  it("allows bots to miss large fish and preserves legacy scores without a target jump", () => {
    const random = vi.spyOn(Math, "random").mockReturnValue(0);
    const now = vi.spyOn(Date, "now").mockReturnValue(100_000);
    let state = jamboreeLogic.start(1, { ...lobby, botCount: 3 }, [PLAYER_IDS[0]]);
    for (let index = 0; index < 4; index += 1) state = finishTurn(state, index);
    state = { ...state, miniGame: { ...state.miniGame!, kind: "fishing", scores: [0, 7, 0, 0] } };
    now.mockReturnValue(105_000);
    random.mockReturnValue(0.999).mockReturnValueOnce(0.5);
    const cast = jamboreeLogic.update(state, { type: "minigameTick", round: 1 }, 0)!;
    expect(cast.miniGame?.scores[1]).toBe(7);
    expect(cast.miniGame?.fishing?.casts[1]?.fish).toBe(5);
    now.mockReturnValue(108_050);
    const missed = jamboreeLogic.update(cast, { type: "minigameTick", round: 1 }, 0)!;
    expect(missed.miniGame?.scores[1]).toBe(7);
    expect(missed.miniGame?.fishing?.feedback[1]?.caught).toBe(false);
  });

  it("starts fishing bots at zero and advances them on human actions and late finishes", () => {
    const random = vi.spyOn(Math, "random").mockReturnValue(0);
    const now = vi.spyOn(Date, "now").mockReturnValue(100_000);
    let state = jamboreeLogic.start(1, { ...lobby, botCount: 3 }, [PLAYER_IDS[0]]);
    for (let index = 0; index < 3; index += 1) {
      state = finishTurn(state, index);
    }
    random.mockReturnValueOnce(0).mockReturnValueOnce(0.4).mockReturnValue(0);
    state = finishTurn(state, 3);
    expect(state.miniGame?.kind).toBe("fishing");
    expect(state.miniGame?.scores).toEqual([0, 0, 0, 0]);
    now.mockReturnValue(106_500);
    const human = jamboreeLogic.update(state, { type: "fishingCast", fish: 0, round: 1 }, 0)!;
    expect(human.miniGame?.scores[1]).toBe(4);
    expect(human.miniGame?.fishing?.feedback[1]?.caught).toBe(true);
    expect(human.miniGame?.fishing?.casts[0]?.fish).toBe(0);
    now.mockReturnValue(120_000);
    const result = jamboreeLogic.update(human, { type: "minigameFinish" }, 0)!;
    expect(result.miniGame!.scores[1]).toBeGreaterThan(1);
    expect(result.phase).toBe("minigame-results");
  });

  it("eliminates everyone hit simultaneously and rewards the last survivor", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const now = vi.spyOn(Date, "now").mockReturnValue(100_000);
    const started = startMiniGame();
    const state = {
      ...started,
      miniGame: {
        ...started.miniGame!,
        kind: "lumber-tumble" as const,
        hazardLane: 50,
        lumber: {
          positions: [15, 45, 55, 85],
          alive: [true, true, true, true],
          wave: 0,
          botsMoved: false,
        },
      },
    };
    now.mockReturnValue(100_000 + BOARD_GAME_MINIGAME_TUTORIAL_SECONDS * 1000);

    expect(
      jamboreeLogic.update(state, { type: "lumberMove", direction: 1, round: 2 }, 0),
    ).toBeNull();
    const first = jamboreeLogic.update(state, { type: "lumberMove", direction: 1, round: 1 }, 0)!;
    expect(first.miniGame?.lumber?.positions).toEqual([20, 45, 55, 85]);
    expect(jamboreeLogic.viewAs(first, 0).miniGame?.lumber?.positions).toEqual(
      jamboreeLogic.viewAs(first, 3).miniGame?.lumber?.positions,
    );
    now.mockReturnValue(108_000);
    const hit = jamboreeLogic.update(first, { type: "minigameTick", round: 1 }, 0)!;
    expect(hit.miniGame?.lumber?.alive).toEqual([true, false, false, true]);
    expect(hit.miniGame?.scores).toEqual([0, 0, 0, 0]);
    const deadMove = jamboreeLogic.update(hit, { type: "lumberMove", direction: -1, round: 1 }, 1)!;
    expect(deadMove.miniGame?.lumber?.positions[1]).toBe(45);
    expect(jamboreeLogic.viewAs(hit, 0)).toEqual(jamboreeLogic.viewAs(hit, -1));
    now.mockReturnValue(111_000);
    const result = jamboreeLogic.update(deadMove, { type: "minigameTick", round: 1 }, 0)!;
    expect(result.phase).toBe("minigame-results");
    expect(result.miniGame?.lumber?.alive).toEqual([false, false, false, true]);
    expect(result.miniGame?.scores).toEqual([0, 0, 0, 0]);
    expect(result.players[3].coins).toBe(state.players[3].coins + 10);
    expect(result.players[0].coins).toBe(state.players[0].coins);
    expect(jamboreeLogic.update(result, { type: "minigameTick", round: 1 }, 0)).toEqual(result);
  });

  it("awards no winners for simultaneous elimination and rewards survivors at the deadline", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const now = vi.spyOn(Date, "now").mockReturnValue(100_000);
    const started = startMiniGame();
    const state = {
      ...started,
      miniGame: {
        ...started.miniGame!,
        kind: "lumber-tumble" as const,
        hazardLane: 50,
        lumber: {
          positions: [45, 48, 52, 55],
          alive: [true, true, true, true],
          wave: 0,
          botsMoved: false,
        },
      },
    };
    now.mockReturnValue(108_000);
    const tie = jamboreeLogic.update(state, { type: "lumberMove", direction: -1, round: 1 }, 0)!;
    expect(tie.phase).toBe("minigame-results");
    expect(tie.miniGame?.lumber?.alive).toEqual([false, false, false, false]);
    expect(tie.players.map((player, index) => player.coins - state.players[index].coins)).toEqual([
      0, 0, 0, 0,
    ]);
    expect(tie.activityLog.slice(-4)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: "minigame", result: "loss", playerIndex: 0 }),
        expect.objectContaining({ type: "minigame", result: "loss", playerIndex: 1 }),
        expect.objectContaining({ type: "minigame", result: "loss", playerIndex: 2 }),
        expect.objectContaining({ type: "minigame", result: "loss", playerIndex: 3 }),
      ]),
    );

    const safe = {
      ...state,
      miniGame: {
        ...state.miniGame,
        hazardLane: 10,
        lumber: { ...state.miniGame.lumber, positions: [70, 80, 90, 100] },
      },
    };
    now.mockReturnValue(120_000);
    const survivors = jamboreeLogic.update(safe, { type: "minigameFinish" }, 0)!;
    expect(survivors.phase).toBe("minigame-results");
    expect(survivors.miniGame?.scores).toEqual([0, 0, 0, 0]);
    expect(
      survivors.players.map((player, index) => player.coins - safe.players[index].coins),
    ).toEqual([10, 10, 10, 10]);

    const partial = {
      ...safe,
      miniGame: {
        ...safe.miniGame,
        scores: [0, 50, 0, 40],
        lumber: { ...safe.miniGame.lumber, alive: [true, false, true, false] },
      },
    };
    const partialResult = jamboreeLogic.update(partial, { type: "minigameFinish" }, 0)!;
    expect(
      partialResult.players.map((player, index) => player.coins - partial.players[index].coins),
    ).toEqual([10, 0, 10, 0]);
  });

  it("pushes a chain on contact, eliminates at the edges, and rewards the last survivor", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    vi.spyOn(Date, "now").mockReturnValue(100_000);
    const started = startMiniGame();
    const state = {
      ...started,
      miniGame: {
        ...started.miniGame!,
        kind: "lumber-tumble" as const,
        hazardLane: 30,
        lumber: {
          positions: [60, 75, 90, 100],
          alive: [true, true, true, true],
          wave: 0,
          botsMoved: false,
        },
      },
    };
    vi.mocked(Date.now).mockReturnValue(105_000);
    const pushed = jamboreeLogic.update(state, { type: "lumberMove", direction: 1, round: 1 }, 0)!;
    expect(pushed.miniGame?.lumber?.positions).toEqual([65, 80, 95, 110]);
    expect(pushed.miniGame?.lumber?.alive).toEqual([true, true, true, false]);
    expect(pushed.phase).toBe("minigame");
    const lastTwo = {
      ...pushed,
      miniGame: {
        ...pushed.miniGame!,
        lumber: {
          ...pushed.miniGame!.lumber!,
          positions: [80, 0, 0, 95],
          alive: [true, false, false, true],
        },
      },
    };
    const contact = jamboreeLogic.update(
      lastTwo,
      { type: "lumberMove", direction: 1, round: 1 },
      0,
    )!;
    const win = jamboreeLogic.update(contact, { type: "lumberMove", direction: 1, round: 1 }, 0)!;
    expect(win.phase).toBe("minigame-results");
    expect(win.miniGame?.lumber?.alive).toEqual([true, false, false, false]);
    expect(win.players.map((player, index) => player.coins - state.players[index].coins)).toEqual([
      10, 0, 0, 0,
    ]);

    const edge = {
      ...lastTwo,
      miniGame: {
        ...lastTwo.miniGame,
        lumber: { ...lastTwo.miniGame.lumber, positions: [0, 0, 0, 95] },
      },
    };
    const fell = jamboreeLogic.update(edge, { type: "lumberMove", direction: -1, round: 1 }, 0)!;
    expect(fell.miniGame?.lumber?.alive).toEqual([false, false, false, true]);
    expect(fell.players[3].coins).toBe(state.players[3].coins + 10);
  });

  it("allows horizontal detours and pushing while blocking the horizontal edges", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    vi.spyOn(Date, "now").mockReturnValue(100_000);
    const started = startMiniGame();
    const state = {
      ...started,
      miniGame: {
        ...started.miniGame!,
        kind: "lumber-tumble" as const,
        hazardLane: 50,
        lumber: {
          positions: [20, 35, 60, 80],
          horizontalPositions: [60, 60, 60, 60],
          alive: [true, true, true, true],
          wave: 0,
          botsMoved: false,
        },
      },
    };
    vi.mocked(Date.now).mockReturnValue(105_000);
    const sideways = jamboreeLogic.update(
      state,
      { type: "lumberMove", axis: "horizontal", direction: 1, round: 1 },
      0,
    )!;
    expect(sideways.miniGame?.lumber?.horizontalPositions).toEqual([65, 60, 60, 60]);
    const sameColumn = jamboreeLogic.update(
      state,
      { type: "lumberMove", direction: 1, round: 1 },
      0,
    )!;
    expect(sameColumn.miniGame?.lumber?.positions).toEqual([25, 40, 60, 80]);
    const detour = {
      ...sideways,
      miniGame: {
        ...sideways.miniGame!,
        lumber: { ...sideways.miniGame!.lumber!, horizontalPositions: [75, 60, 60, 60] },
      },
    };
    const around = jamboreeLogic.update(detour, { type: "lumberMove", direction: 1, round: 1 }, 0)!;
    expect(around.miniGame?.lumber?.positions).toEqual([25, 35, 60, 80]);
    const aligned = {
      ...state,
      miniGame: {
        ...state.miniGame,
        lumber: {
          ...state.miniGame.lumber,
          positions: [20, 20, 60, 80],
          horizontalPositions: [60, 75, 60, 60],
        },
      },
    };
    const pushed = jamboreeLogic.update(
      aligned,
      { type: "lumberMove", axis: "horizontal", direction: 1, round: 1 },
      0,
    )!;
    expect(pushed.miniGame?.lumber?.horizontalPositions).toEqual([65, 80, 60, 60]);
    const edge = {
      ...aligned,
      miniGame: {
        ...aligned.miniGame,
        lumber: { ...aligned.miniGame.lumber, horizontalPositions: [70, 85, 60, 60] },
      },
    };
    const blocked = jamboreeLogic.update(
      edge,
      { type: "lumberMove", axis: "horizontal", direction: 1, round: 1 },
      0,
    )!;
    expect(blocked.miniGame?.lumber?.horizontalPositions).toEqual([70, 85, 60, 60]);
    expect(blocked.miniGame?.lumber?.alive).toEqual([true, true, true, true]);
    const otherEdge = jamboreeLogic.update(
      {
        ...edge,
        miniGame: {
          ...edge.miniGame,
          lumber: { ...edge.miniGame.lumber, horizontalPositions: [35, 85, 60, 60] },
        },
      },
      { type: "lumberMove", axis: "horizontal", direction: -1, round: 1 },
      0,
    )!;
    expect(otherEdge.miniGame?.lumber?.horizontalPositions?.[0]).toBe(35);
  });

  it("sweeps logs through every horizontal position and catches players moving into them", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    vi.spyOn(Date, "now").mockReturnValue(100_000);
    const started = startMiniGame();
    const state = {
      ...started,
      miniGame: {
        ...started.miniGame!,
        kind: "lumber-tumble" as const,
        hazardLane: 50,
        lumber: {
          positions: [50, 50, 5, 95],
          horizontalPositions: [35, 85, 60, 60],
          alive: [true, true, true, true],
          wave: 0,
          botsMoved: false,
        },
      },
    };
    vi.mocked(Date.now).mockReturnValue(107_600);
    const frontHit = jamboreeLogic.update(state, { type: "minigameTick", round: 1 }, 0)!;
    expect(frontHit.miniGame?.lumber?.alive).toEqual([true, false, true, true]);
    vi.mocked(Date.now).mockReturnValue(107_800);
    const backHit = jamboreeLogic.update(frontHit, { type: "minigameTick", round: 1 }, 0)!;
    expect(backHit.miniGame?.lumber?.alive).toEqual([false, false, true, true]);
    const entering = {
      ...state,
      miniGame: {
        ...state.miniGame,
        lumber: {
          ...state.miniGame.lumber,
          positions: [35, 80, 5, 95],
          horizontalPositions: [85, 60, 60, 60],
        },
      },
    };
    vi.mocked(Date.now).mockReturnValue(107_600);
    const before = jamboreeLogic.update(entering, { type: "minigameTick", round: 1 }, 0)!;
    const intoLog = jamboreeLogic.update(
      before,
      { type: "lumberMove", direction: 1, round: 1 },
      0,
    )!;
    expect(intoLog.miniGame?.lumber?.alive[0]).toBe(false);
  });

  it("eliminates players at the visible log edges and rewards both remaining survivors", () => {
    const random = vi.spyOn(Math, "random").mockReturnValue(0);
    const now = vi.spyOn(Date, "now").mockReturnValue(100_000);
    const started = startMiniGame();
    random.mockReturnValue(0.5);
    const state = {
      ...started,
      miniGame: {
        ...started.miniGame!,
        kind: "lumber-tumble" as const,
        hazardLane: 50,
        lumber: {
          positions: [27, 73, 26, 74],
          horizontalPositions: [60, 60, 60, 60],
          alive: [true, true, true, true],
          wave: 0,
          botsMoved: false,
        },
      },
    };
    now.mockReturnValue(107_800);
    const hit = jamboreeLogic.update(state, { type: "minigameTick", round: 1 }, 0)!;
    expect(hit.phase).toBe("minigame");
    expect(hit.miniGame?.lumber?.alive).toEqual([false, false, true, true]);
    now.mockReturnValue(120_000);
    const results = jamboreeLogic.update(hit, { type: "minigameFinish" }, 0)!;
    expect(results.miniGame?.lumber?.alive).toEqual([false, false, true, true]);
    expect(
      results.players.map((player, index) => player.coins - state.players[index].coins),
    ).toEqual([0, 0, 10, 10]);
  });

  it("converts an in-progress legacy lumber game to continuous positions", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    vi.spyOn(Date, "now").mockReturnValue(100_000);
    const started = startMiniGame();
    const lumber = {
      positions: [20, 40, 60, 80],
      lanes: [0, 1, 1, 2],
      alive: [true, true, true, true],
      wave: 0,
      botsMoved: false,
    };
    Reflect.deleteProperty(lumber, "positions");
    const state = {
      ...started,
      miniGame: { ...started.miniGame!, kind: "lumber-tumble" as const, hazardLane: 1, lumber },
    };
    vi.mocked(Date.now).mockReturnValue(105_000);
    const converted = jamboreeLogic.update(state, { type: "minigameTick", round: 1 }, 0)!;
    expect(converted.miniGame?.lumber?.positions).toEqual([20, 40, 60, 80]);
    expect(converted.miniGame?.hazardLane).toBe(50);
    const next = jamboreeLogic.update(converted, { type: "minigameTick", round: 1 }, 0)!;
    expect(next.miniGame?.hazardLane).toBe(50);
  });

  it("moves bots independently before impact without exposing private targets", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const now = vi.spyOn(Date, "now").mockReturnValue(100_000);
    let state = jamboreeLogic.start(1, { ...lobby, botCount: 3 }, [PLAYER_IDS[0]]);
    for (let index = 0; index < 4; index += 1) state = finishTurn(state, index);
    state = {
      ...state,
      miniGame: {
        ...state.miniGame!,
        kind: "lumber-tumble",
        hazardLane: 50,
        lumber: {
          positions: [10, 35, 65, 90],
          alive: [true, true, true, true],
          wave: 0,
          botsMoved: false,
        },
      },
    };
    now.mockReturnValue(106_500);
    const moved = jamboreeLogic.update(state, { type: "minigameTick", round: 1 }, 0)!;
    expect(moved.miniGame?.lumber?.positions.slice(1, 3)).not.toEqual([35, 65]);
    expect(jamboreeLogic.viewAs(moved, -1).miniGame).not.toHaveProperty("botTargetScores");
    now.mockReturnValue(108_000);
    const hit = jamboreeLogic.update(moved, { type: "minigameTick", round: 1 }, 0)!;
    expect(hit.miniGame?.lumber?.alive.slice(1, 3)).toEqual([true, false]);
  });

  it("plans a push to eliminate a player at the edge", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const now = vi.spyOn(Date, "now").mockReturnValue(100_000);
    const started = jamboreeLogic.start(3, { ...lobby, botCount: 1 }, PLAYER_IDS.slice(0, 3));
    const state = {
      ...started,
      phase: "minigame" as const,
      miniGame: {
        kind: "lumber-tumble" as const,
        round: 1,
        startedAt: 100_000,
        scores: [0, 0, 0, 0],
        completed: [false, false, false, true],
        ready: [false, false, false, true],
        hazardLane: 50,
        lumber: {
          positions: [95, 10, 30, 80],
          horizontalPositions: [60, 60, 60, 60],
          alive: [true, true, true, true],
          wave: 0,
          botsMoved: false,
        },
      },
    };
    now.mockReturnValue(105_250);
    const first = jamboreeLogic.update(state, { type: "minigameTick", round: 1 }, 0)!;
    expect(first.miniGame?.lumber?.positions).toEqual([100, 10, 30, 85]);
    now.mockReturnValue(105_500);
    const second = jamboreeLogic.update(first, { type: "minigameTick", round: 1 }, 0)!;
    expect(second.miniGame?.lumber?.alive).toEqual([false, true, true, true]);
    expect(second.miniGame?.lumber?.positions[0]).toBeGreaterThan(100);
  });

  it("uses horizontal movement to approach and push an opponent", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const now = vi.spyOn(Date, "now").mockReturnValue(100_000);
    const started = jamboreeLogic.start(3, { ...lobby, botCount: 1 }, PLAYER_IDS.slice(0, 3));
    let state: BoardGameState = {
      ...started,
      phase: "minigame" as const,
      miniGame: {
        kind: "lumber-tumble" as const,
        round: 1,
        startedAt: 100_000,
        scores: [0, 0, 0, 0],
        completed: [false, false, false, true],
        ready: [false, false, false, true],
        hazardLane: 50,
        lumber: {
          positions: [95, 10, 30, 80],
          horizontalPositions: [75, 35, 35, 45],
          alive: [true, true, true, true],
          wave: 0,
          botsMoved: false,
        },
      },
    };
    for (let step = 1; step <= 8; step += 1) {
      now.mockReturnValue(105_000 + step * 250);
      state = jamboreeLogic.update(state, { type: "minigameTick", round: 1 }, 0)!;
      if (!state.miniGame?.lumber?.alive[0]) break;
    }
    expect(state.miniGame?.lumber?.horizontalPositions?.[3]).toBeGreaterThan(45);
    expect(state.miniGame?.lumber, JSON.stringify(state.miniGame?.lumber)).toMatchObject({
      alive: [false, true, true, true],
    });
  });

  it("plans a push into an approaching log rather than entering its path", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const now = vi.spyOn(Date, "now").mockReturnValue(100_000);
    const started = jamboreeLogic.start(3, { ...lobby, botCount: 1 }, PLAYER_IDS.slice(0, 3));
    const state = {
      ...started,
      phase: "minigame" as const,
      miniGame: {
        kind: "lumber-tumble" as const,
        round: 1,
        startedAt: 100_000,
        scores: [0, 0, 0, 0],
        completed: [false, false, false, true],
        ready: [false, false, false, true],
        hazardLane: 60,
        lumber: {
          positions: [35, 5, 95, 20],
          horizontalPositions: [60, 35, 85, 60],
          alive: [true, true, true, true],
          wave: 0,
          botsMoved: false,
        },
      },
    };
    now.mockReturnValue(105_250);
    const pushed = jamboreeLogic.update(state, { type: "minigameTick", round: 1 }, 0)!;
    expect(pushed.miniGame?.lumber?.positions[0]).toBe(40);
    expect(pushed.miniGame?.lumber?.positions[3]).toBe(25);
    now.mockReturnValue(107_700);
    const hit = jamboreeLogic.update(pushed, { type: "minigameTick", round: 1 }, 0)!;
    expect(hit.miniGame?.lumber?.alive[0]).toBe(false);
    expect(hit.miniGame?.lumber?.alive[3]).toBe(true);
  });

  it("replays bot decisions chronologically after a delayed tick without duplicating them", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const now = vi.spyOn(Date, "now").mockReturnValue(100_000);
    const started = jamboreeLogic.start(3, { ...lobby, botCount: 1 }, PLAYER_IDS.slice(0, 3));
    const state: BoardGameState = {
      ...started,
      phase: "minigame",
      miniGame: {
        kind: "lumber-tumble",
        round: 1,
        startedAt: 100_000,
        scores: [0, 0, 0, 0],
        completed: [false, false, false, true],
        ready: [false, false, false, true],
        hazardLane: 50,
        lumber: {
          positions: [95, 10, 30, 80],
          horizontalPositions: [75, 35, 35, 45],
          alive: [true, true, true, true],
          wave: 0,
          botsMoved: false,
        },
      },
    };
    let frequent = state;
    for (let step = 1; step <= 7; step += 1) {
      now.mockReturnValue(105_000 + step * 250);
      frequent = jamboreeLogic.update(frequent, { type: "minigameTick", round: 1 }, 0)!;
    }
    const delayed = jamboreeLogic.update(state, { type: "minigameTick", round: 1 }, 0)!;
    expect(delayed).toEqual(frequent);
    const repeated = jamboreeLogic.update(delayed, { type: "minigameTick", round: 1 }, 0)!;
    expect(repeated).toEqual(delayed);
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

  it("runs two distinct bonus awards and completes only after the podium", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const started = startMiniGame();
    const state: BoardGameState = {
      ...started,
      phase: "minigame-results",
      round: 5,
      totalRounds: 5,
      players: started.players.map((player, index) => ({
        ...player,
        stars: index === 0 ? 2 : 1,
        coins: [30, 20, 5, 10][index],
      })),
      activityLog: [
        { type: "roll", round: 1, playerIndex: 0, value: 10 },
        { type: "move", round: 1, playerIndex: 0, from: 20, to: 6 },
        { type: "coins", round: 1, playerIndex: 0, change: 20, reason: "minigame" },
        { type: "coins", round: 1, playerIndex: 0, change: -20, reason: "star-purchase" },
        { type: "minigame", round: 5, playerIndex: 0, kind: "digging", result: "win" },
        { type: "minigame", round: 5, playerIndex: 1, kind: "digging", result: "tie" },
        { type: "minigame", round: 5, playerIndex: 2, kind: "digging", result: "loss" },
      ],
      miniGame: { ...started.miniGame!, ready: [false, true, true, true] },
    };
    const pre = jamboreeLogic.update(state, { type: "minigameContinue" }, 0)!;
    expect(pre.phase).toBe("finished");
    expect(pre.finale?.stage).toBe("pre-bonus");
    expect(pre.finale?.basePlayers[0]).toEqual({ stars: 2, coins: 30 });
    expect(pre.finale?.stats[0]).toEqual({
      minigamesWon: 1,
      spacesTraveled: 10,
      blueLandings: 1,
      redLandings: 0,
      peakCoins: 30,
    });
    expect(pre.finale?.bonuses).toEqual([
      { category: "minigame", winners: [0, 1] },
      { category: "rich", winners: [0] },
    ]);
    expect(jamboreeLogic.isDone(pre)).toBe(false);
    expect(jamboreeLogic.update(pre, { type: "finaleAdvance", stage: "bonus-1" }, 0)).toBeNull();
    const first = jamboreeLogic.update(pre, { type: "finaleAdvance", stage: "pre-bonus" }, 0)!;
    expect(first.players.map((player) => player.stars)).toEqual([3, 2, 1, 1]);
    expect(
      jamboreeLogic.update(first, { type: "finaleAdvance", stage: "pre-bonus" }, 0),
    ).toBeNull();
    const second = jamboreeLogic.update(first, { type: "finaleAdvance", stage: "bonus-1" }, 0)!;
    expect(second.players.map((player) => player.stars)).toEqual([4, 2, 1, 1]);
    const standings = jamboreeLogic.update(second, { type: "finaleAdvance", stage: "bonus-2" }, 0)!;
    expect(standings.finale?.stage).toBe("standings");
    expect(jamboreeLogic.isDone(standings)).toBe(false);
    const podium = jamboreeLogic.update(
      standings,
      { type: "finaleAdvance", stage: "standings" },
      0,
    )!;
    expect(podium.finale?.stage).toBe("podium");
    expect(jamboreeLogic.isDone(podium)).toBe(true);
    expect(jamboreeLogic.viewAs(podium, -1)).toEqual(jamboreeLogic.viewAs(podium, 0));
  });

  it("uses red landings for eventful and rolled distance for slowpoke", () => {
    const random = vi.spyOn(Math, "random").mockReturnValue(0);
    const started = startMiniGame();
    const state: BoardGameState = {
      ...started,
      phase: "minigame-results",
      round: 5,
      totalRounds: 5,
      miniGame: { ...started.miniGame!, ready: [false, true, true, true] },
      activityLog: [
        { type: "roll", round: 1, playerIndex: 0, value: 4 },
        { type: "move", round: 1, playerIndex: 0, from: 0, to: 2 },
        { type: "roll", round: 1, playerIndex: 1, value: 7 },
        { type: "move", round: 1, playerIndex: 1, from: 0, to: 1 },
        { type: "roll", round: 1, playerIndex: 2, value: 4 },
        { type: "roll", round: 1, playerIndex: 3, value: 9 },
      ],
    };
    random.mockReturnValueOnce(0.45).mockReturnValueOnce(0.99);
    const pre = jamboreeLogic.update(state, { type: "minigameContinue" }, 0)!;
    expect(pre.finale?.bonuses).toEqual([
      { category: "eventful", winners: [0] },
      { category: "slowpoke", winners: [0, 2] },
    ]);
    expect(pre.finale?.stats[0].redLandings).toBe(1);
    expect(pre.finale?.stats[1].blueLandings).toBe(1);
    random.mockReturnValueOnce(0.6).mockReturnValueOnce(0);
    const sightseer = jamboreeLogic.update(state, { type: "minigameContinue" }, 0)!;
    expect(sightseer.finale?.bonuses[0]).toEqual({ category: "sightseer", winners: [3] });
  });

  it.each([
    [0, 60],
    [0.5, 75],
    [0.999, 90],
  ])("sets digging bot scores between 60 and 90 (random %s)", (random, score) => {
    const randomSpy = vi.spyOn(Math, "random").mockReturnValue(0);
    const started = jamboreeLogic.start(1, { ...lobby, botCount: 3 }, [PLAYER_IDS[0]]);
    let state = started;
    for (let playerIndex = 0; playerIndex < 3; playerIndex += 1) {
      state = finishTurn(state, playerIndex);
    }
    randomSpy.mockReturnValueOnce(0).mockReturnValueOnce(0).mockReturnValue(random);
    const result = finishTurn(state, 3);
    expect(result?.miniGame?.kind).toBe("digging");
    expect(result?.miniGame?.scores).toEqual([0, 0, 0, 0]);
    expect(result?.miniGame?.botTargetScores).toEqual([0, score, score, score]);
  });

  it("progresses bot scores over time, hides targets, and finalizes before awarding coins", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const now = vi.spyOn(Date, "now").mockReturnValue(100_000);
    let state = jamboreeLogic.start(1, { ...lobby, botCount: 3 }, [PLAYER_IDS[0]]);
    for (let index = 0; index < 4; index += 1) {
      state = finishTurn(state, index);
    }
    expect(state.miniGame?.scores).toEqual([0, 0, 0, 0]);
    expect(jamboreeLogic.viewAs(state, 0).miniGame).not.toHaveProperty("botTargetScores");
    expect(jamboreeLogic.viewAs(state, -1)).toEqual(jamboreeLogic.viewAs(state, 0));
    const tutorial = jamboreeLogic.update(state, { type: "minigameTick", round: 1 }, 0)!;
    expect(tutorial.miniGame?.scores).toEqual([0, 0, 0, 0]);

    now.mockReturnValue(112_500);
    const halfway = jamboreeLogic.update(tutorial, { type: "minigameTick", round: 1 }, 0)!;
    expect(halfway.miniGame?.scores).toEqual([0, 30, 30, 30]);
    now.mockReturnValue(110_000);
    const earlier = jamboreeLogic.update(halfway, { type: "minigameTick", round: 1 }, 0)!;
    expect(earlier.miniGame?.scores).toEqual([0, 30, 30, 30]);
    now.mockReturnValue(115_000);
    const clicked = jamboreeLogic.update(earlier, { type: "digClick" }, 0)!;
    expect(clicked.miniGame?.scores).toEqual([1, 30, 30, 30]);
    const updatedBots = jamboreeLogic.update(clicked, { type: "minigameTick", round: 1 }, 0)!;
    expect(updatedBots.miniGame?.scores).toEqual([1, 40, 40, 40]);
    expect(jamboreeLogic.update(earlier, { type: "fishingCast", fish: 1, round: 1 }, 0)).toBeNull();
    expect(
      jamboreeLogic.update(earlier, { type: "lumberMove", direction: 1, round: 1 }, 0),
    ).toBeNull();
    expect(jamboreeLogic.update(earlier, { type: "minigameTick", round: 2 }, 0)).toBeNull();

    now.mockReturnValue(120_000);
    const result = jamboreeLogic.update(earlier, { type: "minigameFinish" }, 0)!;
    expect(result.miniGame?.scores).toEqual([0, 60, 60, 60]);
    expect(
      result.players.map((player, index) => player.coins - state.players[index].coins),
    ).toEqual([0, 10, 10, 10]);
    expect(jamboreeLogic.update(result, { type: "minigameTick", round: 1 }, 0)).toEqual(result);
    const nextRound = { ...result, phase: "turn" as const, round: 2, miniGame: null };
    expect(jamboreeLogic.update(nextRound, { type: "minigameTick", round: 1 }, 0)).toEqual(
      nextRound,
    );
  });

  it("preserves already-scored bots in persisted minigames without targets", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const now = vi.spyOn(Date, "now").mockReturnValue(100_000);
    const started = startMiniGame();
    const { botTargetScores: _botTargetScores, ...legacyGame } = started.miniGame!;
    const state = { ...started, miniGame: { ...legacyGame, scores: [1, 2, 3, 4] } };
    now.mockReturnValue(120_000);
    const result = jamboreeLogic.update(state, { type: "minigameFinish" }, 0);
    expect(result?.miniGame?.scores).toEqual([1, 2, 3, 4]);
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
        phase: "movement-choice",
        currentPlayerIndex: 0,
        players: expect.arrayContaining([expect.objectContaining({ position: 0, coins: 10 })]),
      },
    });
    expect(result?.views.players).toHaveLength(4);
    for (const playerView of result?.views.players ?? []) {
      expect(playerView.view).toMatchObject({
        type: "jamboree",
        view: {
          lastRoll: 1,
          phase: "movement-choice",
          currentPlayerIndex: 0,
          players: expect.arrayContaining([expect.objectContaining({ position: 0, coins: 10 })]),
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
    expect(updated.phase).toBe("star-purchase");
    expect(updated.currentPlayerIndex).toBe(0);
    expect(updated.activityLog.slice(-2)).toEqual([
      { round: 1, playerIndex: 0, type: "coins", change: -20, reason: "star-purchase" },
      { round: 1, playerIndex: 0, type: "star", change: 1, reason: "purchase" },
    ]);
    expect(jamboreeLogic.update(updated, { type: "roll" }, 0)).toBeNull();
    expect(jamboreeLogic.update(updated, { type: "finishStarPurchase" }, 0)).toMatchObject({
      phase: "turn",
      currentPlayerIndex: 1,
    });
  });

  it("waits for the purchase animation before starting the final player's minigame", () => {
    const state = startGame();
    const landed = {
      ...state,
      phase: "star-choice" as const,
      currentPlayerIndex: 3,
      players: state.players.map((player, index) =>
        index === 3 ? { ...player, position: state.starSpaceIndex, coins: 20 } : player,
      ),
    };
    const bought = jamboreeLogic.update(landed, { type: "buyStar", purchase: true }, 3)!;
    expect(bought).toMatchObject({ phase: "star-purchase", currentPlayerIndex: 3, miniGame: null });
    expect(jamboreeLogic.update(bought, { type: "finishStarPurchase" }, 3)).toMatchObject({
      phase: "minigame",
      miniGame: { round: 1 },
    });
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

describe("Jamboree mini-game levels", () => {
  const tournament: MiniGameTournamentRound = { round: 1, totalRounds: 4, seed: 42 };

  /** The mini-game played after a game round, by a game started with this lobby */
  function miniGameAfterRound(round: number, gameLobby: object = lobby) {
    let state: BoardGameState = { ...jamboreeLogic.start(4, gameLobby, PLAYER_IDS), round };
    for (let playerIndex = 0; playerIndex < 4; playerIndex += 1) {
      state = finishTurn(state, playerIndex);
    }
    return state.miniGame!.kind;
  }

  it("picks at random, as before, outside tournaments", () => {
    const random = vi.spyOn(Math, "random");
    for (const [value, kind] of [
      [0, "digging"],
      [0.5, "fishing"],
      [0.99, "lumber-tumble"],
    ] as const) {
      random.mockReturnValue(value);
      expect(miniGameAfterRound(1)).toBe(kind);
    }
    expect(startGame().tournament).toBeUndefined();
  });

  it("plays a tournament round's planned mini-games, whatever Math.random gives", () => {
    const gameLobby = { ...lobby, tournament };
    const planned = tournamentMiniGames(tournament, 5);
    for (const value of [0, 0.99]) {
      vi.spyOn(Math, "random").mockReturnValue(value);
      expect([1, 2, 3, 4, 5].map((round) => miniGameAfterRound(round, gameLobby))).toEqual(planned);
    }
  });

  it("plays the same mini-games for the same seed, and the round's mix", () => {
    const final = { ...lobby, rounds: 15 as const, tournament: { ...tournament, round: 4 } };
    const rounds = Array.from({ length: 15 }, (_, index) => index + 1);
    const first = rounds.map((round) => miniGameAfterRound(round, final));
    expect(rounds.map((round) => miniGameAfterRound(round, final))).toEqual(first);
    // The final round of four plays 10% / 20% / 70% of levels 1 / 2 / 3
    expect(first.filter((kind) => kind === "lumber-tumble")).toHaveLength(11);
  });

  it("still picks by the round's weights past the planned mini-games", () => {
    const gameLobby = { ...lobby, tournament };
    expect(miniGameAfterRound(6, gameLobby)).toBe(tournamentMiniGame(tournament, 5, 6));
  });

  it("keeps the tournament round in the game, but not in what players see", () => {
    const state = jamboreeLogic.start(4, { ...lobby, tournament }, PLAYER_IDS);
    expect(state.tournament).toEqual(tournament);
    expect(jamboreeLogic.viewAs(state, 0)).not.toHaveProperty("tournament");
    expect(jamboreeLogic.viewAs(state, -1)).not.toHaveProperty("tournament");
  });
});

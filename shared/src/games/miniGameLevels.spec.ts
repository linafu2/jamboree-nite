import { describe, expect, it } from "vitest";
import {
  BOARD_GAME_FISH_BITE_WINDOWS_MS,
  BOARD_GAME_LUMBER_WAVE_MS,
  zBoardGameLobbyConfig,
} from "./boardGame.types.ts";
import {
  DEFAULT_MINIGAME_LEVEL,
  miniGameLevelSettings,
  miniGameLevelForRound,
  miniGameLevelParams,
  scheduledRoundMiniGameLevel,
} from "./miniGameLevels.ts";

describe("miniGameLevelForRound", () => {
  it.each([
    [1, [1]],
    [2, [1, 2]],
    [3, [1, 2, 3]],
    [4, [1, 1, 2, 3]],
    [5, [1, 1, 2, 2, 3]],
    [6, [1, 1, 2, 2, 3, 3]],
    [10, [1, 1, 1, 1, 2, 2, 2, 3, 3, 3]],
  ])("splits %s rounds into levels %j", (totalRounds, levels) => {
    const actual = Array.from({ length: totalRounds }, (_, index) =>
      miniGameLevelForRound(index + 1, totalRounds),
    );
    expect(actual).toEqual(levels);
  });

  it("never lowers the level and ends at Level 3 with three or more rounds", () => {
    for (let totalRounds = 1; totalRounds <= 10; totalRounds += 1) {
      const levels = Array.from({ length: totalRounds }, (_, index) =>
        miniGameLevelForRound(index + 1, totalRounds),
      );
      expect(levels[0]).toBe(1);
      levels
        .slice(1)
        .forEach((level, index) => expect(level).toBeGreaterThanOrEqual(levels[index]));
      if (totalRounds >= 3) expect(levels.at(-1)).toBe(3);
    }
  });

  it.each([
    [0, 3],
    [4, 3],
    [1.5, 3],
    [1, 0],
  ])("rejects round %s of %s", (round, totalRounds) => {
    expect(() => miniGameLevelForRound(round, totalRounds)).toThrow();
  });

  it("counts both round robin and bracket rounds of a schedule", () => {
    const schedule = { roundRobinRounds: 3, bracketRounds: 3 };
    expect([1, 2, 3, 4, 5, 6].map((r) => scheduledRoundMiniGameLevel(schedule, r))).toEqual([
      1, 1, 2, 2, 3, 3,
    ]);
  });
});

describe("miniGameLevelParams", () => {
  it("plays the default level, unchanged from before levels, when none is set", () => {
    expect(DEFAULT_MINIGAME_LEVEL).toBe(2);
    expect(miniGameLevelParams(undefined)).toBe(miniGameLevelSettings[2]);
    expect(miniGameLevelSettings[2].fishBiteWindowsMs).toEqual(BOARD_GAME_FISH_BITE_WINDOWS_MS);
    expect(miniGameLevelSettings[2].lumberWaveMs).toBe(BOARD_GAME_LUMBER_WAVE_MS);
  });

  it("makes each level harder than the one before", () => {
    for (const [easier, harder] of [
      [miniGameLevelSettings[1], miniGameLevelSettings[2]],
      [miniGameLevelSettings[2], miniGameLevelSettings[3]],
    ]) {
      expect(harder.digBotTarget.min).toBeGreaterThan(easier.digBotTarget.min);
      harder.fishBiteWindowsMs.forEach((window, fish) =>
        expect(window).toBeLessThan(easier.fishBiteWindowsMs[fish]),
      );
      expect(harder.fishBotReelDelayMs.min).toBeLessThan(easier.fishBotReelDelayMs.min);
      expect(harder.lumberWaveMs).toBeLessThan(easier.lumberWaveMs);
    }
  });
});

describe("zBoardGameLobbyConfig mini-game level", () => {
  const lobby = {
    rounds: 5,
    boardLayoutId: "classic",
    characterIds: [null, null, null, null],
  };

  it("accepts Levels 1 to 3 and no level", () => {
    expect(zBoardGameLobbyConfig.parse(lobby).miniGameLevel).toBeUndefined();
    for (const miniGameLevel of [1, 2, 3]) {
      expect(zBoardGameLobbyConfig.parse({ ...lobby, miniGameLevel }).miniGameLevel).toBe(
        miniGameLevel,
      );
    }
  });

  it.each([0, 4, 1.5, "1"])("rejects level %j", (miniGameLevel) => {
    expect(zBoardGameLobbyConfig.safeParse({ ...lobby, miniGameLevel }).success).toBe(false);
  });
});

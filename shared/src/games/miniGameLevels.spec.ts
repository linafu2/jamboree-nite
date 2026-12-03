import { describe, expect, it } from "vitest";
import { zBoardGameLobbyConfig, zBoardGameMiniGameKind } from "./boardGame.types.ts";
import {
  MINIGAME_LEVELS,
  MINIGAME_LEVEL_WEIGHTS,
  type MiniGameLevel,
  type MiniGameLevelWeights,
  miniGameLevelCounts,
  miniGameLevels,
  miniGameLevelWeights,
  miniGameNames,
  miniGameOfLevel,
  mixSeed,
  pickMiniGameLevel,
  scheduledMiniGameRound,
  tournamentMiniGame,
  tournamentMiniGames,
  tournamentProgress,
} from "./miniGameLevels.ts";
import { zGameCreatePayload } from "../game.types.ts";
import { seededRandom } from "../seededRandom.ts";

/** Weights rounded to whole percentages, as [level 1, level 2, level 3] */
const rounded = (weights: MiniGameLevelWeights) =>
  MINIGAME_LEVELS.map((l) => Math.round(weights[l]));

/** Every round's weights for a tournament with this many rounds */
const allRounds = (totalRounds: number) =>
  Array.from({ length: totalRounds }, (_, index) => miniGameLevelWeights(index + 1, totalRounds));

const countLevels = (kinds: string[]) =>
  MINIGAME_LEVELS.map((level) => kinds.filter((kind) => kind === miniGameOfLevel(level)).length);

describe("miniGameLevels", () => {
  it("gives every mini-game a level and a name", () => {
    for (const kind of zBoardGameMiniGameKind.options) {
      expect(MINIGAME_LEVELS).toContain(miniGameLevels[kind]);
      expect(miniGameNames[kind]).toBeTruthy();
    }
  });

  it("makes Digging Dash level 1, Fishing Frenzy level 2, and Lumber Tumble level 3", () => {
    expect(miniGameLevels).toEqual({ digging: 1, fishing: 2, "lumber-tumble": 3 });
    expect(MINIGAME_LEVELS.map(miniGameOfLevel)).toEqual(["digging", "fishing", "lumber-tumble"]);
  });

  it("has no mini-game for a level outside 1 to 3", () => {
    expect(() => miniGameOfLevel(4 as MiniGameLevel)).toThrow("No mini-game has level 4");
  });
});

describe("tournamentProgress", () => {
  it("goes from 0 at the first round to 1 at the final round", () => {
    expect([1, 2, 3, 4, 5].map((round) => tournamentProgress(round, 5))).toEqual([
      0, 0.25, 0.5, 0.75, 1,
    ]);
  });

  it("puts a one-round tournament in the middle", () => {
    expect(tournamentProgress(1, 1)).toBe(0.5);
  });

  it.each([
    [0, 3],
    [4, 3],
    [1.5, 3],
    [1, 0],
  ])("rejects round %s of %s", (round, totalRounds) => {
    expect(() => tournamentProgress(round, totalRounds)).toThrow();
  });
});

describe("miniGameLevelWeights", () => {
  it("starts and ends at the config's first and last points", () => {
    expect(miniGameLevelWeights(1, 4)).toEqual(MINIGAME_LEVEL_WEIGHTS[0].weights);
    expect(miniGameLevelWeights(4, 4)).toEqual(MINIGAME_LEVEL_WEIGHTS.at(-1)!.weights);
  });

  it.each([
    [
      2,
      [
        [70, 20, 10],
        [10, 20, 70],
      ],
    ],
    [
      4,
      [
        [70, 20, 10],
        [43, 33, 23],
        [23, 33, 43],
        [10, 20, 70],
      ],
    ],
    [
      6,
      [
        [70, 20, 10],
        [54, 28, 18],
        [38, 36, 26],
        [26, 36, 38],
        [18, 28, 54],
        [10, 20, 70],
      ],
    ],
  ])("weights the rounds of a %s-round tournament", (totalRounds, percentages) => {
    expect(allRounds(totalRounds).map(rounded)).toEqual(percentages);
  });

  it("plays the middle of the mix in a one-round tournament", () => {
    expect(rounded(miniGameLevelWeights(1, 1))).toEqual([30, 40, 30]);
  });

  it("shifts toward harder levels every round, for any round count", () => {
    for (let totalRounds = 2; totalRounds <= 12; totalRounds += 1) {
      const rounds = allRounds(totalRounds);
      const sum = (weights: MiniGameLevelWeights) => weights[1] + weights[2] + weights[3];
      rounds.forEach((weights) => expect(sum(weights)).toBeCloseTo(100));
      rounds.slice(1).forEach((weights, index) => {
        expect(weights[1]).toBeLessThan(rounds[index][1]);
        expect(weights[3]).toBeGreaterThan(rounds[index][3]);
      });
      // Mostly level 1 at the start, mostly level 3 at the end
      expect(rounds[0][1]).toBeGreaterThan(50);
      expect(rounds.at(-1)![3]).toBeGreaterThan(50);
    }
  });
});

describe("miniGameLevelCounts", () => {
  it.each([
    [1, 10, [7, 2, 1]],
    [1, 5, [4, 1, 0]],
    [2, 10, [5, 3, 2]],
    [3, 10, [2, 3, 5]],
    [4, 10, [1, 2, 7]],
    [4, 15, [1, 3, 11]],
  ])("splits round %s of 4 into %s mini-games as %j", (round, count, levels) => {
    const counts = miniGameLevelCounts(miniGameLevelWeights(round, 4), count);
    expect(MINIGAME_LEVELS.map((level) => counts[level])).toEqual(levels);
  });

  it("plays the round's most likely level when there is only one mini-game", () => {
    expect(miniGameLevelCounts(miniGameLevelWeights(1, 4), 1)).toEqual({ 1: 1, 2: 0, 3: 0 });
    expect(miniGameLevelCounts(miniGameLevelWeights(1, 1), 1)).toEqual({ 1: 0, 2: 1, 3: 0 });
    expect(miniGameLevelCounts(miniGameLevelWeights(4, 4), 1)).toEqual({ 1: 0, 2: 0, 3: 1 });
  });

  it("always adds up to the number of mini-games", () => {
    for (let count = 0; count <= 20; count += 1) {
      for (const weights of allRounds(6)) {
        const counts = miniGameLevelCounts(weights, count);
        expect(counts[1] + counts[2] + counts[3]).toBe(count);
      }
    }
  });
});

describe("tournamentMiniGames", () => {
  const tournament = { round: 1, totalRounds: 4, seed: 42 };

  it("plays the round's mix, one mini-game per game round", () => {
    const kinds = tournamentMiniGames(tournament, 10);
    expect(kinds).toHaveLength(10);
    expect(countLevels(kinds)).toEqual([7, 2, 1]);
    expect(countLevels(tournamentMiniGames({ ...tournament, round: 4 }, 10))).toEqual([1, 2, 7]);
  });

  it("gives the same mini-games for the same seed", () => {
    expect(tournamentMiniGames(tournament, 15)).toEqual(tournamentMiniGames(tournament, 15));
  });

  it("orders the same mix differently for different seeds", () => {
    const orders = new Set(
      [1, 2, 3, 4, 5, 6].map((seed) => tournamentMiniGames({ ...tournament, seed }, 10).join()),
    );
    expect(orders.size).toBeGreaterThan(1);
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      expect(countLevels(tournamentMiniGames({ ...tournament, seed }, 10))).toEqual([7, 2, 1]);
    }
  });
});

describe("tournamentMiniGame", () => {
  const tournament = { round: 2, totalRounds: 3, seed: 7 };

  it("plays the planned mini-games in order", () => {
    const planned = tournamentMiniGames(tournament, 5);
    expect([1, 2, 3, 4, 5].map((round) => tournamentMiniGame(tournament, 5, round))).toEqual(
      planned,
    );
  });

  it("picks by weight, the same each time, past the planned mini-games", () => {
    const extra = [6, 7, 8, 9].map((round) => tournamentMiniGame(tournament, 5, round));
    extra.forEach((kind) => expect(zBoardGameMiniGameKind.options).toContain(kind));
    expect([6, 7, 8, 9].map((round) => tournamentMiniGame(tournament, 5, round))).toEqual(extra);
  });
});

describe("pickMiniGameLevel", () => {
  it("picks levels about as often as their weights", () => {
    const random = seededRandom(1);
    const weights = miniGameLevelWeights(1, 2);
    const picks = Array.from({ length: 10000 }, () => pickMiniGameLevel(weights, random));
    for (const level of MINIGAME_LEVELS) {
      expect(picks.filter((pick) => pick === level).length / 100).toBeCloseTo(weights[level], -1);
    }
  });

  it("never picks a level with no weight", () => {
    const random = seededRandom(2);
    for (let i = 0; i < 1000; i += 1) {
      expect(pickMiniGameLevel({ 1: 0, 2: 1, 3: 0 }, random)).toBe(2);
    }
  });

  it("falls back to the hardest level if no level has any weight", () => {
    expect(pickMiniGameLevel({ 1: 0, 2: 0, 3: 0 }, () => 0.5)).toBe(3);
  });
});

describe("scheduledMiniGameRound", () => {
  it("counts a combination's round robin and bracket rounds together", () => {
    const schedule = { seed: 9, roundRobinRounds: 3, bracketRounds: 2 };
    expect(scheduledMiniGameRound(schedule, 4, 0)).toMatchObject({ round: 4, totalRounds: 5 });
    expect(rounded(miniGameLevelWeights(5, 5))).toEqual([10, 20, 70]);
  });

  it("gives each game of a round its own seed, the same each time", () => {
    const schedule = { seed: 9, roundRobinRounds: 4, bracketRounds: 0 };
    const seeds = [0, 1, 2].map((game) => scheduledMiniGameRound(schedule, 2, game).seed);
    expect(new Set(seeds).size).toBe(3);
    expect(scheduledMiniGameRound(schedule, 2, 1).seed).toBe(seeds[1]);
    expect(seeds[0]).toBe(mixSeed(9, 2, 0));
  });

  it("rejects a round the schedule doesn't have", () => {
    expect(() =>
      scheduledMiniGameRound({ seed: 9, roundRobinRounds: 2, bracketRounds: 0 }, 3, 0),
    ).toThrow();
  });
});

describe("zBoardGameLobbyConfig tournament round", () => {
  const lobby = { rounds: 5, boardLayoutId: "classic", characterIds: [null, null, null, null] };

  it("has no tournament round unless one is set", () => {
    expect(zBoardGameLobbyConfig.parse(lobby).tournament).toBeUndefined();
    const tournament = { round: 2, totalRounds: 3, seed: 123 };
    expect(zBoardGameLobbyConfig.parse({ ...lobby, tournament }).tournament).toEqual(tournament);
  });

  it.each([
    { round: 0, totalRounds: 3, seed: 1 },
    { round: 4, totalRounds: 3, seed: 1 },
    { round: 1, totalRounds: 3, seed: -1 },
    { round: 1, totalRounds: 3, seed: 1.5 },
  ])("rejects tournament round %j", (tournament) => {
    expect(zBoardGameLobbyConfig.safeParse({ ...lobby, tournament }).success).toBe(false);
  });

  it("doesn't let players create a board game with a tournament round", () => {
    expect(zGameCreatePayload.safeParse({ type: "jamboree", lobby }).success).toBe(true);
    expect(
      zGameCreatePayload.safeParse({
        type: "jamboree",
        lobby: { ...lobby, tournament: { round: 1, totalRounds: 2, seed: 1 } },
      }).success,
    ).toBe(false);
  });
});

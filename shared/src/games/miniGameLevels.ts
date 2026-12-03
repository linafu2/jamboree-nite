import { z } from "zod";
import type { BoardGameMiniGameKind } from "./boardGame.types.ts";
import { type Random, seededRandom, shuffled } from "../seededRandom.ts";

/*
 * Mini-game levels. Each mini-game has one fixed level that says how hard it
 * is, from 1 (easiest) to 3 (hardest). Board games outside tournaments pick
 * their mini-games at random, as they always have. Board games played in a
 * tournament pick them by level, with more of the harder ones as the
 * tournament goes on.
 *
 * Everything here is pure and deterministic: where a choice is random, it
 * takes a seed, and the same seed always gives the same choice.
 */

export const zMiniGameLevel = z.union([z.literal(1), z.literal(2), z.literal(3)]);
export type MiniGameLevel = z.infer<typeof zMiniGameLevel>;

export const MINIGAME_LEVELS = [1, 2, 3] as const satisfies readonly MiniGameLevel[];

/** Every mini-game's level: a mini-game can't exist without one */
export const miniGameLevels: Record<BoardGameMiniGameKind, MiniGameLevel> = {
  digging: 1,
  fishing: 2,
  "lumber-tumble": 3,
};

/** Every mini-game's name, as players see it */
export const miniGameNames: Record<BoardGameMiniGameKind, string> = {
  digging: "Digging Dash",
  fishing: "Fishing Frenzy",
  "lumber-tumble": "Lumber Tumble",
};

/**
 * The mini-game at a level
 *
 * @throws if no mini-game has that level
 */
export function miniGameOfLevel(level: MiniGameLevel): BoardGameMiniGameKind {
  const kind = (Object.keys(miniGameLevels) as BoardGameMiniGameKind[]).find(
    (candidate) => miniGameLevels[candidate] === level,
  );
  if (!kind) throw new Error(`No mini-game has level ${level}`);
  return kind;
}

/** How likely each level is to be played, relative to the others */
export type MiniGameLevelWeights = Record<MiniGameLevel, number>;

/**
 * How a tournament's mini-games get harder, as weights at points of its
 * progress, from 0 (its first round) to 1 (its final round). A round between
 * two points blends their weights. Change these to change the mix; there must
 * be a point at 0 and one at 1, in order.
 */
export const MINIGAME_LEVEL_WEIGHTS: readonly {
  progress: number;
  weights: MiniGameLevelWeights;
}[] = [
  { progress: 0, weights: { 1: 70, 2: 20, 3: 10 } },
  { progress: 0.5, weights: { 1: 30, 2: 40, 3: 30 } },
  { progress: 1, weights: { 1: 10, 2: 20, 3: 70 } },
];

/**
 * The progress of a one-round tournament: its only round is both its first
 * and its final, so it plays the middle of the mix
 */
export const ONE_ROUND_TOURNAMENT_PROGRESS = 0.5;

/**
 * Which tournament round a board game is played for: the round, the
 * tournament's planned round count (round robin and bracket rounds
 * together), and the seed that orders this board game's mini-games
 */
export const zMiniGameTournamentRound = z
  .object({
    round: z.int().positive(),
    totalRounds: z.int().positive(),
    seed: z.int().nonnegative().lt(0x100000000),
  })
  .refine(({ round, totalRounds }) => round <= totalRounds, {
    message: "The round must be one of the tournament's rounds",
  });
export type MiniGameTournamentRound = z.infer<typeof zMiniGameTournamentRound>;

/**
 * How far through a tournament a round is, from 0 (the first round) to 1
 * (the final round)
 *
 * @param round - The round's number, from 1
 * @param totalRounds - How many rounds the tournament has
 * @throws if the round isn't one of the tournament's rounds
 */
export function tournamentProgress(round: number, totalRounds: number): number {
  if (
    !Number.isInteger(round) ||
    !Number.isInteger(totalRounds) ||
    round < 1 ||
    round > totalRounds
  ) {
    throw new Error(`Round ${round} is not a round of a ${totalRounds}-round tournament`);
  }
  if (totalRounds === 1) return ONE_ROUND_TOURNAMENT_PROGRESS;
  return (round - 1) / (totalRounds - 1);
}

/**
 * The level weights for a round of a tournament, blended from the points of
 * `MINIGAME_LEVEL_WEIGHTS` either side of its progress. Every board game in
 * the round uses these weights.
 *
 * @param round - The round's number, from 1
 * @param totalRounds - How many rounds the tournament has
 * @returns each level's weight, as a percentage
 * @throws if the round isn't one of the tournament's rounds
 */
export function miniGameLevelWeights(round: number, totalRounds: number): MiniGameLevelWeights {
  const progress = tournamentProgress(round, totalRounds);
  // The first point at or past the progress, and the one before it
  const upper = Math.max(
    1,
    MINIGAME_LEVEL_WEIGHTS.findIndex((point) => point.progress >= progress),
  );
  const from = MINIGAME_LEVEL_WEIGHTS[upper - 1];
  const to = MINIGAME_LEVEL_WEIGHTS[upper];
  const blend = (progress - from.progress) / (to.progress - from.progress);
  const weightOf = (level: MiniGameLevel) =>
    from.weights[level] + (to.weights[level] - from.weights[level]) * blend;
  const total = MINIGAME_LEVELS.reduce((sum, level) => sum + weightOf(level), 0);
  return {
    1: (100 * weightOf(1)) / total,
    2: (100 * weightOf(2)) / total,
    3: (100 * weightOf(3)) / total,
  };
}

/**
 * How many mini-games of each level a board game plays, split by the weights
 * as closely as whole mini-games allow: each level gets its share rounded
 * down, then the levels with the largest leftover shares get one more (the
 * more likely level first, then the easier one, on a tie). So a board game
 * with one mini-game plays the round's most likely level.
 *
 * @param weights - Each level's weight
 * @param count - How many mini-games the board game plays
 * @returns each level's number of mini-games, adding up to `count`
 */
export function miniGameLevelCounts(
  weights: MiniGameLevelWeights,
  count: number,
): Record<MiniGameLevel, number> {
  const total = MINIGAME_LEVELS.reduce((sum, level) => sum + weights[level], 0);
  const shares = MINIGAME_LEVELS.map((level) => ({
    level,
    share: (count * weights[level]) / total,
  }));
  const counts = { 1: 0, 2: 0, 3: 0 } satisfies Record<MiniGameLevel, number>;
  for (const { level, share } of shares) counts[level] = Math.floor(share);
  const leftover = count - MINIGAME_LEVELS.reduce((sum, level) => sum + counts[level], 0);
  // Leftover shares that differ only by floating-point error are a tie
  const leftoverDifference = (a: number, b: number) => {
    const difference = b - Math.floor(b) - (a - Math.floor(a));
    return Math.abs(difference) < 1e-9 ? 0 : difference;
  };
  shares
    .sort(
      (a, b) =>
        leftoverDifference(a.share, b.share) ||
        weights[b.level] - weights[a.level] ||
        a.level - b.level,
    )
    .slice(0, leftover)
    .forEach(({ level }) => (counts[level] += 1));
  return counts;
}

/**
 * Picks a level at random, by weight
 *
 * @param weights - Each level's weight
 * @param random - Where randomness comes from
 */
export function pickMiniGameLevel(weights: MiniGameLevelWeights, random: Random): MiniGameLevel {
  const total = MINIGAME_LEVELS.reduce((sum, level) => sum + weights[level], 0);
  let choice = random() * total;
  for (const level of MINIGAME_LEVELS) {
    choice -= weights[level];
    if (choice < 0) return level;
  }
  return MINIGAME_LEVELS[MINIGAME_LEVELS.length - 1];
}

/**
 * Mixes numbers into one 32-bit seed (FNV-1a over each number), so nearby
 * inputs give unrelated seeds
 */
export function mixSeed(...parts: number[]): number {
  let hash = 0x811c9dc5;
  for (const part of parts) {
    hash = Math.imul(hash ^ (part >>> 0), 0x01000193) >>> 0;
    hash = (hash ^ (hash >>> 15)) >>> 0;
  }
  return hash;
}

/**
 * Every mini-game a tournament board game plays, in order: the round's mix
 * of levels (see `miniGameLevelCounts`), shuffled by the board game's seed.
 *
 * @param tournament - The tournament round the board game is played for
 * @param count - How many mini-games the board game plays (one per game round)
 * @returns the mini-games, one per game round
 * @throws if the round isn't one of the tournament's rounds
 */
export function tournamentMiniGames(
  tournament: MiniGameTournamentRound,
  count: number,
): BoardGameMiniGameKind[] {
  const counts = miniGameLevelCounts(
    miniGameLevelWeights(tournament.round, tournament.totalRounds),
    count,
  );
  const levels = MINIGAME_LEVELS.flatMap((level) =>
    Array<MiniGameLevel>(counts[level]).fill(level),
  );
  return shuffled(levels, seededRandom(tournament.seed)).map(miniGameOfLevel);
}

/**
 * The mini-game a tournament board game plays after one of its game rounds.
 * The planned mini-games come from `tournamentMiniGames`; any game round past
 * them (if a board game plays more than planned) picks by the round's weights
 * instead, seeded by the board game's seed and the game round.
 *
 * @param tournament - The tournament round the board game is played for
 * @param plannedCount - How many mini-games the board game was planned to play
 * @param gameRound - The board game's round, from 1
 * @returns the mini-game to play
 * @throws if the round isn't one of the tournament's rounds
 */
export function tournamentMiniGame(
  tournament: MiniGameTournamentRound,
  plannedCount: number,
  gameRound: number,
): BoardGameMiniGameKind {
  if (Number.isInteger(gameRound) && gameRound >= 1 && gameRound <= plannedCount) {
    return tournamentMiniGames(tournament, plannedCount)[gameRound - 1];
  }
  const weights = miniGameLevelWeights(tournament.round, tournament.totalRounds);
  return miniGameOfLevel(
    pickMiniGameLevel(weights, seededRandom(mixSeed(tournament.seed, gameRound))),
  );
}

/**
 * The tournament round a board game is played for, from a tournament's
 * schedule. Its round count is the round robin and bracket rounds together,
 * since a combination's bracket rounds are numbered after its round robin's.
 * Each board game of the round gets its own seed, from the schedule's seed,
 * the round, and the game's place in the round, so its mini-games come in
 * their own order, from the same mix as the round's other board games.
 *
 * @param schedule - The tournament's schedule
 * @param round - The round's number, from 1
 * @param game - The game's place in the round, from 0
 * @throws if the round isn't one of the schedule's rounds
 */
export function scheduledMiniGameRound(
  schedule: { seed: number; roundRobinRounds: number; bracketRounds: number },
  round: number,
  game: number,
): MiniGameTournamentRound {
  const totalRounds = schedule.roundRobinRounds + schedule.bracketRounds;
  tournamentProgress(round, totalRounds);
  return { round, totalRounds, seed: mixSeed(schedule.seed, round, game) };
}

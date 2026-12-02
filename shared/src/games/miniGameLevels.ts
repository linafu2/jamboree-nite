import { z } from "zod";

/*
 * Mini-game levels. Tournament games play every mini-game at a level from 1
 * (easiest) to 3 (hardest), rising as the tournament goes on. Level 2 is how
 * the mini-games play outside tournaments.
 */

export const zMiniGameLevel = z.union([z.literal(1), z.literal(2), z.literal(3)]);
export type MiniGameLevel = z.infer<typeof zMiniGameLevel>;

export const MINIGAME_LEVELS = [1, 2, 3] as const satisfies readonly MiniGameLevel[];

/** The level mini-games play at when a game doesn't set one */
export const DEFAULT_MINIGAME_LEVEL: MiniGameLevel = 2;

/**
 * How hard the mini-games are at one level.
 * - `digBotTarget`: a digging bot's final score is `min` plus a whole number
 *   below `spread`
 * - `fishBiteWindowsMs`: how long a small, medium, and large fish stays on the
 *   hook once it bites
 * - `fishBotReelDelayMs`: a fishing bot reels in `min` plus a whole number of
 *   ms below `spread` after its fish bites
 * - `lumberWaveMs`: how long each log takes to roll across
 */
export interface MiniGameLevelParams {
  digBotTarget: { min: number; spread: number };
  fishBiteWindowsMs: readonly [number, number, number];
  fishBotReelDelayMs: { min: number; spread: number };
  lumberWaveMs: number;
}

export const miniGameLevelSettings: Record<MiniGameLevel, MiniGameLevelParams> = {
  1: {
    digBotTarget: { min: 45, spread: 21 },
    fishBiteWindowsMs: [1800, 1300, 900],
    fishBotReelDelayMs: { min: 300, spread: 801 },
    lumberWaveMs: 3600,
  },
  2: {
    digBotTarget: { min: 60, spread: 31 },
    fishBiteWindowsMs: [1500, 1000, 600],
    fishBotReelDelayMs: { min: 150, spread: 751 },
    lumberWaveMs: 3000,
  },
  3: {
    digBotTarget: { min: 85, spread: 26 },
    fishBiteWindowsMs: [1200, 800, 450],
    fishBotReelDelayMs: { min: 100, spread: 401 },
    lumberWaveMs: 2400,
  },
};

/**
 * The settings for a level, or for the default level if there is none
 */
export function miniGameLevelParams(level: MiniGameLevel | undefined): MiniGameLevelParams {
  return miniGameLevelSettings[level ?? DEFAULT_MINIGAME_LEVEL];
}

/**
 * The mini-game level for a round of a tournament. The rounds are split into
 * three parts as evenly as possible, so the first round is always Level 1,
 * the level never goes down, and a tournament with three or more rounds ends
 * at Level 3. For example, 6 rounds play 1, 1, 2, 2, 3, 3, and 2 rounds play
 * 1, 2.
 *
 * @param round - The round's number, from 1
 * @param totalRounds - How many rounds the tournament has
 * @returns the level its games play their mini-games at
 * @throws if the round isn't one of the tournament's rounds
 */
export function miniGameLevelForRound(round: number, totalRounds: number): MiniGameLevel {
  if (
    !Number.isInteger(round) ||
    !Number.isInteger(totalRounds) ||
    round < 1 ||
    round > totalRounds
  ) {
    throw new Error(`Round ${round} is not a round of a ${totalRounds}-round tournament`);
  }
  return (1 + Math.floor((3 * (round - 1)) / totalRounds)) as MiniGameLevel;
}

/**
 * The mini-game level for a round of a tournament's schedule
 *
 * @param schedule - The schedule's round counts
 * @param round - The round's number, from 1
 */
export function scheduledRoundMiniGameLevel(
  schedule: { roundRobinRounds: number; bracketRounds: number },
  round: number,
): MiniGameLevel {
  return miniGameLevelForRound(round, schedule.roundRobinRounds + schedule.bracketRounds);
}

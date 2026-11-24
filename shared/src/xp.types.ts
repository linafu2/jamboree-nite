/**
 * Everyone starts at level 1 with no XP.
 */
export const FIRST_LEVEL = 1;

/** XP it takes to get from level 1 to level 2 */
export const BASE_LEVEL_XP = 100;

/**
 * How much more each level takes than the one before it, so levels get a little
 * slower the higher you go: level 1 to 2 takes 100 XP, 2 to 3 takes 125, 3 to 4
 * takes 150, and so on.
 */
export const LEVEL_XP_STEP = 25;

/** The most XP the level calculation looks at, so a corrupt value cannot overflow it */
export const MAX_XP = 1_000_000_000;

/**
 * A player's level, worked out from their total XP. Levels are never stored: they
 * come from the XP, so changing the curve above changes everyone's level together.
 * - `xp`: the player's total XP
 * - `level`: their level, starting at 1
 * - `xpIntoLevel`: how much of the current level's XP they have earned, from 0
 *   up to (but never reaching) `xpForNextLevel`
 * - `xpForNextLevel`: how much XP the whole current level takes: what it takes to
 *   get from this level to the next
 * - `xpToNextLevel`: how much more XP they need to reach the next level
 *   (`xpForNextLevel - xpIntoLevel`, at least 1)
 * - `progress`: how far through the current level they are, from 0 up to
 *   (but never reaching) 1
 */
export interface LevelInfo {
  xp: number;
  level: number;
  xpIntoLevel: number;
  xpForNextLevel: number;
  xpToNextLevel: number;
  progress: number;
}

/**
 * How much XP it takes to get from a level to the next one.
 *
 * @param level - A level, from 1
 * @returns the XP needed, which is more for each higher level
 */
export function xpToAdvanceFrom(level: number): number {
  return BASE_LEVEL_XP + LEVEL_XP_STEP * (level - FIRST_LEVEL);
}

/**
 * How much total XP a player needs to reach a level.
 *
 * @param level - A level, from 1
 * @returns the total XP at which the level starts: 0 for level 1, 100 for level 2, 225 for
 * level 3, and so on
 */
export function xpToReachLevel(level: number): number {
  const steps = level - FIRST_LEVEL;
  return steps * BASE_LEVEL_XP + (LEVEL_XP_STEP * steps * (steps - 1)) / 2;
}

/**
 * Works out a player's level, and how far they are toward the next one, from their total XP.
 * An amount that is not a usable number (negative, fractional, `NaN`, or infinite) is
 * rounded down to a whole number and kept at 0 or more, so a damaged value shows
 * as a new player rather than breaking the page.
 *
 * @param xp - The player's total XP
 * @returns their level and progress
 */
export function levelFromXp(xp: number): LevelInfo {
  const total = Number.isFinite(xp) ? Math.min(Math.max(0, Math.floor(xp)), MAX_XP) : 0;
  // `xpToReachLevel(level)` is a quadratic in the number of levels gained, so solve it directly,
  // then correct for rounding in the square root
  const half = LEVEL_XP_STEP / 2;
  const linear = BASE_LEVEL_XP - half;
  const gained = Math.floor((Math.sqrt(linear * linear + 4 * half * total) - linear) / (2 * half));
  let level = FIRST_LEVEL + Math.max(0, gained);
  while (xpToReachLevel(level) > total) level -= 1;
  while (total >= xpToReachLevel(level + 1)) level += 1;
  const xpIntoLevel = total - xpToReachLevel(level);
  const xpForNextLevel = xpToAdvanceFrom(level);
  return {
    xp: total,
    level,
    xpIntoLevel,
    xpForNextLevel,
    xpToNextLevel: xpForNextLevel - xpIntoLevel,
    progress: xpIntoLevel / xpForNextLevel,
  };
}

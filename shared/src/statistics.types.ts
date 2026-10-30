import { type GameKey } from "./game.types.ts";

/**
 * Win/loss/draw counts. Used both for a player's overall totals and for the
 * totals within a single game.
 * - `played`: always `wins + losses + draws`
 */
export interface OutcomeCounts {
  played: number;
  wins: number;
  losses: number;
  draws: number;
}

/**
 * Represents a player's statistics summary. This is derived data: it can
 * always be rebuilt by replaying the player's activities in order of
 * `completedAt`, which is the source of truth.
 * - `overall`: counts across every game
 * - `byGame`: counts for each game the player has played; games the player
 *   has never played are absent
 * - `currentWinStreak`: consecutive wins ending at the most recent activity
 *   (a loss or draw resets it to 0)
 * - `bestWinStreak`: the longest win streak ever reached
 * - `xp`: total experience points earned. Levels are not stored; they are
 *   calculated from `xp` so the thresholds can change later.
 * - `lastActivityAt`: when the player's most recent activity finished, or
 *   null if they have none
 */
export interface StatisticsInfo {
  overall: OutcomeCounts;
  byGame: Partial<Record<GameKey, OutcomeCounts>>;
  currentWinStreak: number;
  bestWinStreak: number;
  xp: number;
  lastActivityAt: Date | null;
}

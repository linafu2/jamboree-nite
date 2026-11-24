import type { ActivityOutcome } from "./activity.types.ts";

/**
 * The XP catalog: how much experience a player earns for everything that gives
 * experience. This is the one place to change an amount. Amounts are whole
 * numbers of at least 1. Each thing is awarded once per player (see `xpAwardKey`
 * on the server), so these are one-time amounts, not rates.
 *
 * | What                          | XP          |
 * | ----------------------------- | ----------- |
 * | Finish a game: win            | 50          |
 * | Finish a game: draw           | 30          |
 * | Finish a game: loss           | 20          |
 * | Unlock an achievement         | 50 to 250   |
 * | Win a tournament              | 300         |
 * | Finish a tournament (not win) | 75          |
 *
 * Finishing a game gives something even for a loss, so playing is always
 * rewarded, but a win gives more than twice as much as a loss.
 */

/** XP for finishing a game, by how it ended for the player */
export const gameXp: Record<ActivityOutcome, number> = {
  win: 50,
  draw: 30,
  loss: 20,
};

/**
 * XP for unlocking each achievement, by achievement id. Every achievement in
 * `ACHIEVEMENT_CATALOG` has to have an entry (a test checks it), so that adding an
 * achievement means choosing how much it is worth. Harder achievements give more.
 */
export const achievementXpTable: Record<string, number> = {
  "first-win": 50,
  "hot-streak": 100,
  veteran: 200,
  "social-butterfly": 100,
  winner: 250,
  customizer: 50,
};

/**
 * XP for a tournament, by how the player did
 * - `win`: the player won the tournament
 * - `participate`: the player took part in the tournament but did not win it
 */
export const tournamentXp = {
  win: 300,
  participate: 75,
} as const;

/** The kinds of thing that give XP. Every award is for one thing of one kind. */
export const XP_SOURCES = ["game", "achievement", "tournament"] as const;
export type XpSource = (typeof XP_SOURCES)[number];

/**
 * How much XP a player gets for unlocking an achievement.
 *
 * @param achievementId - The id of an achievement in the catalog
 * @returns the XP, or 0 if there is no such achievement in the XP catalog
 */
export function achievementXp(achievementId: string): number {
  return achievementXpTable[achievementId] ?? 0;
}

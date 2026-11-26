import {
  gameXp,
  tournamentXp,
  achievementXp,
  levelFromXp,
  type ActivityOutcome,
  type LevelInfo,
  type XpSource,
} from "@gamenite/shared";
import type { XpAwardRecord } from "../models.ts";
import { XpAwardRepo } from "../repository.ts";

/**
 * The key for one player's XP award for one thing. Using the same key for the same
 * player and thing means a game, achievement or tournament that is processed
 * twice (a retry, a restart, or a backfill) is never paid twice.
 *
 * @param source - What kind of thing gave the XP
 * @param sourceId - Which one: a game id, an achievement id, or a tournament id
 * @param userId - The player
 */
export function xpAwardKey(source: XpSource, sourceId: string, userId: string): string {
  return `${source}:${sourceId}:${userId}`;
}

/**
 * Awards a player XP for something they did, unless they have already been
 * awarded for that same thing. An earlier award is never changed, even if the
 * catalog's amounts have changed since, so a player's XP only ever goes up.
 *
 * @param userId - Valid user id
 * @param source - What kind of thing gave the XP
 * @param sourceId - Which one: a game id, an achievement id, or a tournament id
 * @param amount - How much XP; nothing is awarded for an amount below 1
 * @param at - When the thing happened
 * @returns whether this call awarded the XP (false if it was already awarded)
 */
export async function awardXp(
  userId: string,
  source: XpSource,
  sourceId: string,
  amount: number,
  at: Date = new Date(),
): Promise<boolean> {
  if (!Number.isInteger(amount) || amount < 1) return false;
  const key = xpAwardKey(source, sourceId, userId);
  if (await XpAwardRepo.find(key)) return false;
  await XpAwardRepo.set(key, { userId, source, sourceId, amount, awardedAt: at.toISOString() });
  return true;
}

/**
 * Awards a player XP for finishing a game: more for a win than a draw, and more for a
 * draw than a loss.
 *
 * @param userId - Valid user id
 * @param gameId - The finished game
 * @param outcome - How the game ended for this player
 * @param at - When the game finished
 * @returns whether this call awarded the XP
 */
export function awardGameXp(
  userId: string,
  gameId: string,
  outcome: ActivityOutcome,
  at: Date,
): Promise<boolean> {
  return awardXp(userId, "game", gameId, gameXp[outcome], at);
}

/**
 * Awards a player XP for unlocking an achievement.
 *
 * @param userId - Valid user id
 * @param achievementId - The id of an achievement in the catalog
 * @param at - When the achievement unlocked
 * @returns whether this call awarded the XP
 */
export function awardAchievementXp(
  userId: string,
  achievementId: string,
  at: Date,
): Promise<boolean> {
  return awardXp(userId, "achievement", achievementId, achievementXp(achievementId), at);
}

/**
 * Awards a player XP for a tournament that has ended: the winner gets more than
 * everyone else who took part.
 *
 * @param userId - Valid user id
 * @param tournamentId - The finished tournament
 * @param won - Whether this player won it
 * @param at - When the tournament ended
 * @returns whether this call awarded the XP
 */
export function awardTournamentXp(
  userId: string,
  tournamentId: string,
  won: boolean,
  at: Date,
): Promise<boolean> {
  return awardXp(
    userId,
    "tournament",
    tournamentId,
    won ? tournamentXp.win : tournamentXp.participate,
    at,
  );
}

/**
 * Retrieves every XP award a player has received.
 *
 * @param userId - Valid user id
 * @returns the player's awards, in no particular order
 */
export async function getXpAwards(userId: string): Promise<XpAwardRecord[]> {
  const suffix = `:${userId}`;
  const keys = (await XpAwardRepo.getAllKeys()).filter((key) => key.endsWith(suffix));
  return XpAwardRepo.getMany(keys);
}

/**
 * Adds up a player's XP.
 *
 * @param userId - Valid user id
 * @returns the total XP; 0 for a player who has earned none
 */
export async function getTotalXp(userId: string): Promise<number> {
  const awards = await getXpAwards(userId);
  return awards.reduce((total, { amount }) => total + amount, 0);
}

/**
 * Works out a player's level and progress to the next from their XP awards.
 *
 * @param userId - Valid user id
 * @returns the player's level
 */
export async function getLevel(userId: string): Promise<LevelInfo> {
  return levelFromXp(await getTotalXp(userId));
}

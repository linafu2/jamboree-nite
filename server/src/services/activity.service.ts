import type { ActivityInfo } from "@gamenite/shared";
import { ActivityRepo } from "../repository.ts";
import { populateSafeUserInfo } from "./user.service.ts";

/**
 * The key for a player's activity in a game. Using the same key for the same
 * game and player means a game that is recorded twice replaces its earlier
 * record rather than being counted twice.
 */
export function activityKey(gameId: string, userId: string): string {
  return `${gameId}:${userId}`;
}

/**
 * Retrieves every activity a player has completed.
 *
 * @param userId - Valid user id
 * @returns the player's activities, in no particular order
 */
export async function getActivities(userId: string): Promise<ActivityInfo[]> {
  const suffix = `:${userId}`;
  const keys = (await ActivityRepo.getAllKeys()).filter((key) => key.endsWith(suffix));
  const records = await ActivityRepo.getMany(keys);
  return Promise.all(
    records.map(async (record, i) => ({
      activityId: keys[i],
      gameId: record.gameId,
      type: record.type,
      outcome: record.outcome,
      metrics: record.metrics,
      opponents: await Promise.all(record.opponents.map(populateSafeUserInfo)),
      startedAt: new Date(record.startedAt),
      completedAt: new Date(record.completedAt),
    })),
  );
}

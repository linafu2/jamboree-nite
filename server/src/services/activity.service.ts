import type { ActivityInfo } from "@gamenite/shared";
import { ActivityRepo } from "../repository.ts";
import type { GameRecord } from "../models.ts";
import type { PlayerResult } from "../games/gameLogic.ts";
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

/**
 * Records a finished game in the activity history of every player. Recording
 * the same game again replaces its records instead of adding to them.
 *
 * @param gameId - Valid id of the finished game
 * @param game - The stored game, which must have started
 * @param results - How the game went for each player, in the order of `game.players`
 * @param completedAt - When the game finished
 * @throws if there is not exactly one result for each player
 */
export async function recordGameActivities(
  gameId: string,
  game: GameRecord,
  results: PlayerResult[],
  completedAt: Date,
): Promise<void> {
  if (results.length !== game.players.length) {
    throw new Error(
      `game ${gameId} has ${results.length} results for ${game.players.length} players`,
    );
  }
  const startedAt = new Date(game.startedAt ?? game.createdAt);
  const durationSeconds = Math.max(
    0,
    Math.round((completedAt.getTime() - startedAt.getTime()) / 1000),
  );
  await Promise.all(
    game.players.map((userId, i) =>
      ActivityRepo.set(activityKey(gameId, userId), {
        userId,
        gameId,
        type: game.type,
        outcome: results[i].outcome,
        metrics: { ...results[i].metrics, durationSeconds },
        opponents: game.players.filter((_, other) => other !== i),
        startedAt: startedAt.toISOString(),
        completedAt: completedAt.toISOString(),
      }),
    ),
  );
}

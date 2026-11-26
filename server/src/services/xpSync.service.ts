import { UserRepo } from "../repository.ts";
import { getActivities } from "./activity.service.ts";
import { evaluateAchievements, getRecordedProgress } from "./achievement.service.ts";
import { awardAchievementXp, awardGameXp } from "./xp.service.ts";

/**
 * Awards a player XP for every achievement they have unlocked. Achievements that come from
 * the player's statistics have no single moment when they are recorded (they are
 * worked out from the player's activities), so this runs after something that could
 * unlock one, such as a finished game. An achievement that was already awarded is skipped.
 *
 * @param userId - Valid user id
 * @returns how many achievements were awarded now
 */
export async function awardUnlockedAchievementXp(userId: string): Promise<number> {
  const achievements = evaluateAchievements(
    await getActivities(userId),
    await getRecordedProgress(userId),
  );
  let awarded = 0;
  for (const { definition, progress } of achievements) {
    if (
      progress.unlockedAt &&
      (await awardAchievementXp(userId, definition.id, progress.unlockedAt))
    ) {
      awarded += 1;
    }
  }
  return awarded;
}

/**
 * Makes sure one player has been awarded for everything they have done: every finished
 * game in their activity history, and every achievement they have unlocked. Anything
 * that was already awarded is skipped.
 *
 * @param userId - Valid user id
 * @returns how many awards were made now
 */
export async function awardMissingXp(userId: string): Promise<number> {
  let awarded = 0;
  for (const activity of await getActivities(userId)) {
    if (await awardGameXp(userId, activity.gameId, activity.outcome, activity.completedAt)) {
      awarded += 1;
    }
  }
  return awarded + (await awardUnlockedAchievementXp(userId));
}

/**
 * Awards XP that is missing for every player. Players who were already playing when XP was
 * added, and games that finished just as the server stopped, are caught up here, and
 * running it again changes nothing. Tournaments are not looked at, because the finish of a
 * tournament is awarded when it happens.
 *
 * @returns how many awards were made now
 */
export async function awardAllMissingXp(): Promise<number> {
  let awarded = 0;
  for (const userId of await UserRepo.getAllKeys()) awarded += await awardMissingXp(userId);
  return awarded;
}

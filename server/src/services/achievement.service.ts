import {
  ACHIEVEMENT_CATALOG,
  zStatisticMetric,
  type AchievementCondition,
  type AchievementDefinition,
  type AchievementStatus,
  type ActivityInfo,
  type StatisticMetric,
  type StatisticsInfo,
} from "@gamenite/shared";
import type { AchievementProgressRecord } from "../models.ts";
import { AchievementProgressRepo } from "../repository.ts";
import { awardAchievementXp } from "./xp.service.ts";
import {
  applyActivity,
  byCompletionTime,
  emptyCounts,
  emptyStatistics,
} from "./statistics.service.ts";

/** A condition that is measured from the player's statistics */
type StatisticCondition = AchievementCondition & { metric: StatisticMetric };

/**
 * Whether an achievement's condition is measured from the player's
 * statistics, as opposed to progress that another feature records
 * (friends, tournament wins, and theme changes).
 *
 * @param condition - what the achievement measures
 */
function isStatisticCondition(condition: AchievementCondition): condition is StatisticCondition {
  return zStatisticMetric.safeParse(condition.metric).success;
}

/**
 * The key for a player's progress on an achievement. Using the same key
 * every time means each player has at most one record per achievement.
 */
export function progressKey(achievementId: string, userId: string): string {
  return `${achievementId}:${userId}`;
}

/**
 * Looks up the player's current value for the statistic an achievement
 * measures.
 *
 * @param condition - what the achievement measures; it has to be measured
 * from statistics (not friends, tournament wins, or theme changes)
 * @param stats - the player's statistics
 * @returns the value to compare against the condition's target
 */
export function measureProgress(condition: StatisticCondition, stats: StatisticsInfo): number {
  if (condition.metric === "bestWinStreak") return stats.bestWinStreak;
  const counts = condition.game ? (stats.byGame[condition.game] ?? emptyCounts()) : stats.overall;
  return counts[condition.metric];
}

/**
 * Works out the player's progress on every achievement. Achievements measured
 * from statistics are found by replaying the player's activities in the order
 * they were completed: such an achievement is unlocked at the completion time
 * of the first activity that made its progress reach the target, so each
 * achievement unlocks exactly once. The other achievements (friends,
 * tournament wins, and theme changes) use the progress recorded for them.
 *
 * @param activities - all of a player's activities, in any order
 * @param recorded - the player's recorded progress, for achievements that are
 * not measured from statistics
 * @param catalog - the achievements to evaluate
 * @returns one status per achievement, in catalog order
 */
export function evaluateAchievements(
  activities: ActivityInfo[],
  recorded: AchievementProgressRecord[] = [],
  catalog: AchievementDefinition[] = ACHIEVEMENT_CATALOG,
): AchievementStatus[] {
  const unlockedAt = new Map<string, Date>();
  let stats = emptyStatistics();
  for (const activity of [...activities].sort(byCompletionTime)) {
    stats = applyActivity(stats, activity);
    for (const { id, condition } of catalog) {
      if (
        isStatisticCondition(condition) &&
        !unlockedAt.has(id) &&
        measureProgress(condition, stats) >= condition.target
      ) {
        unlockedAt.set(id, activity.completedAt);
      }
    }
  }

  return catalog.map((definition) => {
    const { id, condition } = definition;
    if (isStatisticCondition(condition)) {
      return {
        definition,
        progress: {
          achievementId: id,
          progress: measureProgress(condition, stats),
          unlockedAt: unlockedAt.get(id) ?? null,
        },
      };
    }
    const record = recorded.find(({ achievementId }) => achievementId === id);
    return {
      definition,
      progress: {
        achievementId: id,
        progress: record?.progress ?? 0,
        unlockedAt: record?.unlockedAt ? new Date(record.unlockedAt) : null,
      },
    };
  });
}

/**
 * Retrieves the progress that has been recorded for a player.
 *
 * @param userId - Valid user id
 * @returns the player's progress records, in no particular order
 */
export async function getRecordedProgress(userId: string): Promise<AchievementProgressRecord[]> {
  const suffix = `:${userId}`;
  const keys = (await AchievementProgressRepo.getAllKeys()).filter((key) => key.endsWith(suffix));
  return AchievementProgressRepo.getMany(keys);
}

/**
 * Records a player's progress on an achievement that is not measured from
 * statistics. The achievement unlocks the first time the progress reaches its
 * target, and stays unlocked (with the same unlock time) even if the progress
 * later goes down, for example if a friend is removed.
 *
 * Features call this when something happens: the friends feature with the
 * number of friends the player now has, and so on. Unlocking the achievement
 * also awards the player its XP (see `achievementXpTable`), once.
 *
 * @param userId - Valid user id
 * @param achievementId - The id of an achievement in the catalog
 * @param progress - The player's current value for the achievement's metric
 * @param at - When this happened
 * @returns whether this call unlocked the achievement
 * @throws if there is no such achievement
 */
export async function recordAchievementProgress(
  userId: string,
  achievementId: string,
  progress: number,
  at: Date = new Date(),
): Promise<boolean> {
  const definition = ACHIEVEMENT_CATALOG.find(({ id }) => id === achievementId);
  if (!definition) throw new Error(`No achievement ${achievementId}`);

  const key = progressKey(achievementId, userId);
  const existing = await AchievementProgressRepo.find(key);
  const reachedTarget = progress >= definition.condition.target;
  const newlyUnlocked = reachedTarget && !existing?.unlockedAt;
  const unlockedAt = existing?.unlockedAt ?? (reachedTarget ? at.toISOString() : undefined);
  await AchievementProgressRepo.set(key, {
    userId,
    achievementId,
    progress,
    ...(unlockedAt === undefined ? {} : { unlockedAt }),
  });
  // Unlocking is what earns the XP, and the award is only made once per achievement
  if (newlyUnlocked) await awardAchievementXp(userId, achievementId, at);
  return newlyUnlocked;
}

/**
 * Adds to a player's recorded progress on an achievement, for features that
 * report single events, such as winning a tournament.
 *
 * @param userId - Valid user id
 * @param achievementId - The id of an achievement in the catalog
 * @param by - How much to add to the progress
 * @param at - When this happened
 * @returns whether this call unlocked the achievement
 * @throws if there is no such achievement
 */
export async function incrementAchievementProgress(
  userId: string,
  achievementId: string,
  by: number = 1,
  at: Date = new Date(),
): Promise<boolean> {
  const existing = await AchievementProgressRepo.find(progressKey(achievementId, userId));
  return recordAchievementProgress(userId, achievementId, (existing?.progress ?? 0) + by, at);
}

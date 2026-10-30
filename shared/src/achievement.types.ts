import { z } from "zod";
import { zGameKey } from "./game.types.ts";

/**
 * A statistic that an achievement can be measured against. These are the
 * counters on `StatisticsInfo`:
 * - `played`, `wins`, `losses`, `draws`: the matching `OutcomeCounts` field
 * - `bestWinStreak`: `StatisticsInfo.bestWinStreak`
 */
export type AchievementMetric = z.infer<typeof zAchievementMetric>;
export const zAchievementMetric = z.enum(["played", "wins", "losses", "draws", "bestWinStreak"]);

/**
 * The requirement to unlock an achievement: the player's value for `metric`
 * has to reach `target`.
 * - `metric`: which statistic to measure
 * - `game`: if present, measure only within that game (not allowed for
 *   `bestWinStreak`, which is tracked across all games)
 * - `target`: the value that unlocks the achievement
 */
export type AchievementCondition = z.infer<typeof zAchievementCondition>;
export const zAchievementCondition = z
  .object({
    metric: zAchievementMetric,
    game: zGameKey.optional(),
    target: z.int().gte(1),
  })
  .refine((c) => c.game === undefined || c.metric !== "bestWinStreak", {
    message: "bestWinStreak cannot be limited to one game",
  });

/**
 * Players can choose to show any unlocked badges on their profile
 * - `title`: a title to display next to their name
 * - `badge`: the id of a badge to display
 */
export type AchievementReward = z.infer<typeof zAchievementReward>;
export const zAchievementReward = z.object({
  title: z.string().optional(),
  badge: z.string().optional(),
});

/**
 * Describes one achievement in the catalog. The catalog is static data
 * written in code, not stored in the database
 * Progress toward it is stored per player in `AchievementProgressInfo`.
 * - `id`: unique, stable identifier (e.g. `"first-win"`); player progress
 *   refers to achievements by this id, so it must never change or be reused
 * - `name`: short name to display
 * - `description`: what the player has to do
 * - `icon`: the icon to display
 * - `condition`: what unlocks it
 * - `reward`: optional title/badge given when unlocked
 */
export type AchievementDefinition = z.infer<typeof zAchievementDefinition>;
export const zAchievementDefinition = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string().min(1),
  icon: z.string().min(1),
  condition: zAchievementCondition,
  reward: zAchievementReward.optional(),
});

/**
 * Represents a player's progress toward one achievement.
 * - `achievementId`: the `AchievementDefinition.id`
 * - `progress`: the player's current value for the condition's metric.
 * - `unlockedAt`: when the achievement was unlocked, or null if it is still
 *   locked. Once set it is never cleared or changed, so each achievement
 *   unlocks only once even if progress is recalculated.
 */
export interface AchievementProgressInfo {
  achievementId: string;
  progress: number;
  unlockedAt: Date | null;
}

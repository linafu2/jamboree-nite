import { z } from "zod";
import { zGameKey } from "./game.types.ts";

/**
 * The metrics that come from `StatisticsInfo`. They are worked out by
 * replaying the player's activities.
 * - `played`, `wins`, `losses`, `draws`: the matching `OutcomeCounts` field
 * - `bestWinStreak`: `StatisticsInfo.bestWinStreak`
 */
export type StatisticMetric = z.infer<typeof zStatisticMetric>;
export const zStatisticMetric = z.enum(["played", "wins", "losses", "draws", "bestWinStreak"]);

/**
 * The metrics that are reported by the feature they belong to, because they
 * are not part of the statistics. That feature records the player's progress
 * (see `recordAchievementProgress` on the server) when it happens.
 * - `friends`: how many friends the player has
 * - `tournamentWins`: how many tournaments the player has won
 * - `themeChanges`: how many times the player has changed their profile theme
 */
export type EventMetric = z.infer<typeof zEventMetric>;
export const zEventMetric = z.enum(["friends", "tournamentWins", "themeChanges"]);

/**
 * A value that an achievement can be measured against.
 */
export type AchievementMetric = z.infer<typeof zAchievementMetric>;
export const zAchievementMetric = z.union([zStatisticMetric, zEventMetric]);

/** The metrics that count matches, so they can be limited to one game. */
const COUNT_METRICS: AchievementMetric[] = ["played", "wins", "losses", "draws"];

/**
 * The requirement to unlock an achievement: the player's value for `metric`
 * has to reach `target`.
 * - `metric`: which value to measure
 * - `game`: if present, measure only within that game (only allowed for
 *   `played`, `wins`, `losses` and `draws`)
 * - `target`: the value that unlocks the achievement
 */
export type AchievementCondition = z.infer<typeof zAchievementCondition>;
export const zAchievementCondition = z
  .object({
    metric: zAchievementMetric,
    game: zGameKey.optional(),
    target: z.int().gte(1),
  })
  .refine((c) => c.game === undefined || COUNT_METRICS.includes(c.metric), {
    message: "Only played, wins, losses, and draws can be limited to one game",
  });

/**
 * What unlocking an achievement lets a player show on their profile
 * - `title`: a title to display next to their name
 * - `badge`: the id of a badge to display
 * - `decoration`: the id of a profile decoration (like `confetti`) that becomes available
 */
export type AchievementReward = z.infer<typeof zAchievementReward>;
export const zAchievementReward = z.object({
  title: z.string().optional(),
  badge: z.string().optional(),
  decoration: z.string().optional(),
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

/**
 * An achievement along with a player's progress toward it, as displayed on
 * the profile.
 */
export interface AchievementStatus {
  definition: AchievementDefinition;
  progress: AchievementProgressInfo;
}

/**
 * The profile items a player is allowed to show, which come from the achievements they have unlocked
 * - `titles`: titles that can be shown next to their name
 * - `badges`: ids of badges that can be shown
 * - `showcase`: ids of achievements that can be featured at the top of the profile
 * - `decorations`: ids of the profile decorations that have been unlocked
 */
export interface EligibleCustomization {
  titles: string[];
  badges: string[];
  showcase: string[];
  decorations: string[];
}

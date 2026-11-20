import { z } from "zod";
import { type ActivityInfo } from "./activity.types.ts";
import { type GameKey, zGameKey } from "./game.types.ts";
import type { AchievementDefinition } from "./achievement.types.ts";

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

/**
 * The statistics a trend chart can plot.
 * - `played`, `wins`, `losses`, `draws`: how many activities ended that way
 * - `winRate`: wins as a percentage of activities played (0 to 100)
 */
export const TREND_STATISTICS = ["played", "wins", "losses", "draws", "winRate"] as const;
export type TrendStatistic = (typeof TREND_STATISTICS)[number];

/**
 * How a trend groups activities. Buckets are whole days or whole weeks in
 * UTC; a week starts on Monday.
 */
export const TIME_BUCKETS = ["day", "week"] as const;
export type TimeBucket = (typeof TIME_BUCKETS)[number];

/**
 * The most buckets a trend contains. A longer time range is cut down to its
 * most recent buckets so that a request cannot ask for an enormous chart.
 */
export const MAX_TREND_BUCKETS = 120;

/**
 * Query strings only carry text, so a boolean arrives as "true" or "false"
 */
const zQueryBoolean = z.enum(["true", "false"]).transform((value) => value === "true");

/**
 * What to plot in a trend chart. Every field is optional in the URL.
 * - `statistic`: what each point shows (default `wins`)
 * - `bucket`: how long each point's period is (default `day`)
 * - `cumulative`: whether each point adds up everything since the first
 *   bucket instead of showing only its own period (default false)
 * - `game`: only count this game; every game if absent
 * - `from`: start of the time range (inclusive), as an ISO date-time ending
 *   in Z; the first activity if absent
 * - `to`: end of the time range (exclusive), as an ISO date-time ending in
 *   Z; now if absent
 */
export type TrendQuery = z.infer<typeof zTrendQuery>;
export const zTrendQuery = z
  .object({
    statistic: z.enum(TREND_STATISTICS).default("wins"),
    bucket: z.enum(TIME_BUCKETS).default("day"),
    cumulative: zQueryBoolean.default(false),
    game: zGameKey.optional(),
    from: z.iso.datetime().optional(),
    to: z.iso.datetime().optional(),
  })
  .refine(({ from, to }) => !from || !to || new Date(from).getTime() < new Date(to).getTime(), {
    message: "`from` must be before `to`",
  });

/**
 * One point on a trend chart.
 * - `start`: when the period begins (inclusive), as an ISO date-time
 * - `end`: when the period ends (exclusive), as an ISO date-time
 * - `value`: the plotted statistic, or null if it is undefined for the
 *   period (a win rate when nothing was played)
 * - `counts`: the outcomes within this period alone, even for a cumulative
 *   trend, so a point can always say how many games it covers
 */
export interface TrendPoint {
  start: string;
  end: string;
  value: number | null;
  counts: OutcomeCounts;
}

/**
 * A statistic's change over time, oldest period first, with one point for
 * every period in the range even if nothing was played in it.
 */
export interface StatisticTrend {
  statistic: TrendStatistic;
  bucket: TimeBucket;
  cumulative: boolean;
  game?: GameKey;
  points: TrendPoint[];
}

/**
 * Which two time periods to compare. Each period starts at its `From`
 * (inclusive) and ends at its `To` (exclusive); all are ISO date-times
 * ending in Z.
 */
export type ComparisonQuery = z.infer<typeof zComparisonQuery>;
export const zComparisonQuery = z
  .object({
    game: zGameKey.optional(),
    aFrom: z.iso.datetime(),
    aTo: z.iso.datetime(),
    bFrom: z.iso.datetime(),
    bTo: z.iso.datetime(),
  })
  .refine(
    ({ aFrom, aTo, bFrom, bTo }) =>
      new Date(aFrom).getTime() < new Date(aTo).getTime() &&
      new Date(bFrom).getTime() < new Date(bTo).getTime(),
    { message: "Each period must end after it starts" },
  );

/**
 * How a player did during one time period.
 * - `counts`: the outcomes within the period
 * - `winRate`: wins as a percentage of played, or null if nothing was played
 * - `metricAverages`: the average of each activity metric (like `moves`)
 *   across the period's activities; a metric no activity reported is absent
 */
export interface PeriodSummary {
  from: string;
  to: string;
  counts: OutcomeCounts;
  winRate: number | null;
  metricAverages: Record<string, number>;
}

/**
 * Two periods side by side. `change` is period B minus period A, so a
 * positive number means B was higher. `winRate` is the difference in
 * percentage points, or null if either period has no activities.
 */
export interface PeriodComparison {
  game?: GameKey;
  a: PeriodSummary;
  b: PeriodSummary;
  change: { counts: OutcomeCounts; winRate: number | null };
}

/**
 * One result metric of an activity next to the player's average for it.
 */
export interface MetricComparison {
  name: string;
  value: number;
  average: number;
}

/**
 * The detailed results of one activity, for charting against how the player
 * usually does in the same game.
 * - `sampleSize`: how many of the player's activities of this game make up
 *   the averages (this one included)
 * - `contribution`: how this activity changed the player's statistics
 */
export interface ActivityMetricsInfo {
  activity: ActivityInfo;
  sampleSize: number;
  metrics: MetricComparison[];
  contribution: ActivityContribution;
}

/**
 * How one activity changed a player's statistics.
 * - `position`: which of the player's activities this was, counting from 1 in
 *   the order they were completed
 * - `gamePosition`: the same, counting only activities of the same game
 * - `before`: the player's statistics just before this activity
 * - `after`: the player's statistics just after it
 * - `unlocked`: achievements this activity unlocked
 */
export interface ActivityContribution {
  position: number;
  gamePosition: number;
  before: StatisticsInfo;
  after: StatisticsInfo;
  unlocked: AchievementDefinition[];
}

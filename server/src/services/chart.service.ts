import {
  MAX_TREND_BUCKETS,
  type ActivityContribution,
  type ActivityInfo,
  type ActivityMetricsInfo,
  type ComparisonQuery,
  type GameKey,
  type OutcomeCounts,
  type PeriodComparison,
  type PeriodSummary,
  type StatisticTrend,
  type TimeBucket,
  type TrendPoint,
  type TrendQuery,
  type TrendStatistic,
} from "@gamenite/shared";
import {
  applyActivity,
  byCompletionTime,
  computeStatistics,
  emptyCounts,
} from "./statistics.service.ts";
import { evaluateAchievements } from "./achievement.service.ts";

const DAY_MS = 24 * 60 * 60 * 1000;
const bucketDays: { [bucket in TimeBucket]: number } = { day: 1, week: 7 };

/**
 * Finds the start of the day or week that contains a time. Days and weeks
 * are in UTC, so the buckets do not depend on the server's time zone, and
 * weeks start on Monday.
 *
 * @param date - Any time
 * @param bucket - Whether to find the start of the day or the week
 * @returns midnight UTC at the start of the bucket
 */
export function bucketStart(date: Date, bucket: TimeBucket): Date {
  const midnight = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
  if (bucket === "day") return new Date(midnight);
  const daysSinceMonday = (date.getUTCDay() + 6) % 7;
  return new Date(midnight - daysSinceMonday * DAY_MS);
}

/**
 * @returns wins as a percentage of games played, or null if none were played
 */
export function winRate(counts: OutcomeCounts): number | null {
  return counts.played === 0 ? null : (100 * counts.wins) / counts.played;
}

function addCounts(a: OutcomeCounts, b: OutcomeCounts): OutcomeCounts {
  return {
    played: a.played + b.played,
    wins: a.wins + b.wins,
    losses: a.losses + b.losses,
    draws: a.draws + b.draws,
  };
}

function statisticValue(statistic: TrendStatistic, counts: OutcomeCounts): number | null {
  return statistic === "winRate" ? winRate(counts) : counts[statistic];
}

/**
 * Keeps the activities of one game (or every game) that were completed in a
 * time range.
 *
 * @param activities - Activities to choose from
 * @param game - The game to keep, or undefined to keep every game
 * @param from - Earliest completion time to keep (inclusive), or undefined for no limit
 * @param to - Latest completion time to keep (exclusive), or undefined for no limit
 */
export function filterActivities(
  activities: ActivityInfo[],
  game: GameKey | undefined,
  from?: Date,
  to?: Date,
): ActivityInfo[] {
  return activities.filter(
    ({ type, completedAt }) =>
      (game === undefined || type === game) &&
      (from === undefined || completedAt.getTime() >= from.getTime()) &&
      (to === undefined || completedAt.getTime() < to.getTime()),
  );
}

/**
 * Calculates the average of each result metric (like `moves`) over some
 * activities. A metric is averaged over the activities that reported it.
 *
 * @returns the average of each metric that at least one activity reported
 */
export function averageMetrics(activities: ActivityInfo[]): Record<string, number> {
  const totals: Record<string, { sum: number; count: number }> = {};
  for (const { metrics } of activities) {
    for (const [name, value] of Object.entries(metrics)) {
      const total = totals[name] ?? { sum: 0, count: 0 };
      totals[name] = { sum: total.sum + value, count: total.count + 1 };
    }
  }
  return Object.fromEntries(
    Object.entries(totals).map(([name, { sum, count }]) => [name, sum / count]),
  );
}

/**
 * Calculates how a statistic changed over time. There is one point for every
 * bucket from the start of the range to its end, including buckets with no
 * activities, so gaps in play show up as gaps in the chart.
 *
 * @param activities - All of a player's activities, in any order
 * @param query - What to plot and over which time range
 * @param now - The end of the range if the query has no `to`
 * @returns the trend, oldest bucket first; with no points if there is nothing to chart
 */
export function computeTrend(
  activities: ActivityInfo[],
  query: TrendQuery,
  now: Date = new Date(),
): StatisticTrend {
  const { statistic, bucket, cumulative, game } = query;
  const trend: StatisticTrend = { statistic, bucket, cumulative, game, points: [] };

  const to = query.to ? new Date(query.to) : now;
  const upToEnd = filterActivities(activities, game, undefined, to);
  const earliest = query.from
    ? new Date(query.from)
    : upToEnd.map(({ completedAt }) => completedAt).sort((a, b) => a.getTime() - b.getTime())[0];
  if (earliest === undefined) return trend;

  // A long range keeps only its most recent buckets
  const stepMs = bucketDays[bucket] * DAY_MS;
  const lastStart = bucketStart(new Date(to.getTime() - 1), bucket).getTime();
  const firstStart = Math.max(
    bucketStart(earliest, bucket).getTime(),
    lastStart - (MAX_TREND_BUCKETS - 1) * stepMs,
  );
  const from = new Date(Math.max(earliest.getTime(), firstStart));

  const byBucket = new Map<number, ActivityInfo[]>();
  for (const activity of filterActivities(upToEnd, undefined, from)) {
    const key = bucketStart(activity.completedAt, bucket).getTime();
    byBucket.set(key, [...(byBucket.get(key) ?? []), activity]);
  }

  const points: TrendPoint[] = [];
  let running = emptyCounts();
  for (let start = firstStart; start <= lastStart; start += stepMs) {
    const counts = computeStatistics(byBucket.get(start) ?? []).overall;
    running = cumulative ? addCounts(running, counts) : counts;
    points.push({
      start: new Date(start).toISOString(),
      end: new Date(start + stepMs).toISOString(),
      value: statisticValue(statistic, running),
      counts,
    });
  }
  return { ...trend, points };
}

/**
 * Summarizes how a player did in a time period.
 *
 * @param activities - All of a player's activities, in any order
 * @param game - The game to count, or undefined for every game
 * @param from - Start of the period (inclusive)
 * @param to - End of the period (exclusive)
 */
export function summarizePeriod(
  activities: ActivityInfo[],
  game: GameKey | undefined,
  from: Date,
  to: Date,
): PeriodSummary {
  const inPeriod = filterActivities(activities, game, from, to);
  const counts = computeStatistics(inPeriod).overall;
  return {
    from: from.toISOString(),
    to: to.toISOString(),
    counts,
    winRate: winRate(counts),
    metricAverages: averageMetrics(inPeriod),
  };
}

/**
 * Compares how a player did in two time periods. The periods may overlap
 * and may have different lengths.
 *
 * @param activities - All of a player's activities, in any order
 * @param query - The two periods and, optionally, the one game to compare
 */
export function comparePeriods(
  activities: ActivityInfo[],
  query: ComparisonQuery,
): PeriodComparison {
  const a = summarizePeriod(activities, query.game, new Date(query.aFrom), new Date(query.aTo));
  const b = summarizePeriod(activities, query.game, new Date(query.bFrom), new Date(query.bTo));
  return {
    game: query.game,
    a,
    b,
    change: {
      counts: {
        played: b.counts.played - a.counts.played,
        wins: b.counts.wins - a.counts.wins,
        losses: b.counts.losses - a.counts.losses,
        draws: b.counts.draws - a.counts.draws,
      },
      winRate: a.winRate === null || b.winRate === null ? null : b.winRate - a.winRate,
    },
  };
}

/**
 * Pairs each result metric of one activity with the player's average for
 * that metric across all their activities of the same game.
 *
 * @param activities - All of a player's activities, in any order
 * @param activityId - Which activity to describe
 * @returns the activity's metrics, or null if the player has no such activity
 */
export function describeActivityMetrics(
  activities: ActivityInfo[],
  activityId: string,
): ActivityMetricsInfo | null {
  const activity = activities.find((candidate) => candidate.activityId === activityId);
  if (!activity) return null;
  const sameGame = activities.filter(({ type }) => type === activity.type);
  const averages = averageMetrics(sameGame);
  return {
    activity,
    sampleSize: sameGame.length,
    metrics: Object.entries(activity.metrics).map(([name, value]) => ({
      name,
      value,
      average: averages[name],
    })),
    contribution: describeContribution(activities, activityId)!,
  };
}

/**
 * Works out how one activity changed a player's statistics, by replaying their
 * activities in the order they were completed: the statistics before it come
 * from every earlier activity, and the statistics after it add this one.
 *
 * @param activities - All of a player's activities, in any order
 * @param activityId - Which activity to describe
 * @returns the activity's contribution, or null if the player has no such activity
 */
export function describeContribution(
  activities: ActivityInfo[],
  activityId: string,
): ActivityContribution | null {
  const ordered = [...activities].sort(byCompletionTime);
  const index = ordered.findIndex((choosenActivity) => choosenActivity.activityId === activityId);
  if (index === -1) return null;

  const activity = ordered[index];
  const earlier = ordered.slice(0, index);
  const throughThis = ordered.slice(0, index + 1);
  const before = computeStatistics(earlier);

  // Achievements that were locked before this activity and unlocked after it
  const lockedBefore = new Set(
    evaluateAchievements(earlier)
      .filter(({ progress }) => progress.unlockedAt === null)
      .map(({ definition }) => definition.id),
  );
  const unlocked = evaluateAchievements(throughThis)
    .filter(
      ({ definition, progress }) => progress.unlockedAt !== null && lockedBefore.has(definition.id),
    )
    .map(({ definition }) => definition);

  return {
    position: index + 1,
    gamePosition: throughThis.filter(({ type }) => type === activity.type).length,
    before,
    after: applyActivity(before, activity),
    unlocked,
  };
}

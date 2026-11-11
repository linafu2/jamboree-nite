import { describe, expect, it } from "vitest";
import {
  MAX_TREND_BUCKETS,
  type ActivityInfo,
  type ActivityOutcome,
  type GameKey,
  type TrendQuery,
} from "@gamenite/shared";
import {
  bucketStart,
  comparePeriods,
  computeTrend,
  describeActivityMetrics,
  winRate,
} from "../../src/services/chart.service.ts";

// An activity completed at the given day and hour of January 2026
function activity(
  type: GameKey,
  outcome: ActivityOutcome,
  day: number,
  hour = 1,
  metrics: Record<string, number> = {},
): ActivityInfo {
  return {
    activityId: `game${day}-${hour}:user`,
    gameId: `game${day}-${hour}`,
    type,
    outcome,
    metrics,
    opponents: [],
    startedAt: new Date(Date.UTC(2026, 0, day, hour - 1)),
    completedAt: new Date(Date.UTC(2026, 0, day, hour)),
  };
}

// The time at the given day and hour of January 2026
function jan(day: number, hour = 0): Date {
  return new Date(Date.UTC(2026, 0, day, hour));
}

const defaults: TrendQuery = { statistic: "wins", bucket: "day", cumulative: false };

describe("bucketStart", () => {
  it("starts a day at midnight UTC", () => {
    expect(bucketStart(jan(7, 15), "day")).toStrictEqual(jan(7));
  });

  it("starts a week on the Monday before, or on, the date", () => {
    expect(bucketStart(jan(1, 12), "week")).toStrictEqual(new Date(Date.UTC(2025, 11, 29)));
    expect(bucketStart(jan(5, 0), "week")).toStrictEqual(jan(5));
    expect(bucketStart(jan(11, 23), "week")).toStrictEqual(jan(5));
  });
});

describe("winRate", () => {
  it("is a percentage, or null when nothing was played", () => {
    expect(winRate({ played: 4, wins: 3, losses: 1, draws: 0 })).toBe(75);
    expect(winRate({ played: 0, wins: 0, losses: 0, draws: 0 })).toBeNull();
  });
});

describe("computeTrend", () => {
  const activities = [
    activity("nim", "win", 1),
    activity("nim", "loss", 1, 5),
    activity("guess", "win", 3),
  ];

  it("has no points when there is nothing to chart", () => {
    expect(computeTrend([], defaults, jan(5)).points).toStrictEqual([]);
  });

  it("has a point for every day, including days with no activity", () => {
    const { points } = computeTrend(activities, defaults, jan(3, 12));
    expect(points.map(({ start }) => start)).toStrictEqual([
      jan(1).toISOString(),
      jan(2).toISOString(),
      jan(3).toISOString(),
    ]);
    expect(points.map(({ value }) => value)).toStrictEqual([1, 0, 1]);
    expect(points.map(({ counts }) => counts.played)).toStrictEqual([2, 0, 1]);
    expect(points[0].end).toBe(jan(2).toISOString());
  });

  it("groups by week, starting on Monday", () => {
    const weekly = [
      activity("nim", "win", 1),
      activity("nim", "loss", 5),
      activity("nim", "win", 7),
    ];

    const { points } = computeTrend(
      weekly,
      { ...defaults, bucket: "week", statistic: "played" },
      jan(8),
    );
    expect(points.map(({ start }) => start)).toStrictEqual([
      new Date(Date.UTC(2025, 11, 29)).toISOString(),
      jan(5).toISOString(),
    ]);
    expect(points.map(({ value }) => value)).toStrictEqual([1, 2]);
  });

  it("plots the win rate, which is null on days nothing was played", () => {
    const { points } = computeTrend(activities, { ...defaults, statistic: "winRate" }, jan(3, 12));
    expect(points.map(({ value }) => value)).toStrictEqual([50, null, 100]);
  });

  it("adds up from the first bucket when cumulative", () => {
    const { points } = computeTrend(
      activities,
      { ...defaults, statistic: "wins", cumulative: true },
      jan(3, 12),
    );
    expect(points.map(({ value }) => value)).toStrictEqual([1, 1, 2]);
    // Each point still says how many games its own period covers
    expect(points.map(({ counts }) => counts.played)).toStrictEqual([2, 0, 1]);

    const rate = computeTrend(
      activities,
      { ...defaults, statistic: "winRate", cumulative: true },
      jan(3, 12),
    );
    expect(rate.points.map(({ value }) => value)).toStrictEqual([50, 50, (100 * 2) / 3]);
  });

  it("can be limited to one game", () => {
    const trend = computeTrend(activities, { ...defaults, game: "guess" }, jan(3, 12));
    expect(trend.game).toBe("guess");
    // The chart starts at the first game of the chosen kind, not at the first game overall
    expect(trend.points.map(({ start }) => start)).toStrictEqual([jan(3).toISOString()]);
    expect(trend.points.map(({ value }) => value)).toStrictEqual([1]);
  });

  it("leaves out activities before `from` and at or after `to`", () => {
    const trend = computeTrend(
      activities,
      { ...defaults, statistic: "played", from: jan(1, 3).toISOString(), to: jan(3).toISOString() },
      jan(10),
    );
    // Only the 5:00 game on Jan 1 is inside the range; the Jan 3 game is cut off by `to`
    expect(trend.points.map(({ value }) => value)).toStrictEqual([1, 0]);
  });

  it("charts an explicit range even before any activity happened", () => {
    const { points } = computeTrend(
      [],
      { ...defaults, from: jan(1).toISOString(), to: jan(4).toISOString() },
      jan(10),
    );
    expect(points.map(({ value }) => value)).toStrictEqual([0, 0, 0]);
  });

  it("keeps only the most recent buckets of a long range", () => {
    const old = [{ ...activity("nim", "win", 1), completedAt: new Date(Date.UTC(2020, 0, 1)) }];
    const { points } = computeTrend(old, defaults, jan(3, 12));
    expect(points).toHaveLength(MAX_TREND_BUCKETS);
    expect(points[points.length - 1].start).toBe(jan(3).toISOString());
  });
});

describe("comparePeriods", () => {
  const activities = [
    activity("nim", "win", 1, 1, { moves: 4 }),
    activity("nim", "loss", 2, 1, { moves: 8 }),
    activity("guess", "win", 8, 1, { moves: 2 }),
    activity("nim", "win", 9, 1, { moves: 6 }),
    activity("nim", "win", 10, 1),
  ];
  const periods = {
    aFrom: jan(1).toISOString(),
    aTo: jan(8).toISOString(),
    bFrom: jan(8).toISOString(),
    bTo: jan(15).toISOString(),
  };

  it("summarizes each period and the change from A to B", () => {
    const comparison = comparePeriods(activities, periods);
    expect(comparison.a.counts).toStrictEqual({ played: 2, wins: 1, losses: 1, draws: 0 });
    expect(comparison.a.winRate).toBe(50);
    expect(comparison.a.metricAverages).toStrictEqual({ moves: 6 });
    expect(comparison.b.counts).toStrictEqual({ played: 3, wins: 3, losses: 0, draws: 0 });
    expect(comparison.b.winRate).toBe(100);
    // Averaged over the two activities that reported the metric
    expect(comparison.b.metricAverages).toStrictEqual({ moves: 4 });
    expect(comparison.change).toStrictEqual({
      counts: { played: 1, wins: 2, losses: -1, draws: 0 },
      winRate: 50,
    });
  });

  it("can compare one game, and has no win rate change if a period is empty", () => {
    const comparison = comparePeriods(activities, {
      ...periods,
      game: "guess",
    });
    expect(comparison.a.counts.played).toBe(0);
    expect(comparison.a.winRate).toBeNull();
    expect(comparison.b.counts.played).toBe(1);
    expect(comparison.change.winRate).toBeNull();
    expect(comparison.change.counts.played).toBe(1);
  });
});

describe("describeActivityMetrics", () => {
  const activities = [
    activity("nim", "win", 1, 1, { moves: 4, durationSeconds: 60 }),
    activity("nim", "loss", 2, 1, { moves: 8, durationSeconds: 100 }),
    activity("guess", "win", 3, 1, { moves: 100 }),
  ];

  it("pairs each metric with the average for that game", () => {
    const info = describeActivityMetrics(activities, "game1-1:user");
    expect(info?.sampleSize).toBe(2);
    expect(info?.metrics).toStrictEqual([
      { name: "moves", value: 4, average: 6 },
      { name: "durationSeconds", value: 60, average: 80 },
    ]);
  });

  it("is null for an activity the player does not have", () => {
    expect(describeActivityMetrics(activities, "nope:user")).toBeNull();
  });
});

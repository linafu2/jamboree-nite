import { describe, expect, it } from "vitest";
import {
  MAX_TREND_BUCKETS,
  zComparisonQuery,
  zTrendQuery,
  type ActivityInfo,
  type ActivityOutcome,
  type GameKey,
  type TrendQuery,
} from "@gamenite/shared";
import {
  averageMetrics,
  bucketStart,
  comparePeriods,
  computeTrend,
  describeActivityMetrics,
  filterActivities,
  summarizePeriod,
} from "../../src/services/chart.service.ts";

const DAY_MS = 24 * 60 * 60 * 1000;

// The time at the given day, hour, and minute of January 2026 (UTC)
function jan(day: number, hour = 0, minute = 0): Date {
  return new Date(Date.UTC(2026, 0, day, hour, minute));
}

// An activity that completed at the given time
function activityAt(
  type: GameKey,
  outcome: ActivityOutcome,
  completedAt: Date,
  metrics: Record<string, number> = {},
): ActivityInfo {
  const id = `${type}-${completedAt.getTime()}`;
  return {
    activityId: `${id}:user`,
    gameId: id,
    type,
    outcome,
    metrics,
    opponents: [],
    startedAt: new Date(completedAt.getTime() - 60_000),
    completedAt,
  };
}

// An activity completed at the given day and hour of January 2026
function activity(
  type: GameKey,
  outcome: ActivityOutcome,
  day: number,
  hour = 1,
  metrics: Record<string, number> = {},
): ActivityInfo {
  return activityAt(type, outcome, jan(day, hour), metrics);
}

const defaults: TrendQuery = { statistic: "wins", bucket: "day", cumulative: false };

describe("bucketStart at the edges of a bucket", () => {
  it("keeps the last millisecond of a day in that day", () => {
    const lastMoment = new Date(Date.UTC(2026, 0, 7, 23, 59, 59, 999));
    expect(bucketStart(lastMoment, "day")).toStrictEqual(jan(7));
    expect(bucketStart(jan(8), "day")).toStrictEqual(jan(8));
  });

  it("puts Sunday in the week that began on the Monday before", () => {
    // Jan 4, 2026 is a Sunday
    expect(bucketStart(jan(4, 23, 59), "week")).toStrictEqual(new Date(Date.UTC(2025, 11, 29)));
    expect(bucketStart(jan(5), "week")).toStrictEqual(jan(5));
  });
});

describe("filterActivities", () => {
  const activities = [
    activity("nim", "win", 1),
    activity("guess", "loss", 2),
    activity("nim", "draw", 3),
  ];

  it("keeps every game when no game is chosen", () => {
    expect(filterActivities(activities, undefined)).toHaveLength(3);
  });

  it("keeps only the chosen game", () => {
    expect(filterActivities(activities, "nim").map(({ outcome }) => outcome)).toStrictEqual([
      "win",
      "draw",
    ]);
  });

  it("includes an activity completed exactly at `from`", () => {
    const kept = filterActivities(activities, undefined, jan(2, 1));
    expect(kept.map(({ outcome }) => outcome)).toStrictEqual(["loss", "draw"]);
  });

  it("leaves out an activity completed exactly at `to`", () => {
    const kept = filterActivities(activities, undefined, undefined, jan(2, 1));
    expect(kept.map(({ outcome }) => outcome)).toStrictEqual(["win"]);
  });

  it("combines the game and the time range, and does not change its input", () => {
    const copy = [...activities];
    expect(filterActivities(activities, "nim", jan(1), jan(3))).toHaveLength(1);
    expect(activities).toStrictEqual(copy);
  });
});

describe("averageMetrics", () => {
  it("is empty when there are no activities or no metrics", () => {
    expect(averageMetrics([])).toStrictEqual({});
    expect(averageMetrics([activity("nim", "win", 1)])).toStrictEqual({});
  });

  it("averages each metric over only the activities that reported it", () => {
    const averages = averageMetrics([
      activity("nim", "win", 1, 1, { moves: 2 }),
      activity("nim", "win", 2, 1, { moves: 5, offBy: 3 }),
      activity("nim", "win", 3, 1),
    ]);
    expect(averages).toStrictEqual({ moves: 3.5, offBy: 3 });
  });
});

describe("summarizePeriod", () => {
  const activities = [
    activity("nim", "win", 2, 1, { moves: 4 }),
    activity("nim", "draw", 3, 1),
    activity("guess", "loss", 4, 1),
  ];

  it("is all zeros with no win rate for an empty period", () => {
    expect(summarizePeriod(activities, undefined, jan(10), jan(12))).toStrictEqual({
      from: jan(10).toISOString(),
      to: jan(12).toISOString(),
      counts: { played: 0, wins: 0, losses: 0, draws: 0 },
      winRate: null,
      metricAverages: {},
    });
  });

  it("counts a draw as played but not as a win", () => {
    const summary = summarizePeriod(activities, undefined, jan(2), jan(4));
    expect(summary.counts).toStrictEqual({ played: 2, wins: 1, losses: 0, draws: 1 });
    expect(summary.winRate).toBe(50);
    expect(summary.metricAverages).toStrictEqual({ moves: 4 });
  });

  it("includes the start of the period and leaves out its end", () => {
    expect(summarizePeriod(activities, undefined, jan(2, 1), jan(3, 1)).counts.played).toBe(1);
    expect(summarizePeriod(activities, undefined, jan(2, 1, 1), jan(3, 1, 1)).counts.wins).toBe(0);
  });

  it("can be limited to one game", () => {
    const summary = summarizePeriod(activities, "guess", jan(1), jan(10));
    expect(summary.counts).toStrictEqual({ played: 1, wins: 0, losses: 1, draws: 0 });
    expect(summary.winRate).toBe(0);
  });
});

describe("computeTrend at the edges of a bucket", () => {
  it("buckets by UTC day, so 23:59 and 00:00 UTC land on different days", () => {
    const activities = [
      activityAt("nim", "win", jan(1, 23, 59)),
      activityAt("nim", "win", jan(2, 0, 0)),
    ];
    const { points } = computeTrend(activities, defaults, jan(2, 12));
    expect(points.map(({ start }) => start)).toStrictEqual([
      jan(1).toISOString(),
      jan(2).toISOString(),
    ]);
    expect(points.map(({ counts }) => counts.played)).toStrictEqual([1, 1]);
  });

  it("stops before `to` when it falls on midnight, and includes the day when it does not", () => {
    const activities = [activity("nim", "win", 1), activity("nim", "win", 3, 0)];

    const atMidnight = computeTrend(activities, { ...defaults, to: jan(3).toISOString() }, jan(9));
    expect(atMidnight.points.map(({ start }) => start)).toStrictEqual([
      jan(1).toISOString(),
      jan(2).toISOString(),
    ]);

    const midDay = computeTrend(activities, { ...defaults, to: jan(3, 12).toISOString() }, jan(9));
    expect(midDay.points.map(({ counts }) => counts.played)).toStrictEqual([1, 0, 1]);
  });

  it("ignores activities that are after the end of the range", () => {
    const activities = [activity("nim", "win", 1), activity("nim", "win", 10)];
    const { points } = computeTrend(activities, defaults, jan(3, 12));
    expect(points.map(({ counts }) => counts.played)).toStrictEqual([1, 0, 0]);
  });

  it("starts a weekly chart at the Monday before `from`, but only counts games from `from` on", () => {
    // Monday Jan 5 and Wednesday Jan 7, with the range starting on Tuesday
    const activities = [activity("nim", "win", 5), activity("nim", "win", 7)];
    const { points } = computeTrend(
      activities,
      { ...defaults, bucket: "week", statistic: "played", from: jan(6).toISOString() },
      jan(8),
    );
    expect(points).toHaveLength(1);
    expect(points[0].start).toBe(jan(5).toISOString());
    expect(points[0].value).toBe(1);
  });

  it("makes a single point when everything happened on one day", () => {
    const activities = [activity("nim", "win", 2, 1), activity("nim", "loss", 2, 20)];
    const { points } = computeTrend(activities, defaults, jan(2, 23));
    expect(points).toHaveLength(1);
    expect(points[0].value).toBe(1);
    expect(points[0].counts).toStrictEqual({ played: 2, wins: 1, losses: 1, draws: 0 });
  });
});

describe("computeTrend statistics", () => {
  const activities = [
    activity("nim", "win", 1),
    activity("nim", "loss", 2),
    activity("nim", "loss", 2, 5),
    activity("guess", "draw", 3),
  ];
  const now = jan(3, 12);

  it("plots losses and draws", () => {
    const losses = computeTrend(activities, { ...defaults, statistic: "losses" }, now);
    expect(losses.points.map(({ value }) => value)).toStrictEqual([0, 2, 0]);
    const draws = computeTrend(activities, { ...defaults, statistic: "draws" }, now);
    expect(draws.points.map(({ value }) => value)).toStrictEqual([0, 0, 1]);
  });

  it("counts a draw in the win rate denominator", () => {
    const { points } = computeTrend(activities, { ...defaults, statistic: "winRate" }, now);
    expect(points.map(({ value }) => value)).toStrictEqual([100, 0, 0]);
  });

  it("adds up games played across weeks when cumulative", () => {
    const weekly = [
      activity("nim", "win", 1),
      activity("nim", "win", 5),
      activity("nim", "loss", 6),
      activity("nim", "win", 13),
    ];
    const { points } = computeTrend(
      weekly,
      { ...defaults, bucket: "week", statistic: "played", cumulative: true },
      jan(14),
    );
    expect(points.map(({ value }) => value)).toStrictEqual([1, 3, 4]);
    expect(points.map(({ counts }) => counts.played)).toStrictEqual([1, 2, 1]);
  });

  it("has no cumulative win rate until the first game, then keeps it through gaps", () => {
    const later = [activity("nim", "win", 3), activity("nim", "loss", 6)];
    const { points } = computeTrend(
      later,
      { ...defaults, statistic: "winRate", cumulative: true, from: jan(1).toISOString() },
      jan(7, 12),
    );
    expect(points.map(({ value }) => value)).toStrictEqual([null, null, 100, 100, 100, 50, 50]);
  });

  it("does not count games before `from` in a cumulative total", () => {
    const { points } = computeTrend(
      [activity("nim", "win", 1), activity("nim", "win", 3)],
      { ...defaults, cumulative: true, from: jan(2).toISOString() },
      jan(3, 12),
    );
    expect(points.map(({ value }) => value)).toStrictEqual([0, 1]);
  });
});

describe("computeTrend as a whole", () => {
  it("does not depend on the order of the activities", () => {
    const activities = [
      activity("nim", "win", 1),
      activity("guess", "loss", 2),
      activity("nim", "draw", 4),
      activity("nim", "win", 4, 9),
    ];
    const query: TrendQuery = { ...defaults, statistic: "winRate", cumulative: true };
    const expected = computeTrend(activities, query, jan(5));
    expect(computeTrend([...activities].reverse(), query, jan(5))).toStrictEqual(expected);
    expect(
      computeTrend([activities[2], activities[0], activities[3], activities[1]], query, jan(5)),
    ).toStrictEqual(expected);
  });

  it("makes points that join end to start and account for every activity", () => {
    const activities = [
      activity("nim", "win", 1),
      activity("nim", "loss", 4, 22),
      activity("guess", "draw", 9),
      activity("nim", "win", 12, 23),
    ];
    for (const bucket of ["day", "week"] as const) {
      const { points } = computeTrend(activities, { ...defaults, bucket }, jan(14));
      points.slice(1).forEach(({ start }, i) => expect(start).toBe(points[i].end));
      const played = points.reduce((sum, { counts }) => sum + counts.played, 0);
      expect(played).toBe(activities.length);
    }
  });

  it("keeps only the most recent weeks of a very long range", () => {
    const old = [activityAt("nim", "win", new Date(Date.UTC(2000, 0, 1)))];
    const { points } = computeTrend(old, { ...defaults, bucket: "week" }, jan(14));
    expect(points).toHaveLength(MAX_TREND_BUCKETS);
    // The last point is the week that contains the end of the range, Monday Jan 12
    expect(points[points.length - 1].start).toBe(jan(12).toISOString());
    expect(new Date(points[1].start).getTime() - new Date(points[0].start).getTime()).toBe(
      7 * DAY_MS,
    );
  });

  it("reports the options it was asked for even when empty", () => {
    const trend = computeTrend([], { ...defaults, statistic: "draws", game: "nim" }, jan(5));
    expect(trend).toStrictEqual({
      statistic: "draws",
      bucket: "day",
      cumulative: false,
      game: "nim",
      points: [],
    });
  });
});

describe("comparePeriods in unusual cases", () => {
  const activities = [
    activity("nim", "win", 2, 1, { moves: 4 }),
    activity("nim", "loss", 5, 1, { moves: 6 }),
    activity("nim", "win", 9, 1, { durationSeconds: 30 }),
  ];
  const iso = (day: number) => jan(day).toISOString();

  it("counts a game in both periods when they overlap", () => {
    const comparison = comparePeriods(activities, {
      aFrom: iso(1),
      aTo: iso(8),
      bFrom: iso(4),
      bTo: iso(11),
    });
    expect(comparison.a.counts.played).toBe(2);
    expect(comparison.b.counts.played).toBe(2);
    expect(comparison.change.counts).toStrictEqual({ played: 0, wins: 0, losses: 0, draws: 0 });
  });

  it("can compare periods of different lengths", () => {
    const comparison = comparePeriods(activities, {
      aFrom: iso(2),
      aTo: iso(3),
      bFrom: iso(1),
      bTo: iso(11),
    });
    expect(comparison.a.counts.played).toBe(1);
    expect(comparison.b.counts.played).toBe(3);
    expect(comparison.change.counts.played).toBe(2);
  });

  it("is all zeros when neither period has a game", () => {
    const comparison = comparePeriods(activities, {
      aFrom: iso(20),
      aTo: iso(21),
      bFrom: iso(22),
      bTo: iso(23),
    });
    expect(comparison.change).toStrictEqual({
      counts: { played: 0, wins: 0, losses: 0, draws: 0 },
      winRate: null,
    });
  });

  it("only reports a metric for the periods that have it", () => {
    const comparison = comparePeriods(activities, {
      aFrom: iso(1),
      aTo: iso(6),
      bFrom: iso(8),
      bTo: iso(10),
    });
    expect(comparison.a.metricAverages).toStrictEqual({ moves: 5 });
    expect(comparison.b.metricAverages).toStrictEqual({ durationSeconds: 30 });
  });

  it("shows no change when the same period is compared with itself", () => {
    const comparison = comparePeriods(activities, {
      aFrom: iso(1),
      aTo: iso(11),
      bFrom: iso(1),
      bTo: iso(11),
    });
    expect(comparison.change.winRate).toBe(0);
    expect(comparison.a).toStrictEqual({ ...comparison.b });
  });
});

describe("describeActivityMetrics in unusual cases", () => {
  it("averages a metric over only the games that reported it, but counts every game in the sample", () => {
    const activities = [
      activity("nim", "win", 1, 1, { moves: 4, durationSeconds: 60 }),
      activity("nim", "loss", 2, 1, { moves: 8 }),
      activity("nim", "win", 3, 1),
    ];
    const info = describeActivityMetrics(activities, activities[0].activityId);
    expect(info?.sampleSize).toBe(3);
    expect(info?.metrics).toStrictEqual([
      { name: "moves", value: 4, average: 6 },
      { name: "durationSeconds", value: 60, average: 60 },
    ]);
  });

  it("has no metrics for an activity that reported none", () => {
    const activities = [activity("nim", "win", 1), activity("nim", "win", 2, 1, { moves: 3 })];
    const info = describeActivityMetrics(activities, activities[0].activityId);
    expect(info?.metrics).toStrictEqual([]);
    expect(info?.sampleSize).toBe(2);
  });

  it("uses the activity itself as the average when it is the only game of its kind", () => {
    const activities = [
      activity("nim", "win", 1, 1, { moves: 4 }),
      activity("guess", "win", 2, 1, { moves: 99 }),
    ];
    const info = describeActivityMetrics(activities, activities[1].activityId);
    expect(info?.sampleSize).toBe(1);
    expect(info?.metrics).toStrictEqual([{ name: "moves", value: 99, average: 99 }]);
  });
});

describe("zTrendQuery", () => {
  it("fills in the defaults", () => {
    expect(zTrendQuery.parse({})).toStrictEqual({
      statistic: "wins",
      bucket: "day",
      cumulative: false,
    });
  });

  it("reads the cumulative flag from text", () => {
    expect(zTrendQuery.parse({ cumulative: "true" }).cumulative).toBe(true);
    expect(zTrendQuery.parse({ cumulative: "false" }).cumulative).toBe(false);
    expect(zTrendQuery.safeParse({ cumulative: "yes" }).success).toBe(false);
    expect(zTrendQuery.safeParse({ cumulative: "1" }).success).toBe(false);
  });

  it("rejects an unknown statistic, bucket, or game", () => {
    expect(zTrendQuery.safeParse({ statistic: "xp" }).success).toBe(false);
    expect(zTrendQuery.safeParse({ bucket: "month" }).success).toBe(false);
    expect(zTrendQuery.safeParse({ game: "chess" }).success).toBe(false);
  });

  it("only accepts date-times that end in Z", () => {
    expect(zTrendQuery.safeParse({ from: "2026-01-01T00:00:00.000Z" }).success).toBe(true);
    expect(zTrendQuery.safeParse({ from: "2026-01-01" }).success).toBe(false);
    expect(zTrendQuery.safeParse({ from: "2026-01-01T00:00:00+02:00" }).success).toBe(false);
  });

  it("needs `from` to be before `to`", () => {
    const at = (day: number) => jan(day).toISOString();
    expect(zTrendQuery.safeParse({ from: at(1), to: at(2) }).success).toBe(true);
    expect(zTrendQuery.safeParse({ from: at(2), to: at(2) }).success).toBe(false);
    expect(zTrendQuery.safeParse({ from: at(3), to: at(2) }).success).toBe(false);
    expect(zTrendQuery.safeParse({ to: at(2) }).success).toBe(true);
  });
});

describe("zComparisonQuery", () => {
  const at = (day: number) => jan(day).toISOString();
  const valid = { aFrom: at(1), aTo: at(2), bFrom: at(2), bTo: at(3) };

  it("accepts two periods, which may overlap", () => {
    expect(zComparisonQuery.safeParse(valid).success).toBe(true);
    expect(zComparisonQuery.safeParse({ ...valid, bFrom: at(1), bTo: at(9) }).success).toBe(true);
    expect(zComparisonQuery.safeParse({ ...valid, game: "nim" }).success).toBe(true);
  });

  it("needs all four times", () => {
    for (const missing of ["aFrom", "aTo", "bFrom", "bTo"] as const) {
      const { [missing]: _removed, ...rest } = valid;
      expect(zComparisonQuery.safeParse(rest).success).toBe(false);
    }
  });

  it("needs each period to end after it starts", () => {
    expect(zComparisonQuery.safeParse({ ...valid, aTo: at(1) }).success).toBe(false);
    expect(zComparisonQuery.safeParse({ ...valid, bTo: at(1) }).success).toBe(false);
  });

  it("rejects an unknown game", () => {
    expect(zComparisonQuery.safeParse({ ...valid, game: "chess" }).success).toBe(false);
  });
});

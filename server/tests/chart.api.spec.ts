import { describe, expect, it } from "vitest";
import supertest, { type Response } from "supertest";
import type {
  ActivityInfo,
  ActivityMetricsInfo,
  PeriodComparison,
  StatisticTrend,
} from "@gamenite/shared";
import { app } from "../src/app.ts";

let response: Response;
const DAY_MS = 24 * 60 * 60 * 1000;

/** An ISO time the given number of days ago */
function daysAgo(days: number): string {
  return new Date(Date.now() - days * DAY_MS).toISOString();
}

/** The sum of one number for every point in a trend */
function total(trend: StatisticTrend, count: "played" | "wins" | "losses" | "draws"): number {
  return trend.points.reduce((sum, point) => sum + point.counts[count], 0);
}

describe("GET /api/profile/:username/trend", () => {
  it("charts the seeded matches one day per point, wins by default", async () => {
    response = await supertest(app).get("/api/profile/user0/trend");
    expect(response.status).toBe(200);
    const trend = response.body as StatisticTrend;
    expect(trend).toMatchObject({ statistic: "wins", bucket: "day", cumulative: false });
    expect(total(trend, "played")).toBe(11);
    expect(total(trend, "wins")).toBe(9);
    // Matches span days 20 down to 9 ago, and day buckets have no gaps
    expect(trend.points.length).toBeGreaterThanOrEqual(12);
    expect(trend.points.reduce((sum, { value }) => sum + (value ?? 0), 0)).toBe(9);
  });

  it("plots a cumulative win rate that ends at the overall win rate", async () => {
    response = await supertest(app).get(
      "/api/profile/user0/trend?statistic=winRate&bucket=week&cumulative=true",
    );
    const trend = response.body as StatisticTrend;
    expect(trend.points.length).toBeLessThanOrEqual(4);
    expect(trend.points[trend.points.length - 1].value).toBeCloseTo((100 * 9) / 11);
  });

  it("can chart one game", async () => {
    response = await supertest(app).get("/api/profile/user0/trend?game=guess");
    const trend = response.body as StatisticTrend;
    expect(trend.game).toBe("guess");
    expect(total(trend, "played")).toBe(2);
    expect(total(trend, "wins")).toBe(1);
  });

  it("has no points for a player who has played nothing", async () => {
    response = await supertest(app).get("/api/profile/user3/trend");
    expect(response.status).toBe(200);
    expect((response.body as StatisticTrend).points).toStrictEqual([]);
  });

  it("rejects bad queries and unknown users", async () => {
    response = await supertest(app).get("/api/profile/user0/trend?statistic=xp");
    expect(response.status).toBe(400);
    response = await supertest(app).get(
      `/api/profile/user0/trend?from=${daysAgo(1)}&to=${daysAgo(5)}`,
    );
    expect(response.status).toBe(400);
    response = await supertest(app).get("/api/profile/nobody/trend");
    expect(response.status).toBe(404);
  });
});

describe("GET /api/profile/:username/compare", () => {
  // Half-day margins keep the seeded matches (whole days ago) clear of the edges.
  // A covers matches 20 through 16 days ago: user0 won 4 of 5.
  // B covers matches 15 through 9 days ago: user0 won 5 of 6.
  const query = new URLSearchParams({
    aFrom: daysAgo(20.5),
    aTo: daysAgo(15.5),
    bFrom: daysAgo(15.5),
    bTo: daysAgo(0),
  });

  it("compares two periods", async () => {
    response = await supertest(app).get(`/api/profile/user0/compare?${query}`);
    expect(response.status).toBe(200);
    const comparison = response.body as PeriodComparison;
    expect(comparison.a.counts).toStrictEqual({ played: 5, wins: 4, losses: 1, draws: 0 });
    expect(comparison.b.counts).toStrictEqual({ played: 6, wins: 5, losses: 1, draws: 0 });
    expect(comparison.change.counts.played).toBe(1);
    expect(comparison.change.winRate).toBeCloseTo((100 * 5) / 6 - (100 * 4) / 5);
    expect(Object.keys(comparison.a.metricAverages).sort()).toStrictEqual([
      "durationSeconds",
      "moves",
    ]);
  });

  it("rejects missing or backwards periods and unknown users", async () => {
    response = await supertest(app).get("/api/profile/user0/compare");
    expect(response.status).toBe(400);
    query.set("bTo", daysAgo(30));
    response = await supertest(app).get(`/api/profile/user0/compare?${query}`);
    expect(response.status).toBe(400);
    query.set("bTo", daysAgo(0));
    response = await supertest(app).get(`/api/profile/nobody/compare?${query}`);
    expect(response.status).toBe(404);
  });
});

describe("activities", () => {
  it("lists a player's activities, most recent first", async () => {
    response = await supertest(app).get("/api/profile/user0/activities");
    expect(response.status).toBe(200);
    const activities = response.body as ActivityInfo[];
    expect(activities).toHaveLength(11);
    const times = activities.map(({ completedAt }) => new Date(completedAt).getTime());
    expect(times).toStrictEqual([...times].sort((a, b) => b - a));

    response = await supertest(app).get("/api/profile/nobody/activities");
    expect(response.status).toBe(404);
  });

  it("describes one activity's metrics next to the player's averages", async () => {
    response = await supertest(app).get("/api/profile/user0/activities");
    const [latest] = response.body as ActivityInfo[];

    response = await supertest(app).get(
      `/api/profile/user0/activities/${encodeURIComponent(latest.activityId)}`,
    );
    expect(response.status).toBe(200);
    const info = response.body as ActivityMetricsInfo;
    expect(info.activity.activityId).toBe(latest.activityId);
    expect(info.metrics.map(({ name }) => name).sort()).toStrictEqual(["durationSeconds", "moves"]);
    // The latest seeded nim game had more moves than the average across nim games
    expect(info.sampleSize).toBe(9);
    expect(info.metrics.find(({ name }) => name === "moves")).toMatchObject({ value: 15 });
  });

  it("rejects activities the player does not have", async () => {
    response = await supertest(app).get("/api/profile/user0/activities/nothing%3Auser0");
    expect(response.status).toBe(404);
    response = await supertest(app).get("/api/profile/nobody/activities/x");
    expect(response.status).toBe(404);
  });

  it("describes how an activity changed the player's statistics", async () => {
    response = await supertest(app).get("/api/profile/user0/activities");
    const sixth = (response.body as ActivityInfo[]).find(
      ({ gameId }) => gameId === "seed-match-06",
    )!;

    response = await supertest(app).get(
      `/api/profile/user0/activities/${encodeURIComponent(sixth.activityId)}`,
    );
    expect(response.status).toBe(200);
    // user0's sixth game, their fifth nim game, was the third win in a row
    expect((response.body as ActivityMetricsInfo).contribution).toMatchObject({
      position: 6,
      gamePosition: 5,
      before: {
        overall: { played: 5, wins: 4, losses: 1, draws: 0 },
        currentWinStreak: 2,
        bestWinStreak: 2,
      },
      after: {
        overall: { played: 6, wins: 5, losses: 1, draws: 0 },
        currentWinStreak: 3,
        bestWinStreak: 3,
      },
      unlocked: [{ id: "hot-streak" }],
    });
  });

  it("ends the latest activity's contribution at the player's current statistics", async () => {
    response = await supertest(app).get("/api/profile/user0/activities");
    const [latest] = response.body as ActivityInfo[];

    response = await supertest(app).get(
      `/api/profile/user0/activities/${encodeURIComponent(latest.activityId)}`,
    );
    const { contribution } = response.body as ActivityMetricsInfo;
    expect(contribution).toMatchObject({
      position: 11,
      gamePosition: 9,
      after: {
        overall: { played: 11, wins: 9, losses: 2, draws: 0 },
        currentWinStreak: 4,
        bestWinStreak: 4,
      },
      // Every achievement this game could unlock was already unlocked
      unlocked: [],
    });
  });
});

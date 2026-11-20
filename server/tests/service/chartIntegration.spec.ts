import { describe, expect, it } from "vitest";
import supertest from "supertest";
import type {
  ActivityInfo,
  ActivityMetricsInfo,
  PeriodComparison,
  ProfileInfo,
  StatisticTrend,
} from "@gamenite/shared";
import { app } from "../../src/app.ts";
import type { UserWithId } from "../../src/types.ts";
import { getUserByUsername } from "../../src/services/auth.service.ts";
import { bucketStart } from "../../src/services/chart.service.ts";
import { createGame, joinGame, startGame, updateGame } from "../../src/services/game.service.ts";

const DAY_MS = 24 * 60 * 60 * 1000;

// One of the examples users. user3, user4, and user5 have never played
async function user(username: string): Promise<UserWithId> {
  const found = await getUserByUsername(username);
  if (!found) throw new Error(`Missing test user ${username}`);
  return found;
}

// Plays a whole Nim game where `loser` is forced to take the last object
async function playNim(loser: UserWithId, winner: UserWithId) {
  const game = await createGame(loser, "nim", new Date());
  await joinGame(game.gameId, winner);
  await startGame(game.gameId, loser);
  for (let move = 0; move < 7; move++) {
    await updateGame(game.gameId, move % 2 === 0 ? loser : winner, 3);
  }
  return game.gameId;
}

// An ISO time the given number of days from now (negative for the past)
function daysFromNow(days: number): string {
  return new Date(Date.now() + days * DAY_MS).toISOString();
}

async function trendOf(username: string, query = ""): Promise<StatisticTrend> {
  const response = await supertest(app).get(`/api/profile/${username}/trend${query}`);
  expect(response.status).toBe(200);
  return response.body as StatisticTrend;
}

async function activitiesOf(username: string): Promise<ActivityInfo[]> {
  const response = await supertest(app).get(`/api/profile/${username}/activities`);
  expect(response.status).toBe(200);
  return response.body as ActivityInfo[];
}

// The sum of the outcomes of every point in a trend
function totals(trend: StatisticTrend) {
  const sum = (count: "played" | "wins" | "losses" | "draws") =>
    trend.points.reduce((total, point) => total + point.counts[count], 0);
  return { played: sum("played"), wins: sum("wins"), losses: sum("losses"), draws: sum("draws") };
}

describe("Charts after real games are played", () => {
  it("has nothing to chart for a player until a game finishes", async () => {
    const [loser, winner] = [await user("user3"), await user("user4")];
    expect((await trendOf("user4")).points).toStrictEqual([]);

    // A game that has started but not finished is not an activity yet
    const game = await createGame(loser, "nim", new Date());
    await joinGame(game.gameId, winner);
    await startGame(game.gameId, loser);
    await updateGame(game.gameId, loser, 3);
    expect((await trendOf("user4")).points).toStrictEqual([]);
    expect(await activitiesOf("user4")).toStrictEqual([]);
  });

  it("charts a win for the winner and a loss for the loser", async () => {
    const [loser, winner] = [await user("user3"), await user("user4")];
    await playNim(loser, winner);

    const winnerTrend = await trendOf("user4");
    expect(totals(winnerTrend)).toStrictEqual({ played: 1, wins: 1, losses: 0, draws: 0 });
    const loserTrend = await trendOf("user3", "?statistic=losses");
    expect(totals(loserTrend)).toStrictEqual({ played: 1, wins: 0, losses: 1, draws: 0 });

    // The game falls in the UTC day it finished
    const [recorded] = await activitiesOf("user4");
    const day = bucketStart(new Date(recorded.completedAt), "day").toISOString();
    expect(winnerTrend.points[winnerTrend.points.length - 1].start).toBe(day);
    expect(winnerTrend.points[winnerTrend.points.length - 1].value).toBe(1);
  });

  it("follows the win rate as games are won and lost", async () => {
    const [first, second] = [await user("user3"), await user("user4")];
    await playNim(first, second);
    await playNim(second, first);
    await playNim(first, second);

    const rate = await trendOf("user4", "?statistic=winRate&cumulative=true");
    expect(rate.points[rate.points.length - 1].value).toBeCloseTo((100 * 2) / 3);
    const draws = await trendOf("user4", "?statistic=draws");
    expect(totals(draws).draws).toBe(0);
  });

  it("charts a new game next to the seeded ones for the same player", async () => {
    const [winner, loser] = [await user("user0"), await user("user3")];
    await playNim(loser, winner);

    const trend = await trendOf("user0", "?statistic=played&cumulative=true");
    // 11 seeded matches plus the new one
    expect(totals(trend)).toStrictEqual({ played: 12, wins: 10, losses: 2, draws: 0 });
    expect(trend.points[trend.points.length - 1].value).toBe(12);
    // The chart now runs from the first seeded match to today without gaps
    expect(trend.points.length).toBeGreaterThanOrEqual(21);
  });

  it("agrees with the statistics on the profile", async () => {
    const [winner, loser] = [await user("user0"), await user("user3")];
    await playNim(loser, winner);
    await playNim(winner, loser);

    const profile = (await supertest(app).get("/api/profile/user0")).body as ProfileInfo;
    const trend = await trendOf("user0", "?statistic=played");
    expect(totals(trend)).toStrictEqual(profile.statistics.overall);
  });

  it("agrees with the statistics for one game", async () => {
    const [winner, loser] = [await user("user0"), await user("user3")];
    await playNim(loser, winner);

    const profile = (await supertest(app).get("/api/profile/user0")).body as ProfileInfo;
    const nim = await trendOf("user0", "?game=nim");
    expect(totals(nim)).toStrictEqual(profile.statistics.byGame.nim);
    const guess = await trendOf("user0", "?game=guess");
    expect(totals(guess)).toStrictEqual(profile.statistics.byGame.guess);
  });
});

describe("Comparisons after real games are played", () => {
  it("puts a new game in the recent period and has no win rate change from an empty one", async () => {
    const [loser, winner] = [await user("user3"), await user("user4")];
    await playNim(loser, winner);

    const query = new URLSearchParams({
      aFrom: daysFromNow(-3),
      aTo: daysFromNow(-1),
      bFrom: daysFromNow(-1),
      bTo: daysFromNow(1),
    });
    const response = await supertest(app).get(`/api/profile/user4/compare?${query}`);
    expect(response.status).toBe(200);
    const comparison = response.body as PeriodComparison;
    expect(comparison.a.counts.played).toBe(0);
    expect(comparison.b.counts).toStrictEqual({ played: 1, wins: 1, losses: 0, draws: 0 });
    expect(comparison.b.winRate).toBe(100);
    expect(comparison.change.winRate).toBeNull();
    expect(comparison.change.counts.played).toBe(1);
  });

  it("does not average a metric that the new games never report", async () => {
    // Seeded matches report moves, but games played for real only report how long they took
    const [winner, loser] = [await user("user0"), await user("user3")];
    await playNim(loser, winner);

    const query = new URLSearchParams({
      aFrom: daysFromNow(-21),
      aTo: daysFromNow(-8),
      bFrom: daysFromNow(-1),
      bTo: daysFromNow(1),
    });
    const response = await supertest(app).get(`/api/profile/user0/compare?${query}`);
    const comparison = response.body as PeriodComparison;
    expect(comparison.a.counts.played).toBe(11);
    expect(Object.keys(comparison.a.metricAverages)).toContain("moves");
    expect(comparison.b.counts.played).toBe(1);
    expect(Object.keys(comparison.b.metricAverages)).toStrictEqual(["durationSeconds"]);
  });
});

describe("Activity results after real games are played", () => {
  it("lists the newest game first and charts its metrics against the player's average", async () => {
    const [first, second] = [await user("user3"), await user("user4")];
    await playNim(first, second);
    const gameId = await playNim(second, first);

    const [latest, earlier] = await activitiesOf("user4");
    expect(latest.gameId).toBe(gameId);
    expect(new Date(latest.completedAt).getTime()).toBeGreaterThanOrEqual(
      new Date(earlier.completedAt).getTime(),
    );

    const response = await supertest(app).get(
      `/api/profile/user4/activities/${encodeURIComponent(latest.activityId)}`,
    );
    expect(response.status).toBe(200);
    const info = response.body as ActivityMetricsInfo;
    expect(info.activity.outcome).toBe("loss");
    expect(info.sampleSize).toBe(2);
    expect(info.metrics.map(({ name }) => name)).toStrictEqual(["durationSeconds"]);
  });

  it("does not let a player read the activity of another player", async () => {
    const [loser, winner] = [await user("user3"), await user("user4")];
    await playNim(loser, winner);
    const [theirs] = await activitiesOf("user4");

    // The id belongs to user4, so user3 has no such activity
    const response = await supertest(app).get(
      `/api/profile/user3/activities/${encodeURIComponent(theirs.activityId)}`,
    );
    expect(response.status).toBe(404);
  });
});

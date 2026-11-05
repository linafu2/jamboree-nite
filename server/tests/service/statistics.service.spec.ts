import { describe, expect, it } from "vitest";
import type { ActivityInfo, ActivityOutcome, GameKey } from "@gamenite/shared";
import {
  applyActivity,
  computeStatistics,
  emptyStatistics,
} from "../../src/services/statistics.service.ts";

/** An activity completed on the given day of January 2026 */
function activity(type: GameKey, outcome: ActivityOutcome, day: number): ActivityInfo {
  return {
    activityId: `game${day}:user`,
    gameId: `game${day}`,
    type,
    outcome,
    metrics: {},
    opponents: [],
    startedAt: new Date(Date.UTC(2026, 0, day, 0)),
    completedAt: new Date(Date.UTC(2026, 0, day, 1)),
  };
}

describe("computeStatistics", () => {
  it("is all zeros with no activities", () => {
    expect(computeStatistics([])).toStrictEqual(emptyStatistics());
    expect(computeStatistics([]).lastActivityAt).toBeNull();
  });

  it("counts outcomes overall and for each game", () => {
    const stats = computeStatistics([
      activity("nim", "win", 1),
      activity("nim", "loss", 2),
      activity("guess", "draw", 3),
      activity("guess", "win", 4),
      activity("nim", "win", 5),
    ]);
    expect(stats.overall).toStrictEqual({ played: 5, wins: 3, losses: 1, draws: 1 });
    expect(stats.byGame.nim).toStrictEqual({ played: 3, wins: 2, losses: 1, draws: 0 });
    expect(stats.byGame.guess).toStrictEqual({ played: 2, wins: 1, losses: 0, draws: 1 });
  });

  it("tracks the current and best win streak", () => {
    const stats = computeStatistics(
      ["win", "win", "loss", "win", "win", "win", "draw", "win"].map((outcome, i) =>
        activity("nim", outcome as ActivityOutcome, i + 1),
      ),
    );
    expect(stats.bestWinStreak).toBe(3);
    expect(stats.currentWinStreak).toBe(1);
  });

  it("resets the current streak but keeps the best on a loss or draw", () => {
    const wins = [1, 2, 3].map((day) => activity("nim", "win", day));
    expect(computeStatistics([...wins, activity("nim", "loss", 4)])).toMatchObject({
      currentWinStreak: 0,
      bestWinStreak: 3,
    });
    expect(computeStatistics([...wins, activity("guess", "draw", 4)])).toMatchObject({
      currentWinStreak: 0,
      bestWinStreak: 3,
    });
  });

  it("does not depend on the order the activities are given in", () => {
    const inOrder = [
      activity("nim", "win", 1),
      activity("nim", "win", 2),
      activity("nim", "loss", 3),
      activity("guess", "win", 4),
    ];
    const expected = computeStatistics(inOrder);
    expect(computeStatistics([...inOrder].reverse())).toStrictEqual(expected);
    expect(computeStatistics([inOrder[2], inOrder[0], inOrder[3], inOrder[1]])).toStrictEqual(
      expected,
    );
  });

  it("reports when the latest activity finished", () => {
    const stats = computeStatistics([activity("nim", "win", 9), activity("nim", "loss", 2)]);
    expect(stats.lastActivityAt).toStrictEqual(new Date(Date.UTC(2026, 0, 9, 1)));
  });
});

describe("applyActivity", () => {
  it("does not modify the statistics it is given", () => {
    const before = emptyStatistics();
    const after = applyActivity(before, activity("nim", "win", 1));
    expect(before).toStrictEqual(emptyStatistics());
    expect(after.overall.wins).toBe(1);
  });
});

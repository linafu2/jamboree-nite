import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  ACHIEVEMENT_CATALOG,
  type AchievementDefinition,
  type AchievementStatus,
  type ActivityInfo,
  type ActivityOutcome,
  type GameKey,
} from "@gamenite/shared";
import {
  evaluateAchievements,
  getRecordedProgress,
  incrementAchievementProgress,
  measureProgress,
  recordAchievementProgress,
} from "../../src/services/achievement.service.ts";
import { computeStatistics } from "../../src/services/statistics.service.ts";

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

/** The given outcomes, one per day from the first of January 2026 */
function matches(outcomes: ActivityOutcome[]): ActivityInfo[] {
  return outcomes.map((outcome, i) => activity("nim", outcome, i + 1));
}

/** The status of one achievement in the catalog, by name */
function statusOf(statuses: AchievementStatus[], name: string): AchievementStatus {
  const status = statuses.find(({ definition }) => definition.name === name);
  if (!status) throw new Error(`No achievement ${name}`);
  return status;
}

const twoWins: AchievementDefinition = {
  id: "two-wins",
  name: "Two wins",
  description: "Win twice",
  icon: "2",
  condition: { metric: "wins", target: 2 },
};

const twoNimWins: AchievementDefinition = {
  id: "two-nim-wins",
  name: "Two Nim wins",
  description: "Win Nim twice",
  icon: "2",
  condition: { metric: "wins", game: "nim", target: 2 },
};

describe("measureProgress", () => {
  const stats = computeStatistics([
    activity("nim", "win", 1),
    activity("nim", "win", 2),
    activity("guess", "loss", 3),
    activity("guess", "draw", 4),
  ]);

  it("reads overall counts", () => {
    expect(measureProgress({ metric: "played", target: 1 }, stats)).toBe(4);
    expect(measureProgress({ metric: "wins", target: 1 }, stats)).toBe(2);
    expect(measureProgress({ metric: "losses", target: 1 }, stats)).toBe(1);
    expect(measureProgress({ metric: "draws", target: 1 }, stats)).toBe(1);
  });

  it("reads counts within one game", () => {
    expect(measureProgress({ metric: "wins", game: "nim", target: 1 }, stats)).toBe(2);
    expect(measureProgress({ metric: "wins", game: "guess", target: 1 }, stats)).toBe(0);
    expect(measureProgress({ metric: "played", game: "guess", target: 1 }, stats)).toBe(2);
  });

  it("is 0 for a game that was never played", () => {
    const nimOnly = computeStatistics([activity("nim", "win", 1)]);
    expect(measureProgress({ metric: "played", game: "guess", target: 1 }, nimOnly)).toBe(0);
  });

  it("reads the best win streak", () => {
    expect(measureProgress({ metric: "bestWinStreak", target: 1 }, stats)).toBe(2);
  });
});

describe("evaluateAchievements", () => {
  it("has every achievement locked at zero for a player with nothing to show", () => {
    const statuses = evaluateAchievements([]);
    expect(statuses.map(({ definition }) => definition)).toStrictEqual(ACHIEVEMENT_CATALOG);
    for (const { progress } of statuses) {
      expect(progress.progress).toBe(0);
      expect(progress.unlockedAt).toBeNull();
    }
  });

  it("reports progress without unlocking before the target is reached", () => {
    const [status] = evaluateAchievements([activity("nim", "win", 1)], [], [twoWins]);
    expect(status.progress).toStrictEqual({
      achievementId: "two-wins",
      progress: 1,
      unlockedAt: null,
    });
  });

  it("unlocks at the completion time of the activity that reached the target", () => {
    const [status] = evaluateAchievements(
      [activity("nim", "win", 1), activity("nim", "loss", 2), activity("nim", "win", 3)],
      [],
      [twoWins],
    );
    expect(status.progress.progress).toBe(2);
    expect(status.progress.unlockedAt).toStrictEqual(new Date(Date.UTC(2026, 0, 3, 1)));
  });

  it("unlocks only once, keeping the first unlock time as progress keeps growing", () => {
    const [status] = evaluateAchievements(
      [1, 2, 3, 4].map((day) => activity("nim", "win", day)),
      [],
      [twoWins],
    );
    expect(status.progress.progress).toBe(4);
    expect(status.progress.unlockedAt).toStrictEqual(new Date(Date.UTC(2026, 0, 2, 1)));
  });

  it("does not depend on the order the activities are given in", () => {
    const activities = [1, 2, 3].map((day) => activity("nim", "win", day));
    expect(evaluateAchievements([...activities].reverse(), [], [twoWins])).toStrictEqual(
      evaluateAchievements(activities, [], [twoWins]),
    );
  });

  it("counts only the achievement's game when it names one", () => {
    const [status] = evaluateAchievements(
      [activity("guess", "win", 1), activity("guess", "win", 2), activity("nim", "win", 3)],
      [],
      [twoNimWins],
    );
    expect(status.progress.progress).toBe(1);
    expect(status.progress.unlockedAt).toBeNull();
  });

  describe("First Win", () => {
    it("unlocks with the first win, whatever game it is in", () => {
      const statuses = evaluateAchievements([
        activity("guess", "loss", 1),
        activity("guess", "draw", 2),
        activity("guess", "win", 3),
      ]);
      expect(statusOf(statuses, "First Win").progress).toMatchObject({
        progress: 1,
        unlockedAt: new Date(Date.UTC(2026, 0, 3, 1)),
      });
    });

    it("stays locked until the player wins a match", () => {
      const statuses = evaluateAchievements(matches(["loss", "draw", "loss"]));
      expect(statusOf(statuses, "First Win").progress).toMatchObject({
        progress: 0,
        unlockedAt: null,
      });
    });
  });

  describe("Hot Streak", () => {
    it("unlocks at the third win in a row", () => {
      const statuses = evaluateAchievements(matches(["loss", "win", "win", "win", "loss"]));
      expect(statusOf(statuses, "Hot Streak").progress).toMatchObject({
        progress: 3,
        unlockedAt: new Date(Date.UTC(2026, 0, 4, 1)),
      });
    });

    it("is not unlocked by three wins that were interrupted", () => {
      for (const interruption of ["loss", "draw"] as const) {
        const statuses = evaluateAchievements(
          matches(["win", "win", interruption, "win", "win", interruption, "win"]),
        );
        expect(statusOf(statuses, "Hot Streak").progress).toMatchObject({
          progress: 2,
          unlockedAt: null,
        });
      }
    });

    it("counts a streak across different games", () => {
      const statuses = evaluateAchievements([
        activity("nim", "win", 1),
        activity("guess", "win", 2),
        activity("nim", "win", 3),
      ]);
      expect(statusOf(statuses, "Hot Streak").progress.unlockedAt).not.toBeNull();
    });

    it("stays unlocked after the streak is broken", () => {
      const statuses = evaluateAchievements(matches(["win", "win", "win", "loss", "loss"]));
      expect(statusOf(statuses, "Hot Streak").progress).toMatchObject({
        progress: 3,
        unlockedAt: new Date(Date.UTC(2026, 0, 3, 1)),
      });
    });
  });

  describe("Veteran", () => {
    it("is not unlocked by 24 matches of any outcome", () => {
      const outcomes: ActivityOutcome[] = ["win", "loss", "draw"];
      const statuses = evaluateAchievements(
        matches(Array.from({ length: 24 }, (_, i) => outcomes[i % 3])),
      );
      expect(statusOf(statuses, "Veteran").progress).toMatchObject({
        progress: 24,
        unlockedAt: null,
      });
    });

    it("unlocks with the 25th match, even a loss", () => {
      const statuses = evaluateAchievements(
        matches(Array.from({ length: 26 }, (_, i) => (i % 2 === 0 ? "loss" : "draw"))),
      );
      expect(statusOf(statuses, "Veteran").progress).toMatchObject({
        progress: 26,
        unlockedAt: new Date(Date.UTC(2026, 0, 25, 1)),
      });
    });
  });

  describe("achievements that other features report", () => {
    it("start at zero, and do not come from match results", () => {
      const statuses = evaluateAchievements(matches(Array.from({ length: 30 }, () => "win")));
      for (const name of ["Social Butterfly", "Winner", "Customizer"]) {
        expect(statusOf(statuses, name).progress).toMatchObject({ progress: 0, unlockedAt: null });
      }
    });

    it("use the progress that was recorded for them", () => {
      const unlockedAt = new Date(Date.UTC(2026, 1, 2)).toISOString();
      const statuses = evaluateAchievements(
        [],
        [
          { userId: "u", achievementId: "social-butterfly", progress: 3 },
          { userId: "u", achievementId: "winner", progress: 1, unlockedAt },
        ],
      );
      expect(statusOf(statuses, "Social Butterfly").progress).toStrictEqual({
        achievementId: "social-butterfly",
        progress: 3,
        unlockedAt: null,
      });
      expect(statusOf(statuses, "Winner").progress).toStrictEqual({
        achievementId: "winner",
        progress: 1,
        unlockedAt: new Date(unlockedAt),
      });
      expect(statusOf(statuses, "Customizer").progress.progress).toBe(0);
    });
  });
});

describe("recordAchievementProgress", () => {
  it("saves progress below the target without unlocking", async () => {
    const userId = randomUUID().toString();
    expect(await recordAchievementProgress(userId, "social-butterfly", 4)).toBe(false);
    expect(await getRecordedProgress(userId)).toStrictEqual([
      { userId, achievementId: "social-butterfly", progress: 4 },
    ]);
  });

  it("unlocks when the progress reaches the target, at the time given", async () => {
    const userId = randomUUID().toString();
    const at = new Date(Date.UTC(2026, 2, 1));
    await recordAchievementProgress(userId, "social-butterfly", 4);
    expect(await recordAchievementProgress(userId, "social-butterfly", 5, at)).toBe(true);
    expect(await getRecordedProgress(userId)).toStrictEqual([
      { userId, achievementId: "social-butterfly", progress: 5, unlockedAt: at.toISOString() },
    ]);
  });

  it("unlocks only once, keeping the first unlock time", async () => {
    const userId = randomUUID().toString();
    const first = new Date(Date.UTC(2026, 2, 1));
    await recordAchievementProgress(userId, "social-butterfly", 5, first);
    expect(await recordAchievementProgress(userId, "social-butterfly", 6, new Date())).toBe(false);
    const [record] = await getRecordedProgress(userId);
    expect(record).toMatchObject({ progress: 6, unlockedAt: first.toISOString() });
  });

  it("stays unlocked if the progress later goes down", async () => {
    const userId = randomUUID().toString();
    const at = new Date(Date.UTC(2026, 2, 1));
    await recordAchievementProgress(userId, "social-butterfly", 5, at);
    await recordAchievementProgress(userId, "social-butterfly", 2);
    const [record] = await getRecordedProgress(userId);
    expect(record).toMatchObject({ progress: 2, unlockedAt: at.toISOString() });
  });

  it("keeps each player's progress separate", async () => {
    const [a, b] = [randomUUID().toString(), randomUUID().toString()];
    await recordAchievementProgress(a, "winner", 1);
    await recordAchievementProgress(b, "social-butterfly", 2);
    expect((await getRecordedProgress(a)).map((r) => r.achievementId)).toStrictEqual(["winner"]);
    expect((await getRecordedProgress(b)).map((r) => r.achievementId)).toStrictEqual([
      "social-butterfly",
    ]);
  });

  it("refuses an achievement that is not in the catalog", async () => {
    await expect(recordAchievementProgress("someone", "no-such-thing", 1)).rejects.toThrow(
      "No achievement no-such-thing",
    );
  });
});

describe("incrementAchievementProgress", () => {
  it("adds to the recorded progress, starting from zero", async () => {
    const userId = randomUUID().toString();
    await incrementAchievementProgress(userId, "social-butterfly");
    await incrementAchievementProgress(userId, "social-butterfly", 2);
    const [record] = await getRecordedProgress(userId);
    expect(record.progress).toBe(3);
  });

  it("unlocks on the increment that reaches the target", async () => {
    const userId = randomUUID().toString();
    for (let i = 1; i <= 4; i++) {
      expect(await incrementAchievementProgress(userId, "social-butterfly")).toBe(false);
    }
    expect(await incrementAchievementProgress(userId, "social-butterfly")).toBe(true);
    expect(await incrementAchievementProgress(userId, "social-butterfly")).toBe(false);
  });

  it("unlocks Winner with the first tournament win", async () => {
    const userId = randomUUID().toString();
    expect(await incrementAchievementProgress(userId, "winner")).toBe(true);
    const statuses = evaluateAchievements([], await getRecordedProgress(userId));
    expect(statusOf(statuses, "Winner").progress.unlockedAt).not.toBeNull();
  });
});

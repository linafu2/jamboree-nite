import { describe, expect, it } from "vitest";
import type { GameRecord } from "../../src/models.ts";
import { ActivityRepo } from "../../src/repository.ts";
import { getUserByUsername } from "../../src/services/auth.service.ts";
import { getActivities, recordGameActivities } from "../../src/services/activity.service.ts";
import { applyActivity, emptyStatistics } from "../../src/services/statistics.service.ts";

const MINUTE = 60 * 1000;

/** A finished two-player game between two example users, with the given start time if any */
async function gameBetween(overrides: Partial<GameRecord> = {}): Promise<GameRecord> {
  const players = [
    (await getUserByUsername("user3"))!.userId,
    (await getUserByUsername("user4"))!.userId,
  ];
  return {
    type: "nim",
    done: true,
    chat: "chat",
    players,
    createdAt: new Date(Date.UTC(2026, 0, 1, 12, 0)).toISOString(),
    createdBy: players[0],
    ...overrides,
  };
}

const RESULTS = [
  { outcome: "win" as const, metrics: {} },
  { outcome: "loss" as const, metrics: {} },
];

describe("recordGameActivities", () => {
  it("refuses a game whose results do not match its players, and records nothing", async () => {
    const game = await gameBetween();
    const before = (await ActivityRepo.getAllKeys()).length;
    await expect(recordGameActivities("g1", game, RESULTS.slice(0, 1), new Date())).rejects.toThrow(
      "game g1 has 1 results for 2 players",
    );
    await expect(
      recordGameActivities("g1", game, [...RESULTS, ...RESULTS], new Date()),
    ).rejects.toThrow("game g1 has 4 results for 2 players");
    expect((await ActivityRepo.getAllKeys()).length).toBe(before);
  });

  it("measures the duration from when the game started", async () => {
    const startedAt = new Date(Date.UTC(2026, 0, 1, 12, 30));
    const game = await gameBetween({ startedAt: startedAt.toISOString() });
    await recordGameActivities("g2", game, RESULTS, new Date(startedAt.getTime() + 90 * 1000));
    const [activity] = await getActivities(game.players[0]);
    expect(activity.metrics.durationSeconds).toBe(90);
    expect(activity.startedAt).toStrictEqual(startedAt);
  });

  it("measures from when the game was created if it never recorded a start", async () => {
    const game = await gameBetween();
    await recordGameActivities("g3", game, RESULTS, new Date(Date.UTC(2026, 0, 1, 12, 5)));
    const [activity] = await getActivities(game.players[1]);
    expect(activity.metrics.durationSeconds).toBe(5 * 60);
    expect(activity.startedAt).toStrictEqual(new Date(game.createdAt));
  });

  it("never records a negative duration, even if the clocks disagree", async () => {
    const game = await gameBetween();
    await recordGameActivities("g4", game, RESULTS, new Date(Date.parse(game.createdAt) - MINUTE));
    const [activity] = await getActivities(game.players[0]);
    expect(activity.metrics.durationSeconds).toBe(0);
  });

  it("records each player's own outcome, opponents and result metrics", async () => {
    const game = await gameBetween();
    await recordGameActivities(
      "g5",
      game,
      [
        { outcome: "win", metrics: { offBy: 1 } },
        { outcome: "loss", metrics: { offBy: 9 } },
      ],
      new Date(),
    );
    const [first] = await getActivities(game.players[0]);
    const [second] = await getActivities(game.players[1]);
    expect(first).toMatchObject({ outcome: "win", metrics: { offBy: 1 } });
    expect(first.opponents.map(({ username }) => username)).toStrictEqual(["user4"]);
    expect(second).toMatchObject({ outcome: "loss", metrics: { offBy: 9 } });
    expect(second.opponents.map(({ username }) => username)).toStrictEqual(["user3"]);
  });
});

describe("applyActivity", () => {
  const at = (hour: number) => new Date(Date.UTC(2026, 0, 1, hour));

  it("keeps the latest finish time even when an earlier activity is added afterwards", () => {
    let stats = applyActivity(emptyStatistics(), {
      type: "nim",
      outcome: "win",
      completedAt: at(9),
    });
    stats = applyActivity(stats, { type: "nim", outcome: "win", completedAt: at(5) });
    expect(stats.lastActivityAt).toStrictEqual(at(9));
    stats = applyActivity(stats, { type: "guess", outcome: "loss", completedAt: at(12) });
    expect(stats.lastActivityAt).toStrictEqual(at(12));
  });
});

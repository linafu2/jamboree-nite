import { describe, expect, it, vi } from "vitest";
import supertest from "supertest";
import type { ActivityHistoryPage, ProfileInfo } from "@gamenite/shared";
import { app } from "../../src/app.ts";
import type { UserWithId } from "../../src/types.ts";
import { ActivityRepo, GameRepo } from "../../src/repository.ts";
import { getUserByUsername } from "../../src/services/auth.service.ts";
import { activityKey, getActivities } from "../../src/services/activity.service.ts";
import {
  createGame,
  joinGame,
  recordUnrecordedGames,
  startGame,
  updateGame,
} from "../../src/services/game.service.ts";

/** One of the example users, who all start with no activity except user0, user1, and user2 */
async function user(username: string): Promise<UserWithId> {
  const found = await getUserByUsername(username);
  if (!found) throw new Error(`Missing test user ${username}`);
  return found;
}

/** A started two-player game between two users, whose first player is `first` */
async function startedGame(type: "nim" | "guess", first: UserWithId, second: UserWithId) {
  const game = await createGame(first, type, new Date());
  await joinGame(game.gameId, second);
  await startGame(game.gameId, first);
  return game.gameId;
}

/** Plays Nim by always taking three, so that `first` is forced to take the last of 21 objects */
async function playNimToTheEnd(gameId: string, first: UserWithId, second: UserWithId) {
  for (let move = 0; move < 7; move++) {
    await updateGame(gameId, move % 2 === 0 ? first : second, 3);
  }
}

describe("Recording finished games as activities", () => {
  it("records nothing while a game is still being played", async () => {
    const [first, second] = [await user("user3"), await user("user4")];
    const gameId = await startedGame("nim", first, second);
    await updateGame(gameId, first, 3);

    expect(await getActivities(first.userId)).toStrictEqual([]);
    expect(await getActivities(second.userId)).toStrictEqual([]);
  });

  it("records a finished Nim game for both players, from their own side", async () => {
    const [first, second] = [await user("user3"), await user("user4")];
    const gameId = await startedGame("nim", first, second);
    await playNimToTheEnd(gameId, first, second);

    const [mine] = await getActivities(first.userId);
    expect(mine).toMatchObject({
      activityId: `${gameId}:${first.userId}`,
      gameId,
      type: "nim",
      outcome: "loss",
      opponents: [{ username: "user4" }],
    });
    expect(mine.completedAt.getTime()).toBeGreaterThanOrEqual(mine.startedAt.getTime());
    expect(Object.keys(mine.metrics)).toStrictEqual(["durationSeconds"]);

    const [theirs] = await getActivities(second.userId);
    expect(theirs).toMatchObject({ outcome: "win", opponents: [{ username: "user3" }] });
  });

  it("records the time between starting and finishing as the duration", async () => {
    const [first, second] = [await user("user3"), await user("user4")];
    const gameId = await startedGame("nim", first, second);
    const game = await GameRepo.get(gameId);
    await GameRepo.set(gameId, {
      ...game,
      startedAt: new Date(Date.now() - 90_000).toISOString(),
    });
    await playNimToTheEnd(gameId, first, second);

    const [activity] = await getActivities(first.userId);
    expect(activity.metrics.durationSeconds).toBeGreaterThanOrEqual(90);
    expect(activity.metrics.durationSeconds).toBeLessThan(120);
  });

  it("records the winner and how far off each guess was in the guessing game", async () => {
    const [first, second] = [await user("user3"), await user("user4")];
    const gameId = await startedGame("guess", first, second);
    // The secret is random, so replace it with one we know
    const game = await GameRepo.get(gameId);
    await GameRepo.set(gameId, { ...game, state: { secret: 50, guesses: [null, null] } });
    await updateGame(gameId, first, 40);
    expect(await getActivities(first.userId)).toStrictEqual([]);
    await updateGame(gameId, second, 52);

    const [mine] = await getActivities(first.userId);
    expect(mine).toMatchObject({ type: "guess", outcome: "loss" });
    expect(mine.metrics.offBy).toBe(10);
    const [theirs] = await getActivities(second.userId);
    expect(theirs).toMatchObject({ outcome: "win" });
    expect(theirs.metrics.offBy).toBe(2);
  });

  it("records a draw for players tied for the closest guess", async () => {
    const [first, second] = [await user("user3"), await user("user4")];
    const gameId = await startedGame("guess", first, second);
    const game = await GameRepo.get(gameId);
    await GameRepo.set(gameId, { ...game, state: { secret: 50, guesses: [null, null] } });
    await updateGame(gameId, first, 45);
    await updateGame(gameId, second, 55);

    expect((await getActivities(first.userId))[0].outcome).toBe("draw");
    expect((await getActivities(second.userId))[0].outcome).toBe("draw");
  });

  it("adds to the history a player already has, and does not double-count", async () => {
    const [first, second] = [await user("user0"), await user("user1")];
    const before = (await getActivities(first.userId)).length;
    const gameId = await startedGame("nim", first, second);
    await playNimToTheEnd(gameId, first, second);
    expect(await getActivities(first.userId)).toHaveLength(before + 1);

    // Moves in a finished game are rejected, so it cannot be recorded again
    await expect(updateGame(gameId, first, 1)).rejects.toThrow("invalid move");
    expect(await getActivities(first.userId)).toHaveLength(before + 1);
  });
});

describe("Catching up on finished games that were not recorded", () => {
  it("stamps a finished game with the time it finished, matching its activities", async () => {
    const [first, second] = [await user("user3"), await user("user4")];
    const gameId = await startedGame("nim", first, second);
    expect((await GameRepo.get(gameId)).completedAt).toBeUndefined();
    await playNimToTheEnd(gameId, first, second);

    const { completedAt } = await GameRepo.get(gameId);
    expect(completedAt).toBeDefined();
    expect((await getActivities(first.userId))[0].completedAt.toISOString()).toBe(completedAt);
    expect((await getActivities(second.userId))[0].completedAt.toISOString()).toBe(completedAt);
  });

  it("still saves the winning move when recording fails, and records it later", async () => {
    const [first, second] = [await user("user3"), await user("user4")];
    const gameId = await startedGame("nim", first, second);
    for (let move = 0; move < 6; move++) {
      await updateGame(gameId, move % 2 === 0 ? first : second, 3);
    }

    const failure = vi.spyOn(ActivityRepo, "set").mockRejectedValue(new Error("database down"));
    const quiet = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await expect(updateGame(gameId, first, 3)).resolves.toBeDefined();
    failure.mockRestore();
    quiet.mockRestore();

    expect((await GameRepo.get(gameId)).done).toBe(true);
    expect(await getActivities(first.userId)).toStrictEqual([]);

    expect(await recordUnrecordedGames()).toBe(1);
    expect((await getActivities(first.userId))[0]).toMatchObject({ gameId, outcome: "loss" });
    expect((await getActivities(second.userId))[0]).toMatchObject({ gameId, outcome: "win" });
  });

  it("records a game missing from only one player's history, with its original time", async () => {
    const [first, second] = [await user("user3"), await user("user4")];
    const gameId = await startedGame("nim", first, second);
    await playNimToTheEnd(gameId, first, second);
    const original = await getActivities(second.userId);
    await ActivityRepo.delete(activityKey(gameId, first.userId));

    expect(await recordUnrecordedGames()).toBe(1);
    expect(await getActivities(first.userId)).toHaveLength(1);
    expect(await getActivities(second.userId)).toStrictEqual(original);
  });

  it("leaves recorded games, unfinished games, and older example games alone", async () => {
    const [first, second] = [await user("user3"), await user("user4")];
    const finished = await startedGame("nim", first, second);
    await playNimToTheEnd(finished, first, second);
    await startedGame("nim", first, second);
    await createGame(first, "nim", new Date());
    // The example data has a finished game from before activities were recorded
    const before = (await ActivityRepo.getAllKeys()).length;

    expect(await recordUnrecordedGames()).toBe(0);
    expect(await recordUnrecordedGames()).toBe(0);
    expect(await ActivityRepo.getAllKeys()).toHaveLength(before);
  });
});

describe("Profile pages with recorded games", () => {
  it("show a real game in the statistics, recent activity, and activity history", async () => {
    const [first, second] = [await user("user3"), await user("user4")];
    const gameId = await startedGame("nim", first, second);
    await playNimToTheEnd(gameId, first, second);

    // user3 had never played, and has now lost once
    const profile = (await supertest(app).get("/api/profile/user3")).body as ProfileInfo;
    expect(profile.statistics.overall).toStrictEqual({ played: 1, wins: 0, losses: 1, draws: 0 });
    expect(profile.statistics.byGame.nim).toStrictEqual({
      played: 1,
      wins: 0,
      losses: 1,
      draws: 0,
    });
    expect(profile.recentActivity).toMatchObject([{ gameId, outcome: "loss", type: "nim" }]);

    // ...and user4, who won, has a win and a streak
    const winner = (await supertest(app).get("/api/profile/user4")).body as ProfileInfo;
    expect(winner.statistics).toMatchObject({ currentWinStreak: 1, bestWinStreak: 1 });

    const history = (await supertest(app).get("/api/profile/user3/history?outcome=loss"))
      .body as ActivityHistoryPage;
    expect(history.total).toBe(1);
    expect(history.items[0]).toMatchObject({ gameId, opponents: [{ username: "user4" }] });
    expect(
      (
        (await supertest(app).get("/api/profile/user3/history?outcome=win"))
          .body as ActivityHistoryPage
      ).total,
    ).toBe(0);
  });
});

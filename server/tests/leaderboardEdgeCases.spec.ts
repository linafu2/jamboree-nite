import { afterEach, describe, expect, it, vi } from "vitest";
import supertest from "supertest";
import type {
  GlobalLeaderboard,
  TournamentCreatePayload,
  TournamentFullLeaderboard,
  TournamentInfo,
} from "@gamenite/shared";
import { app } from "../src/app.ts";
import { AchievementProgressRepo, TournamentRepo, UserRepo } from "../src/repository.ts";
import { getUserByUsername } from "../src/services/auth.service.ts";
import { getTournamentFullLeaderboard } from "../src/services/leaderboard.service.ts";
import { seedTournamentGames } from "../src/services/tournamentGameSeed.service.ts";

const host = { username: "user0", password: "pwd0000" };

afterEach(() => {
  vi.restoreAllMocks();
});

/**
 * Creates a tournament hosted by user0, then overwrites its contestants, bot
 * count (undefined for none recorded), and start time (relative to now)
 */
async function tournament(contestants: string[], botCount: number | undefined, startsInMs: number) {
  const payload: TournamentCreatePayload = {
    tournamentName: "Edge Cup",
    description: "",
    rules: "",
    invited: [],
    roundRobin: true,
    bracket: false,
    bannedWords: [],
    kickOut: false,
    roundCount: 3,
    gameRoundCount: 5,
    capacity: 8,
    date: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
  };
  const res = await supertest(app).post("/api/tournament/create").send({ auth: host, payload });
  const { tournamentId } = res.body as TournamentInfo;
  const participants = await Promise.all(
    contestants.map(async (username) => ({
      userId: (await getUserByUsername(username))!.userId,
      status: "accepted" as const,
    })),
  );
  const record = await TournamentRepo.get(tournamentId);
  await TournamentRepo.set(tournamentId, {
    ...record,
    participants,
    botCount,
    date: new Date(Date.now() + startsInMs).toISOString(),
  });
  return tournamentId;
}

describe("GET /api/tournament/:id/leaderboard/full request validation", () => {
  it("rejects a viewer that is not a single username", async () => {
    const tournamentId = await tournament(["user0"], 0, 60_000);
    const res = await supertest(app)
      .get(`/api/tournament/${tournamentId}/leaderboard/full`)
      .query("viewer=user0&viewer=user1");
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "Poorly-formed request" });
  });

  it("returns 404 for an unknown tournament even with a valid viewer", async () => {
    const res = await supertest(app)
      .get("/api/tournament/nothing-here/leaderboard/full")
      .query({ viewer: "user0" });
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "Tournament not found" });
  });
});

describe("Leaderboards with missing data", () => {
  it("ranks users who have no achievement progress records at all", async () => {
    const before = (await supertest(app).get("/api/leaderboard").query({ pageSize: 50 }))
      .body as GlobalLeaderboard;
    const keys = await AchievementProgressRepo.getAllKeys();
    expect(keys.length).toBeGreaterThan(0);
    for (const key of keys) await AchievementProgressRepo.delete(key);

    const res = await supertest(app).get("/api/leaderboard").query({ pageSize: 50 });
    expect(res.status).toBe(200);
    const after = res.body as GlobalLeaderboard;
    // Wins and games played come from activities, so they are unchanged
    expect(after.rows.map(({ user, wins, played }) => [user?.username, wins, played])).toEqual(
      before.rows.map(({ user, wins, played }) => [user?.username, wins, played]),
    );
    expect(after.total).toBe(before.total);
  });

  it("treats a tournament with no recorded bot count as having no bots", async () => {
    const tournamentId = await tournament(["user1", "user0"], undefined, 60 * 60_000);
    const board = (await getTournamentFullLeaderboard(tournamentId, undefined)) as
      | TournamentFullLeaderboard
      | undefined;
    expect(board?.started).toBe(false);
    expect(board?.rows.map(({ user }) => user?.username)).toEqual(["user0", "user1"]);
    expect(board?.rows.every(({ user }) => user !== null)).toBe(true);
    expect(board?.you).toBeNull();
  });

  it("leaves out a contestant whose summary is missing before the tournament starts", async () => {
    const tournamentId = await tournament(["user0", "user3"], 1, 60 * 60_000);
    // The summaries are loaded from the user list; make it lack user3, as if
    // the account had been created after the list was read
    const allKeys = await UserRepo.getAllKeys();
    const user3Id = (await getUserByUsername("user3"))!.userId;
    vi.spyOn(UserRepo, "getAllKeys").mockResolvedValueOnce(
      allKeys.filter((key) => key !== user3Id),
    );

    const board = await getTournamentFullLeaderboard(tournamentId, "user3");
    expect(board?.rows.map(({ name, user }) => [name, user?.username ?? null])).toEqual([
      [board?.rows[0].name, "user0"],
      ["Bot 1", null],
    ]);
    expect(board?.you).toBeNull();
  });

  it("leaves out a missing contestant, and ranks bots, once the tournament has games", async () => {
    const tournamentId = await tournament(["user0", "user1"], 6, -60_000);
    await seedTournamentGames(tournamentId, "concluded");
    // Add a contestant who has not played, then hide them (and a player) from the summaries
    const user4Id = (await getUserByUsername("user4"))!.userId;
    const user1Id = (await getUserByUsername("user1"))!.userId;
    const record = await TournamentRepo.get(tournamentId);
    await TournamentRepo.set(tournamentId, {
      ...record,
      participants: [...record.participants, { userId: user4Id, status: "accepted" }],
    });
    const allKeys = await UserRepo.getAllKeys();
    vi.spyOn(UserRepo, "getAllKeys").mockResolvedValueOnce(
      allKeys.filter((key) => key !== user4Id && key !== user1Id),
    );

    const board = await getTournamentFullLeaderboard(tournamentId, "user1");
    expect(board?.hasResults).toBe(true);
    const usernames = board?.rows.flatMap(({ user }) => user?.username ?? []);
    // user1 played, but has no summary, so they are shown under their seat's name as a
    // row without a user; user4 never played and has no summary, so is not shown at all
    expect(usernames).toContain("user0");
    expect(usernames).not.toContain("user4");
    expect(usernames).not.toContain("user1");
    expect(board?.you).toBeNull();
    expect(board?.rows.every(({ tournament: results }) => results !== undefined)).toBe(true);
  });
});

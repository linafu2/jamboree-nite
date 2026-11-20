import { describe, expect, it } from "vitest";
import supertest from "supertest";
import type {
  GlobalLeaderboard,
  TournamentCreatePayload,
  TournamentFullLeaderboard,
  TournamentInfo,
} from "@gamenite/shared";
import { app } from "../src/app.ts";
import { TournamentRepo } from "../src/repository.ts";
import { getUserByUsername } from "../src/services/auth.service.ts";
import { rankRows } from "../src/services/leaderboard.service.ts";
import { seedTournamentGames } from "../src/services/tournamentGameSeed.service.ts";

const host = { username: "user0", password: "pwd0000" };

/** Gets a page of the global leaderboard */
async function globalPage(query: Record<string, string | number> = {}) {
  const res = await supertest(app).get("/api/leaderboard").query(query);
  expect(res.status).toBe(200);
  return res.body as GlobalLeaderboard;
}

/**
 * Creates a tournament hosted by user0 with the given contestants and bots,
 * starting `startsInMs` from now (negative for one that has started)
 */
async function tournament(contestants: string[], botCount: number, startsInMs: number) {
  const payload: TournamentCreatePayload = {
    tournamentName: "Ladder Cup",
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

/** Gets a tournament's full leaderboard */
async function tournamentBoard(tournamentId: string, viewer?: string) {
  const res = await supertest(app)
    .get(`/api/tournament/${tournamentId}/leaderboard/full`)
    .query(viewer ? { viewer } : {});
  expect(res.status).toBe(200);
  return res.body as TournamentFullLeaderboard;
}

describe("GET /api/leaderboard", () => {
  it("ranks every user by total wins, best first", async () => {
    const { rows, total } = await globalPage();
    expect(total).toBe(6);
    expect(rows.map(({ user, wins, played }) => [user?.username, wins, played])).toEqual([
      ["user0", 9, 11],
      // Tied on wins: fewer games played comes first
      ["user2", 1, 6],
      ["user1", 1, 7],
      // Users who have never played are on it too, tied at 0, in name order
      ["user3", 0, 0],
      ["user4", 0, 0],
      ["user5", 0, 0],
    ]);
  });

  it("gives tied players the same rank, and skips the ranks they share", async () => {
    const { rows } = await globalPage();
    expect(rows.map(({ rank }) => rank)).toEqual([1, 2, 2, 4, 4, 4]);
  });

  it("shows win rates, and none for players with no games", async () => {
    const { rows } = await globalPage();
    expect(rows[0].winRate).toBe(82);
    expect(rows[3].winRate).toBeNull();
  });

  it("splits the players into pages", async () => {
    const second = await globalPage({ page: 2, pageSize: 2 });
    expect(second).toMatchObject({ total: 6, page: 2, pageSize: 2 });
    expect(second.rows.map(({ user }) => user?.username)).toEqual(["user1", "user3"]);
    expect(second.rows.map(({ rank }) => rank)).toEqual([2, 4]);
    const past = await globalPage({ page: 9, pageSize: 2 });
    expect(past.rows).toEqual([]);
  });

  it("includes the viewer's own row, even when it isn't on the page", async () => {
    const page = await globalPage({ page: 1, pageSize: 2, viewer: "user5" });
    expect(page.rows.map(({ user }) => user?.username)).not.toContain("user5");
    expect(page.you).toMatchObject({ rank: 4, user: { username: "user5" }, name: "Sam" });
    expect((await globalPage()).you).toBeNull();
    expect((await globalPage({ viewer: "nobody" })).you).toBeNull();
  });

  it("includes each player's achievements, rarest first", async () => {
    const { rows } = await globalPage();
    const byName = Object.fromEntries(rows.map((row) => [row.user!.username, row.achievements]));
    // user0 unlocked three; Hot Streak and Social Butterfly are rarer than
    // First Win, and Social Butterfly was unlocked more recently
    expect(byName.user0.map(({ achievementId }) => achievementId)).toEqual([
      "social-butterfly",
      "hot-streak",
      "first-win",
    ]);
    expect(byName.user0[2]).toMatchObject({
      name: "First Win",
      description: "Win 1 match.",
      icon: "🏅",
      unlockedBy: 3,
    });
    expect(byName.user2.map(({ achievementId }) => achievementId)).toEqual(["winner", "first-win"]);
    expect(byName.user3).toEqual([]);
  });

  it("never includes bots", async () => {
    const tournamentId = await tournament(["user1"], 7, -60_000);
    await seedTournamentGames(tournamentId, "concluded");
    const { rows, total } = await globalPage({ pageSize: 50 });
    expect(total).toBe(6);
    expect(rows.every(({ user }) => user !== null)).toBe(true);
  });

  it("rejects a page size that's too big or a page that isn't a number", async () => {
    for (const query of [{ pageSize: 51 }, { pageSize: 0 }, { page: "first" }]) {
      const res = await supertest(app).get("/api/leaderboard").query(query);
      expect(res.status).toBe(400);
    }
  });
});

describe("GET /api/tournament/:id/leaderboard/full", () => {
  it("returns 404 for a tournament that doesn't exist", async () => {
    const res = await supertest(app).get("/api/tournament/nonexistent/leaderboard/full");
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "Tournament not found" });
  });

  it("ranks contestants by their total wins before the tournament starts", async () => {
    const tournamentId = await tournament(["user1", "user0", "user3"], 0, 60 * 60_000);
    const board = await tournamentBoard(tournamentId, "user3");
    expect(board).toMatchObject({ started: false, metric: "wins", hasResults: true });
    expect(board.rows.map(({ user, rank }) => [user?.username, rank])).toEqual([
      ["user0", 1],
      ["user1", 2],
      ["user3", 3],
    ]);
    expect(board.you?.user?.username).toBe("user3");
    expect(board.rows[0].achievements.length).toBe(3);
  });

  it("includes the tournament's AI bots, labelled, without achievements", async () => {
    const tournamentId = await tournament(["user2"], 2, 5 * 60_000);
    const { rows } = await tournamentBoard(tournamentId);
    expect(rows.map(({ name, user }) => [name, user])).toEqual([
      ["Sénior Dos", expect.objectContaining({ username: "user2" })],
      ["Bot 1", null],
      ["Bot 2", null],
    ]);
    expect(rows[1]).toMatchObject({ wins: 0, played: 0, winRate: null, achievements: [] });
  });

  it("has no results for a tournament that started without any games", async () => {
    const tournamentId = await tournament(["user0", "user1"], 2, -60_000);
    const board = await tournamentBoard(tournamentId, "user0");
    expect(board).toMatchObject({ started: true, metric: "stars", hasResults: false, rows: [] });
    expect(board.you).toBeNull();
  });

  it("ranks by stars, then coins, once the tournament has games", async () => {
    const tournamentId = await tournament(["user0", "user1"], 6, -60_000);
    await seedTournamentGames(tournamentId, "concluded");
    const board = await tournamentBoard(tournamentId, "user1");
    expect(board).toMatchObject({ started: true, metric: "stars", hasResults: true });
    expect(board.rows).toHaveLength(8);
    for (const [index, row] of board.rows.entries()) {
      expect(row.tournament).toBeDefined();
      const next = board.rows[index + 1];
      if (next) {
        const better =
          row.tournament!.stars > next.tournament!.stars ||
          (row.tournament!.stars === next.tournament!.stars &&
            row.tournament!.coins >= next.tournament!.coins);
        expect(better).toBe(true);
      }
    }
    expect(board.rows.filter(({ user }) => user === null)).toHaveLength(6);
    expect(board.you?.user?.username).toBe("user1");
    // A person's row still has their GameNite stats and achievements
    const user0 = board.rows.find(({ user }) => user?.username === "user0")!;
    expect(user0).toMatchObject({ wins: 9, played: 11 });
    expect(user0.achievements).toHaveLength(3);
  });

  it("puts contestants who haven't played yet on it at 0", async () => {
    const tournamentId = await tournament(["user0"], 3, -60_000);
    await seedTournamentGames(tournamentId, "ongoing");
    // user4 joined after the games were made
    const record = await TournamentRepo.get(tournamentId);
    const user4 = (await getUserByUsername("user4"))!.userId;
    await TournamentRepo.set(tournamentId, {
      ...record,
      participants: [...record.participants, { userId: user4, status: "accepted" }],
    });
    const { rows } = await tournamentBoard(tournamentId);
    const row = rows.find(({ user }) => user?.username === "user4");
    expect(row?.tournament).toEqual({ stars: 0, coins: 0, minigamesWon: 0, gamesPlayed: 0 });
  });
});

describe("rankRows", () => {
  const row = (name: string, wins: number, played: number) => ({
    user: null,
    name,
    wins,
    played,
    winRate: null,
    achievements: [],
  });

  it("shares ranks between ties and skips the next ones", () => {
    const ranked = rankRows(
      [row("c", 1, 1), row("a", 3, 4), row("b", 3, 3), row("d", 0, 0)],
      (a, b) => b.wins - a.wins,
    );
    expect(ranked.map(({ name, rank }) => [name, rank])).toEqual([
      ["b", 1],
      ["a", 1],
      ["c", 3],
      ["d", 4],
    ]);
  });

  it("orders equal players by name when they've played as many games", () => {
    const ranked = rankRows([row("Zed", 2, 2), row("Amy", 2, 2)], (a, b) => b.wins - a.wins);
    expect(ranked.map(({ name }) => name)).toEqual(["Amy", "Zed"]);
  });
});

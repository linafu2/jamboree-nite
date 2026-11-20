import { describe, expect, it, vi } from "vitest";
import supertest from "supertest";
import type {
  BoardGameLobbyConfig,
  BoardGameState,
  GameKey,
  TournamentCreatePayload,
  TournamentGamePreview,
  TournamentInfo,
  TournamentLeaderboard,
} from "@gamenite/shared";
import { app } from "../src/app.ts";
import { socketMakeMove } from "../src/controllers/game.controller.ts";
import { setSocketServer } from "../src/realtime.ts";
import { type GameServer, type GameServerSocket } from "../src/types.ts";
import { GameRepo } from "../src/repository.ts";
import { getUserByUsername } from "../src/services/auth.service.ts";
import { createGame, joinGame, startGame } from "../src/services/game.service.ts";
import {
  getTournamentGameUpdate,
  getTournamentLeaderboard,
} from "../src/services/tournamentGames.service.ts";

const host = { username: "user0", password: "pwd0000" };

/** A lobby with one human seat and three bots */
const LOBBY: BoardGameLobbyConfig = {
  rounds: 5,
  boardLayoutId: "classic",
  characterIds: [null, null, null, null],
  botCount: 3,
};

/** Creates a tournament hosted by user0 */
async function hostTournament(): Promise<string> {
  const payload: TournamentCreatePayload = {
    tournamentName: "Preview Cup",
    description: "",
    rules: "",
    invited: [],
    roundRobin: true,
    bracket: false,
    bannedWords: [],
    kickOut: false,
    roundCount: 3,
    gameRoundCount: 10,
    capacity: 4,
    date: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
  };
  const res = await supertest(app).post("/api/tournament/create").send({ auth: host, payload });
  return (res.body as TournamentInfo).tournamentId;
}

/**
 * Creates a game for user0 and three bots, starts it unless told not to, and
 * links it to a tournament
 */
async function tournamentGame(
  tournamentId: string,
  type: GameKey = "jamboree",
  start = true,
): Promise<string> {
  const user = (await getUserByUsername("user0"))!;
  const { gameId } = await createGame(user, type, new Date(), LOBBY);
  if (start) await startGame(gameId, user);
  await GameRepo.set(gameId, { ...(await GameRepo.get(gameId)), tournamentId });
  return gameId;
}

/** Gets a tournament's game previews */
async function previews(tournamentId: string) {
  const res = await supertest(app).get(`/api/tournament/${tournamentId}/games`);
  expect(res.status).toBe(200);
  return res.body as TournamentGamePreview[];
}

describe("GET /api/tournament/:id/games", () => {
  it("is empty for a tournament that hasn't launched any games", async () => {
    expect(await previews(await hostTournament())).toEqual([]);
  });

  it("returns 404 for a tournament that doesn't exist", async () => {
    const res = await supertest(app).get("/api/tournament/nonexistent/games");
    expect(res.status).toBe(404);
  });

  it("shows a Jamboree game's board and where each seat is", async () => {
    const tournamentId = await hostTournament();
    const gameId = await tournamentGame(tournamentId);
    const state = (await GameRepo.get(gameId)).state as BoardGameState;

    const [preview] = await previews(tournamentId);
    expect(preview).toMatchObject({
      gameId,
      type: "jamboree",
      round: state.round,
      totalRounds: 5,
      done: false,
      spaces: state.spaces,
      starSpaceIndex: state.starSpaceIndex,
    });
    expect(preview.seats).toHaveLength(4);
    expect(preview.seats[0].user?.username).toBe("user0");
    expect(preview.seats.slice(1).map(({ user }) => user)).toEqual([null, null, null]);
    preview.seats.forEach((seat, index) => {
      expect(seat).toMatchObject({
        position: state.players[index].position,
        characterId: state.players[index].characterId,
        stars: state.players[index].stars,
        coins: state.players[index].coins,
      });
    });
  });

  it("shows a dummy game's scores, without a board", async () => {
    const tournamentId = await hostTournament();
    await tournamentGame(tournamentId, "jamboreeDummy");
    const [preview] = await previews(tournamentId);
    expect(preview).toMatchObject({
      type: "jamboreeDummy",
      round: 1,
      spaces: null,
      starSpaceIndex: null,
    });
    expect(preview.seats.map(({ position }) => position)).toEqual([null, null, null, null]);
  });

  it("leaves out games that haven't started and games from other tournaments", async () => {
    const tournamentId = await hostTournament();
    const other = await hostTournament();
    await tournamentGame(tournamentId, "jamboree", false);
    await tournamentGame(other);
    const user = (await getUserByUsername("user0"))!;
    const unlinked = await createGame(user, "jamboree", new Date(), LOBBY);
    await startGame(unlinked.gameId, user);

    expect(await previews(tournamentId)).toEqual([]);
    expect(await previews(other)).toHaveLength(1);
  });
});

describe("getTournamentGameUpdate", () => {
  it("gives the tournament and preview for a tournament game", async () => {
    const tournamentId = await hostTournament();
    const gameId = await tournamentGame(tournamentId);
    const update = await getTournamentGameUpdate(gameId);
    expect(update?.tournamentId).toBe(tournamentId);
    expect(update?.game.gameId).toBe(gameId);
  });

  it("gives nothing for a game outside any tournament", async () => {
    const user = (await getUserByUsername("user0"))!;
    const { gameId } = await createGame(user, "jamboree", new Date(), LOBBY);
    await startGame(gameId, user);
    expect(await getTournamentGameUpdate(gameId)).toBeNull();
  });
});

describe("Playing a tournament game", () => {
  it("sends the game's new preview to the tournament's live lobby", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const emitted: { room: string; event: string; payload: unknown }[] = [];
    const io = {
      to: (room: string) => ({
        emit: (event: string, payload: unknown) => emitted.push({ room, event, payload }),
      }),
    } as unknown as GameServer;
    setSocketServer(io);

    // Four people, so no bot turns run after the move
    const users = await Promise.all(
      ["user0", "user1", "user2", "user3"].map(async (name) => (await getUserByUsername(name))!),
    );
    const tournamentId = await hostTournament();
    const { gameId } = await createGame(users[0], "jamboree", new Date(), {
      ...LOBBY,
      botCount: 0,
    });
    for (const user of users.slice(1)) await joinGame(gameId, user);
    await startGame(gameId, users[0]);
    await GameRepo.set(gameId, { ...(await GameRepo.get(gameId)), tournamentId });
    const before = (await GameRepo.get(gameId)).state as BoardGameState;
    const mover = before.currentPlayerIndex;
    expect(before.phase).toBe("turn");

    await socketMakeMove(
      { id: "tournament-preview-socket" } as GameServerSocket,
      io,
    )({
      auth: { username: `user${mover}`, password: `pwd${String(mover).repeat(4)}` },
      payload: { gameId, move: { type: "roll" } },
    });

    const after = (await GameRepo.get(gameId)).state as BoardGameState;
    const update = emitted.find(({ event }) => event === "tournamentGameUpdated");
    expect(update?.room).toBe(`tournament:${tournamentId}`);
    const { game } = update!.payload as { game: TournamentGamePreview };
    expect(game.gameId).toBe(gameId);
    // A roll first asks which way to move, so the move itself changed the game's phase
    expect(after.phase).not.toBe(before.phase);
    // The preview matches the game as it is after the move
    expect(game.seats.map(({ position }) => position)).toEqual(
      after.players.map(({ position }) => position),
    );

    // The leaderboard goes to the live lobby too, after the game's preview
    const events = emitted.map(({ event }) => event);
    expect(events.indexOf("tournamentLeaderboardUpdated")).toBeGreaterThan(
      events.indexOf("tournamentGameUpdated"),
    );
    const leaderboard = emitted.find(({ event }) => event === "tournamentLeaderboardUpdated");
    expect(leaderboard?.room).toBe(`tournament:${tournamentId}`);
    expect((leaderboard!.payload as TournamentLeaderboard).standings).toHaveLength(4);
    vi.restoreAllMocks();
  });
});

/** Sets each seat's score in a tournament game, as [stars, coins] per seat */
async function setScores(gameId: string, scores: [number, number][]) {
  const record = await GameRepo.get(gameId);
  const state = record.state as BoardGameState;
  scores.forEach(([stars, coins], seat) => {
    state.players[seat].stars = stars;
    state.players[seat].coins = coins;
  });
  await GameRepo.set(gameId, { ...record, state });
}

/** Records that a seat won (or tied, or lost) a mini-game */
async function logMinigame(gameId: string, seat: 0 | 1 | 2 | 3, result: "win" | "tie" | "loss") {
  const record = await GameRepo.get(gameId);
  const state = record.state as BoardGameState;
  state.activityLog.push({
    round: 1,
    playerIndex: seat,
    type: "minigame",
    kind: "digging",
    result,
  });
  await GameRepo.set(gameId, { ...record, state });
}

describe("GET /api/tournament/:id/leaderboard", () => {
  it("is empty before any games are played", async () => {
    const tournamentId = await hostTournament();
    const res = await supertest(app).get(`/api/tournament/${tournamentId}/leaderboard`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ tournamentId, standings: [] });
  });

  it("returns 404 for a tournament that doesn't exist", async () => {
    const res = await supertest(app).get("/api/tournament/nonexistent/leaderboard");
    expect(res.status).toBe(404);
  });

  it("adds up a player's games, and ranks by stars, then coins", async () => {
    const tournamentId = await hostTournament();
    const first = await tournamentGame(tournamentId);
    const second = await tournamentGame(tournamentId);
    // user0 is seat 0 in both games; the other seats are bots
    await setScores(first, [
      [1, 5],
      [2, 0],
      [0, 30],
      [1, 5],
    ]);
    await setScores(second, [
      [2, 3],
      [0, 0],
      [0, 0],
      [0, 1],
    ]);

    const res = await supertest(app).get(`/api/tournament/${tournamentId}/leaderboard`);
    const { standings } = res.body as TournamentLeaderboard;
    expect(standings).toHaveLength(7);
    expect(standings[0].name).toBe(standings[0].user?.display);
    expect(standings[0]).toMatchObject({
      user: { username: "user0" },
      stars: 3,
      coins: 8,
      gamesPlayed: 2,
      rank: 1,
    });
    expect(standings[1]).toMatchObject({ name: "Bot 1", user: null, stars: 2, rank: 2 });
    // Stars come first: Bot 3's one star beats Bot 2's 30 coins
    expect(standings.slice(2, 4).map(({ name, rank }) => [name, rank])).toEqual([
      ["Bot 3", 3],
      ["Bot 2", 4],
    ]);
  });

  it("gives players with equal stars and coins the same rank", async () => {
    const tournamentId = await hostTournament();
    const gameId = await tournamentGame(tournamentId);
    await setScores(gameId, [
      [1, 5],
      [1, 5],
      [0, 0],
      [0, 0],
    ]);
    const { standings } = await getTournamentLeaderboard(tournamentId);
    expect(standings.map(({ rank }) => rank)).toEqual([1, 1, 3, 3]);
  });

  it("counts mini-game wins and ties, but not losses", async () => {
    const tournamentId = await hostTournament();
    const gameId = await tournamentGame(tournamentId);
    await logMinigame(gameId, 0, "win");
    await logMinigame(gameId, 0, "tie");
    await logMinigame(gameId, 0, "loss");
    await logMinigame(gameId, 1, "loss");
    const { standings } = await getTournamentLeaderboard(tournamentId);
    const byName = Object.fromEntries(standings.map((s) => [s.name, s.minigamesWon]));
    expect(byName).toMatchObject({ "Bot 1": 0 });
    expect(standings.find(({ user }) => user?.username === "user0")?.minigamesWon).toBe(2);
  });
});

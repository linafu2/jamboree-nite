import { describe, expect, it, vi } from "vitest";
import supertest from "supertest";
import type {
  BoardGameLobbyConfig,
  BoardGameState,
  GameKey,
  TournamentCreatePayload,
  TournamentGamePreview,
  TournamentInfo,
} from "@gamenite/shared";
import { app } from "../src/app.ts";
import { socketMakeMove } from "../src/controllers/game.controller.ts";
import { setSocketServer } from "../src/realtime.ts";
import { type GameServer, type GameServerSocket } from "../src/types.ts";
import { GameRepo } from "../src/repository.ts";
import { getUserByUsername } from "../src/services/auth.service.ts";
import { createGame, joinGame, startGame } from "../src/services/game.service.ts";
import { getTournamentGameUpdate } from "../src/services/tournamentGames.service.ts";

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
    expect(game.seats[mover].position).toBe(after.players[mover].position);
    expect(game.seats[mover].position).not.toBe(before.players[mover].position);
    vi.restoreAllMocks();
  });
});

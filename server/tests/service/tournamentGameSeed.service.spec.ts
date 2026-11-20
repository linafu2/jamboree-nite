import { describe, expect, it } from "vitest";
import supertest from "supertest";
import type {
  BoardGameState,
  TournamentCreatePayload,
  TournamentGamePreview,
  TournamentInfo,
  TournamentLeaderboard,
} from "@gamenite/shared";
import { app } from "../../src/app.ts";
import { jamboreeLogic } from "../../src/games/jamboree.ts";
import { ActivityRepo, GameRepo, TournamentRepo } from "../../src/repository.ts";
import { getUserByUsername } from "../../src/services/auth.service.ts";
import { recordUnrecordedGames } from "../../src/services/game.service.ts";
import {
  clearTournamentGames,
  groupSeats,
  playRound,
  seedTournamentGames,
} from "../../src/services/tournamentGameSeed.service.ts";
import { getTournamentLeaderboard } from "../../src/services/tournamentGames.service.ts";

const host = { username: "user0", password: "pwd0000" };
const LOBBY = {
  rounds: 5 as const,
  boardLayoutId: "classic",
  characterIds: [null, null, null, null],
  botCount: 3,
};

/** Creates a tournament with user1..user`humans` as contestants and some bots */
async function tournamentWith(humans: number, botCount: number): Promise<string> {
  const payload: TournamentCreatePayload = {
    tournamentName: "Seed Cup",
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
  const record = await TournamentRepo.get(tournamentId);
  const participants = await Promise.all(
    Array.from({ length: humans }, async (_, index) => ({
      userId: (await getUserByUsername(`user${index + 1}`))!.userId,
      status: "accepted" as const,
    })),
  );
  // It started a minute ago
  const date = new Date(Date.now() - 60_000).toISOString();
  await TournamentRepo.set(tournamentId, { ...record, participants, botCount, date });
  return tournamentId;
}

describe("groupSeats", () => {
  it("makes a game for every four contestants and bots, spreading people evenly", () => {
    expect(groupSeats(["a", "b", "c", "d", "e"], 3)).toEqual([
      ["a", "c", "e"],
      ["b", "d"],
    ]);
    expect(groupSeats(["a"], 0)).toEqual([["a"]]);
    expect(groupSeats([], 8)).toEqual([[], []]);
    expect(groupSeats([], 0)).toEqual([[]]);
  });
});

describe("playRound", () => {
  it("moves every seat, logs a mini-game for each, and starts the next round", () => {
    const state = jamboreeLogic.start(1, LOBBY, ["u0"]);
    const next = playRound(state);
    expect(next.round).toBe(2);
    expect(next.phase).toBe("turn");
    expect(next.activityLog.filter(({ type }) => type === "roll")).toHaveLength(4);
    expect(next.activityLog.filter(({ type }) => type === "minigame")).toHaveLength(4);
    for (const player of next.players) expect(player.position).toBeGreaterThan(0);
    // Mini-game winners earn coins, so the seats can't all have lost coins
    expect(next.players.some(({ coins }) => coins >= 10)).toBe(true);
  });

  it("buys the star for a seat that lands on it with enough coins", () => {
    const state = jamboreeLogic.start(1, LOBBY, ["u0"]);
    state.starSpaceIndex = 1;
    state.players[0].coins = 30;
    state.turnOrder = [0, 1, 2, 3];
    // Every roll is 1, so seat 0 lands on space 1 first
    const next = playRound(state, () => 0);
    expect(next.players[0].stars).toBe(1);
    expect(next.starSpaceIndex).not.toBe(1);
    expect(next.activityLog).toContainEqual(
      expect.objectContaining({ playerIndex: 0, type: "star", reason: "purchase" }),
    );
  });
});

describe("seedTournamentGames", () => {
  it("adds ongoing games, seated with the contestants, that the previews show", async () => {
    const tournamentId = await tournamentWith(5, 3);
    const gameIds = await seedTournamentGames(tournamentId, "ongoing");
    expect(gameIds).toHaveLength(2);

    const res = await supertest(app).get(`/api/tournament/${tournamentId}/games`);
    const games = res.body as TournamentGamePreview[];
    expect(games).toHaveLength(2);
    for (const game of games) {
      expect(game.done).toBe(false);
      expect(game.round).toBeGreaterThan(1);
      expect(game.round).toBeLessThanOrEqual(5);
      expect(game.spaces).toHaveLength(24);
    }
    const people = games.flatMap(({ seats }) => seats.flatMap(({ user }) => user ?? []));
    expect(people.map(({ username }) => username).sort()).toEqual([
      "user1",
      "user2",
      "user3",
      "user4",
      "user5",
    ]);

    const board = await supertest(app).get(`/api/tournament/${tournamentId}/leaderboard`);
    const { standings } = board.body as TournamentLeaderboard;
    expect(standings).toHaveLength(8);
    expect(standings.reduce((sum, { minigamesWon }) => sum + minigamesWon, 0)).toBeGreaterThan(0);
  });

  it("adds concluded games, with the finale's bonus stars counted", async () => {
    const tournamentId = await tournamentWith(2, 2);
    const [gameId] = await seedTournamentGames(tournamentId, "concluded");
    const record = await GameRepo.get(gameId);
    const state = record.state as BoardGameState;
    expect(record.done).toBe(true);
    expect(state.phase).toBe("finished");
    expect(state.finale?.stage).toBe("podium");

    const { standings } = await getTournamentLeaderboard(tournamentId);
    const starsInGame = state.players.reduce((sum, { stars }) => sum + stars, 0);
    const baseStars = state.finale!.basePlayers.reduce((sum, { stars }) => sum + stars, 0);
    expect(starsInGame).toBeGreaterThanOrEqual(baseStars + 2);
    expect(standings.reduce((sum, { stars }) => sum + stars, 0)).toBe(starsInGame);
  });

  it("never records seeded games in anyone's activity history", async () => {
    const tournamentId = await tournamentWith(1, 3);
    const [gameId] = await seedTournamentGames(tournamentId, "concluded");
    expect((await GameRepo.get(gameId)).completedAt).toBeUndefined();
    await recordUnrecordedGames();
    const recorded = await ActivityRepo.getAllKeys();
    expect(recorded.some((key) => key.includes(gameId))).toBe(false);
  });

  it("seats bots in every seat of a tournament with no contestants", async () => {
    const tournamentId = await tournamentWith(0, 8);
    await seedTournamentGames(tournamentId, "ongoing");
    const { standings } = await getTournamentLeaderboard(tournamentId);
    expect(standings).toHaveLength(8);
    expect(standings.every(({ user }) => user === null)).toBe(true);
  });

  it("can delete a tournament's games again", async () => {
    const tournamentId = await tournamentWith(1, 3);
    await seedTournamentGames(tournamentId, "ongoing");
    expect(await clearTournamentGames(tournamentId)).toBe(1);
    const { standings } = await getTournamentLeaderboard(tournamentId);
    expect(standings).toEqual([]);
  });

  it("refuses a tournament that doesn't exist", async () => {
    await expect(seedTournamentGames("nonexistent", "ongoing")).rejects.toThrow("not found");
  });
});

describe("The preview of a finished game", () => {
  it("counts the bonus stars even if the ceremony was never played", async () => {
    const tournamentId = await tournamentWith(1, 3);
    const [gameId] = await seedTournamentGames(tournamentId, "concluded");
    const record = await GameRepo.get(gameId);
    const state = record.state as BoardGameState;
    // As if nobody clicked through the ceremony: no bonus stars added yet
    const unrevealed = {
      ...state,
      players: state.players.map((player, index) => ({
        ...player,
        stars: state.finale!.basePlayers[index].stars,
      })),
      finale: { ...state.finale!, stage: "pre-bonus" as const },
    };
    await GameRepo.set(gameId, { ...record, state: unrevealed });

    const res = await supertest(app).get(`/api/tournament/${tournamentId}/games`);
    const [game] = res.body as TournamentGamePreview[];
    expect(game.seats.map(({ stars }) => stars)).toEqual(state.players.map(({ stars }) => stars));
  });
});

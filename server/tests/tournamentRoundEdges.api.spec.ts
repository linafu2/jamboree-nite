import { beforeEach, describe, expect, it } from "vitest";
import supertest from "supertest";
import type {
  BoardGameLobbyConfig,
  BoardGameState,
  TournamentCreatePayload,
  TournamentInfo,
  TournamentScheduleInfo,
} from "@gamenite/shared";
import { app } from "../src/app.ts";
import { startFinale, jamboreeLogic } from "../src/games/jamboree.ts";
import { setSocketServer } from "../src/realtime.ts";
import { GameRepo, TournamentRepo } from "../src/repository.ts";
import { getUserByUsername } from "../src/services/auth.service.ts";
import { playRound } from "../src/services/tournamentGameSeed.service.ts";
import { seededRandom } from "../src/services/tournamentFormat.ts";
import {
  linkScheduledGame,
  recordLinkedGameResult,
} from "../src/services/tournamentRound.service.ts";
import { type GameServer } from "../src/types.ts";

const host = { username: "user0", password: "pwd0000" };
const PLAYERS = [
  { username: "user2", password: "pwd2222" },
  { username: "user3", password: "pwd3333" },
  { username: "user4", password: "pwd4444" },
  { username: "user5", password: "pwd5555" },
];
const MINUTE = 60 * 1000;
const notStarted = { error: "This tournament hasn't started yet" };

beforeEach(() => {
  setSocketServer({ to: () => ({ emit: () => {} }) } as unknown as GameServer);
});

/** Sends a request to a tournament route */
function post(path: string, auth: object, payload: object = {}) {
  return supertest(app).post(`/api/tournament/${path}`).send({ auth, payload });
}

/** Tournament settings a week from now, with any changes */
function settings(overrides: Partial<TournamentCreatePayload> = {}): TournamentCreatePayload {
  return {
    tournamentName: "Edge Cup",
    description: "",
    rules: "",
    coHost: "user1",
    invited: [],
    roundRobin: false,
    bracket: true,
    bannedWords: [],
    kickOut: false,
    roundCount: 2,
    gameRoundCount: 5,
    capacity: 8,
    date: new Date(Date.now() + 7 * 24 * 60 * MINUTE).toISOString(),
    ...overrides,
  };
}

/**
 * A tournament about to start, so its lineup is final once anyone loads it
 * (bots fill what is left of `capacity`). The contestants are user2-user5
 * unless `players` is given.
 */
async function readyTournament(
  overrides: Partial<TournamentCreatePayload> = {},
  players = PLAYERS,
): Promise<string> {
  const created = await post("create", host, settings(overrides));
  expect(created.status, JSON.stringify(created.body)).toBe(200);
  const { tournamentId } = created.body as TournamentInfo;
  for (const player of players) {
    await post("invite/create", host, {
      tournamentId,
      audience: { kind: "user", username: player.username },
    });
    expect((await post(`${tournamentId}/join`, player)).status).toBe(200);
  }
  const record = await TournamentRepo.get(tournamentId);
  await TournamentRepo.set(tournamentId, {
    ...record,
    date: new Date(Date.now() + 10 * MINUTE).toISOString(),
  });
  return tournamentId;
}

/** Loads a tournament the way the lobby does, which fills its lineup once it is due */
async function load(id: string): Promise<TournamentInfo> {
  return (await supertest(app).get(`/api/tournament/${id}`)).body as TournamentInfo;
}

/** Starts a tournament's schedule as its host */
async function start(id: string, seed = 7): Promise<TournamentScheduleInfo> {
  const response = await post(`${id}/schedule/start`, host, { seed });
  expect(response.status, JSON.stringify(response.body)).toBe(200);
  return (response.body as TournamentInfo).schedule!;
}

/** The users' ids, by player */
async function userIds(): Promise<string[]> {
  return Promise.all(
    PLAYERS.map(async ({ username }) => (await getUserByUsername(username))!.userId),
  );
}

/**
 * Stores a Jamboree game, seated with `humans` and bots, as the board game
 * of a tournament: after `rounds` rounds, or at its finale
 */
async function storeGame(
  tournamentId: string,
  humans: string[],
  rounds: number,
  finished: boolean,
): Promise<{ gameId: string; state: BoardGameState }> {
  const lobby: BoardGameLobbyConfig = {
    rounds: 5,
    boardLayoutId: "classic",
    characterIds: [null, null, null, null],
    botCount: 4 - humans.length,
  };
  let state = jamboreeLogic.start(humans.length, lobby, humans);
  const random = seededRandom(3);
  for (let round = 0; round < rounds; round += 1) state = playRound(state, random);
  if (finished) state = startFinale({ ...state, round: state.totalRounds });
  const now = new Date().toISOString();
  const gameId = await GameRepo.add({
    type: "jamboree",
    state,
    boardGameLobby: lobby,
    done: false,
    chat: "chat",
    players: humans,
    createdAt: now,
    startedAt: now,
    createdBy: humans[0],
    tournamentId,
  });
  return { gameId, state };
}

/** Stores a board game record that hasn't (properly) started */
async function storeOddGame(tournamentId: string, fields: object): Promise<string> {
  const now = new Date().toISOString();
  return GameRepo.add({
    type: "jamboree",
    done: false,
    chat: "chat",
    players: [],
    createdAt: now,
    createdBy: "nobody",
    tournamentId,
    ...fields,
  });
}

describe("Changing a schedule that hasn't started", () => {
  it("only an organizer can run it, and only once it has started", async () => {
    const id = await readyTournament();
    await load(id);
    const seats = Array.from({ length: 4 }, () => ({
      slot: null,
      stars: 0,
      coins: 0,
      minigamesWon: 0,
    }));
    const attempts: [string, object][] = [
      ["result", { round: 1, game: 0, seats }],
      ["abandon", { round: 1, game: 0 }],
      ["complete-round", { round: 1 }],
    ];
    for (const [action, payload] of attempts) {
      const response = await post(`${id}/schedule/${action}`, host, payload);
      expect(response.status, action).toBe(400);
      expect(response.body, action).toEqual(notStarted);
    }
    // Games can't be linked or read either
    await expect(linkScheduledGame(id, 1, 0, "game")).rejects.toThrow(notStarted.error);
    await expect(recordLinkedGameResult(id, 1, 0)).rejects.toThrow(notStarted.error);
  });

  it("is only run by the host or cohost", async () => {
    const id = await readyTournament();
    await start(id);
    const seats = Array.from({ length: 4 }, () => ({
      slot: null,
      stars: 0,
      coins: 0,
      minigamesWon: 0,
    }));
    const attempts: [string, object][] = [
      ["result", { round: 1, game: 0, seats }],
      ["abandon", { round: 1, game: 0 }],
      ["complete-round", { round: 1 }],
    ];
    for (const [action, payload] of attempts) {
      const response = await post(`${id}/schedule/${action}`, PLAYERS[0], payload);
      expect(response.status, action).toBe(400);
      expect(response.body, action).toEqual({
        error: "Only the host or cohost can run this tournament",
      });
    }
    expect((await TournamentRepo.get(id)).schedule!.rounds[0].games[0].result).toBeUndefined();
  });
});

describe("Starting tournaments with incomplete records", () => {
  it("needs a round count", async () => {
    const id = await readyTournament();
    await load(id);
    const { roundCount: _roundCount, ...record } = await TournamentRepo.get(id);
    await TournamentRepo.set(id, record);

    const response = await post(`${id}/schedule/start`, host, { seed: 1 });
    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      error: "Choose how many rounds the tournament has before starting it",
    });
    expect((await TournamentRepo.get(id)).schedule).toBeUndefined();
  });

  it("seats only the contestants when no bots were counted", async () => {
    const id = await readyTournament({ capacity: 4, roundCount: 1 });
    await load(id);
    const { botCount: _botCount, ...record } = await TournamentRepo.get(id);
    await TournamentRepo.set(id, record);

    const schedule = await start(id);
    expect(schedule.slots.map(({ user }) => user?.username)).toEqual([
      "user2",
      "user3",
      "user4",
      "user5",
    ]);
  });
});

describe("Reading a game's result from its board game", () => {
  it("needs the game to be linked to a board game that exists and has finished", async () => {
    const id = await readyTournament();
    await start(id);
    const [first, second] = [0, 1];

    // Starting makes each game's board game, which hasn't finished yet
    await expect(recordLinkedGameResult(id, 1, first)).rejects.toThrow(
      "Game 0 of round 1 hasn't finished",
    );
    // A game left without its board game (as after a failure)
    const record = await TournamentRepo.get(id);
    const unlinked = record.schedule!.rounds[0].games.map(({ slots }) => ({ slots }));
    await TournamentRepo.set(id, {
      ...record,
      schedule: {
        ...record.schedule!,
        rounds: [{ ...record.schedule!.rounds[0], games: unlinked }],
      },
    });
    await expect(recordLinkedGameResult(id, 1, first)).rejects.toThrow(
      "Game 0 of round 1 has no board game",
    );
    await expect(recordLinkedGameResult(id, 1, 99)).rejects.toThrow(
      "Game 99 of round 1 has no board game",
    );

    await linkScheduledGame(id, 1, first, "no-such-game");
    await expect(recordLinkedGameResult(id, 1, first)).rejects.toThrow(
      "Game 0 of round 1 hasn't finished",
    );

    const ids = await userIds();
    const inProgress = await storeGame(id, ids, 1, false);
    await linkScheduledGame(id, 1, second, inProgress.gameId);
    await expect(recordLinkedGameResult(id, 1, second)).rejects.toThrow(
      "Game 1 of round 1 hasn't finished",
    );
    expect((await TournamentRepo.get(id)).schedule!.rounds[0].games[first].result).toBeUndefined();
  });

  it("can't read the result of a finished game that never got going", async () => {
    const id = await readyTournament();
    await start(id);
    const neverStarted = await storeOddGame(id, { done: true });
    await linkScheduledGame(id, 1, 0, neverStarted);
    await expect(recordLinkedGameResult(id, 1, 0)).rejects.toThrow(
      "Game 0 of round 1 hasn't finished",
    );
  });

  it("needs a seat for each of the scheduled game's seats", async () => {
    const id = await readyTournament();
    await start(id);
    // A finished game that has no seats at all, and no record of its players
    const empty = await storeOddGame(id, {
      done: true,
      state: { round: 5, totalRounds: 5, spaces: [], starSpaceIndex: 0, players: [] },
    });
    await linkScheduledGame(id, 1, 0, empty);
    await expect(recordLinkedGameResult(id, 1, 0)).rejects.toThrow(
      "A game has 4 seats, but 0 were given",
    );
  });

  it("seats people a replacement took over from in the slots bots now hold", async () => {
    const id = await readyTournament();
    await load(id);
    // The rounds start with the players seated, then every contestant leaves,
    // so bots hold all the slots of games the players were seated in
    await start(id);
    for (const player of PLAYERS) {
      const left = await post(`${id}/leave-request`, player);
      expect(left.body, JSON.stringify(left.body)).toMatchObject({ replacedByBot: true });
    }
    const schedule = (await TournamentRepo.get(id)).schedule!;
    expect(schedule.slots.every((holder) => holder === null)).toBe(true);

    const { slots } = schedule.rounds[0].games[0];
    const { gameId } = await storeGame(id, await userIds(), 5, true);
    await linkScheduledGame(id, 1, 0, gameId);
    const updated = (await recordLinkedGameResult(id, 1, 0)).schedule!;
    const { result } = updated.rounds[0].games[0];
    expect(result?.status).toBe("completed");
    expect(result!.placements.map(({ slot }) => slot).toSorted()).toEqual([...slots].toSorted());
  });
});

describe("Abandoning a game linked to a board game", () => {
  it("keeps the score the board game had", async () => {
    const id = await readyTournament();
    const schedule = await start(id);
    const ids = await userIds();
    const { slots } = schedule.rounds[0].games[0];
    const humans = slots
      .filter((slot) => schedule.slots[slot].user !== null)
      .map((slot) => ids[slot]);
    const { gameId, state } = await storeGame(id, humans, 3, false);
    await linkScheduledGame(id, 1, 0, gameId);

    const response = await post(`${id}/schedule/abandon`, host, { round: 1, game: 0 });
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    const { result } = (response.body as TournamentInfo).schedule!.rounds[0].games[0];
    expect(result?.status).toBe("abandoned");
    // The score each player had when the game stopped
    for (const [seat, slot] of slots.filter((s) => schedule.slots[s].user !== null).entries()) {
      expect(result!.placements.find((placement) => placement.slot === slot)).toMatchObject({
        stars: state.players[seat].stars,
        coins: state.players[seat].coins,
      });
    }
  });

  it("ties everyone if the linked board game is gone or never started", async () => {
    const id = await readyTournament();
    await start(id);
    await linkScheduledGame(id, 1, 0, "no-such-game");
    await linkScheduledGame(id, 1, 1, await storeOddGame(id, {}));

    for (const game of [0, 1]) {
      const response = await post(`${id}/schedule/abandon`, host, { round: 1, game });
      expect(response.status, JSON.stringify(response.body)).toBe(200);
      const { result } = (response.body as TournamentInfo).schedule!.rounds[0].games[game];
      expect(result?.status).toBe("abandoned");
      expect(result!.placements.every(({ stars, coins }) => stars === 0 && coins === 0)).toBe(true);
    }
  });
});

describe("A tournament only bots can win", () => {
  it("plays itself out at once, with no winner, when no contestant holds a slot", async () => {
    const id = await readyTournament({ roundRobin: true, bracket: false, capacity: 4 }, []);
    const schedule = await start(id);
    expect(schedule.slots.every(({ user }) => user === null)).toBe(true);
    // Every game seats only bots, so each is played out as it is made
    expect(schedule.done).toBe(true);
    expect(schedule.rounds.every(({ status }) => status === "complete")).toBe(true);
    expect(schedule.winner).toBeNull();
  });
});

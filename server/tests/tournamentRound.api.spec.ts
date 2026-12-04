import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import supertest from "supertest";
import type {
  BoardGameLobbyConfig,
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
import {
  linkScheduledGame,
  recordLinkedGameResult,
} from "../src/services/tournamentRound.service.ts";
import { seededRandom } from "../src/services/tournamentFormat.ts";
import { type GameServer } from "../src/types.ts";

const host = { username: "user0", password: "pwd0000" };
const coHost = { username: "user1", password: "pwd1111" };
const PLAYERS = [
  { username: "user2", password: "pwd2222" },
  { username: "user3", password: "pwd3333" },
  { username: "user4", password: "pwd4444" },
  { username: "user5", password: "pwd5555" },
];
const MINUTE = 60 * 1000;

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
    tournamentName: "Format Cup",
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

/** Creates a tournament, and fails the test if that doesn't work */
async function create(overrides: Partial<TournamentCreatePayload> = {}): Promise<TournamentInfo> {
  const response = await post("create", host, settings(overrides));
  expect(response.status, JSON.stringify(response.body)).toBe(200);
  return response.body as TournamentInfo;
}

/**
 * A tournament whose contestants are user2-user5, about to start, so its
 * lineup is final once anyone loads it (bots fill the rest of `capacity`)
 */
async function readyTournament(overrides: Partial<TournamentCreatePayload> = {}): Promise<string> {
  const { tournamentId } = await create(overrides);
  for (const player of PLAYERS) {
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

/** Starts a tournament's schedule as its host */
async function start(id: string, seed = 7): Promise<TournamentScheduleInfo> {
  const response = await post(`${id}/schedule/start`, host, { seed });
  expect(response.status, JSON.stringify(response.body)).toBe(200);
  return (response.body as TournamentInfo).schedule!;
}

/** The users' ids, by slot holder name */
async function userIds(): Promise<string[]> {
  return Promise.all(
    PLAYERS.map(async ({ username }) => (await getUserByUsername(username))!.userId),
  );
}

/**
 * Reports every game of the active round: players score by how late they
 * joined (user5 best), and bots score nothing
 */
async function reportRound(id: string, schedule: TournamentScheduleInfo) {
  const active = schedule.rounds.find(({ status }) => status === "active")!;
  for (const [game, { slots }] of active.games.entries()) {
    const seats = [
      ...slots.map((slot) => ({
        slot,
        stars: schedule.slots[slot].user ? slot + 1 : 0,
        coins: 0,
        minigamesWon: 0,
      })),
      ...Array(schedule.playersPerGame - slots.length).fill({
        slot: null,
        stars: 0,
        coins: 0,
        minigamesWon: 0,
      }),
    ];
    const response = await post(`${id}/schedule/result`, host, {
      round: active.round,
      game,
      seats,
    });
    expect(response.status, JSON.stringify(response.body)).toBe(200);
  }
  return active.round;
}

describe("Validating a tournament's round count", () => {
  it("rejects too few rounds for a round robin set with the old flags", async () => {
    const response = await post(
      "create",
      host,
      settings({ roundRobin: true, bracket: false, capacity: 12, roundCount: 3 }),
    );
    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      error: "A round robin for 12 players in 4-player games needs at least 5 rounds (you chose 3)",
    });
  });

  it("requires a bracket to have exactly the rounds it takes", async () => {
    const tooMany = await post("create", host, settings({ capacity: 16, roundCount: 4 }));
    expect(tooMany.status).toBe(400);
    expect(tooMany.body).toEqual({
      error: "A bracket for 16 players in 4-player games takes exactly 3 rounds (you chose 4)",
    });
    expect((await create({ capacity: 16, roundCount: 3 })).format).toBe("bracket");
  });

  it("stores a named format, and sets the old flags to match it", async () => {
    const tournament = await create({
      format: "partialRoundRobin",
      rotations: 2,
      roundRobin: false,
      bracket: true,
      capacity: 12,
      roundCount: 2,
    });
    expect(tournament).toMatchObject({
      format: "partialRoundRobin",
      rotations: 2,
      roundRobin: true,
      bracket: false,
    });
    expect((await create({ format: "combination", capacity: 8, roundCount: 4 })).roundRobin).toBe(
      true,
    );
  });

  it("explains partial round robin settings that can't work", async () => {
    const missing = await post(
      "create",
      host,
      settings({ format: "partialRoundRobin", capacity: 12, roundCount: 2 }),
    );
    expect(missing.body).toEqual({
      error: "Choose how many rotations the partial round robin has",
    });
    const extra = await post(
      "create",
      host,
      settings({ format: "partialRoundRobin", rotations: 2, capacity: 12, roundCount: 3 }),
    );
    expect(extra.body).toEqual({
      error: "A partial round robin with 2 rotations takes exactly 2 rounds (you chose 3)",
    });
  });

  it("explains a combination that is too short", async () => {
    const response = await post("create", host, settings({ format: "combination", roundCount: 3 }));
    expect(response.body).toEqual({
      error:
        "A round robin then bracket for 8 players in 4-player games needs at least 4 rounds: 3 of round robin and 1 of bracket (you chose 3)",
    });
  });

  it("leaves tournaments without a format alone", async () => {
    const tournament = await create({
      roundRobin: false,
      bracket: false,
      capacity: 100,
      roundCount: 1,
    });
    expect(tournament.format).toBeUndefined();
  });

  it("checks the round count when a tournament is edited", async () => {
    const { tournamentId } = await create({ capacity: 8, roundCount: 2 });
    const edit = (overrides: Partial<TournamentCreatePayload>) => {
      const { coHost: _c, invited: _i, ...rest } = settings(overrides);
      return post(`${tournamentId}/edit`, host, rest);
    };
    const bigger = await edit({ capacity: 16, roundCount: 2 });
    expect(bigger.status).toBe(400);
    expect(bigger.body.error).toContain("takes exactly 3 rounds");
    expect((await edit({ capacity: 16, roundCount: 3 })).status).toBe(200);
  });

  it("keeps a partial round robin when an edit only sends the old flags", async () => {
    const { tournamentId } = await create({
      format: "partialRoundRobin",
      rotations: 2,
      capacity: 12,
      roundCount: 2,
    });
    const {
      coHost: _c,
      invited: _i,
      ...rest
    } = settings({
      roundRobin: true,
      bracket: false,
      capacity: 12,
      roundCount: 2,
      rotations: 2,
      tournamentName: "Renamed",
    });
    const response = await post(`${tournamentId}/edit`, host, rest);
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    expect(response.body).toMatchObject({ format: "partialRoundRobin", tournamentName: "Renamed" });

    // Changing the flags changes the format
    const { coHost: _c2, invited: _i2, ...bracket } = settings({ capacity: 12, roundCount: 3 });
    const changed = await post(`${tournamentId}/edit`, host, bracket);
    expect(changed.body).toMatchObject({ format: "bracket", roundRobin: false, bracket: true });
    expect(changed.body.rotations).toBeUndefined();
  });
});

describe("Running a tournament's schedule", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("won't start a tournament with neither round robin nor bracket", async () => {
    const id = await readyTournament({ roundRobin: false, bracket: false });
    const response = await post(`${id}/schedule/start`, host);
    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: "Choose a format before starting the tournament" });
    expect((await TournamentRepo.get(id)).schedule).toBeUndefined();
    // Nothing to show until it has a schedule
    const schedule = await supertest(app).get(`/api/tournament/${id}/schedule`);
    expect(schedule.status).toBe(404);
    expect(schedule.body).toEqual({ error: "This tournament hasn't started yet" });
  });

  it("only lets an organizer start it, once the lineup is final", async () => {
    const { tournamentId: early } = await create();
    expect((await post(`${early}/schedule/start`, host)).body).toEqual({
      error: "The tournament can't start until its lineup is final",
    });

    const id = await readyTournament();
    expect((await post(`${id}/schedule/start`, PLAYERS[0])).body).toEqual({
      error: "Only the host or cohost can run this tournament",
    });
    expect((await post(`${id}/schedule/start`, coHost)).status).toBe(200);
    expect((await post(`${id}/schedule/start`, host)).body).toEqual({
      error: "This tournament has already started",
    });
  });

  it("seats the contestants and the lineup's bots as slots", async () => {
    const id = await readyTournament();
    const schedule = await start(id);
    expect(schedule.slots.map(({ user }) => user?.username ?? null)).toEqual([
      "user2",
      "user3",
      "user4",
      "user5",
      null,
      null,
      null,
      null,
    ]);
    expect(schedule).toMatchObject({ format: "bracket", seed: 7, bracketRounds: 2, done: false });
    expect(schedule.rounds).toHaveLength(1);
    expect(schedule.rounds[0].games.map(({ slots }) => slots.length)).toEqual([4, 4]);

    const fetched = await supertest(app).get(`/api/tournament/${id}/schedule`);
    expect(fetched.body).toEqual(schedule);
  });

  it("plays a bracket through to a winner, never advancing bots", async () => {
    const id = await readyTournament();
    let schedule = await start(id);
    const round = await reportRound(id, schedule);
    let response = await post(`${id}/schedule/complete-round`, host, { round });
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    schedule = (response.body as TournamentInfo).schedule!;

    const [final] = schedule.rounds[1].games;
    expect(final.slots.every((slot) => schedule.slots[slot].user !== null)).toBe(true);

    await reportRound(id, schedule);
    response = await post(`${id}/schedule/complete-round`, host, { round: 2 });
    schedule = (response.body as TournamentInfo).schedule!;
    expect(schedule.done).toBe(true);
    expect(schedule.slots[schedule.winner!].user?.username).toBe("user5");
    expect(schedule.standings[0]).toMatchObject({ slot: schedule.winner, rank: 1 });
  });

  it("says who advances, and which bracket rounds are still to come", async () => {
    const id = await readyTournament();
    let schedule = await start(id);
    expect(schedule.progression?.advancing).toEqual([]);
    expect(schedule.progression?.upcomingRounds).toHaveLength(1);
    expect(schedule.progression?.upcomingRounds[0]).toMatchObject({ round: 2, phase: "bracket" });
    expect(schedule.progression?.upcomingRounds[0].gameSizes).toHaveLength(1);

    // Once the round's results are in, before it's completed
    await reportRound(id, schedule);
    const fetched = await supertest(app).get(`/api/tournament/${id}/schedule`);
    const { advancing } = (fetched.body as TournamentScheduleInfo).progression!;
    expect(advancing.map(({ round, game }) => [round, game])).toEqual([
      [1, 0],
      [1, 1],
    ]);
    for (const { slots } of advancing) {
      expect(slots.every((slot) => schedule.slots[slot].user !== null)).toBe(true);
    }

    // Completing the round seats exactly them in the final
    const response = await post(`${id}/schedule/complete-round`, host, { round: 1 });
    schedule = (response.body as TournamentInfo).schedule!;
    expect([...schedule.rounds[1].games[0].slots].sort()).toEqual(
      advancing.flatMap(({ slots }) => slots).sort(),
    );
    expect(schedule.progression?.upcomingRounds).toEqual([]);
  });

  it("makes each round's board games as the round starts, linked to its games", async () => {
    const id = await readyTournament();
    let schedule = await start(id);
    const ids = await userIds();
    const expectLinked = async (round: number) => {
      for (const [game, { slots, gameId }] of schedule.rounds[round - 1].games.entries()) {
        const record = await GameRepo.get(gameId!);
        const people = slots.flatMap((slot) => {
          const user = schedule.slots[slot].user;
          return user ? [ids[PLAYERS.findIndex((p) => p.username === user.username)]] : [];
        });
        expect(record).toMatchObject({
          type: "jamboree",
          tournamentId: id,
          tournamentGame: { round, game },
          players: people,
        });
        expect(record.boardGameLobby?.botCount).toBe(4 - people.length);
      }
    };
    await expectLinked(1);

    const round = await reportRound(id, schedule);
    const response = await post(`${id}/schedule/complete-round`, host, { round });
    schedule = (response.body as TournamentInfo).schedule!;
    await expectLinked(2);
  });

  it("doesn't start the tournament if its board games can't be made", async () => {
    const id = await readyTournament();
    vi.spyOn(GameRepo, "set").mockRejectedValue(new Error("The database is down"));
    const response = await post(`${id}/schedule/start`, host, { seed: 7 });
    expect(response.status).toBe(400);
    vi.restoreAllMocks();
    expect((await TournamentRepo.get(id)).schedule).toBeUndefined();
    // Trying again works
    const schedule = await start(id);
    expect(schedule.rounds[0].games.every(({ gameId }) => gameId !== undefined)).toBe(true);
  });

  it("lets only one of two simultaneous requests complete a round", async () => {
    const id = await readyTournament();
    const schedule = await start(id);
    const round = await reportRound(id, schedule);
    const responses = await Promise.all([
      post(`${id}/schedule/complete-round`, host, { round }),
      post(`${id}/schedule/complete-round`, coHost, { round }),
    ]);
    expect(responses.map(({ status }) => status).sort()).toEqual([200, 400]);
    expect(responses.find(({ status }) => status === 400)!.body).toEqual({
      error: "Round 1 is already complete",
    });
    expect((await TournamentRepo.get(id)).schedule!.rounds).toHaveLength(2);
  });

  it("won't complete a round with a game that has no result, until it is abandoned", async () => {
    const id = await readyTournament();
    await start(id);
    const response = await post(`${id}/schedule/complete-round`, host, { round: 1 });
    expect(response.body.error).toContain("still has games without a result");

    for (const game of [0, 1]) {
      expect((await post(`${id}/schedule/abandon`, host, { round: 1, game })).status).toBe(200);
    }
    const done = await post(`${id}/schedule/complete-round`, host, { round: 1 });
    expect(done.status).toBe(200);
    const schedule = (done.body as TournamentInfo).schedule!;
    expect(schedule.rounds[0].games.every(({ result }) => result?.status === "abandoned")).toBe(
      true,
    );
    // Abandoned games tie everyone, so the tie-break order picks up to two
    // players (never bots) from each game
    const isPlayer = (slot: number) => schedule.slots[slot].user !== null;
    const expected = schedule.rounds[0].games.reduce(
      (sum, { slots }) => sum + Math.min(2, slots.filter(isPlayer).length),
      0,
    );
    const final = schedule.rounds[1].games[0].slots;
    expect(final).toHaveLength(expected);
    expect(final.every(isPlayer)).toBe(true);
  });

  it("rejects a result that doesn't match the game", async () => {
    const id = await readyTournament();
    await start(id);
    const response = await post(`${id}/schedule/result`, host, {
      round: 1,
      game: 0,
      seats: [{ slot: null, stars: 0, coins: 0, minigamesWon: 0 }],
    });
    expect(response.body).toEqual({ error: "A game has 4 seats, but 1 were given" });
    expect((await post(`${id}/schedule/result`, host, { round: 1 })).status).toBe(400);
  });

  it("gives the same schedule for the same seed", async () => {
    const first = await start(await readyTournament());
    // The same players again, in a new tournament
    const second = await start(await readyTournament());
    // Each tournament has its own board games; who plays whom is the same
    const seating = (schedule: TournamentScheduleInfo) =>
      schedule.rounds.map(({ games, ...round }) => ({
        ...round,
        games: games.map(({ gameId: _gameId, ...game }) => game),
      }));
    expect(seating(second)).toEqual(seating(first));
  });

  it("hands a leaving player's slot to a bot", async () => {
    const id = await readyTournament({ roundRobin: true, bracket: false, roundCount: 3 });
    await start(id);
    const response = await post(`${id}/leave-request`, PLAYERS[1]);
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    expect(response.body.replacedByBot).toBe(true);
    const { schedule } = response.body.tournament as TournamentInfo;
    expect(schedule!.slots[1].user).toBeNull();
  });

  it("reads a game's result from the board game linked to it", async () => {
    const id = await readyTournament();
    const schedule = await start(id);
    const ids = await userIds();
    const { slots } = schedule.rounds[0].games[0];
    const humans = slots
      .filter((slot) => schedule.slots[slot].user !== null)
      .map((slot) => ids[slot]);

    // A finished Jamboree game seated with the game's players (and bots)
    const lobby: BoardGameLobbyConfig = {
      rounds: 5,
      boardLayoutId: "classic",
      characterIds: [null, null, null, null],
      botCount: 4 - humans.length,
    };
    let state = jamboreeLogic.start(humans.length, lobby, humans);
    const random = seededRandom(3);
    for (let round = 0; round < 5; round += 1) state = playRound(state, random);
    state = startFinale({ ...state, round: state.totalRounds });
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
      createdBy: ids[0],
      tournamentId: id,
    });

    await linkScheduledGame(id, 1, 0, gameId);
    const updated = (await recordLinkedGameResult(id, 1, 0)).schedule!;
    const { result } = updated.rounds[0].games[0];
    expect(result?.status).toBe("completed");
    expect(
      result!.placements
        .map(({ slot }) => slot)
        .filter((slot) => slot !== null)
        .sort(),
    ).toEqual([...slots].sort());
  });
});

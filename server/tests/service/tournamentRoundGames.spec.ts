import { afterEach, describe, expect, it, vi } from "vitest";
import {
  type BoardGameState,
  type TournamentFormat,
  scheduledMiniGameRound,
  tournamentMiniGames,
} from "@gamenite/shared";
import { type GameRecord, type TournamentScheduleRecord } from "../../src/models.ts";
import { ChatRepo, GameRepo, TournamentRepo } from "../../src/repository.ts";
import { getUserByUsername } from "../../src/services/auth.service.ts";
import {
  createGame,
  getGames,
  noteTournamentArrival,
  selectGameCharacter,
  startDueTournamentGames,
  startGame,
} from "../../src/services/game.service.ts";
import {
  buildSchedule,
  completeRound,
  getMinimumRoundCount,
  type SeatScore,
  withGameResult,
} from "../../src/services/tournamentFormat.ts";
import { catchUpTournaments } from "../../src/services/tournamentRound.service.ts";
import {
  TOURNAMENT_GAME_START_MS,
  tournamentGameId,
  withActiveRoundGames,
  withRoundGames,
} from "../../src/services/tournamentRoundGames.service.ts";
import { type GameServer, type GameServerSocket, type UserWithId } from "../../src/types.ts";
import {
  socketWatch,
  startDueTournamentGamesAndNotify,
} from "../../src/controllers/game.controller.ts";
import { setSocketServer } from "../../src/realtime.ts";

const NOW = new Date("2026-12-03T12:00:00Z");
const HOST = "host-id";
const SETTINGS = { host: HOST, gameRoundCount: 5 as const };

afterEach(() => {
  vi.restoreAllMocks();
});

/** A schedule whose slots are held by the given user ids, or bots (null) */
function newSchedule(
  format: TournamentFormat,
  holders: (string | null)[],
  roundCount = getMinimumRoundCount(format, holders.length, 4),
): TournamentScheduleRecord {
  return {
    format,
    seed: 42,
    playersPerGame: 4,
    slots: holders,
    ...buildSchedule(format, holders.length, 4, roundCount, {}, 42),
    startedAt: NOW.toISOString(),
  };
}

/** `count` slots held by "u0", "u1", ..., except the slots in `bots` */
const holders = (count: number, bots: number[] = []) =>
  [...Array(count).keys()].map((slot) => (bots.includes(slot) ? null : `u${slot}`));

/** Stores a tournament with a schedule, and returns its id */
async function storeTournament(
  schedule: TournamentScheduleRecord,
  host: string = HOST,
): Promise<string> {
  return TournamentRepo.add({
    tournamentName: "Round Games Cup",
    description: "",
    rules: "",
    createdBy: host,
    createdAt: NOW.toISOString(),
    host,
    participants: [],
    roundRobin: schedule.format !== "bracket",
    bracket: schedule.format !== "roundRobin",
    bannedWords: [],
    kickOut: false,
    gameRoundCount: 5,
    capacity: schedule.slots.length,
    date: NOW.toISOString(),
    schedule,
  });
}

/** Records every game of the active round (slot s scores s stars), then completes it */
function playRound(schedule: TournamentScheduleRecord): TournamentScheduleRecord {
  const active = schedule.rounds.find(({ status }) => status === "active")!;
  let updated = schedule;
  active.games.forEach(({ slots }, game) => {
    const seats: SeatScore[] = [
      ...slots.map((slot) => ({ slot, stars: slot, coins: 0, minigamesWon: 0 })),
      ...Array.from({ length: 4 - slots.length }, () => ({
        slot: null,
        stars: 0,
        coins: 0,
        minigamesWon: 0,
      })),
    ];
    updated = withGameResult(updated, active.round, game, seats);
  });
  return completeRound(updated, active.round, NOW);
}

/** Every game record, by id */
async function allGames(): Promise<Map<string, GameRecord>> {
  const keys = await GameRepo.getAllKeys();
  const records = await GameRepo.getMany(keys);
  return new Map(keys.map((key, index) => [key, records[index]]));
}

/** Checks every game of a round is linked to a board game made just for it */
async function expectRoundGames(
  tournamentId: string,
  schedule: TournamentScheduleRecord,
  round: number,
  host: string = HOST,
) {
  const scheduled = schedule.rounds.find((r) => r.round === round)!;
  for (const [game, { slots, gameId }] of scheduled.games.entries()) {
    expect(gameId).toBeDefined();
    const record = await GameRepo.get(gameId!);
    const people = slots.flatMap((slot) => schedule.slots[slot] ?? []);
    expect(record).toMatchObject({
      type: "jamboree",
      tournamentId,
      tournamentGame: { round, game },
      createdBy: host,
      players: people,
    });
    expect(record.boardGameLobby).toEqual({
      rounds: 5,
      boardLayoutId: "classic",
      characterIds: [null, null, null, null],
      botCount: 4 - people.length,
      tournament: scheduledMiniGameRound(schedule, round, game),
    });
  }
}

describe("withRoundGames", () => {
  it.each([
    ["roundRobin", holders(8)],
    ["roundRobin", holders(10, [8, 9])],
    ["bracket", holders(16, [3, 9, 14])],
    ["combination", holders(16, [12, 13, 14, 15])],
  ] as const)("makes a %s's first round of board games", async (format, slots) => {
    const schedule = newSchedule(format, [...slots]);
    const tournamentId = await storeTournament(schedule);
    const linked = await withActiveRoundGames(tournamentId, SETTINGS, schedule, NOW);
    await expectRoundGames(tournamentId, linked, 1);
    // Only the active round gets games
    for (const round of linked.rounds.slice(1)) {
      expect(round.games.every(({ gameId }) => gameId === undefined)).toBe(true);
    }
  });

  it("makes each later round's board games, through a bracket to its final", async () => {
    let schedule = newSchedule("bracket", holders(16));
    const tournamentId = await storeTournament(schedule);
    schedule = await withActiveRoundGames(tournamentId, SETTINGS, schedule, NOW);
    while (!schedule.completedAt) {
      const before = schedule.rounds.length;
      schedule = await withActiveRoundGames(tournamentId, SETTINGS, playRound(schedule), NOW);
      if (schedule.rounds.length > before)
        await expectRoundGames(tournamentId, schedule, before + 1);
    }
    expect(schedule.rounds).toHaveLength(getMinimumRoundCount("bracket", 16, 4));
    // A finished tournament makes no more
    const games = (await allGames()).size;
    expect(await withActiveRoundGames(tournamentId, SETTINGS, schedule, NOW)).toBe(schedule);
    expect((await allGames()).size).toBe(games);
  });

  it("makes a combination's first bracket round once the round robin is over", async () => {
    let schedule = newSchedule("combination", holders(16, [12, 13, 14, 15]));
    const tournamentId = await storeTournament(schedule);
    for (let round = 0; round < schedule.roundRobinRounds; round += 1) {
      schedule = await withActiveRoundGames(tournamentId, SETTINGS, playRound(schedule), NOW);
    }
    const bracket = schedule.rounds.find(({ phase }) => phase === "bracket")!;
    expect(bracket.status).toBe("active");
    await expectRoundGames(tournamentId, schedule, bracket.round);
  });

  it("plays out a game of only bots at once", async () => {
    // Slot 0 is the only person, so the other games are all bots
    const schedule = await (async () => {
      const made = newSchedule("roundRobin", holders(12, [...Array(12).keys()].slice(1)));
      const tournamentId = await storeTournament(made);
      return {
        tournamentId,
        linked: await withActiveRoundGames(tournamentId, SETTINGS, made, NOW),
      };
    })();
    const { linked } = schedule;
    for (const [game, { slots, gameId }] of linked.rounds[0].games.entries()) {
      const record = await GameRepo.get(gameId!);
      if (slots.includes(0)) {
        expect(record.state).toBeUndefined();
        expect(record.done).toBe(false);
        continue;
      }
      expect(record.players).toEqual([]);
      expect(record.done).toBe(true);
      // Never recorded in anyone's activity history
      expect(record.completedAt).toBeUndefined();
      const state = record.state as BoardGameState;
      expect(state.finale?.stage).toBe("podium");
      expect(state.players.every(({ isBot }) => isBot)).toBe(true);
      // Its mini-games follow the round's level mix
      const kinds = state.activityLog
        .filter((entry) => entry.type === "minigame" && entry.playerIndex === 0)
        .map((entry) => (entry as { kind: string }).kind);
      expect(kinds).toEqual(
        tournamentMiniGames(scheduledMiniGameRound(linked, 1, game), state.totalRounds),
      );
    }
  });

  it("never makes a second game for a scheduled game", async () => {
    const schedule = newSchedule("roundRobin", holders(8));
    const tournamentId = await storeTournament(schedule);
    const first = await withActiveRoundGames(tournamentId, SETTINGS, schedule, NOW);
    const games = (await allGames()).size;

    // Run again on the linked schedule: nothing to make
    expect(await withActiveRoundGames(tournamentId, SETTINGS, first, NOW)).toEqual(first);
    // Run again as if the first run's schedule was never saved: its games are found, not remade
    const again = await withActiveRoundGames(tournamentId, SETTINGS, schedule, NOW);
    expect(again).toEqual(first);
    expect((await allGames()).size).toBe(games);
  });

  it("leaves nothing behind if making a game fails, and can try again", async () => {
    const schedule = newSchedule("bracket", holders(16));
    const tournamentId = await storeTournament(schedule);
    const games = (await GameRepo.getAllKeys()).length;
    const chats = (await ChatRepo.getAllKeys()).length;

    const set = GameRepo.set.bind(GameRepo);
    let calls = 0;
    vi.spyOn(GameRepo, "set").mockImplementation(async (key, record) => {
      calls += 1;
      if (calls === 3) throw new Error("The database is down");
      return set(key, record);
    });
    await expect(withActiveRoundGames(tournamentId, SETTINGS, schedule, NOW)).rejects.toThrow(
      "The database is down",
    );
    expect((await GameRepo.getAllKeys()).length).toBe(games);
    expect((await ChatRepo.getAllKeys()).length).toBe(chats);

    vi.restoreAllMocks();
    const linked = await withActiveRoundGames(tournamentId, SETTINGS, schedule, NOW);
    await expectRoundGames(tournamentId, linked, 1);
  });

  it("keeps the games a round already has, and makes the rest", async () => {
    const schedule = newSchedule("bracket", holders(16));
    const tournamentId = await storeTournament(schedule);
    const linked = await withActiveRoundGames(tournamentId, SETTINGS, schedule, NOW);
    // Unlink all but the first game, and delete their board games
    const partial: TournamentScheduleRecord = {
      ...linked,
      rounds: linked.rounds.map((round, index) =>
        index !== 0
          ? round
          : { ...round, games: round.games.map((g, i) => (i === 0 ? g : { slots: g.slots })) },
      ),
    };
    for (const { gameId } of linked.rounds[0].games.slice(1)) await GameRepo.delete(gameId!);

    const relinked = await withActiveRoundGames(tournamentId, SETTINGS, partial, NOW);
    expect(relinked.rounds[0].games[0].gameId).toBe(linked.rounds[0].games[0].gameId);
    await expectRoundGames(tournamentId, relinked, 1);
  });

  it("gives each board game an id made from its scheduled game", async () => {
    const schedule = newSchedule("roundRobin", holders(8));
    const tournamentId = await storeTournament(schedule);
    const linked = await withActiveRoundGames(tournamentId, SETTINGS, schedule, NOW);
    expect(linked.rounds[0].games.map(({ gameId }) => gameId)).toEqual(
      linked.rounds[0].games.map((_, game) => tournamentGameId(tournamentId, 1, game)),
    );
    expect(tournamentGameId("t1", 2, 0)).toBe("t1-round-2-game-0");
  });

  it("refuses a round the schedule doesn't have", async () => {
    const schedule = newSchedule("bracket", holders(8));
    await expect(withRoundGames("t", SETTINGS, schedule, 5, NOW)).rejects.toThrow(
      "There is no round 5",
    );
  });
});

describe("catchUpTournaments", () => {
  it("makes the games an active round was left without, once", async () => {
    // Saving the tournament looks its players up, so they're real users
    const ids = await Promise.all(
      [0, 1, 2, 3, 4, 5].map(async (n) => (await getUserByUsername(`user${n}`))!.userId),
    );
    const host = ids[0];
    const schedule = newSchedule("roundRobin", [...ids, null, null]);
    const tournamentId = await storeTournament(schedule, host);
    // Two checks at once still make one game per scheduled game
    const [first, second] = await Promise.all([catchUpTournaments(NOW), catchUpTournaments(NOW)]);
    expect(first + second).toBe(1);
    const saved = (await TournamentRepo.get(tournamentId)).schedule!;
    await expectRoundGames(tournamentId, saved, 1, host);
    const made = [...(await allGames()).values()].filter((g) => g.tournamentId === tournamentId);
    expect(made).toHaveLength(saved.rounds[0].games.length);
    expect(await catchUpTournaments(NOW)).toBe(0);
  });
});

describe("Playing a tournament's game", () => {
  /** Real users, so games can be started and joined */
  async function users(...names: string[]): Promise<UserWithId[]> {
    return Promise.all(
      names.map(async (username) => ({
        username,
        userId: (await getUserByUsername(username))!.userId,
      })),
    );
  }

  /** A tournament round with one game, seating these users (and bots) */
  async function tournamentGame(seated: UserWithId[]) {
    const schedule = newSchedule("bracket", [
      ...seated.map(({ userId }) => userId),
      ...Array<null>(4 - seated.length).fill(null),
    ]);
    const tournamentId = await storeTournament(schedule);
    const linked = await withActiveRoundGames(tournamentId, SETTINGS, schedule, NOW);
    await TournamentRepo.set(tournamentId, {
      ...(await TournamentRepo.get(tournamentId)),
      schedule: linked,
    });
    return linked.rounds[0].games[0].gameId!;
  }

  it("can be started by any player seated in it, but nobody else", async () => {
    const [user2, user3, user4] = await users("user2", "user3", "user4");
    const gameId = await tournamentGame([user2, user3]);
    await expect(startGame(gameId, user4)).rejects.toThrow("not in");
    await startGame(gameId, user3);
    const record = await GameRepo.get(gameId);
    expect((record.state as BoardGameState).players.map(({ isBot }) => isBot)).toEqual([
      false,
      false,
      true,
      true,
    ]);
  });

  it("still only lets the creator start a game outside tournaments", async () => {
    const [user2, user3] = await users("user2", "user3");
    const { gameId } = await createGame(user2, "jamboree", NOW, {
      rounds: 5,
      boardLayoutId: "classic",
      characterIds: [null, null, null, null],
      botCount: 2,
    });
    const record = await GameRepo.get(gameId);
    await GameRepo.set(gameId, { ...record, players: [user2.userId, user3.userId] });
    await expect(startGame(gameId, user3)).rejects.toThrow("don't host");
    await startGame(gameId, user2);
  });

  it("isn't listed among the public games", async () => {
    const [user2] = await users("user2");
    const gameId = await tournamentGame([user2]);
    expect((await getGames()).map((game) => game.gameId)).not.toContain(gameId);
  });

  it("notes who has opened it before it starts", async () => {
    const [user2, user3, user4] = await users("user2", "user3", "user4");
    const gameId = await tournamentGame([user2, user3]);
    await noteTournamentArrival(gameId, user3);
    await noteTournamentArrival(gameId, user3);
    await noteTournamentArrival(gameId, user4); // not seated
    expect((await GameRepo.get(gameId)).arrived).toEqual([user3.userId]);

    await startGame(gameId, user3);
    await noteTournamentArrival(gameId, user2); // too late
    expect((await GameRepo.get(gameId)).arrived).toEqual([user3.userId]);
  });

  it("doesn't note arrivals in games outside tournaments", async () => {
    const [user2] = await users("user2");
    const { gameId } = await createGame(user2, "nim", NOW);
    await noteTournamentArrival(gameId, user2);
    expect((await GameRepo.get(gameId)).arrived).toBeUndefined();
  });
});

describe("startDueTournamentGames", () => {
  const later = new Date(NOW.getTime() + TOURNAMENT_GAME_START_MS);
  const users = async (...names: string[]) =>
    Promise.all(
      names.map(async (username) => ({
        username,
        userId: (await getUserByUsername(username))!.userId,
      })),
    );

  async function tournamentGame(seated: UserWithId[]) {
    const schedule = newSchedule("bracket", [
      ...seated.map(({ userId }) => userId),
      ...Array<null>(4 - seated.length).fill(null),
    ]);
    const tournamentId = await storeTournament(schedule);
    const linked = await withActiveRoundGames(tournamentId, SETTINGS, schedule, NOW);
    await TournamentRepo.set(tournamentId, {
      ...(await TournamentRepo.get(tournamentId)),
      schedule: linked,
    });
    return linked.rounds[0].games[0].gameId!;
  }

  it("waits until the game has waited long enough", async () => {
    const [user2] = await users("user2");
    const gameId = await tournamentGame([user2]);
    expect(await startDueTournamentGames(new Date(later.getTime() - 1))).toEqual([]);
    expect((await GameRepo.get(gameId)).state).toBeUndefined();
  });

  it("gives the seats of players who never opened it to bots", async () => {
    const [user2, user3, user4] = await users("user2", "user3", "user4");
    const gameId = await tournamentGame([user2, user3, user4]);
    await noteTournamentArrival(gameId, user3);
    await selectGameCharacter(gameId, user3, "yoshi");
    await selectGameCharacter(gameId, user2, "bowser"); // but never opened it

    const started = await startDueTournamentGames(later);
    expect(started.map(({ gameId: id }) => id)).toEqual([gameId]);
    expect(started[0].updates?.players.map(({ userId }) => userId)).toEqual([user3.userId]);
    const record = await GameRepo.get(gameId);
    expect(record.players).toEqual([user3.userId]);
    expect(record.startedAt).toBe(later.toISOString());
    const state = record.state as BoardGameState;
    expect(state.players.map(({ isBot }) => isBot)).toEqual([false, true, true, true]);
    // The player who came keeps their character
    expect(state.players[0].characterId).toBe("yoshi");
    expect(record.boardGameLobby?.botCount).toBe(3);

    // A started game isn't started again
    expect(await startDueTournamentGames(later)).toEqual([]);
  });

  it("has bots play it out if nobody came", async () => {
    const [user2, user3] = await users("user2", "user3");
    const gameId = await tournamentGame([user2, user3]);
    const started = await startDueTournamentGames(later);
    expect(started).toEqual([{ gameId, updates: null }]);
    const record = await GameRepo.get(gameId);
    expect(record).toMatchObject({ players: [], done: true });
    expect(record.completedAt).toBeUndefined();
    expect((record.state as BoardGameState).finale?.stage).toBe("podium");
  });

  it("only starts games of rounds still being played", async () => {
    const [user2] = await users("user2");
    const gameId = await tournamentGame([user2]);
    const tournamentId = (await GameRepo.get(gameId)).tournamentId!;
    const record = await TournamentRepo.get(tournamentId);
    // A round with a game that has no board game yet is passed over...
    const unlinked = record.schedule!.rounds.map((round) => ({
      ...round,
      games: round.games.map(({ slots }) => ({ slots })),
    }));
    await TournamentRepo.set(tournamentId, {
      ...record,
      schedule: { ...record.schedule!, rounds: unlinked },
    });
    expect(await startDueTournamentGames(later)).toEqual([]);
    // ...and so is a tournament that is over
    await TournamentRepo.set(tournamentId, {
      ...record,
      schedule: { ...record.schedule!, completedAt: NOW.toISOString() },
    });
    expect(await startDueTournamentGames(later)).toEqual([]);
    expect((await GameRepo.get(gameId)).state).toBeUndefined();
  });

  it("doesn't start a game a player started while it was being checked", async () => {
    const [user2] = await users("user2");
    const gameId = await tournamentGame([user2]);
    // The check sees the game as it was before the player started it
    const waiting = await GameRepo.getMany([gameId]);
    await startGame(gameId, user2);
    const started = await GameRepo.get(gameId);
    const getMany = GameRepo.getMany.bind(GameRepo);
    vi.spyOn(GameRepo, "getMany").mockImplementation(async (keys) =>
      (await getMany(keys)).map((record, i) => (keys[i] === gameId ? waiting[0] : record)),
    );
    expect(await startDueTournamentGames(later)).toEqual([]);
    expect(await GameRepo.get(gameId)).toEqual(started);
  });

  it("leaves games a player already started, and games outside tournaments, alone", async () => {
    const [user2, user3] = await users("user2", "user3");
    const startedId = await tournamentGame([user2]);
    await startGame(startedId, user2);
    const before = await GameRepo.get(startedId);
    const { gameId: casual } = await createGame(user3, "jamboree", NOW, {
      rounds: 5,
      boardLayoutId: "classic",
      characterIds: [null, null, null, null],
      botCount: 3,
    });

    expect(await startDueTournamentGames(new Date(later.getTime() + 60 * 60 * 1000))).toEqual([]);
    expect(await GameRepo.get(startedId)).toEqual(before);
    expect((await GameRepo.get(casual)).state).toBeUndefined();
  });
});

describe("The game controller, for a tournament's games", () => {
  const later = new Date(NOW.getTime() + TOURNAMENT_GAME_START_MS);

  /** A tournament round with one game, seating user2 and user3 (and bots), hosted by user0 */
  async function tournamentGame() {
    const [host, ...seated] = await Promise.all(
      ["user0", "user2", "user3"].map(async (name) => (await getUserByUsername(name))!.userId),
    );
    const schedule = newSchedule("bracket", [...seated, null, null]);
    const tournamentId = await storeTournament(schedule, host);
    const linked = await withActiveRoundGames(tournamentId, { ...SETTINGS, host }, schedule, NOW);
    await TournamentRepo.set(tournamentId, {
      ...(await TournamentRepo.get(tournamentId)),
      schedule: linked,
    });
    return { gameId: linked.rounds[0].games[0].gameId!, seated };
  }

  it("notes a seated player's arrival when they open the game", async () => {
    const { gameId, seated } = await tournamentGame();
    const socket = {
      id: "test-socket",
      rooms: new Set<string>(),
      join: vi.fn(),
      emit: vi.fn(),
    } as unknown as GameServerSocket;
    await socketWatch(
      socket,
      {} as GameServer,
    )({
      auth: { username: "user3", password: "pwd3333" },
      payload: gameId,
    });
    expect(vi.mocked(socket.emit)).toHaveBeenCalledWith(
      "gameWatched",
      expect.objectContaining({ gameId, view: null }),
    );
    expect((await GameRepo.get(gameId)).arrived).toEqual([seated[1]]);
  });

  it("starts due games once a minute, and tells anyone watching", async () => {
    const { gameId, seated } = await tournamentGame();
    await noteTournamentArrival(gameId, { userId: seated[0], username: "user2" });
    const sent: { room: string; event: string }[] = [];
    setSocketServer({
      to: (room: string) => ({ emit: (event: string) => sent.push({ room, event }) }),
    } as unknown as GameServer);

    // A second game nobody came to is played out by bots, with no views to send
    const { gameId: emptyGame } = await tournamentGame();

    expect(await startDueTournamentGamesAndNotify(later)).toBe(2);
    expect((await GameRepo.get(emptyGame)).done).toBe(true);
    // Its result is recorded, which finishes its one-game tournament
    const emptyTournament = (await GameRepo.get(emptyGame)).tournamentId!;
    expect((await TournamentRepo.get(emptyTournament)).schedule?.completedAt).toBeDefined();
    expect(sent).toContainEqual({
      room: `tournament:${emptyTournament}`,
      event: "tournamentUpdated",
    });
    expect(sent.filter(({ room }) => room.startsWith(emptyGame))).toEqual([]);
    expect(sent).toContainEqual({ room: gameId, event: "gameStateUpdated" });
    expect(sent).toContainEqual({ room: `${gameId}-${seated[0]}`, event: "gameStateUpdated" });
    expect(await startDueTournamentGamesAndNotify(later)).toBe(0);
  });
});

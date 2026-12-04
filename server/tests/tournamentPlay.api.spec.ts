import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import supertest from "supertest";
import type {
  AwardCeremony,
  BoardGameState,
  NotificationInfo,
  ProfileTournamentBadge,
  TournamentCreatePayload,
  TournamentFullLeaderboard,
  TournamentInfo,
  TournamentLeaderboard,
  TournamentScheduleInfo,
} from "@gamenite/shared";
import { app } from "../src/app.ts";
import { jamboreeLogic } from "../src/games/jamboree.ts";
import { setSocketServer } from "../src/realtime.ts";
import {
  AchievementProgressRepo,
  GameRepo,
  NotificationRepo,
  TournamentRepo,
  XpAwardRepo,
} from "../src/repository.ts";
import { getUserByUsername } from "../src/services/auth.service.ts";
import { progressKey } from "../src/services/achievement.service.ts";
import { createGame } from "../src/services/game.service.ts";
import { seededRandom } from "../src/services/tournamentFormat.ts";
import { playOutGame } from "../src/services/tournamentGameSeed.service.ts";
import {
  catchUpTournaments,
  recordFinishedTournamentGame,
  recordLinkedGameResult,
} from "../src/services/tournamentRound.service.ts";
import { type GameServer } from "../src/types.ts";

/*
 * Playing a tournament through: board games' results recorded as they finish,
 * rounds completing by themselves, players told their games are ready, the
 * award ceremony, profile badges, and the leaderboards' official standings.
 */

const host = { username: "user0", password: "pwd0000" };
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

afterEach(() => {
  vi.restoreAllMocks();
});

/** Sends a request to a tournament route */
function post(path: string, auth: object, payload: object = {}) {
  return supertest(app).post(`/api/tournament/${path}`).send({ auth, payload });
}

/** Tournament settings a week from now, with any changes */
function settings(overrides: Partial<TournamentCreatePayload> = {}): TournamentCreatePayload {
  return {
    tournamentName: "Play Cup",
    description: "",
    rules: "",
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
 * A tournament with `players` as contestants (bots fill the rest of its
 * capacity), started with a seed
 */
async function started(
  overrides: Partial<TournamentCreatePayload> = {},
  players = PLAYERS,
): Promise<{ id: string; schedule: TournamentScheduleInfo }> {
  const created = await post("create", host, settings(overrides));
  expect(created.status, JSON.stringify(created.body)).toBe(200);
  const { tournamentId: id } = created.body as TournamentInfo;
  for (const player of players) {
    await post("invite/create", host, {
      tournamentId: id,
      audience: { kind: "user", username: player.username },
    });
    expect((await post(`${id}/join`, player)).status).toBe(200);
  }
  const record = await TournamentRepo.get(id);
  await TournamentRepo.set(id, {
    ...record,
    date: new Date(Date.now() + 10 * MINUTE).toISOString(),
  });
  const response = await post(`${id}/schedule/start`, host, { seed: 7 });
  expect(response.status, JSON.stringify(response.body)).toBe(200);
  return { id, schedule: (response.body as TournamentInfo).schedule! };
}

/** The tournament's schedule, as the server has it now */
async function scheduleOf(id: string): Promise<TournamentScheduleInfo> {
  return (await supertest(app).get(`/api/tournament/${id}/schedule`))
    .body as TournamentScheduleInfo;
}

/** Plays a tournament's board game through to its finale, without recording it */
async function finishBoardGame(gameId: string, seed = 1) {
  const record = await GameRepo.get(gameId);
  if (record.state && (record.state as BoardGameState).finale) return;
  const state =
    (record.state as BoardGameState | undefined) ??
    jamboreeLogic.start(record.players.length, record.boardGameLobby, record.players);
  await GameRepo.set(gameId, {
    ...record,
    state: playOutGame(state, seededRandom(seed)),
    startedAt: new Date().toISOString(),
  });
}

/** Finishes a board game and records it, as a move that finishes it does */
async function finishAndRecord(gameId: string, seed = 1) {
  await finishBoardGame(gameId, seed);
  return recordFinishedTournamentGame(gameId, new Date());
}

/** Every game id of the active round */
const activeGameIds = (schedule: TournamentScheduleInfo) =>
  schedule.rounds.find(({ status }) => status === "active")!.games.map(({ gameId }) => gameId!);

/**
 * Reports every game of the active round that has no result, by hand: players
 * score by how late they joined (user5 best), and bots score nothing
 */
async function reportRound(id: string) {
  const schedule = await scheduleOf(id);
  const active = schedule.rounds.find(({ status }) => status === "active")!;
  for (const [game, { slots, result }] of active.games.entries()) {
    if (result) continue;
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

/** Plays every round by hand until the tournament is over */
async function playOutByHand(id: string) {
  for (let guard = 0; guard < 10 && !(await scheduleOf(id)).done; guard += 1) {
    const round = await reportRound(id);
    const response = await post(`${id}/schedule/complete-round`, host, { round });
    expect(response.status, JSON.stringify(response.body)).toBe(200);
  }
}

/** A player's notifications */
async function notificationsOf(user: { username: string; password: string }) {
  const response = await supertest(app)
    .post("/api/notification/list")
    .send({ auth: user, payload: {} });
  return response.body as NotificationInfo[];
}

describe("Recording a tournament's board games as they finish", () => {
  it("records a game's result as soon as its board game finishes", async () => {
    const { id, schedule } = await started();
    const [first, second] = activeGameIds(schedule);
    const info = await finishAndRecord(first);
    const round = info!.schedule!.rounds[0];
    expect(round.games[0].result?.status).toBe("completed");
    // The other game is still being played, so the round goes on
    expect(round.status).toBe("active");
    expect(round.games[1].result).toBeUndefined();
    expect((await scheduleOf(id)).rounds[0].games[0].result).toBeDefined();
    expect(second).toBeDefined();
  });

  it("leaves games that aren't a tournament's, or haven't finished, alone", async () => {
    const { schedule } = await started();
    expect(await recordFinishedTournamentGame("no-such-game", new Date())).toBeNull();
    const user = (await getUserByUsername("user2"))!;
    const { gameId } = await createGame(user, "nim", new Date());
    expect(await recordFinishedTournamentGame(gameId, new Date())).toBeNull();
    expect(await recordFinishedTournamentGame(activeGameIds(schedule)[0], new Date())).toBeNull();
  });

  it("completes the round once every game has finished, and starts the next", async () => {
    const { id, schedule } = await started();
    let info: TournamentInfo | null = null;
    for (const gameId of activeGameIds(schedule)) info = await finishAndRecord(gameId);
    const [first, final] = info!.schedule!.rounds;
    expect(first.status).toBe("complete");
    expect(final.status).toBe("active");
    expect(final.games[0].gameId).toBeDefined();

    // Its players are told their game is ready, with a link to it
    for (const slot of final.games[0].slots) {
      const username = info!.schedule!.slots[slot].user!.username;
      const player = PLAYERS.find((p) => p.username === username)!;
      const ready = (await notificationsOf(player)).filter(
        ({ kind }) => kind === "tournamentGameReady",
      );
      expect(ready.map(({ link }) => link)).toContain(`/game/${final.games[0].gameId}`);
    }
    expect((await scheduleOf(id)).rounds[1].status).toBe("active");
  });

  it("finishes the tournament, and awards its XP, once the final finishes", async () => {
    const { id, schedule } = await started();
    for (const gameId of activeGameIds(schedule)) await finishAndRecord(gameId);
    const final = activeGameIds(await scheduleOf(id));
    const info = await finishAndRecord(final[0]);
    expect(info!.schedule!.done).toBe(true);
    const winner = info!.schedule!.winner!;
    const winnerId = (await getUserByUsername(info!.schedule!.slots[winner].user!.username))!
      .userId;
    expect(await XpAwardRepo.find(`tournament:${id}:${winnerId}`)).not.toBeNull();
    // A finished tournament has nothing more to record
    expect(await finishAndRecord(final[0])).toBeNull();
  });

  it("tells each player their first game is ready when the tournament starts", async () => {
    const { schedule } = await started();
    for (const player of PLAYERS) {
      const slot = schedule.slots.find(({ user }) => user?.username === player.username)!.slot;
      const game = schedule.rounds[0].games.find(({ slots }) => slots.includes(slot))!;
      const ready = (await notificationsOf(player)).find(
        ({ kind }) => kind === "tournamentGameReady",
      );
      expect(ready).toMatchObject({ link: `/game/${game.gameId}`, tournamentName: "Play Cup" });
    }
    // Bots aren't told anything
    const records = await NotificationRepo.getMany(await NotificationRepo.getAllKeys());
    expect(records.filter(({ kind }) => kind === "tournamentGameReady")).toHaveLength(4);
  });

  it("says which tournament a game is played for, so its players can start it", async () => {
    const { id, schedule } = await started();
    const [gameId] = activeGameIds(schedule);
    const game = (await supertest(app).get(`/api/game/${gameId}`)).body as {
      tournamentId?: string;
    };
    expect(game.tournamentId).toBe(id);
    // A game outside tournaments doesn't
    const user = (await getUserByUsername("user2"))!;
    const { gameId: casual } = await createGame(user, "nim", new Date());
    expect(
      ((await supertest(app).get(`/api/game/${casual}`)).body as { tournamentId?: string })
        .tournamentId,
    ).toBeUndefined();
  });

  it("plays a tournament of only bots straight through to its end", async () => {
    const { schedule } = await started({}, []);
    expect(schedule.done).toBe(true);
    expect(schedule.winner).toBeNull();
    expect(schedule.rounds.every(({ status }) => status === "complete")).toBe(true);
  });

  it("leaves completing the round to the host when results are entered by hand", async () => {
    const { id } = await started();
    await reportRound(id);
    const schedule = await scheduleOf(id);
    expect(schedule.rounds[0].status).toBe("active");
    expect(schedule.rounds[0].games.every(({ result }) => result)).toBe(true);
  });

  it("moves on even if its players can't be told, or awarded XP", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(NotificationRepo, "add").mockRejectedValue(new Error("The database is down"));
    vi.spyOn(XpAwardRepo, "set").mockRejectedValue(new Error("The database is down"));
    const { id, schedule } = await started();
    for (const gameId of activeGameIds(schedule)) await finishAndRecord(gameId);
    const info = await finishAndRecord(activeGameIds(await scheduleOf(id))[0]);
    expect(info!.schedule!.done).toBe(true);
    expect(logged).toHaveBeenCalledWith(
      expect.stringContaining("Could not tell"),
      expect.any(Error),
    );
    expect(logged).toHaveBeenCalledWith(
      expect.stringContaining("Could not award XP"),
      expect.any(Error),
    );
  });

  it("waits for a game marked done that has nothing to read a result from", async () => {
    const { id, schedule } = await started();
    const [first] = activeGameIds(schedule);
    const record = await GameRepo.get(first);
    await GameRepo.set(first, { ...record, done: true });
    expect(await recordFinishedTournamentGame(first, new Date())).toBeNull();
    expect((await scheduleOf(id)).rounds[0].games[0].result).toBeUndefined();
  });

  it("won't read a result from a linked game that hasn't finished", async () => {
    const { id } = await started();
    await expect(recordLinkedGameResult(id, 1, 0)).rejects.toThrow(
      "Game 0 of round 1 hasn't finished",
    );
  });

  it("catches up on finished games whose results weren't recorded", async () => {
    const { id, schedule } = await started();
    const [first] = activeGameIds(schedule);
    await finishBoardGame(first);
    expect((await scheduleOf(id)).rounds[0].games[0].result).toBeUndefined();
    expect(await catchUpTournaments(new Date())).toBe(1);
    expect((await scheduleOf(id)).rounds[0].games[0].result).toBeDefined();
    expect(await catchUpTournaments(new Date())).toBe(0);
  });
});

describe("Award ceremonies", () => {
  /** Unlocks an achievement for a player, at a time */
  async function unlock(username: string, achievementId: string, at: Date) {
    const userId = (await getUserByUsername(username))!.userId;
    await AchievementProgressRepo.set(progressKey(achievementId, userId), {
      userId,
      achievementId,
      progress: 1,
      unlockedAt: at.toISOString(),
    });
  }

  it("isn't there for a tournament that doesn't exist, or hasn't finished", async () => {
    expect((await supertest(app).get("/api/tournament/nope/ceremony")).status).toBe(404);
    const { id } = await started();
    const response = await supertest(app).get(`/api/tournament/${id}/ceremony`);
    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: "This tournament hasn't finished yet" });
  });

  it("crowns a bracket's winner, with the rest of the final as finalists", async () => {
    const { id } = await started();
    await playOutByHand(id);
    const schedule = await scheduleOf(id);
    const ceremony = (await supertest(app).get(`/api/tournament/${id}/ceremony`))
      .body as AwardCeremony;
    expect(ceremony.winner).toMatchObject({ user: { username: "user5" } });
    expect(ceremony.standings[0]).toMatchObject({ rank: 1, user: { username: "user5" } });
    const placements = ceremony.badges.filter(({ kind }) => kind === "placement");
    expect(placements.map(({ name }) => name)).toEqual([
      "Champion",
      "Runner-up",
      ...Array(schedule.rounds.at(-1)!.games[0].slots.length - 2).fill("Finalist"),
    ]);
    expect(placements[1].recipient).toEqual({
      user: ceremony.standings[1].user,
      name: ceremony.standings[1].name,
    });
  });

  it("gives a round robin's third place its own badge", async () => {
    const { id } = await started({ roundRobin: true, bracket: false, roundCount: 3 });
    await playOutByHand(id);
    const ceremony = (await supertest(app).get(`/api/tournament/${id}/ceremony`))
      .body as AwardCeremony;
    expect(
      ceremony.badges.filter(({ kind }) => kind === "placement").map(({ name }) => name),
    ).toEqual(["Champion", "Runner-up", "Third place"]);
  });

  it("awards the achievements players unlocked while it was played", async () => {
    const { id } = await started();
    await unlock("user3", "first-win", new Date(Date.now() - 24 * 60 * MINUTE)); // before
    await unlock("user4", "first-win", new Date());
    await playOutByHand(id);
    const ceremony = (await supertest(app).get(`/api/tournament/${id}/ceremony`))
      .body as AwardCeremony;
    const achievements = ceremony.badges.filter(({ kind }) => kind === "achievement");
    expect(achievements).toEqual([
      expect.objectContaining({
        achievementId: "first-win",
        recipient: expect.objectContaining({
          user: expect.objectContaining({ username: "user4" }),
        }),
      }),
    ]);
  });

  it("has no winner when only bots played, and gives bots their places", async () => {
    const { id } = await started({}, []);
    const ceremony = (await supertest(app).get(`/api/tournament/${id}/ceremony`))
      .body as AwardCeremony;
    expect(ceremony.winner).toBeNull();
    const placements = ceremony.badges.filter(({ kind }) => kind === "placement");
    expect(placements[0]).toMatchObject({ name: "Runner-up", recipient: { user: null } });
    expect(placements[0].badgeId).toBe(`placement:runner-up:${placements[0].recipient.name}`);
  });

  it("gives a two-player round robin only a champion and a runner-up", async () => {
    const { id } = await started(
      { roundRobin: true, bracket: false, roundCount: 1, capacity: 2 },
      PLAYERS.slice(0, 2),
    );
    await playOutByHand(id);
    const ceremony = (await supertest(app).get(`/api/tournament/${id}/ceremony`))
      .body as AwardCeremony;
    expect(ceremony.badges.map(({ name }) => name)).toEqual(["Champion", "Runner-up"]);
  });

  it("shows a player's badges on their profile, newest tournament first", async () => {
    const first = await started({ tournamentName: "First Cup" });
    await playOutByHand(first.id);
    const second = await started({ tournamentName: "Second Cup" });
    await playOutByHand(second.id);
    // A tournament still being played has awarded nothing yet
    await started({ tournamentName: "Third Cup" });

    const response = await supertest(app).get("/api/user/user5/tournament-badges");
    expect(response.status).toBe(200);
    const badges = response.body as ProfileTournamentBadge[];
    expect(badges.map(({ tournamentName, name }) => [tournamentName, name])).toEqual([
      ["Second Cup", "Champion"],
      ["First Cup", "Champion"],
    ]);
    expect((await supertest(app).get("/api/user/user1/tournament-badges")).body).toEqual([]);
    expect((await supertest(app).get("/api/user/nobody-here/tournament-badges")).status).toBe(404);
  });
});

describe("A tournament's leaderboards, once its rounds have started", () => {
  it("are empty until a game has a result, then follow the official standings", async () => {
    const { id } = await started();
    const leaderboard = async () =>
      (
        (await supertest(app).get(`/api/tournament/${id}/leaderboard`))
          .body as TournamentLeaderboard
      ).standings;
    expect(await leaderboard()).toEqual([]);

    await reportRound(id);
    const official = (await scheduleOf(id)).standings;
    const standings = await leaderboard();
    expect(standings.map(({ rank, points, name }) => [rank, points, name])).toEqual(
      official.map(({ rank, points, user }, index) => [
        rank,
        points,
        user?.display ?? standings[index].name,
      ]),
    );
    // Each bot slot is its own bot, numbered in slot order (listed in standings order)
    expect(
      standings
        .filter(({ user }) => !user)
        .map(({ name }) => name)
        .sort(),
    ).toEqual(["Bot 1", "Bot 2", "Bot 3", "Bot 4"]);

    const full = (await supertest(app).get(`/api/tournament/${id}/leaderboard/full`))
      .body as TournamentFullLeaderboard;
    expect(full.metric).toBe("points");
    expect(full.rows.map(({ rank, tournament }) => [rank, tournament?.points])).toEqual(
      standings.map(({ rank, points }) => [rank, points]),
    );
  });
});

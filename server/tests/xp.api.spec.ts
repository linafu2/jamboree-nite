import { beforeEach, describe, expect, it, vi } from "vitest";
import supertest from "supertest";
import {
  achievementXpTable,
  gameXp,
  tournamentXp,
  levelFromXp,
  type ProfileInfo,
  type TournamentCreatePayload,
  type TournamentInfo,
  type TournamentScheduleInfo,
} from "@gamenite/shared";
import { app } from "../src/app.ts";
import { setSocketServer } from "../src/realtime.ts";
import { TournamentRepo, XpAwardRepo } from "../src/repository.ts";
import { getUserByUsername } from "../src/services/auth.service.ts";
import { createGame, joinGame, startGame, updateGame } from "../src/services/game.service.ts";
import { getTotalXp } from "../src/services/xp.service.ts";
import { awardAllMissingXp } from "../src/services/xpSync.service.ts";
import { type GameServer } from "../src/types.ts";

/** The profile of a user, which has to exist */
async function profileOf(username: string): Promise<ProfileInfo> {
  const response = await supertest(app).get(`/api/profile/${username}`);
  expect(response.status).toBe(200);
  return response.body as ProfileInfo;
}

describe("The XP and level in a profile", () => {
  it("shows a player with no XP at level 1 with an empty bar", async () => {
    const { level, statistics } = await profileOf("user3");
    expect(level).toStrictEqual({
      xp: 0,
      level: 1,
      xpIntoLevel: 0,
      xpForNextLevel: 100,
      xpToNextLevel: 100,
      progress: 0,
    });
    expect(statistics.xp).toBe(0);
  });

  it("shows the XP a seeded player earned, and the level it makes", async () => {
    const expected =
      9 * gameXp.win +
      2 * gameXp.loss +
      achievementXpTable["first-win"] +
      achievementXpTable["hot-streak"] +
      achievementXpTable["social-butterfly"];
    const { level, statistics } = await profileOf("user0");
    expect(level).toStrictEqual(levelFromXp(expected));
    expect(level).toMatchObject({ xp: 740, level: 5, xpIntoLevel: 190, xpToNextLevel: 10 });
    expect(statistics.xp).toBe(expected);
  });

  it("matches the stored XP, so the profile and the awards agree", async () => {
    for (const username of ["user0", "user1", "user2", "user3"]) {
      const { userId } = (await getUserByUsername(username))!;
      expect((await profileOf(username)).level.xp, username).toBe(await getTotalXp(userId));
    }
  });

  it("does not change when XP is caught up again", async () => {
    const before = await profileOf("user0");
    await awardAllMissingXp();
    expect((await profileOf("user0")).level).toStrictEqual(before.level);
  });
});

describe("Advancing levels by playing", () => {
  /** Plays a Nim game that user3 (second to move) wins against user4, who takes the last object */
  async function user3Wins() {
    const [loser, winner] = [
      (await getUserByUsername("user4"))!,
      (await getUserByUsername("user3"))!,
    ];
    const game = await createGame(loser, "nim", new Date());
    await joinGame(game.gameId, winner);
    await startGame(game.gameId, loser);
    for (let move = 0; move < 7; move++) {
      await updateGame(game.gameId, move % 2 === 0 ? loser : winner, 3);
    }
  }

  it("moves a player up a level when a game's XP crosses the threshold, and shows the progress", async () => {
    expect((await profileOf("user3")).level).toMatchObject({ xp: 0, level: 1 });

    // A first win is 50 XP for the game and 50 XP for the First Win achievement: exactly level 2
    await user3Wins();
    expect((await profileOf("user3")).level).toMatchObject({
      xp: 100,
      level: 2,
      xpIntoLevel: 0,
      xpForNextLevel: 125,
      xpToNextLevel: 125,
    });

    // The next win is 50 more XP, partway through level 2
    await user3Wins();
    const { level } = await profileOf("user3");
    expect(level).toMatchObject({ xp: 150, level: 2, xpIntoLevel: 50, xpToNextLevel: 75 });
    expect(level.progress).toBeCloseTo(0.4);
  });

  it("moves the loser's XP up by less, without a level", async () => {
    await user3Wins();
    expect((await profileOf("user4")).level).toMatchObject({ xp: 20, level: 1, xpIntoLevel: 20 });
  });
});

describe("XP from a finished tournament", () => {
  const host = { username: "user0", password: "pwd0000" };
  const players = ["user2", "user3", "user4", "user5"].map((username, i) => ({
    username,
    password: `pwd${i + 2}${i + 2}${i + 2}${i + 2}`,
  }));
  const minute = 60 * 1000;

  beforeEach(() => {
    setSocketServer({ to: () => ({ emit: () => {} }) } as unknown as GameServer);
  });

  function post(path: string, auth: object, payload: object = {}) {
    return supertest(app).post(`/api/tournament/${path}`).send({ auth, payload });
  }

  /** Plays a bracket of user2-user5 (and bots) to its end; user5 scores best, so wins */
  async function playTournament(): Promise<TournamentScheduleInfo> {
    const settings: TournamentCreatePayload = {
      tournamentName: "XP Cup",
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
      date: new Date(Date.now() + 7 * 24 * 60 * minute).toISOString(),
    };
    const created = await post("create", host, settings);
    const id = (created.body as TournamentInfo).tournamentId;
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
      date: new Date(Date.now() + 10 * minute).toISOString(),
    });

    let schedule = ((await post(`${id}/schedule/start`, host, { seed: 7 })).body as TournamentInfo)
      .schedule!;
    for (let round = 1; !schedule.done; round++) {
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
        const reported = await post(`${id}/schedule/result`, host, { round, game, seats });
        expect(reported.status, JSON.stringify(reported.body)).toBe(200);
      }
      const completed = await post(`${id}/schedule/complete-round`, host, { round });
      expect(completed.status, JSON.stringify(completed.body)).toBe(200);
      schedule = (completed.body as TournamentInfo).schedule!;
    }
    return schedule;
  }

  it("gives the winner the win amount and everyone else the participation amount", async () => {
    const before = Object.fromEntries(
      await Promise.all(
        players.map(async ({ username }) => [
          username,
          await getTotalXp((await getUserByUsername(username))!.userId),
        ]),
      ),
    );
    const schedule = await playTournament();
    expect(schedule.slots[schedule.winner!].user?.username).toBe("user5");

    for (const { username } of players) {
      const after = await getTotalXp((await getUserByUsername(username))!.userId);
      const gained = tournamentXp[username === "user5" ? "win" : "participate"];
      expect(after - before[username], username).toBe(gained);
    }
  });

  it("still completes the tournament when awarding XP fails, and pays nothing", async () => {
    const { userId } = (await getUserByUsername("user5"))!;
    const before = await getTotalXp(userId);
    const realSet = XpAwardRepo.set;
    const failing = vi.spyOn(XpAwardRepo, "set").mockImplementation((key, value) => {
      if (key.startsWith("tournament:")) return Promise.reject(new Error("disk full"));
      return realSet(key, value);
    });
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const schedule = await playTournament();
      expect(schedule.done).toBe(true);
      expect(logged).toHaveBeenCalledWith(
        expect.stringContaining("Could not award XP for tournament"),
        expect.any(Error),
      );
    } finally {
      failing.mockRestore();
      logged.mockRestore();
    }
    expect(await getTotalXp(userId)).toBe(before);
  });

  it("is not paid again by catching up", async () => {
    await playTournament();
    const totals = async () => getTotalXp((await getUserByUsername("user5"))!.userId);
    const before = await totals();
    await awardAllMissingXp();
    expect(await totals()).toBe(before);
  });

  it("gives the host, who did not play, nothing for it", async () => {
    const { userId } = (await getUserByUsername("user1"))!; // the cohost
    const before = await getTotalXp(userId);
    await playTournament();
    expect(await getTotalXp(userId)).toBe(before);
  });
});

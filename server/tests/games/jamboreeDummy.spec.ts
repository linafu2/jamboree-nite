import { afterEach, describe, expect, it, vi } from "vitest";
import {
  type BoardGameLobbyConfig,
  type DummyJamboreeState,
  dummyJamboreeStandings,
} from "@gamenite/shared";
import { jamboreeDummyLogic } from "../../src/games/jamboreeDummy.ts";
import { ActivityRepo, GameRepo } from "../../src/repository.ts";
import { getUserByUsername } from "../../src/services/auth.service.ts";
import {
  createGame,
  getGameById,
  joinGame,
  startGame,
  updateGame,
} from "../../src/services/game.service.ts";

afterEach(() => {
  vi.restoreAllMocks();
});

/** A lobby config with the given number of game rounds and bots */
function lobby(rounds: 5 | 10 | 15, botCount: number): BoardGameLobbyConfig {
  return { rounds, boardLayoutId: "classic", characterIds: [null, null, null, null], botCount };
}

/** A fresh game with two humans and two bots */
function twoHumans(rounds: 5 | 10 | 15 = 5): DummyJamboreeState {
  return jamboreeDummyLogic.start(2, lobby(rounds, 2), ["u0", "u1"]);
}

describe("Dummy Jamboree start()", () => {
  it("seats humans first, then bots, with Jamboree's starting coins", () => {
    const state = twoHumans(10);
    expect(state).toMatchObject({ phase: "playing", round: 1, totalRounds: 10 });
    expect(state.playerIds.slice(0, 2)).toEqual(["u0", "u1"]);
    expect(state.playerIds.slice(2).every((id) => id.startsWith("bot:"))).toBe(true);
    expect(state.players).toEqual([
      { stars: 0, coins: 10, isBot: false },
      { stars: 0, coins: 10, isBot: false },
      { stars: 0, coins: 10, isBot: true },
      { stars: 0, coins: 10, isBot: true },
    ]);
  });

  it("needs exactly four seats, counting bots", () => {
    expect(() => jamboreeDummyLogic.start(2, lobby(5, 1), ["u0", "u1"])).toThrow("four");
    expect(() => jamboreeDummyLogic.start(4, lobby(5, 1), ["a", "b", "c", "d"])).toThrow("four");
    expect(() => jamboreeDummyLogic.start(1, lobby(5, 3), [])).toThrow("four");
  });

  it("counts bots toward the seats, like Jamboree", () => {
    expect(jamboreeDummyLogic.seatCount?.(1, lobby(5, 3))).toBe(4);
    expect(jamboreeDummyLogic.autoStartWhenFull).toBe(false);
    expect(jamboreeDummyLogic.hostOnlyStart).toBe(true);
  });
});

describe("Dummy Jamboree update()", () => {
  it("plays a game round: every seat gains stars and coins within the limits", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.99);
    const next = jamboreeDummyLogic.update(twoHumans(), { type: "playRound" }, 0)!;
    expect(next.round).toBe(2);
    expect(next.phase).toBe("playing");
    expect(next.players.map(({ stars, coins }) => [stars, coins])).toEqual([
      [1, 20],
      [1, 20],
      [1, 20],
      [1, 20],
    ]);
  });

  it("finishes after the last game round", () => {
    let state = twoHumans(5);
    for (let round = 1; round <= 5; round += 1) {
      expect(jamboreeDummyLogic.isDone(state)).toBe(false);
      state = jamboreeDummyLogic.update(state, { type: "playRound" }, 1)!;
    }
    expect(state.phase).toBe("finished");
    expect(jamboreeDummyLogic.isDone(state)).toBe(true);
  });

  it("finishes the whole game at once", () => {
    const state = jamboreeDummyLogic.update(twoHumans(15), { type: "finish" }, 0)!;
    expect(state).toMatchObject({ phase: "finished", round: 16 });
  });

  it("sets a seat's score exactly without using up a game round", () => {
    const state = jamboreeDummyLogic.update(
      twoHumans(),
      { type: "setScore", seat: 3, stars: 4, coins: 7 },
      0,
    )!;
    expect(state.round).toBe(1);
    expect(state.players[3]).toEqual({ stars: 4, coins: 7, isBot: true });
  });

  it("rejects bad moves, moves for bot seats, and moves after the game is finished", () => {
    const state = twoHumans();
    expect(jamboreeDummyLogic.update(state, { type: "roll" }, 0)).toBeNull();
    expect(
      jamboreeDummyLogic.update(state, { type: "setScore", seat: 4, stars: 0, coins: 0 }, 0),
    ).toBeNull();
    expect(
      jamboreeDummyLogic.update(state, { type: "setScore", seat: 0, stars: -1, coins: 0 }, 0),
    ).toBeNull();
    expect(jamboreeDummyLogic.update(state, { type: "playRound" }, 2)).toBeNull();
    expect(jamboreeDummyLogic.update(state, { type: "playRound" }, 7)).toBeNull();
    const finished = jamboreeDummyLogic.update(state, { type: "finish" }, 0)!;
    expect(jamboreeDummyLogic.update(finished, { type: "playRound" }, 0)).toBeNull();
    expect(
      jamboreeDummyLogic.update(finished, { type: "setScore", seat: 0, stars: 9, coins: 9 }, 0),
    ).toBeNull();
  });

  it("hides seat ids from views", () => {
    const view = jamboreeDummyLogic.viewAs(twoHumans(), 0);
    expect(view).not.toHaveProperty("playerIds");
    expect(jamboreeDummyLogic.tagView(view).type).toBe("jamboreeDummy");
  });
});

describe("dummyJamboreeStandings", () => {
  it("ranks by stars, then coins, sharing a rank on exact ties", () => {
    const standings = dummyJamboreeStandings([
      { stars: 1, coins: 30, isBot: false },
      { stars: 2, coins: 5, isBot: false },
      { stars: 1, coins: 30, isBot: true },
      { stars: 1, coins: 10, isBot: true },
    ]);
    expect(standings.map(({ seat, rank }) => [seat, rank])).toEqual([
      [1, 1],
      [0, 2],
      [2, 2],
      [3, 4],
    ]);
  });
});

describe("Dummy Jamboree through the game service", () => {
  it("runs from lobby to finish with bots, and records no activities", async () => {
    const host = (await getUserByUsername("user0"))!;
    const guest = (await getUserByUsername("user1"))!;
    const game = await createGame(host, "jamboreeDummy", new Date(), lobby(5, 2));
    expect(game).toMatchObject({ type: "jamboreeDummy", status: "waiting", minPlayers: 4 });

    await joinGame(game.gameId, guest);
    await expect(startGame(game.gameId, guest)).rejects.toThrow("don't host");
    await startGame(game.gameId, host);

    const activitiesBefore = (await ActivityRepo.getAllKeys()).length;
    const updates = await updateGame(game.gameId, guest, { type: "finish" });
    expect(updates.watchers).toMatchObject({ type: "jamboreeDummy", view: { phase: "finished" } });

    const stored = await GameRepo.get(game.gameId);
    expect(stored.done).toBe(true);
    expect(stored.completedAt).toBeDefined();
    expect((await getGameById(game.gameId))?.status).toBe("done");
    // Dummy games stay out of activity history, statistics, and achievements
    expect((await ActivityRepo.getAllKeys()).length).toBe(activitiesBefore);
  });
});

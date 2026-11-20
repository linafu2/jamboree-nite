import { describe, expect, it } from "vitest";
import { GameRepo } from "../../src/repository.ts";
import { getUserByUsername } from "../../src/services/auth.service.ts";
import { createUser } from "../../src/services/user.service.ts";
import {
  createGame,
  joinGame,
  runBotTurn,
  selectGameCharacter,
  startGame,
  updateGame,
  viewGame,
} from "../../src/services/game.service.ts";
import { jamboreeLogic } from "../../src/games/jamboree.ts";

describe("Jamboree lobby", () => {
  it("synchronizes unique choices, preserves them at start, and assigns distinct bot characters", async () => {
    const host = (await getUserByUsername("user0"))!;
    const second = (await getUserByUsername("user1"))!;
    const watcher = (await getUserByUsername("user2"))!;
    const config = {
      rounds: 5,
      boardLayoutId: "classic",
      characterIds: ["bowser", "boo", null, null],
      botCount: 2,
    } as const;
    await expect(
      createGame(host, "jamboree", new Date(), {
        ...config,
        characterIds: [...config.characterIds],
      }),
    ).rejects.toThrow("selected by players");
    const game = await createGame(host, "jamboree", new Date(), {
      ...config,
      characterIds: [null, null, null, null],
    });
    expect(game.boardGameLobby?.characterIds).toEqual([null, null, null, null]);
    await joinGame(game.gameId, second);
    await expect(selectGameCharacter(game.gameId, watcher, "boo")).rejects.toThrow(
      "joined players",
    );
    const results = await Promise.allSettled([
      selectGameCharacter(game.gameId, host, "luigi"),
      selectGameCharacter(game.gameId, second, "luigi"),
    ]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((result) => result.status === "rejected")).toHaveLength(1);
    await selectGameCharacter(game.gameId, host, "bowser");
    await selectGameCharacter(game.gameId, second, "mario");
    expect((await viewGame(game.gameId, watcher)).boardGameLobby?.characterIds).toEqual([
      "bowser",
      "mario",
      null,
      null,
    ]);
    const updates = await startGame(game.gameId, host);
    if (updates.watchers.type !== "jamboree") throw new Error("Expected Jamboree view");
    const characters = updates.watchers.view.players.map((player) => player.characterId);
    expect(characters.slice(0, 2)).toEqual(["bowser", "mario"]);
    expect(new Set(characters).size).toBe(4);
    await expect(selectGameCharacter(game.gameId, host, "boo")).rejects.toThrow("closed");
  });

  it("reserves selected characters before assigning defaults", async () => {
    const host = (await getUserByUsername("user0"))!;
    const second = (await getUserByUsername("user1"))!;
    const game = await createGame(host, "jamboree", new Date(), {
      rounds: 5,
      boardLayoutId: "classic",
      characterIds: [null, null, null, null],
      botCount: 2,
    });
    await joinGame(game.gameId, second);
    await selectGameCharacter(game.gameId, second, "mario");
    const updates = await startGame(game.gameId, host);
    if (updates.watchers.type !== "jamboree") throw new Error("Expected Jamboree view");
    const characters = updates.watchers.view.players.map((player) => player.characterId);
    expect(characters[1]).toBe("mario");
    expect(new Set(characters).size).toBe(4);
  });

  it("broadcasts and executes a bot's affordable backward star choice", async () => {
    const host = await getUserByUsername("user0");
    if (!host) throw new Error("Missing test host");
    const game = await createGame(host, "jamboree", new Date(), {
      rounds: 5,
      boardLayoutId: "classic",
      characterIds: [null, null, null, null],
      botCount: 3,
    });
    await startGame(game.gameId, host);
    const record = await GameRepo.get(game.gameId);
    const state = jamboreeLogic.start(
      1,
      {
        rounds: 5,
        boardLayoutId: "classic",
        characterIds: [null, null, null, null],
        botCount: 3,
      },
      [host.userId],
    );
    record.state = {
      ...state,
      phase: "movement-choice",
      currentPlayerIndex: 1,
      lastRoll: 1,
      starSpaceIndex: 23,
      players: state.players.map((player, index) =>
        index === 1 ? { ...player, coins: 17 } : player,
      ),
    };
    await GameRepo.set(game.gameId, record);
    const selected = await runBotTurn(game.gameId);
    expect(selected?.watchers).toMatchObject({
      type: "jamboree",
      view: { phase: "movement-choice", selectedDirection: -1 },
    });
    const moved = await runBotTurn(game.gameId);
    expect(moved?.watchers).toMatchObject({
      type: "jamboree",
      view: {
        phase: "landing",
        players: [
          expect.anything(),
          expect.objectContaining({ position: 23, coins: 20 }),
          expect.anything(),
          expect.anything(),
        ],
      },
    });
    await runBotTurn(game.gameId);
    const purchased = await runBotTurn(game.gameId);
    expect(purchased?.watchers).toMatchObject({
      type: "jamboree",
      view: {
        phase: "star-purchase",
        players: [
          expect.anything(),
          expect.objectContaining({ position: 23, coins: 0, stars: 1 }),
          expect.anything(),
          expect.anything(),
        ],
      },
    });
    await expect(updateGame(game.gameId, host, { type: "finishStarPurchase" })).rejects.toThrow(
      "Presentation is advanced by the server",
    );
    expect((await runBotTurn(game.gameId))?.watchers).toMatchObject({
      type: "jamboree",
      view: { phase: "turn", currentPlayerIndex: 2 },
    });
  });

  it("keeps four joined players in the lobby until the host starts", async () => {
    const users = await Promise.all(
      ["user0", "user1", "user2", "user3"].map(async (username) => {
        const user = await getUserByUsername(username);
        if (!user) throw new Error(`Missing test user ${username}`);
        return user;
      }),
    );
    const game = await createGame(users[0], "jamboree", new Date(), {
      rounds: 10,
      boardLayoutId: "classic",
      characterIds: [null, null, null, null],
      botCount: 0,
    });

    for (const user of users.slice(1)) await joinGame(game.gameId, user);

    expect((await GameRepo.get(game.gameId)).state).toBeUndefined();
    await createUser("lobby-fifth", "password", new Date());
    const fifthPlayer = await getUserByUsername("lobby-fifth");
    if (!fifthPlayer) throw new Error("Missing fifth test user");
    await expect(joinGame(game.gameId, fifthPlayer)).rejects.toThrow("joining full");
    await expect(startGame(game.gameId, users[1])).rejects.toThrow("don't host");

    const updates = await startGame(game.gameId, users[0]);
    expect(updates.watchers).toMatchObject({
      type: "jamboree",
      view: { phase: "turn", round: 1, totalRounds: 10 },
    });

    const startedGame = await GameRepo.get(game.gameId);
    expect(startedGame.state).toMatchObject({
      phase: "turn",
      totalRounds: 10,
      playerIds: users.map(({ userId }) => userId),
    });
  });

  it("fills the remaining seats with server-controlled bots", async () => {
    const host = await getUserByUsername("user0");
    if (!host) throw new Error("Missing test host user0");
    const game = await createGame(host, "jamboree", new Date(), {
      rounds: 5,
      boardLayoutId: "classic",
      characterIds: [null, null, null, null],
      botCount: 3,
    });

    expect(game.players.map(({ username }) => username)).toEqual(["user0"]);
    await expect(joinGame(game.gameId, (await getUserByUsername("user1"))!)).rejects.toThrow(
      "joining full",
    );

    const updates = await startGame(game.gameId, host);
    expect(updates.watchers).toMatchObject({
      type: "jamboree",
      view: { players: [{ isBot: false }, { isBot: true }, { isBot: true }, { isBot: true }] },
    });
    const storedGame = await GameRepo.get(game.gameId);
    expect(storedGame.players).toHaveLength(1);
    expect(storedGame.state).toMatchObject({
      playerIds: [
        host.userId,
        expect.stringMatching(/^bot:/),
        expect.stringMatching(/^bot:/),
        expect.stringMatching(/^bot:/),
      ],
    });
  });

  it("preserves 60 concurrent digging clicks through the game service", async () => {
    const host = await getUserByUsername("user0");
    if (!host) throw new Error("Missing test host user0");
    const config = {
      rounds: 5 as const,
      boardLayoutId: "classic",
      characterIds: [null, null, null, null],
      botCount: 3,
    };
    const game = await createGame(host, "jamboree", new Date(), config);
    await startGame(game.gameId, host);
    const record = await GameRepo.get(game.gameId);
    const state = jamboreeLogic.start(1, config, [host.userId]);
    record.state = {
      ...state,
      phase: "minigame",
      miniGame: {
        kind: "digging",
        round: 1,
        startedAt: Date.now() - 6000,
        scores: [0, 60, 60, 60],
        completed: [false, true, true, true],
        ready: [false, true, true, true],
        hazardLane: null,
      },
    };
    await GameRepo.set(game.gameId, record);
    await Promise.all(
      Array.from({ length: 60 }, () => updateGame(game.gameId, host, { type: "digClick" })),
    );
    const stored = await GameRepo.get(game.gameId);
    expect(stored.state).toMatchObject({ miniGame: { scores: [60, 60, 60, 60] } });

    const [invalid, nextClick] = await Promise.allSettled([
      updateGame(game.gameId, host, { type: "roll" }),
      updateGame(game.gameId, host, { type: "digClick" }),
    ]);
    expect(invalid.status).toBe("rejected");
    expect(nextClick.status).toBe("fulfilled");
    expect((await GameRepo.get(game.gameId)).state).toMatchObject({
      miniGame: { scores: [61, 60, 60, 60] },
    });
  });
  it("allows only one concurrent player to reserve a fishing shadow", async () => {
    const users = await Promise.all(
      ["user0", "user1", "user2", "user3"].map(async (username) => {
        const user = await getUserByUsername(username);
        if (!user) throw new Error(`Missing test user ${username}`);
        return user;
      }),
    );
    const config = {
      rounds: 5 as const,
      boardLayoutId: "classic",
      characterIds: [null, null, null, null],
      botCount: 0,
    };
    const game = await createGame(users[0], "jamboree", new Date(), config);
    for (const user of users.slice(1)) await joinGame(game.gameId, user);
    await startGame(game.gameId, users[0]);
    const record = await GameRepo.get(game.gameId);
    const state = jamboreeLogic.start(
      4,
      config,
      users.map((user) => user.userId),
    );
    record.state = {
      ...state,
      phase: "minigame",
      miniGame: {
        kind: "fishing",
        round: 1,
        startedAt: Date.now() - 6000,
        scores: [0, 0, 0, 0],
        completed: [false, false, false, false],
        ready: [false, false, false, false],
        hazardLane: null,
        fishing: { casts: [null, null, null, null], feedback: [null, null, null, null] },
      },
    };
    await GameRepo.set(game.gameId, record);
    await Promise.all(
      users
        .slice(0, 2)
        .map((user) => updateGame(game.gameId, user, { type: "fishingCast", fish: 3, round: 1 })),
    );
    const stored = await GameRepo.get(game.gameId);
    const fishing = (stored.state as typeof state).miniGame?.fishing;
    expect(fishing?.casts.filter((cast) => cast?.fish === 3)).toHaveLength(1);
    expect(fishing?.feedback.filter((feedback) => feedback?.reason === "occupied")).toHaveLength(1);
  });

  it("only lets the host advance the finale even when seated second, and persists each award once", async () => {
    const host = await getUserByUsername("user0");
    const guest = await getUserByUsername("user1");
    if (!host || !guest) throw new Error("Missing test users");
    const config = {
      rounds: 5 as const,
      boardLayoutId: "classic",
      characterIds: [null, null, null, null],
      botCount: 2,
    };
    const game = await createGame(host, "jamboree", new Date(), config);
    await joinGame(game.gameId, guest);
    await startGame(game.gameId, host);
    const record = await GameRepo.get(game.gameId);
    record.createdBy = guest.userId;
    const state = jamboreeLogic.start(2, config, [host.userId, guest.userId]);
    record.state = {
      ...state,
      phase: "finished",
      finale: {
        stage: "pre-bonus",
        basePlayers: state.players.map(({ stars, coins }) => ({ stars, coins })),
        stats: state.players.map(() => ({
          minigamesWon: 0,
          spacesTraveled: 0,
          blueLandings: 0,
          redLandings: 0,
          peakCoins: 10,
        })),
        bonuses: [
          { category: "minigame", winners: [0] },
          { category: "rich", winners: [1] },
        ],
      },
    };
    await GameRepo.set(game.gameId, record);
    await expect(
      updateGame(game.gameId, host, { type: "finaleAdvance", stage: "pre-bonus" }),
    ).rejects.toThrow("do not host");
    const attempts = await Promise.allSettled([
      updateGame(game.gameId, guest, { type: "finaleAdvance", stage: "pre-bonus" }),
      updateGame(game.gameId, guest, { type: "finaleAdvance", stage: "pre-bonus" }),
    ]);
    expect(attempts.map((attempt) => attempt.status)).toEqual(["fulfilled", "rejected"]);
    const stored = await GameRepo.get(game.gameId);
    expect(stored.state).toMatchObject({
      finale: { stage: "bonus-1" },
      players: [{ stars: 1 }, { stars: 0 }, { stars: 0 }, { stars: 0 }],
    });
    expect(stored.done).not.toBe(true);
  });
});

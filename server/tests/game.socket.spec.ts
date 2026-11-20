import { afterEach, describe, expect, it, vi } from "vitest";
import {
  BOARD_GAME_BOT_CHOICE_DELAY_MS,
  BOARD_GAME_BOT_ACTION_DELAY_MS,
  BOARD_GAME_DIRECTION_REVEAL_MS,
  BOARD_GAME_LANDING_DELAY_MS,
  BOARD_GAME_STAR_PURCHASE_ANIMATION_MS,
  type BoardGameState,
} from "@gamenite/shared";
import type { GameServer, GameServerSocket } from "../src/types.ts";
import { logSocketError } from "../src/controllers/socket.controller.ts";
import { socketMakeMove, socketSelectCharacter } from "../src/controllers/game.controller.ts";
import { GameRepo } from "../src/repository.ts";
import { getUserByUsername } from "../src/services/auth.service.ts";
import { createGame, joinGame, startGame } from "../src/services/game.service.ts";

vi.mock(import("../src/controllers/socket.controller.ts"), () => ({
  logSocketError: vi.fn(),
}));

const PLAYER_CREDENTIALS = [
  { username: "user0", password: "pwd0000" },
  { username: "user1", password: "pwd1111" },
  { username: "user2", password: "pwd2222" },
  { username: "user3", password: "pwd3333" },
];

const lobby = {
  rounds: 5 as const,
  boardLayoutId: "classic",
  characterIds: [null, null, null, null],
  botCount: 0,
};

const socket = { id: "jamboree-test-socket" } as GameServerSocket;

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.mocked(logSocketError).mockClear();
});

describe("Jamboree socket moves", () => {
  it("broadcasts valid lobby character choices and rejects invalid or unauthorized choices", async () => {
    const broadcasts: { room: string; event: string; payload: unknown }[] = [];
    const io = {
      to: (room: string) => ({
        emit: (event: string, payload: unknown) => broadcasts.push({ room, event, payload }),
      }),
    } as unknown as GameServer;
    const host = (await getUserByUsername("user0"))!;
    const game = await createGame(host, "jamboree", new Date(), { ...lobby, botCount: 3 });
    const select = socketSelectCharacter(socket, io);
    const acknowledge = vi.fn();
    await select(
      { auth: PLAYER_CREDENTIALS[0], payload: { gameId: game.gameId, characterId: "toadette" } },
      acknowledge,
    );
    expect(acknowledge).toHaveBeenLastCalledWith(true);
    expect(broadcasts).toEqual([
      {
        room: game.gameId,
        event: "gameLobbyUpdated",
        payload: {
          gameId: game.gameId,
          lobby: { ...lobby, botCount: 3, characterIds: ["toadette", null, null, null] },
        },
      },
    ]);
    for (const [auth, characterId] of [
      [PLAYER_CREDENTIALS[0], "invalid"],
      [PLAYER_CREDENTIALS[1], "boo"],
    ] as const) {
      await select({ auth, payload: { gameId: game.gameId, characterId } }, acknowledge);
      expect(acknowledge).toHaveBeenLastCalledWith(false);
    }
    expect(broadcasts).toHaveLength(1);
  });

  it("accepts rolls in turn order and broadcasts each result to all players", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const broadcasts: { room: string; event: string; payload: unknown }[] = [];
    const io = {
      to: (room: string) => ({
        emit: (event: string, payload: unknown) => broadcasts.push({ room, event, payload }),
      }),
    } as unknown as GameServer;
    const players = await Promise.all(
      PLAYER_CREDENTIALS.map(async ({ username }) => {
        const user = await getUserByUsername(username);
        if (!user) throw new Error(`Missing test user ${username}`);
        return user;
      }),
    );
    const game = await createGame(players[0], "jamboree", new Date(), lobby);
    for (const player of players.slice(1)) await joinGame(game.gameId, player);
    await startGame(game.gameId, players[0]);

    const gameRecord = await GameRepo.get(game.gameId);
    const handleMove = socketMakeMove(socket, io);
    const submitRoll = (playerIndex: number) =>
      handleMove({
        auth: PLAYER_CREDENTIALS[playerIndex],
        payload: { gameId: game.gameId, move: { type: "roll" } },
      });

    const acknowledge = vi.fn();
    await handleMove(
      {
        auth: PLAYER_CREDENTIALS[0],
        payload: { gameId: game.gameId, move: { type: "roll" } },
      },
      acknowledge,
    );
    expect(acknowledge).toHaveBeenLastCalledWith(true);

    expect(broadcasts).toHaveLength(5);
    const firstRollViews = broadcasts.map(
      ({ payload }) =>
        payload as {
          type: string;
          view: {
            lastRoll: number;
            currentPlayerIndex: number;
            players: { position: number; coins: number }[];
          };
          forPlayer?: boolean;
        },
    );
    expect(firstRollViews[0]).toMatchObject({
      type: "jamboree",
      forPlayer: false,
      view: {
        lastRoll: 1,
        phase: "movement-choice",
        currentPlayerIndex: 0,
        players: expect.arrayContaining([expect.objectContaining({ position: 0, coins: 10 })]),
      },
    });
    for (const [index, playerId] of gameRecord.players.entries()) {
      expect(broadcasts[index + 1]?.room).toBe(`${game.gameId}-${playerId}`);
      expect(firstRollViews[index + 1]).toMatchObject({
        type: "jamboree",
        forPlayer: true,
        view: {
          lastRoll: 1,
          phase: "movement-choice",
          currentPlayerIndex: 0,
          players: expect.arrayContaining([expect.objectContaining({ position: 0, coins: 10 })]),
        },
      });
    }

    await handleMove(
      {
        auth: PLAYER_CREDENTIALS[0],
        payload: { gameId: game.gameId, move: { type: "roll" } },
      },
      acknowledge,
    );
    expect(acknowledge).toHaveBeenLastCalledWith(false);
    expect(broadcasts).toHaveLength(5);
    expect(logSocketError).toHaveBeenCalledOnce();

    vi.mocked(logSocketError).mockClear();
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
    await handleMove({
      auth: PLAYER_CREDENTIALS[0],
      payload: { gameId: game.gameId, move: { type: "chooseDirection", direction: 1 } },
    });
    expect(broadcasts).toHaveLength(10);
    for (const { payload } of broadcasts.slice(5)) {
      expect(payload).toMatchObject({
        view: {
          phase: "movement-choice",
          selectedDirection: 1,
          players: expect.arrayContaining([expect.objectContaining({ position: 0, coins: 10 })]),
        },
      });
    }
    await handleMove(
      {
        auth: PLAYER_CREDENTIALS[0],
        payload: { gameId: game.gameId, move: { type: "finishDirection" } },
      },
      acknowledge,
    );
    expect(acknowledge).toHaveBeenLastCalledWith(false);
    vi.mocked(logSocketError).mockClear();
    await vi.advanceTimersByTimeAsync(BOARD_GAME_DIRECTION_REVEAL_MS - 1);
    expect(broadcasts).toHaveLength(10);
    await vi.advanceTimersByTimeAsync(1);
    expect(broadcasts).toHaveLength(15);
    expect(broadcasts[10].payload).toMatchObject({ view: { phase: "landing" } });
    await vi.advanceTimersByTimeAsync(BOARD_GAME_LANDING_DELAY_MS);
    await submitRoll(1);
    expect(broadcasts).toHaveLength(25);
    expect(logSocketError).not.toHaveBeenCalled();
    const secondRoll = broadcasts[20]?.payload as {
      view: { currentPlayerIndex: number; activityLog: { playerIndex: number; type: string }[] };
    };
    expect(secondRoll.view.currentPlayerIndex).toBe(1);
    expect(secondRoll.view.activityLog.at(-1)).toMatchObject({ playerIndex: 1, type: "roll" });
  });

  it("broadcasts each paced bot roll and movement before starting the minigame", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const broadcasts: { room: string; event: string; payload: unknown }[] = [];
    const io = {
      to: (room: string) => ({
        emit: (event: string, payload: unknown) => broadcasts.push({ room, event, payload }),
      }),
    } as unknown as GameServer;
    const host = await getUserByUsername("user0");
    if (!host) throw new Error("Missing test host user0");
    const game = await createGame(host, "jamboree", new Date(), {
      ...lobby,
      botCount: 3,
    });
    await startGame(game.gameId, host);

    const handleMove = socketMakeMove(socket, io);
    await handleMove({
      auth: PLAYER_CREDENTIALS[0],
      payload: { gameId: game.gameId, move: { type: "roll" } },
    });
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
    await handleMove({
      auth: PLAYER_CREDENTIALS[0],
      payload: { gameId: game.gameId, move: { type: "chooseDirection", direction: 1 } },
    });
    await vi.advanceTimersByTimeAsync(BOARD_GAME_DIRECTION_REVEAL_MS);

    for (let botIndex = 1; botIndex <= 3; botIndex += 1) {
      await vi.advanceTimersByTimeAsync(BOARD_GAME_LANDING_DELAY_MS);
      await vi.advanceTimersByTimeAsync(BOARD_GAME_BOT_ACTION_DELAY_MS);
      const rolled = broadcasts.filter(({ room }) => room === game.gameId).at(-1)?.payload as {
        view: BoardGameState;
      };
      expect(rolled.view).toMatchObject({
        phase: "movement-choice",
        currentPlayerIndex: botIndex,
        lastRoll: 1,
      });
      const playerRoll = broadcasts
        .filter(({ room }) => room === `${game.gameId}-${host.userId}`)
        .at(-1)?.payload as { view: BoardGameState };
      expect(playerRoll.view).toEqual(rolled.view);
      expect(rolled.view.players[botIndex].position).toBe(0);
      await vi.advanceTimersByTimeAsync(BOARD_GAME_BOT_CHOICE_DELAY_MS - 1);
      expect(broadcasts.filter(({ room }) => room === game.gameId).at(-1)?.payload).toBe(rolled);
      await vi.advanceTimersByTimeAsync(1);
      const selected = broadcasts.filter(({ room }) => room === game.gameId).at(-1)?.payload as {
        view: BoardGameState;
      };
      expect(selected.view).toMatchObject({
        phase: "movement-choice",
        currentPlayerIndex: botIndex,
        selectedDirection: 1,
      });
      expect(selected.view.players[botIndex].position).toBe(0);
      await vi.advanceTimersByTimeAsync(BOARD_GAME_BOT_ACTION_DELAY_MS);
      const moved = broadcasts.filter(({ room }) => room === game.gameId).at(-1)?.payload as {
        view: BoardGameState;
      };
      expect(moved.view.players[botIndex].position).toBe(1);
      expect(moved.view.phase).toBe("landing");
    }

    await vi.advanceTimersByTimeAsync(BOARD_GAME_LANDING_DELAY_MS);
    expect(logSocketError).not.toHaveBeenCalled();
    const finalWatcherUpdate = broadcasts.filter(({ room }) => room === game.gameId).at(-1)
      ?.payload as {
      type: string;
      view: {
        phase: string;
        players: { isBot: boolean }[];
        activityLog: { type: string; playerIndex: number }[];
      };
    };
    expect(finalWatcherUpdate).toMatchObject({
      type: "jamboree",
      view: {
        phase: "minigame",
        players: [{ isBot: false }, { isBot: true }, { isBot: true }, { isBot: true }],
      },
    });
    expect(
      finalWatcherUpdate.view.activityLog
        .filter((entry) => entry.type === "roll")
        .map(({ playerIndex }) => playerIndex),
    ).toEqual([0, 1, 2, 3]);
  });

  it("broadcasts a star purchase, coin deduction, and new star position", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const broadcasts: { room: string; event: string; payload: unknown }[] = [];
    const io = {
      to: (room: string) => ({
        emit: (event: string, payload: unknown) => broadcasts.push({ room, event, payload }),
      }),
    } as unknown as GameServer;
    const players = await Promise.all(
      PLAYER_CREDENTIALS.map(async ({ username }) => {
        const user = await getUserByUsername(username);
        if (!user) throw new Error(`Missing test user ${username}`);
        return user;
      }),
    );
    const game = await createGame(players[0], "jamboree", new Date(), lobby);
    for (const player of players.slice(1)) await joinGame(game.gameId, player);
    await startGame(game.gameId, players[0]);

    const record = await GameRepo.get(game.gameId);
    const state = record.state as BoardGameState;
    const oldStarSpace = state.starSpaceIndex;
    state.phase = "star-choice";
    state.currentPlayerIndex = 0;
    state.players[0].position = oldStarSpace;
    state.players[0].coins = 20;
    record.state = state;
    await GameRepo.set(game.gameId, record);

    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
    await socketMakeMove(
      socket,
      io,
    )({
      auth: PLAYER_CREDENTIALS[0],
      payload: { gameId: game.gameId, move: { type: "buyStar", purchase: true } },
    });

    expect(logSocketError).not.toHaveBeenCalled();
    const watcherUpdate = broadcasts.find(({ room }) => room === game.gameId)?.payload as {
      view: {
        starSpaceIndex: number;
        currentPlayerIndex: number;
        players: { coins: number; stars: number }[];
      };
    };
    expect(watcherUpdate.view).toMatchObject({
      phase: "star-purchase",
      currentPlayerIndex: 0,
      players: expect.arrayContaining([expect.objectContaining({ coins: 0, stars: 1 })]),
    });
    expect(watcherUpdate.view.starSpaceIndex).not.toBe(oldStarSpace);
    expect(["blue", "red"]).toContain(state.spaces[watcherUpdate.view.starSpaceIndex]?.kind);
    expect(broadcasts).toHaveLength(5);
    for (const { payload } of broadcasts) {
      expect(payload).toMatchObject({
        view: { phase: "star-purchase", currentPlayerIndex: 0 },
      });
    }
    await vi.advanceTimersByTimeAsync(BOARD_GAME_STAR_PURCHASE_ANIMATION_MS - 1);
    expect(broadcasts).toHaveLength(5);
    await vi.advanceTimersByTimeAsync(1);
    expect(broadcasts).toHaveLength(10);
    expect(broadcasts[5].payload).toMatchObject({
      view: { phase: "turn", currentPlayerIndex: 1 },
    });
  });
});

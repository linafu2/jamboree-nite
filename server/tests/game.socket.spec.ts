import { afterEach, describe, expect, it, vi } from "vitest";
import type { BoardGameState } from "@gamenite/shared";
import type { GameServer, GameServerSocket } from "../src/types.ts";
import { logSocketError } from "../src/controllers/socket.controller.ts";
import { socketMakeMove } from "../src/controllers/game.controller.ts";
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
  vi.restoreAllMocks();
  vi.mocked(logSocketError).mockClear();
});

describe("Jamboree socket moves", () => {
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
        currentPlayerIndex: 1,
        players: expect.arrayContaining([expect.objectContaining({ position: 1, coins: 13 })]),
      },
    });
    for (const [index, playerId] of gameRecord.players.entries()) {
      expect(broadcasts[index + 1]?.room).toBe(`${game.gameId}-${playerId}`);
      expect(firstRollViews[index + 1]).toMatchObject({
        type: "jamboree",
        forPlayer: true,
        view: {
          lastRoll: 1,
          currentPlayerIndex: 1,
          players: expect.arrayContaining([expect.objectContaining({ position: 1, coins: 13 })]),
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
    await submitRoll(1);
    expect(broadcasts).toHaveLength(10);
    expect(logSocketError).not.toHaveBeenCalled();
    const secondRoll = broadcasts[5]?.payload as {
      view: { currentPlayerIndex: number; activityLog: { playerIndex: number; type: string }[] };
    };
    expect(secondRoll.view.currentPlayerIndex).toBe(2);
    expect(secondRoll.view.activityLog.at(-3)).toMatchObject({ playerIndex: 1, type: "roll" });
  });

  it("runs all consecutive bot turns after the host rolls", async () => {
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

    await socketMakeMove(
      socket,
      io,
    )({
      auth: PLAYER_CREDENTIALS[0],
      payload: { gameId: game.gameId, move: { type: "roll" } },
    });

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
      currentPlayerIndex: 1,
      players: expect.arrayContaining([expect.objectContaining({ coins: 0, stars: 1 })]),
    });
    expect(watcherUpdate.view.starSpaceIndex).not.toBe(oldStarSpace);
    expect(["blue", "red"]).toContain(state.spaces[watcherUpdate.view.starSpaceIndex]?.kind);
    expect(broadcasts).toHaveLength(5);
  });
});

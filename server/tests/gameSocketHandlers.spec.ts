import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  BOARD_GAME_BOT_ACTION_DELAY_MS,
  BOARD_GAME_DIRECTION_REVEAL_MS,
  BOARD_GAME_LANDING_DELAY_MS,
  BOARD_GAME_STAR_PURCHASE_ANIMATION_MS,
  type BoardGameState,
  type GameKey,
} from "@gamenite/shared";
import type { GameServer, GameServerSocket } from "../src/types.ts";
import { logSocketError } from "../src/controllers/socket.controller.ts";
import {
  socketJoinAsPlayer,
  socketMakeMove,
  socketStart,
  socketWatch,
} from "../src/controllers/game.controller.ts";
import { setSocketServer } from "../src/realtime.ts";
import { GameRepo } from "../src/repository.ts";
import { getUserByUsername } from "../src/services/auth.service.ts";
import { createGame, joinGame, startGame } from "../src/services/game.service.ts";

vi.mock(import("../src/controllers/socket.controller.ts"), () => ({
  logSocketError: vi.fn(),
}));

const CREDENTIALS = [
  { username: "user0", password: "pwd0000" },
  { username: "user1", password: "pwd1111" },
  { username: "user2", password: "pwd2222" },
  { username: "user3", password: "pwd3333" },
];

const lobby = {
  rounds: 5 as const,
  boardLayoutId: "classic",
  characterIds: [null, null, null, null],
  botCount: 3,
};

interface Emission {
  room: string;
  event: string;
  payload: unknown;
}

/** Everything the (mock) io server was asked to send, per room */
let broadcasts: Emission[];
/** Everything sent to the tournament lobby through the REST-side socket server */
let realtime: Emission[];

const io = {
  to: (room: string) => ({
    emit: (event: string, payload: unknown) => broadcasts.push({ room, event, payload }),
  }),
} as unknown as GameServer;

/** A fake socket that records the rooms it joined and what was sent to it alone */
function makeSocket(initialRooms: string[] = []) {
  const joined: string[] = [];
  const sent: { event: string; payload: unknown }[] = [];
  const rooms = new Set(initialRooms);
  const socket = {
    id: "test-socket",
    rooms,
    join: vi.fn((room: string) => {
      joined.push(room);
      rooms.add(room);
      return Promise.resolve();
    }),
    emit: (event: string, payload: unknown) => sent.push({ event, payload }),
  } as unknown as GameServerSocket;
  return { socket, joined, sent };
}

async function user(username: string) {
  const found = await getUserByUsername(username);
  if (!found) throw new Error(`Missing test user ${username}`);
  return found;
}

/** A Jamboree game for user0 with three bots, started, with its state then rewritten */
async function botGame(changes: Partial<BoardGameState> = {}) {
  const host = await user("user0");
  const game = await createGame(host, "jamboree", new Date(), lobby);
  await startGame(game.gameId, host);
  const record = await GameRepo.get(game.gameId);
  await GameRepo.set(game.gameId, {
    ...record,
    state: { ...(record.state as object), ...changes },
  });
  return { game, host };
}

const gameStateUpdates = () => broadcasts.filter(({ event }) => event === "gameStateUpdated");

beforeEach(() => {
  broadcasts = [];
  realtime = [];
  setSocketServer({
    to: (room: string) => ({
      emit: (event: string, payload: unknown) => realtime.push({ room, event, payload }),
    }),
  } as unknown as GameServer);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.mocked(logSocketError).mockClear();
});

describe("socketWatch", () => {
  it("tells a player about the game and puts them in the game and their own room", async () => {
    const host = await user("user0");
    const game = await createGame(host, "nim", new Date());
    await joinGame(game.gameId, await user("user1"));
    const { socket, joined, sent } = makeSocket();

    await socketWatch(socket, io)({ auth: CREDENTIALS[0], payload: game.gameId });

    expect(joined).toEqual([game.gameId, `${game.gameId}-${host.userId}`]);
    expect(sent).toHaveLength(1);
    expect(sent[0].event).toBe("gameWatched");
    expect(sent[0].payload).toMatchObject({
      gameId: game.gameId,
      view: null,
      players: [{ username: "user0" }, { username: "user1" }],
    });
    expect(logSocketError).not.toHaveBeenCalled();
  });

  it("puts a watcher in the game's room only, and includes a started game's view and lobby", async () => {
    const { game } = await botGame();
    const { socket, joined, sent } = makeSocket();

    await socketWatch(socket, io)({ auth: CREDENTIALS[3], payload: game.gameId });

    expect(joined).toEqual([game.gameId]);
    expect(sent[0].payload).toMatchObject({
      gameId: game.gameId,
      view: { type: "jamboree", view: { phase: "turn" } },
      boardGameLobby: { rounds: 5, botCount: 3 },
    });
  });

  it("logs bad credentials, malformed requests, and unknown games, and sends nothing", async () => {
    const host = await user("user0");
    const game = await createGame(host, "nim", new Date());
    const { socket, sent } = makeSocket();
    const watch = socketWatch(socket, io);

    await watch({ auth: { username: "user0", password: "wrong" }, payload: game.gameId });
    await watch({ auth: CREDENTIALS[0], payload: 12 });
    await watch({ auth: CREDENTIALS[0], payload: "no-such-game" });

    expect(logSocketError).toHaveBeenCalledTimes(3);
    expect(sent).toEqual([]);
  });
});

describe("socketWatch scheduling bot turns", () => {
  /** Watches a game as user0 and returns the socket's record of what it was sent */
  async function watch(gameId: string) {
    const fake = makeSocket();
    await socketWatch(fake.socket, io)({ auth: CREDENTIALS[0], payload: gameId });
    expect(logSocketError).not.toHaveBeenCalled();
    return fake;
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
  });

  it("finishes a landing after the landing delay, even without a recorded start time", async () => {
    const { game } = await botGame({
      currentPlayerIndex: 1,
      phase: "landing",
      landingStartedAt: undefined,
    });
    await watch(game.gameId);
    expect(vi.getTimerCount()).toBe(1);

    await vi.advanceTimersByTimeAsync(BOARD_GAME_LANDING_DELAY_MS - 1);
    expect(gameStateUpdates()).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(gameStateUpdates()).toHaveLength(2);
    expect(gameStateUpdates()[0]).toMatchObject({
      room: game.gameId,
      payload: { type: "jamboree", forPlayer: false, view: { phase: "turn" } },
    });
    expect((await GameRepo.get(game.gameId)).state).toMatchObject({ phase: "turn" });
  });

  it("finishes a star purchase after its animation, even without a recorded start time", async () => {
    const { game } = await botGame({
      currentPlayerIndex: 1,
      phase: "star-purchase",
      starPurchaseStartedAt: undefined,
    });
    await watch(game.gameId);

    await vi.advanceTimersByTimeAsync(BOARD_GAME_STAR_PURCHASE_ANIMATION_MS - 1);
    expect(gameStateUpdates()).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(gameStateUpdates()).toHaveLength(2);
    expect((await GameRepo.get(game.gameId)).state).toMatchObject({ phase: "turn" });
  });

  it("moves a chosen direction after the reveal, even without a recorded selection time", async () => {
    const { game } = await botGame({
      currentPlayerIndex: 1,
      phase: "movement-choice",
      lastRoll: 1,
      selectedDirection: 1,
      directionSelectedAt: undefined,
    });
    await watch(game.gameId);

    await vi.advanceTimersByTimeAsync(BOARD_GAME_DIRECTION_REVEAL_MS - 1);
    expect(gameStateUpdates()).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(gameStateUpdates()).toHaveLength(2);
    expect((await GameRepo.get(game.gameId)).state).toMatchObject({ phase: "landing" });
  });

  it("schedules a bot's turn only once, however many people watch", async () => {
    const { game } = await botGame({ currentPlayerIndex: 1, phase: "turn" });
    await watch(game.gameId);
    await watch(game.gameId);
    expect(vi.getTimerCount()).toBe(1);

    await vi.advanceTimersByTimeAsync(BOARD_GAME_BOT_ACTION_DELAY_MS);
    // One roll, sent to the watchers' room and to each of the one human's room
    expect(gameStateUpdates().filter(({ room }) => room === game.gameId)).toHaveLength(1);
    expect(gameStateUpdates()[0].payload).toMatchObject({
      view: { phase: "movement-choice", currentPlayerIndex: 1 },
    });
  });

  it("schedules nothing on a human's turn, for other games, or in phases bots do not wait on", async () => {
    const human = await botGame();
    await watch(human.game.gameId);

    const host = await user("user0");
    const nim = await createGame(host, "nim", new Date());
    await watch(nim.gameId);

    const minigame = await botGame({ currentPlayerIndex: 1, phase: "minigame" });
    await watch(minigame.game.gameId);

    const humanChoice = await botGame({
      currentPlayerIndex: 0,
      phase: "movement-choice",
      lastRoll: 1,
      selectedDirection: null,
    });
    await watch(humanChoice.game.gameId);

    expect(vi.getTimerCount()).toBe(0);
  });

  it("logs a bot action the game rejects, and schedules again for the next watcher", async () => {
    const { game } = await botGame({
      currentPlayerIndex: 1,
      phase: "star-choice",
      starSpaceIndex: 20,
    });
    await watch(game.gameId);

    await vi.advanceTimersByTimeAsync(BOARD_GAME_BOT_ACTION_DELAY_MS);
    expect(logSocketError).toHaveBeenCalledOnce();
    expect(vi.mocked(logSocketError).mock.calls[0][1]).toEqual(
      new Error(`Could not apply bot action in game ${game.gameId}`),
    );
    expect(gameStateUpdates()).toEqual([]);
    expect(vi.getTimerCount()).toBe(0);

    vi.mocked(logSocketError).mockClear();
    await watch(game.gameId);
    expect(vi.getTimerCount()).toBe(1);
  });

  it("sends nothing when the game no longer needs the bot by the time the timer fires", async () => {
    const { game } = await botGame({ currentPlayerIndex: 1, phase: "turn" });
    await watch(game.gameId);

    const record = await GameRepo.get(game.gameId);
    await GameRepo.set(game.gameId, {
      ...record,
      state: { ...(record.state as object), currentPlayerIndex: 0 },
    });
    await vi.advanceTimersByTimeAsync(BOARD_GAME_BOT_ACTION_DELAY_MS);

    expect(gameStateUpdates()).toEqual([]);
    expect(logSocketError).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("socketJoinAsPlayer", () => {
  /** A game of the given type created by user0 */
  async function created(type: GameKey) {
    const game = await createGame(await user("user0"), type, new Date());
    return game.gameId;
  }

  it("announces the joiner, puts them in their room, and starts a game that is now full", async () => {
    const gameId = await created("nim");
    const guest = await user("user1");
    const { socket, joined } = makeSocket();

    await socketJoinAsPlayer(socket, io)({ auth: CREDENTIALS[1], payload: gameId });

    expect(logSocketError).not.toHaveBeenCalled();
    expect(joined).toEqual([`${gameId}-${guest.userId}`]);
    expect(broadcasts[0]).toMatchObject({ room: gameId, event: "gamePlayersUpdated" });
    expect(broadcasts[0].payload).toMatchObject([{ username: "user0" }, { username: "user1" }]);
    // The game started: one view for watchers and one per player
    expect(gameStateUpdates().map(({ room }) => room)).toEqual([
      gameId,
      `${gameId}-${(await user("user0")).userId}`,
      `${gameId}-${guest.userId}`,
    ]);
    expect((await GameRepo.get(gameId)).state).toEqual({ remaining: 21, nextPlayer: 0 });
  });

  it("does not join a room the socket is already in", async () => {
    const gameId = await created("nim");
    const guest = await user("user1");
    const { socket, joined } = makeSocket([`${gameId}-${guest.userId}`]);

    await socketJoinAsPlayer(socket, io)({ auth: CREDENTIALS[1], payload: gameId });

    expect(joined).toEqual([]);
    expect((await GameRepo.get(gameId)).players).toContain(guest.userId);
  });

  it("leaves games that accept any number of players waiting for someone to start them", async () => {
    const gameId = await created("guess");
    for (const credentials of CREDENTIALS.slice(1, 3)) {
      await socketJoinAsPlayer(makeSocket().socket, io)({ auth: credentials, payload: gameId });
    }
    expect(logSocketError).not.toHaveBeenCalled();
    expect(broadcasts.map(({ event }) => event)).toEqual([
      "gamePlayersUpdated",
      "gamePlayersUpdated",
    ]);
    const record = await GameRepo.get(gameId);
    expect(record.players).toHaveLength(3);
    expect(record.state).toBeUndefined();
  });

  it("leaves a full Jamboree lobby for its host to start", async () => {
    const host = await user("user0");
    const game = await createGame(host, "jamboree", new Date(), { ...lobby, botCount: 0 });
    for (const credentials of CREDENTIALS.slice(1)) {
      await socketJoinAsPlayer(
        makeSocket().socket,
        io,
      )({ auth: credentials, payload: game.gameId });
    }
    expect(logSocketError).not.toHaveBeenCalled();
    const record = await GameRepo.get(game.gameId);
    expect(record.players).toHaveLength(4);
    expect(record.state).toBeUndefined();
    expect(gameStateUpdates()).toEqual([]);
  });

  it("logs a join that is refused, and bad credentials, without announcing anything", async () => {
    const gameId = await created("nim");
    const { socket, joined } = makeSocket();
    const join = socketJoinAsPlayer(socket, io);

    await join({ auth: CREDENTIALS[0], payload: gameId }); // already in
    await join({ auth: CREDENTIALS[1], payload: "no-such-game" });
    await join({ auth: { username: "user1", password: "wrong" }, payload: gameId });
    await join({ auth: CREDENTIALS[1], payload: 4 });

    expect(logSocketError).toHaveBeenCalledTimes(4);
    expect(broadcasts).toEqual([]);
    expect(joined).toEqual([]);
  });
});

describe("socketStart", () => {
  it("starts a game and sends every watcher and player their view", async () => {
    const host = await user("user0");
    const guest = await user("user1");
    const game = await createGame(host, "guess", new Date());
    await joinGame(game.gameId, guest);

    await socketStart(makeSocket().socket, io)({ auth: CREDENTIALS[0], payload: game.gameId });

    expect(logSocketError).not.toHaveBeenCalled();
    expect(gameStateUpdates().map(({ room }) => room)).toEqual([
      game.gameId,
      `${game.gameId}-${host.userId}`,
      `${game.gameId}-${guest.userId}`,
    ]);
    expect(gameStateUpdates()[0].payload).toMatchObject({ type: "guess", forPlayer: false });
    expect((await GameRepo.get(game.gameId)).state).toBeDefined();
  });

  it("starts a Jamboree game with bots and updates the tournament lobby it belongs to", async () => {
    const host = await user("user0");
    const game = await createGame(host, "jamboree", new Date(), lobby);
    const record = await GameRepo.get(game.gameId);
    await GameRepo.set(game.gameId, { ...record, tournamentId: "some-tournament" });

    await socketStart(makeSocket().socket, io)({ auth: CREDENTIALS[0], payload: game.gameId });

    expect(logSocketError).not.toHaveBeenCalled();
    expect(gameStateUpdates()).toHaveLength(2);
    expect(realtime.map(({ room, event }) => [room, event])).toEqual([
      ["tournament:some-tournament", "tournamentGameUpdated"],
      ["tournament:some-tournament", "tournamentLeaderboardUpdated"],
    ]);
  });

  it("logs refused starts and sends nothing", async () => {
    const host = await user("user0");
    const lonely = await createGame(host, "nim", new Date());
    const lobbyGame = await createGame(host, "jamboree", new Date(), lobby);
    const start = socketStart(makeSocket().socket, io);

    await start({ auth: CREDENTIALS[0], payload: lonely.gameId }); // too few players
    await start({ auth: CREDENTIALS[1], payload: lobbyGame.gameId }); // not in the game
    await start({ auth: CREDENTIALS[0], payload: "no-such-game" });
    await start({ auth: { username: "user0", password: "nope" }, payload: lobbyGame.gameId });
    await start({ auth: CREDENTIALS[0], payload: null });

    expect(logSocketError).toHaveBeenCalledTimes(5);
    expect(broadcasts).toEqual([]);
    expect((await GameRepo.get(lobbyGame.gameId)).state).toBeUndefined();
  });
});

describe("socketMakeMove and the tournament lobby", () => {
  it("sends the tournament's lobby the updated game and leaderboard after a move", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const { game } = await botGame();
    const record = await GameRepo.get(game.gameId);
    await GameRepo.set(game.gameId, { ...record, tournamentId: "some-tournament" });
    const acknowledge = vi.fn();

    await socketMakeMove(makeSocket().socket, io)(
      { auth: CREDENTIALS[0], payload: { gameId: game.gameId, move: { type: "roll" } } },
      acknowledge,
    );

    expect(acknowledge).toHaveBeenLastCalledWith(true);
    expect(realtime.map(({ event }) => event)).toEqual([
      "tournamentGameUpdated",
      "tournamentLeaderboardUpdated",
    ]);
    expect(realtime[0].payload).toMatchObject({
      tournamentId: "some-tournament",
      game: { gameId: game.gameId, type: "jamboree" },
    });
  });

  it("still accepts the move when the tournament lobby cannot be updated", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const { game } = await botGame();
    const record = await GameRepo.get(game.gameId);
    await GameRepo.set(game.gameId, { ...record, tournamentId: "some-tournament" });
    setSocketServer({
      to: () => {
        throw new Error("socket server is down");
      },
    } as unknown as GameServer);
    const acknowledge = vi.fn();

    await socketMakeMove(makeSocket().socket, io)(
      { auth: CREDENTIALS[0], payload: { gameId: game.gameId, move: { type: "roll" } } },
      acknowledge,
    );

    expect(acknowledge).toHaveBeenLastCalledWith(true);
    expect(logSocketError).not.toHaveBeenCalled();
    expect(consoleError).toHaveBeenCalledWith(
      `Could not update the tournament preview for game ${game.gameId}`,
      new Error("socket server is down"),
    );
    expect((await GameRepo.get(game.gameId)).state).toMatchObject({ phase: "movement-choice" });
  });
});

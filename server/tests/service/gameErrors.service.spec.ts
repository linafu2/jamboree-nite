import { describe, expect, it } from "vitest";
import type { BoardGameState, GameKey } from "@gamenite/shared";
import { GameRepo } from "../../src/repository.ts";
import { getUserByUsername } from "../../src/services/auth.service.ts";
import {
  createGame,
  gameServices,
  getGameById,
  joinGame,
  recordUnrecordedGames,
  runBotTurn,
  selectGameCharacter,
  startGame,
  updateGame,
  viewGame,
} from "../../src/services/game.service.ts";

const lobby = {
  rounds: 5 as const,
  boardLayoutId: "classic",
  characterIds: [null, null, null, null],
  botCount: 3,
};

async function user(username: string) {
  const found = await getUserByUsername(username);
  if (!found) throw new Error(`Missing test user ${username}`);
  return found;
}

/** A started Jamboree game for user0 with three bots, whose state a test can then rewrite */
async function botGame() {
  const host = await user("user0");
  const game = await createGame(host, "jamboree", new Date(), lobby);
  await startGame(game.gameId, host);
  const record = await GameRepo.get(game.gameId);
  const state = record.state as BoardGameState;
  const rewrite = async (changes: Partial<BoardGameState>) => {
    await GameRepo.set(game.gameId, { ...record, state: { ...state, ...changes } });
  };
  return { game, host, state, rewrite };
}

/** A game of the given type with user0 (host) and user1 */
async function twoPlayerGame(type: GameKey) {
  const host = await user("user0");
  const guest = await user("user1");
  const game = await createGame(host, type, new Date());
  await joinGame(game.gameId, guest);
  return { game, host, guest };
}

describe("joinGame errors", () => {
  it("rejects an unknown game, a started game, and a player who is already in", async () => {
    const { game, host, guest } = await twoPlayerGame("guess");
    await expect(joinGame("no-such-game", host)).rejects.toThrow("joining invalid game");
    await expect(joinGame(game.gameId, guest)).rejects.toThrow("they are in already");
    await startGame(game.gameId, host);
    await expect(joinGame(game.gameId, await user("user2"))).rejects.toThrow("game that started");
    expect((await GameRepo.get(game.gameId)).players).toHaveLength(2);
  });
});

describe("startGame errors", () => {
  it("rejects an unknown game and a game that already started", async () => {
    const { game, host } = await twoPlayerGame("nim");
    await expect(startGame("no-such-game", host)).rejects.toThrow("starting invalid game");
    await startGame(game.gameId, host);
    await expect(startGame(game.gameId, host)).rejects.toThrow("game that started");
  });

  it("rejects starting with too few players", async () => {
    const host = await user("user0");
    const game = await createGame(host, "nim", new Date());
    await expect(startGame(game.gameId, host)).rejects.toThrow("underpopulated");
    expect((await GameRepo.get(game.gameId)).state).toBeUndefined();
  });

  it("rejects a player who is not in the game", async () => {
    const { game } = await twoPlayerGame("guess");
    await expect(startGame(game.gameId, await user("user3"))).rejects.toThrow("they're not in");
    expect((await GameRepo.get(game.gameId)).state).toBeUndefined();
  });
});

describe("selectGameCharacter errors", () => {
  it("rejects unknown games, non-Jamboree games, and Jamboree games without a lobby", async () => {
    const host = await user("user0");
    await expect(selectGameCharacter("no-such-game", host, "mario")).rejects.toThrow(
      "requires a Jamboree lobby",
    );
    const nim = await createGame(host, "nim", new Date());
    await expect(selectGameCharacter(nim.gameId, host, "mario")).rejects.toThrow(
      "requires a Jamboree lobby",
    );
    const noLobby = await createGame(host, "jamboree", new Date());
    await expect(selectGameCharacter(noLobby.gameId, host, "mario")).rejects.toThrow(
      "requires a Jamboree lobby",
    );
  });
});

describe("updateGame errors", () => {
  it("rejects moves in an unknown game, an unstarted game, or by someone not playing", async () => {
    const { game, host, guest } = await twoPlayerGame("nim");
    await expect(updateGame("no-such-game", host, 3)).rejects.toThrow("invalid game");
    await expect(updateGame(game.gameId, host, 3)).rejects.toThrow("hadn't started");
    await startGame(game.gameId, host);
    await expect(updateGame(game.gameId, await user("user2"), 3)).rejects.toThrow(
      "weren't playing",
    );
    // Moves by the wrong player or of the wrong size are invalid and change nothing
    await expect(updateGame(game.gameId, guest, 3)).rejects.toThrow("invalid move in nim");
    await expect(updateGame(game.gameId, host, 22)).rejects.toThrow("invalid move in nim");
    await expect(updateGame(game.gameId, host, "three")).rejects.toThrow("invalid move in nim");
    expect((await GameRepo.get(game.gameId)).state).toEqual({ remaining: 21, nextPlayer: 0 });

    await updateGame(game.gameId, host, 3);
    expect((await GameRepo.get(game.gameId)).state).toEqual({ remaining: 18, nextPlayer: 1 });
  });

  it("keeps Jamboree's server-advanced presentation moves closed to players", async () => {
    const { game, host } = await botGame();
    for (const type of ["finishLanding", "finishStarPurchase", "finishDirection"]) {
      await expect(updateGame(game.gameId, host, { type })).rejects.toThrow(
        "Presentation is advanced by the server",
      );
    }
  });
});

describe("recording finished games", () => {
  it("counts a finished game whose type reports no results, without recording any activity", async () => {
    const { game, state } = await botGame();
    const record = await GameRepo.get(game.gameId);
    await GameRepo.set(game.gameId, {
      ...record,
      state: { ...state, phase: "finished" },
      done: true,
      completedAt: new Date().toISOString(),
    });
    expect(await recordUnrecordedGames()).toBe(1);
    // Nothing to record, so it is still unrecorded, and is looked at again next time
    expect(await recordUnrecordedGames()).toBe(1);
  });

  it("skips finished games that were never given a finish time", async () => {
    const { game, state } = await botGame();
    const record = await GameRepo.get(game.gameId);
    await GameRepo.set(game.gameId, {
      ...record,
      state: { ...state, phase: "finished" },
      done: true,
    });
    expect(await recordUnrecordedGames()).toBe(0);
  });
});

describe("runBotTurn", () => {
  it("does nothing for unknown games, unstarted games, and games that are not Jamboree", async () => {
    expect(await runBotTurn("no-such-game")).toBeNull();

    const host = await user("user0");
    const unstarted = await createGame(host, "jamboree", new Date(), lobby);
    expect(await runBotTurn(unstarted.gameId)).toBeNull();

    const { game } = await twoPlayerGame("nim");
    await startGame(game.gameId, host);
    expect(await runBotTurn(game.gameId)).toBeNull();
  });

  it("does nothing while it is a human's turn, or when the turn belongs to no seat", async () => {
    const { game, rewrite } = await botGame();
    expect(await runBotTurn(game.gameId)).toBeNull();

    await rewrite({ currentPlayerIndex: 9 });
    expect(await runBotTurn(game.gameId)).toBeNull();
  });

  it("does nothing when a bot is the current player in a phase bots do not act in", async () => {
    const { game, rewrite } = await botGame();
    await rewrite({ currentPlayerIndex: 1, phase: "minigame" });
    expect(await runBotTurn(game.gameId)).toBeNull();
    expect((await GameRepo.get(game.gameId)).state).toMatchObject({
      phase: "minigame",
      currentPlayerIndex: 1,
    });
  });

  it("fails, leaving the game as it was, when the bot's action is rejected", async () => {
    const { game, state, rewrite } = await botGame();
    // The bot is in the star choice, but is not standing on the star
    await rewrite({
      currentPlayerIndex: 1,
      phase: "star-choice",
      starSpaceIndex: state.players[1].position + 5,
    });
    await expect(runBotTurn(game.gameId)).rejects.toThrow("Could not apply bot action");
    expect((await GameRepo.get(game.gameId)).state).toMatchObject({ phase: "star-choice" });
  });
});

describe("viewGame and getGameById", () => {
  it("rejects an unknown game id", async () => {
    await expect(viewGame("no-such-game", await user("user0"))).rejects.toThrow(
      "viewed an invalid game id",
    );
    expect(await getGameById("no-such-game")).toBeNull();
  });

  it("gives a waiting game no view, and tells watchers they are not players", async () => {
    const { game, host } = await twoPlayerGame("nim");
    const asHost = await viewGame(game.gameId, host);
    expect(asHost).toMatchObject({ isPlayer: true, view: null });
    expect(asHost.players.map(({ username }) => username)).toEqual(["user0", "user1"]);
    expect(asHost).not.toHaveProperty("boardGameLobby");

    const asWatcher = await viewGame(game.gameId, await user("user3"));
    expect(asWatcher).toMatchObject({ isPlayer: false, view: null });
  });

  it("includes a Jamboree lobby and the view once it starts", async () => {
    const { game, host } = await botGame();
    const view = await viewGame(game.gameId, host);
    expect(view.boardGameLobby).toMatchObject({ rounds: 5, botCount: 3 });
    expect(view.view).toMatchObject({ type: "jamboree", view: { phase: "turn" } });
  });
});

describe("game services", () => {
  it("refuses to view a game that has no state", () => {
    for (const service of Object.values(gameServices)) {
      expect(() => service.view(undefined, 0)).toThrow("Game state does not exist");
    }
  });

  it("reports no results for unfinished games and for games that do not report any", async () => {
    expect(gameServices.nim.results({ remaining: 5, nextPlayer: 0 })).toBeNull();
    expect(gameServices.guess.results({ secret: 5, guesses: [1, null] })).toBeNull();
    const { state } = await botGame();
    expect(gameServices.jamboree.results({ ...state, phase: "finished" })).toBeNull();
  });

  it("reports each game's results once finished", () => {
    expect(gameServices.nim.results({ remaining: 0, nextPlayer: 1 })).toEqual([
      { outcome: "loss", metrics: {} },
      { outcome: "win", metrics: {} },
    ]);
  });

  it("starts games automatically when full, and lets anyone start them, unless told otherwise", () => {
    expect(gameServices.nim.autoStartWhenFull).toBe(true);
    expect(gameServices.guess.autoStartWhenFull).toBe(true);
    expect(gameServices.nim.hostOnlyStart).toBe(false);
    expect(gameServices.guess.hostOnlyStart).toBe(false);
    expect(gameServices.jamboree.autoStartWhenFull).toBe(false);
    expect(gameServices.jamboree.hostOnlyStart).toBe(true);
  });
});

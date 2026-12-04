import {
  BOARD_GAME_PLAYER_COUNT,
  type BoardGameLobbyConfig,
  type BoardGameCharacterId,
  type GameInfo,
  type GameKey,
  type TaggedGameView,
  BOARD_GAME_STAR_COST,
  zBoardGameAction,
  zGameKey,
} from "@gamenite/shared";
import { activityKey, recordGameActivities } from "./activity.service.ts";
import { awardGameXp } from "./xp.service.ts";
import { awardUnlockedAchievementXp } from "./xpSync.service.ts";
import { createChat } from "./chat.service.ts";
import { populateSafeUserInfo } from "./user.service.ts";
import { type GameServicer } from "../games/gameServiceManager.ts";
import { nimGameService } from "../games/nim.ts";
import { guessGameService } from "../games/guess.ts";
import { chooseBotDirection, jamboreeGameService } from "../games/jamboree.ts";
import { type GameViewUpdates, type UserWithId } from "../types.ts";
import { type GameRecord } from "../models.ts";
import { ActivityRepo, GameRepo, TournamentRepo } from "../repository.ts";
import { playedOutByBots, TOURNAMENT_GAME_START_MS } from "./tournamentRoundGames.service.ts";
/**
 * The service interface for individual games
 */
export const gameServices: { [key in GameKey]: GameServicer } = {
  nim: nimGameService,
  guess: guessGameService,
  jamboree: jamboreeGameService,
};

const gameUpdateQueue = new Map<string, Promise<void>>();

async function serializeGameUpdate<T>(gameId: string, update: () => Promise<T>): Promise<T> {
  const previous = gameUpdateQueue.get(gameId);
  let release: () => void = () => {};
  const current = new Promise<void>((resolve) => {
    release = resolve;
  });
  gameUpdateQueue.set(gameId, current);
  try {
    if (previous) await previous;
    return await update();
  } finally {
    release();
    if (gameUpdateQueue.get(gameId) === current) gameUpdateQueue.delete(gameId);
  }
}

/**
 * Expand a stored game
 *
 * @param gameId - Valid game id
 * @returns the expanded game info object
 */
async function populateGameInfo(gameId: string): Promise<GameInfo> {
  const game = await GameRepo.get(gameId);
  return {
    gameId,
    createdBy: await populateSafeUserInfo(game.createdBy),
    chat: game.chat,
    createdAt: new Date(game.createdAt),
    players: await Promise.all(game.players.map(populateSafeUserInfo)),
    type: game.type,
    status: !game.state ? "waiting" : game.done ? "done" : "active",
    minPlayers: gameServices[game.type].minPlayers,
    maxPlayers: gameServices[game.type].maxPlayers,
    ...(game.boardGameLobby ? { boardGameLobby: game.boardGameLobby } : {}),
    ...(game.tournamentGame && game.tournamentId ? { tournamentId: game.tournamentId } : {}),
  };
}

/**
 * Create and store a new game
 *
 * @param user - Initial player in the game's waiting room
 * @param type - Game key
 * @param createdAt - Creation time for this game
 * @returns the new game's info object
 */
export async function createGame(
  user: UserWithId,
  type: GameKey,
  createdAt: Date,
  boardGameLobby?: BoardGameLobbyConfig,
): Promise<GameInfo> {
  if (boardGameLobby?.characterIds.some((character) => character !== null)) {
    throw new Error("Characters must be selected by players in the lobby");
  }
  const chat = await createChat(createdAt);
  const gameId = await GameRepo.add({
    type,
    done: false,
    chat: chat.chatId,
    createdAt: createdAt.toISOString(),
    createdBy: user.userId,
    players: [user.userId],
    ...(boardGameLobby ? { boardGameLobby } : {}),
  });
  return populateGameInfo(gameId);
}

/**
 * Retrieves a single game from the database. If you expect the id to be valid, use `forceGameById`.
 *
 * @param gameId - Ostensible game id
 * @returns the game's info object, or null
 */
export async function getGameById(gameId: string): Promise<GameInfo | null> {
  const game = await GameRepo.find(gameId);
  if (!game) return null;
  return populateGameInfo(gameId);
}

/**
 * Adds a user to a game that hasn't started yet. If the resulting game object has the maximum
 * allowed number of players, it is the responsibility of the caller to start the game.
 *
 * @param gameId - Ostensible game id
 * @param user - Authenticated user
 * @returns the game's info object, with the `user` listed among the players
 * @throws if the game id is not valid, if the game has started, or if the game cannot accept more
 * players
 */
export async function joinGame(gameId: string, user: UserWithId): Promise<GameInfo> {
  return serializeGameUpdate(gameId, () => joinGameUnlocked(gameId, user));
}

async function joinGameUnlocked(gameId: string, user: UserWithId): Promise<GameInfo> {
  const game = await GameRepo.find(gameId);
  if (!game) throw new Error(`user ${user.username} joining invalid game`);
  if (game.state) {
    throw new Error(`user ${user.username} joining game that started`);
  }
  if (game.players.some((userId) => userId === user.userId)) {
    throw new Error(`user ${user.username} joining game they are in already`);
  }
  const service = gameServices[game.type];
  const maxPlayers = service.maxPlayers;
  if (
    maxPlayers !== null &&
    service.seatCount(game.players.length + 1, game.boardGameLobby) > maxPlayers
  ) {
    throw new Error(`user ${user.username} joining full`);
  }

  game.players = [...game.players, user.userId];
  await GameRepo.set(gameId, game);

  return populateGameInfo(gameId);
}

/**
 * Initializes a game that hasn't started yet
 *
 * @param gameId - Ostensible game id
 * @param user - Authenticated user
 * @returns the necessary views for everyone watching the game
 * @throws if the game id is not valid, if the game already started, or if the game lacks enough
 * players to start
 */
export async function startGame(gameId: string, user: UserWithId): Promise<GameViewUpdates> {
  return serializeGameUpdate(gameId, () => startGameUnlocked(gameId, user));
}

async function startGameUnlocked(gameId: string, user: UserWithId): Promise<GameViewUpdates> {
  const game = await GameRepo.find(gameId);
  if (!game) throw new Error(`user ${user.username} starting invalid game`);
  if (game.state) {
    throw new Error(`user ${user.username} starting game that started`);
  }

  const key: GameKey = game.type;

  const service = gameServices[key];
  const seatCount = service.seatCount(game.players.length, game.boardGameLobby);
  if (
    seatCount < service.minPlayers ||
    (service.maxPlayers !== null && seatCount !== service.maxPlayers)
  ) {
    throw new Error(`user ${user.username} starting underpopulated game`);
  }
  if (!game.players.some((userId) => userId === user.userId)) {
    throw new Error(`user ${user.username} starting game they're not in`);
  }
  // A tournament's game has no host among its players: any of them may start it
  if (service.hostOnlyStart && !game.tournamentId && game.createdBy !== user.userId) {
    throw new Error(`user ${user.username} starting a game they don't host`);
  }
  const { state, views } = service.create(game.players, game.boardGameLobby);

  game.state = state;
  game.startedAt = new Date().toISOString();
  await GameRepo.set(gameId, game);

  return views;
}

/**
 * Notes that a seated player has opened one of a tournament's games before it
 * started, so it won't give their seat to a bot when it starts itself (see
 * `startDueTournamentGames`). Anyone else, or a game that has started, is
 * left alone.
 *
 * @param gameId - Ostensible game id
 * @param user - The player opening the game
 */
export async function noteTournamentArrival(gameId: string, user: UserWithId): Promise<void> {
  await serializeGameUpdate(gameId, async () => {
    const game = await GameRepo.find(gameId);
    if (!game?.tournamentId || game.state || !game.players.includes(user.userId)) return;
    if (game.arrived?.includes(user.userId)) return;
    await GameRepo.set(gameId, { ...game, arrived: [...(game.arrived ?? []), user.userId] });
  });
}

/**
 * Starts every tournament game that has waited `TOURNAMENT_GAME_START_MS`
 * without a player starting it. Seated players who never opened it get a bot
 * in their seat (keeping the others' characters); if nobody did, it is played
 * out at once by bots, like a game of bots.
 *
 * @param now - The current time
 * @returns each game started, and the views to send to anyone watching it
 */
export async function startDueTournamentGames(
  now: Date,
): Promise<{ gameId: string; updates: GameViewUpdates | null }[]> {
  // Only games of tournaments' active rounds can be waiting to start
  const tournaments = await TournamentRepo.getMany(await TournamentRepo.getAllKeys());
  const keys = tournaments.flatMap(({ schedule }) =>
    schedule && !schedule.completedAt
      ? schedule.rounds
          .filter(({ status }) => status === "active")
          .flatMap(({ games }) => games.flatMap(({ gameId }) => gameId ?? []))
      : [],
  );
  const records = await GameRepo.getMany(keys);
  const due = keys.filter((_, index) => {
    const game = records[index];
    return (
      game.tournamentGame !== undefined &&
      !game.state &&
      now.getTime() - new Date(game.createdAt).getTime() >= TOURNAMENT_GAME_START_MS
    );
  });

  const started: { gameId: string; updates: GameViewUpdates | null }[] = [];
  for (const gameId of due) {
    const updates = await serializeGameUpdate(gameId, async () => {
      const game = await GameRepo.find(gameId);
      // Someone may have started it in the meantime
      if (!game?.boardGameLobby || game.state) return undefined;
      const lobby = game.boardGameLobby;
      const present = game.players.filter((userId) => game.arrived?.includes(userId));
      const characterIds = Array.from(
        { length: BOARD_GAME_PLAYER_COUNT },
        (_, index) => lobby.characterIds[game.players.indexOf(present[index])] ?? null,
      );
      const startedAt = now.toISOString();
      if (present.length === 0) {
        // Nobody came: bots play it out, as in a game of bots
        await GameRepo.set(gameId, {
          ...game,
          players: [],
          boardGameLobby: { ...lobby, characterIds },
          state: playedOutByBots({ ...lobby, characterIds }),
          done: true,
          startedAt,
        });
        return null;
      }
      const seated = {
        ...game,
        players: present,
        boardGameLobby: {
          ...lobby,
          characterIds,
          botCount: BOARD_GAME_PLAYER_COUNT - present.length,
        },
      };
      const { state, views } = gameServices[game.type].create(
        seated.players,
        seated.boardGameLobby,
      );
      await GameRepo.set(gameId, { ...seated, state, startedAt });
      return views;
    });
    if (updates !== undefined) started.push({ gameId, updates });
  }
  return started;
}

export async function selectGameCharacter(
  gameId: string,
  user: UserWithId,
  characterId: BoardGameCharacterId,
): Promise<BoardGameLobbyConfig> {
  return serializeGameUpdate(gameId, async () => {
    const game = await GameRepo.find(gameId);
    if (!game || game.type !== "jamboree" || !game.boardGameLobby) {
      throw new Error("Character selection requires a Jamboree lobby");
    }
    if (game.state) throw new Error("Character selection is closed after the game starts");
    const playerIndex = game.players.indexOf(user.userId);
    if (playerIndex < 0) throw new Error("Only joined players can select a character");
    if (
      game.boardGameLobby.characterIds.some(
        (selected, index) => index !== playerIndex && selected === characterId,
      )
    ) {
      throw new Error("This character is already selected");
    }
    const characterIds = [...game.boardGameLobby.characterIds];
    characterIds[playerIndex] = characterId;
    game.boardGameLobby = { ...game.boardGameLobby, characterIds };
    await GameRepo.set(gameId, game);
    return game.boardGameLobby;
  });
}

/**
 * Get a list of all games, except those played as part of a tournament: those
 * are shown in the tournament's live lobby instead.
 *
 * @returns a list of game summaries, ordered reverse chronologically
 */
export async function getGames(): Promise<GameInfo[]> {
  const keys = await GameRepo.getAllKeys();
  const games = await GameRepo.getMany(keys);
  const listed = keys.filter(
    (_, index) => !games[index].tournamentId && zGameKey.safeParse(games[index].type).success,
  );
  const unsorted = await Promise.all(listed.map(populateGameInfo));

  return unsorted.toSorted((game1, game2) => game2.createdAt.getTime() - game1.createdAt.getTime());
}

/**
 * Adds a finished game to every player's activity history, so it counts toward their profile
 * statistics, charts, and recent activity. Games that don't report results are skipped. A game
 * is always recorded with the time it finished, so recording it again changes nothing. The
 * players are also awarded XP for the game, and for any achievement it unlocked.
 *
 * @param gameId - Valid id of the finished game
 * @param game - The stored game, already marked done
 */
async function recordFinishedGame(gameId: string, game: GameRecord) {
  const results = gameServices[game.type].results(game.state);
  if (!results) return;
  const completedAt = new Date(game.completedAt ?? Date.now());
  await recordGameActivities(gameId, game, results, completedAt);
  // Each award is only made once, so recording the game again never pays twice
  for (const [i, userId] of game.players.entries()) {
    await awardGameXp(userId, gameId, results[i].outcome, completedAt);
    await awardUnlockedAchievementXp(userId);
  }
}

/**
 * Records every finished game that is missing from some player's activity history. A game can be
 * finished but unrecorded if recording failed, or if the server stopped, right after the winning
 * move was saved. Only games stamped with a finish time are recorded, so games that finished
 * before activities were recorded, such as the example games, are not given invented dates.
 * Games that are already recorded are left alone, so this is safe to run any number of times.
 *
 * @returns how many games were recorded
 */
export async function recordUnrecordedGames(): Promise<number> {
  const keys = await GameRepo.getAllKeys();
  const recorded = new Set(await ActivityRepo.getAllKeys());
  let count = 0;
  for (const gameId of keys) {
    const game = await GameRepo.get(gameId);
    const missing = game.players.some((userId) => !recorded.has(activityKey(gameId, userId)));
    if (!game.done || !game.state || !game.completedAt || !missing) continue;
    await recordFinishedGame(gameId, game);
    count += 1;
  }
  return count;
}

/**
 * Updates a game state and returns the necessary view updates
 *
 * @param gameId - Ostensible game id
 * @param user - Authenticated user
 * @param move - Unsanitized game move
 * @returns the view updates to send to players and watchers
 * @throws if the game id or move is not valid
 */
export async function updateGame(gameId: string, user: UserWithId, move: unknown) {
  return serializeGameUpdate(gameId, () => applyGameMove(gameId, user, move));
}

async function applyGameMove(gameId: string, user: UserWithId, move: unknown) {
  const game = await GameRepo.find(gameId);
  if (!game) throw new Error(`user ${user.username} acted on an invalid game`);
  if (!game.state) {
    throw new Error(`user ${user.username} made a move in game of that hadn't started`);
  }
  const playerIndex = game.players.findIndex((userId) => userId === user.userId);
  if (playerIndex < 0) {
    throw new Error(`user ${user.username} made a move in a game they weren't playing`);
  }
  if (game.type === "jamboree") {
    const action = zBoardGameAction.safeParse(move);
    if (
      action.success &&
      (action.data.type === "finishLanding" ||
        action.data.type === "finishStarPurchase" ||
        action.data.type === "finishDirection")
    ) {
      throw new Error("Presentation is advanced by the server");
    }
    if (action.success && action.data.type === "finaleAdvance" && game.createdBy !== user.userId) {
      throw new Error(`user ${user.username} cannot advance a finale they do not host`);
    }
  }
  const result = gameServices[game.type].update(game.state, move, playerIndex, game.players);
  if (!result) throw new Error(`user ${user.username} made an invalid move in ${game.type}`);

  const wasDone = game.done;
  game.state = result.state;
  game.done = game.done || result.done;
  if (result.done && !wasDone) game.completedAt = new Date().toISOString();
  await GameRepo.set(gameId, game);
  if (result.done && !wasDone) {
    try {
      await recordFinishedGame(gameId, game);
    } catch (error) {
      // The move is already saved, so it must not fail now. The game stays finished and
      // `recordUnrecordedGames` records it the next time the server starts.
      // eslint-disable-next-line no-console
      console.error(`Could not record game ${gameId}`, error);
    }
  }

  return result.views;
}

/**
 * Apply one Jamboree bot action through the same game service used by humans.
 */
export async function runBotTurn(gameId: string): Promise<GameViewUpdates | null> {
  return serializeGameUpdate(gameId, () => applyBotTurn(gameId));
}

async function applyBotTurn(gameId: string): Promise<GameViewUpdates | null> {
  const game = await GameRepo.find(gameId);
  if (!game?.state || game.type !== "jamboree") return null;

  const service = gameServices[game.type];
  const view = service.view(game.state, -1);
  if (view.type !== "jamboree") return null;
  const botIndex = view.view.currentPlayerIndex;
  const botPlayer = view.view.players[botIndex];
  if (
    !botPlayer ||
    (view.view.phase !== "landing" &&
      view.view.phase !== "star-purchase" &&
      !(
        view.view.phase === "movement-choice" &&
        view.view.selectedDirection !== null &&
        view.view.selectedDirection !== undefined
      ) &&
      !botPlayer.isBot)
  )
    return null;
  const move =
    view.view.phase === "landing"
      ? { type: "finishLanding" }
      : view.view.phase === "star-purchase"
        ? { type: "finishStarPurchase" }
        : view.view.phase === "turn"
          ? { type: "roll" }
          : view.view.phase === "movement-choice"
            ? view.view.selectedDirection === undefined || view.view.selectedDirection === null
              ? { type: "botSelectDirection", direction: chooseBotDirection(view.view) }
              : { type: "finishDirection" }
            : view.view.phase === "star-choice"
              ? { type: "buyStar", purchase: botPlayer.coins >= BOARD_GAME_STAR_COST }
              : null;
  if (!move) return null;
  const result = service.update(game.state, move, botIndex, game.players);
  if (!result) throw new Error(`Could not apply bot action in game ${gameId}`);
  game.state = result.state;
  game.done = game.done || result.done;
  await GameRepo.set(gameId, game);
  return result.views;
}

/**
 * View a game as a specific user
 * @param gameId - Ostensible game id
 * @param user - Authenticated user
 * @returns A boolean for whether that user is a player, the player's view, and the list of players
 */
export async function viewGame(gameId: string, user: UserWithId) {
  const game = await GameRepo.find(gameId);
  if (!game) throw new Error(`user ${user.username} viewed an invalid game id`);
  const playerIndex = game.players.findIndex((userId) => userId === user.userId);
  let view: TaggedGameView | null = null;
  if (game.state) {
    view = gameServices[game.type].view(game.state, playerIndex);
  }
  return {
    isPlayer: playerIndex >= 0,
    view,
    players: await Promise.all(game.players.map(populateSafeUserInfo)),
    ...(game.boardGameLobby ? { boardGameLobby: game.boardGameLobby } : {}),
  };
}

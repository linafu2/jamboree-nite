import {
  BOARD_GAME_BOT_CHOICE_DELAY_MS,
  BOARD_GAME_BOT_ACTION_DELAY_MS,
  BOARD_GAME_DIRECTION_REVEAL_MS,
  BOARD_GAME_LANDING_DELAY_MS,
  BOARD_GAME_STAR_PURCHASE_ANIMATION_MS,
  type GameInfo,
  type TaggedGameView,
  withAuth,
  zGameCreatePayload,
  zGameMakeMovePayload,
  zGameSelectCharacterPayload,
} from "@gamenite/shared";
import {
  type RestAPI,
  type GameViewUpdates,
  type SocketAPI,
  type GameServer,
  type GameServerSocket,
} from "../types.ts";
import {
  createGame,
  gameServices,
  getGameById,
  getGames,
  joinGame,
  noteTournamentArrival,
  runBotTurn,
  startDueTournamentGames,
  selectGameCharacter,
  startGame,
  updateGame,
  viewGame,
} from "../services/game.service.ts";
import { z } from "zod";
import { logSocketError } from "./socket.controller.ts";
import { checkAuth, enforceAuth } from "../services/auth.service.ts";
import {
  getTournamentGameUpdate,
  getTournamentLeaderboard,
} from "../services/tournamentGames.service.ts";
import {
  gameUserRoom as userRoom,
  sendGameViewUpdates,
  sendTournamentGameUpdate,
  sendTournamentLeaderboardUpdate,
  sendTournamentUpdate,
} from "../realtime.ts";
import { recordFinishedTournamentGame } from "../services/tournamentRound.service.ts";

/**
 * If a game is part of a tournament, sends its new preview and the
 * tournament's new leaderboard to the tournament's live lobby, and once the
 * game has finished, records its result in the tournament's schedule (which
 * may complete the round and start the next one). A failure here never fails
 * the move that changed the game.
 */
async function updateTournamentPreview(gameId: string) {
  try {
    const update = await getTournamentGameUpdate(gameId);
    if (!update) return;
    sendTournamentGameUpdate(update.tournamentId, update.game);
    // A game that just finished has its result recorded, which may move the tournament on
    const tournament = await recordFinishedTournamentGame(gameId, new Date());
    if (tournament) sendTournamentUpdate(tournament);
    sendTournamentLeaderboardUpdate(await getTournamentLeaderboard(update.tournamentId));
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error(`Could not update the tournament preview for game ${gameId}`, err);
  }
}

/**
 * Handle POST requests to `/api/game/create` by creating a game. The game
 * starts with one player, the user who made the POST request.
 */
export const postCreate: RestAPI<GameInfo> = async (req, res) => {
  const body = withAuth(zGameCreatePayload).safeParse(req.body);
  if (body.error) {
    res.status(400).send({ error: "Poorly-formed request" });
    return;
  }

  const user = await checkAuth(body.data.auth);
  if (!user) {
    res.status(403).send({ error: "Invalid credentials" });
    return;
  }

  const { type, boardGameLobby } =
    typeof body.data.payload === "string"
      ? { type: body.data.payload, boardGameLobby: undefined }
      : { type: body.data.payload.type, boardGameLobby: body.data.payload.lobby };
  const game = await createGame(user, type, new Date(), boardGameLobby);
  res.send(game);
};

/**
 * Handle GET requests to `/api/game/:id`. Returns either 404 or a game info
 * object.
 */
export const getById: RestAPI<GameInfo, { id: string }> = async (req, res) => {
  const game = await getGameById(req.params.id);
  if (!game) {
    res.status(404).send({ error: "Game not found" });
    return;
  }

  res.send(game);
};

/**
 * Handle GET requests to `/api/game/list` by returning information about all
 * games, sorted in reverse chronological order by creation.
 */
export const getList: RestAPI<GameInfo[]> = async (req, res) => {
  res.send(await getGames());
};

/**
 * Handle the socket request sent by a user when they load to a game page. The
 * server's job is to respond with full information about the game's current
 * players and the appropriate view of the game's state. The server also needs
 * to register the user for future updates about the game's state.
 */
export const socketWatch: SocketAPI = (socket, io) => async (body) => {
  try {
    const { auth, payload: gameId } = withAuth(z.string()).parse(body);
    const user = await enforceAuth(auth);
    await socket.join(gameId);
    // A tournament's game notes who has shown up, before it starts
    await noteTournamentArrival(gameId, user);
    const { isPlayer, view, players, boardGameLobby } = await viewGame(gameId, user);
    if (isPlayer) await socket.join(userRoom(gameId, user.userId));
    socket.emit("gameWatched", { gameId, view, players, boardGameLobby });
    scheduleBotTurn(io, socket, gameId, view);
  } catch (err) {
    logSocketError(socket, err);
  }
};

export const socketSelectCharacter =
  (socket: GameServerSocket, io: GameServer) =>
  async (body: unknown, acknowledge?: (accepted: boolean) => void) => {
    try {
      const { auth, payload } = withAuth(zGameSelectCharacterPayload).parse(body);
      const user = await enforceAuth(auth);
      const lobby = await selectGameCharacter(payload.gameId, user, payload.characterId);
      io.to(payload.gameId).emit("gameLobbyUpdated", { gameId: payload.gameId, lobby });
      acknowledge?.(true);
    } catch (error) {
      logSocketError(socket, error);
      acknowledge?.(false);
    }
  };

/**
 * Broadcast view updates to appropriate users
 */
function sendViewUpdates(io: GameServer, gameId: string, updates: GameViewUpdates) {
  sendGameViewUpdates(io, gameId, updates);
}

const botTurnTimers = new Map<string, ReturnType<typeof setTimeout>>();

function scheduleBotTurn(
  io: GameServer,
  socket: GameServerSocket,
  gameId: string,
  view: TaggedGameView | null,
) {
  if (
    botTurnTimers.has(gameId) ||
    view?.type !== "jamboree" ||
    (view.view.phase !== "landing" &&
      view.view.phase !== "star-purchase" &&
      !(
        view.view.phase === "movement-choice" &&
        view.view.selectedDirection !== null &&
        view.view.selectedDirection !== undefined
      ) &&
      !view.view.players[view.view.currentPlayerIndex]?.isBot)
  )
    return;
  const phase = view.view.phase;
  if (
    phase !== "turn" &&
    phase !== "movement-choice" &&
    phase !== "star-choice" &&
    phase !== "landing" &&
    phase !== "star-purchase"
  )
    return;
  const delay =
    phase === "landing"
      ? Math.max(
          0,
          (view.view.landingStartedAt ?? Date.now()) + BOARD_GAME_LANDING_DELAY_MS - Date.now(),
        )
      : phase === "star-purchase"
        ? Math.max(
            0,
            (view.view.starPurchaseStartedAt ?? Date.now()) +
              BOARD_GAME_STAR_PURCHASE_ANIMATION_MS -
              Date.now(),
          )
        : phase === "movement-choice"
          ? view.view.selectedDirection === null || view.view.selectedDirection === undefined
            ? BOARD_GAME_BOT_CHOICE_DELAY_MS
            : Math.max(
                0,
                (view.view.directionSelectedAt ?? Date.now()) +
                  BOARD_GAME_DIRECTION_REVEAL_MS -
                  Date.now(),
              )
          : BOARD_GAME_BOT_ACTION_DELAY_MS;
  const timer = setTimeout(() => {
    void (async () => {
      try {
        const updates = await runBotTurn(gameId);
        botTurnTimers.delete(gameId);
        if (updates) {
          sendViewUpdates(io, gameId, updates);
          scheduleBotTurn(io, socket, gameId, updates.watchers);
          // Bot moves change a tournament game's preview and leaderboard too
          await updateTournamentPreview(gameId);
        }
      } catch (error) {
        botTurnTimers.delete(gameId);
        logSocketError(socket, error);
      }
    })();
  }, delay);
  botTurnTimers.set(gameId, timer);
}

/**
 * Handle the socket request sent by a user when they try to join a game.
 */
export const socketJoinAsPlayer: SocketAPI = (socket, io) => async (body) => {
  try {
    const { auth, payload: gameId } = withAuth(z.string()).parse(body);
    const user = await enforceAuth(auth);
    const game = await joinGame(gameId, user);

    // Let everyone know the user joined (`io` instead of `socket` includes
    // the joiner)
    io.to(gameId).emit("gamePlayersUpdated", game.players);

    // This socket should receive user-specific updates for this game, if it
    // isn't already
    if (!socket.rooms.has(userRoom(gameId, user.userId))) {
      await socket.join(userRoom(gameId, user.userId));
    }

    // If the game is full, it starts automatically
    if (
      gameServices[game.type].autoStartWhenFull &&
      game.players.length === gameServices[game.type].maxPlayers
    ) {
      sendViewUpdates(io, gameId, await startGame(gameId, user));
      await updateTournamentPreview(gameId);
    }
  } catch (err) {
    logSocketError(socket, err);
  }
};

/**
 * Handle a request to start the game.
 */
export const socketStart: SocketAPI = (socket, io) => async (body) => {
  try {
    const { auth, payload: gameId } = withAuth(z.string()).parse(body);
    const user = await enforceAuth(auth);
    const updates = await startGame(gameId, user);
    sendViewUpdates(io, gameId, updates);
    scheduleBotTurn(io, socket, gameId, updates.watchers);
    await updateTournamentPreview(gameId);
  } catch (err) {
    logSocketError(socket, err);
  }
};

/**
 * Handle a request to make a move in a game.
 */
export const socketMakeMove =
  (socket: GameServerSocket, io: GameServer) =>
  async (body: unknown, acknowledge?: (accepted: boolean) => void) => {
    try {
      const {
        auth,
        payload: { gameId, move },
      } = withAuth(zGameMakeMovePayload).parse(body);
      const user = await enforceAuth(auth);
      const viewUpdates = await updateGame(gameId, user, move);
      sendViewUpdates(io, gameId, viewUpdates);
      scheduleBotTurn(io, socket, gameId, viewUpdates.watchers);
      acknowledge?.(true);
      await updateTournamentPreview(gameId);
    } catch (err) {
      logSocketError(socket, err);
      acknowledge?.(false);
    }
  };

/**
 * Starts the tournament games that have waited too long for a player to start
 * them (see `startDueTournamentGames`), and sends each one's new views and
 * tournament preview to anyone watching. Run once a minute.
 *
 * @param now - The current time
 * @returns how many games were started
 */
export async function startDueTournamentGamesAndNotify(now: Date): Promise<number> {
  const started = await startDueTournamentGames(now);
  for (const { gameId, updates } of started) {
    if (updates) sendGameViewUpdates(null, gameId, updates);
    await updateTournamentPreview(gameId);
  }
  return started.length;
}

import {
  type BoardGameState,
  type DummyJamboreeState,
  type TournamentGamePreview,
  type TournamentGameSeat,
} from "@gamenite/shared";
import { type GameRecord } from "../models.ts";
import { GameRepo } from "../repository.ts";
import { populateSafeUserInfo } from "./user.service.ts";

/** Seat ids for AI bots start with this */
const BOT_ID_PREFIX = "bot:";

/**
 * The tournament preview of one game: its board, each seat's position, and
 * the score. Only board games that have started can be previewed.
 *
 * @param gameId - The game's id
 * @param game - The game's record
 * @returns the preview, or null if the game can't be previewed
 */
export async function previewGame(
  gameId: string,
  game: GameRecord,
): Promise<TournamentGamePreview | null> {
  if (!game.state) return null;

  if (game.type === "jamboree") {
    const state = game.state as BoardGameState;
    return {
      gameId,
      type: "jamboree",
      round: state.round,
      totalRounds: state.totalRounds,
      done: game.done,
      spaces: state.spaces,
      starSpaceIndex: state.starSpaceIndex,
      seats: await Promise.all(
        state.players.map(
          async (player, seat): Promise<TournamentGameSeat> => ({
            user: await seatUser(state.playerIds[seat]),
            characterId: player.characterId,
            position: player.position,
            stars: player.stars,
            coins: player.coins,
          }),
        ),
      ),
    };
  }

  if (game.type === "jamboreeDummy") {
    const state = game.state as DummyJamboreeState;
    return {
      gameId,
      type: "jamboreeDummy",
      // A finished dummy game's next round is one past the last
      round: Math.min(state.round, state.totalRounds),
      totalRounds: state.totalRounds,
      done: game.done,
      spaces: null,
      starSpaceIndex: null,
      seats: await Promise.all(
        state.players.map(
          async (player, seat): Promise<TournamentGameSeat> => ({
            user: await seatUser(state.playerIds[seat]),
            characterId: null,
            position: null,
            stars: player.stars,
            coins: player.coins,
          }),
        ),
      ),
    };
  }

  return null;
}

/**
 * The player in a seat, or null for an AI bot
 */
async function seatUser(playerId: string | undefined) {
  if (!playerId || playerId.startsWith(BOT_ID_PREFIX)) return null;
  return populateSafeUserInfo(playerId);
}

/**
 * The previews of every board game being played, or already played, as part
 * of a tournament, oldest first.
 *
 * @param tournamentId - The tournament
 * @returns one preview per game that has started
 */
export async function getTournamentGamePreviews(
  tournamentId: string,
): Promise<TournamentGamePreview[]> {
  const gameIds = await GameRepo.getAllKeys();
  const games = await GameRepo.getMany(gameIds);
  const linked = gameIds
    .map((gameId, i) => ({ gameId, game: games[i] }))
    .filter(({ game }) => game.tournamentId === tournamentId)
    .sort((a, b) => a.game.createdAt.localeCompare(b.game.createdAt));
  const previews = await Promise.all(linked.map(({ gameId, game }) => previewGame(gameId, game)));
  return previews.filter((preview) => preview !== null);
}

/**
 * The preview of a game, if it is part of a tournament
 *
 * @param gameId - The game
 * @returns the tournament and the game's preview, or null if the game isn't in a
 *   tournament or can't be previewed
 */
export async function getTournamentGameUpdate(
  gameId: string,
): Promise<{ tournamentId: string; game: TournamentGamePreview } | null> {
  const game = await GameRepo.find(gameId);
  if (!game?.tournamentId) return null;
  const preview = await previewGame(gameId, game);
  return preview ? { tournamentId: game.tournamentId, game: preview } : null;
}

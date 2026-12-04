import {
  type BoardGameState,
  type TournamentGamePreview,
  type TournamentGameSeat,
  type TournamentLeaderboard,
  type TournamentStanding,
} from "@gamenite/shared";
import { type GameRecord, type TournamentScheduleRecord } from "../models.ts";
import { GameRepo, TournamentRepo } from "../repository.ts";
import { scheduleStandings } from "./tournamentFormat.ts";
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
            ...finalScore(state, seat),
            minigamesWon: minigamesWon(state, seat),
          }),
        ),
      ),
    };
  }

  return null;
}

/**
 * A seat's stars and coins. Once a Jamboree game reaches its finale, its
 * results are final: the two bonus stars are counted even before the host
 * reveals them in the end-of-game ceremony (which only adds them to the
 * seats' scores as it plays, so a ceremony nobody finishes would leave them
 * out).
 */
function finalScore(state: BoardGameState, seat: number): { stars: number; coins: number } {
  const { finale } = state;
  if (!finale) return { stars: state.players[seat].stars, coins: state.players[seat].coins };
  const base = finale.basePlayers[seat];
  const bonusStars = finale.bonuses.filter(({ winners }) => winners.includes(seat)).length;
  return { stars: base.stars + bonusStars, coins: base.coins };
}

/**
 * How many mini-games a seat has won so far, counting ties as wins (as the
 * game's own finale does)
 */
function minigamesWon(state: BoardGameState, seat: number): number {
  return state.activityLog.filter(
    (entry) => entry.type === "minigame" && entry.playerIndex === seat && entry.result !== "loss",
  ).length;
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

/**
 * Adds up each player's stars, coins, and mini-game wins across a
 * tournament's games, and ranks them: more stars first, then more coins.
 * Players with equal stars and coins share a rank (1, 1, 3). Each bot seat in
 * each game is its own bot, named "Bot N" in game and seat order.
 *
 * @param games - The tournament's games, oldest first
 * @returns every player's standing, best first (ties keep the order they
 *   first played in)
 */
export function rankStandings(games: TournamentGamePreview[]): Omit<TournamentStanding, "rank">[] {
  const totals = new Map<string, Omit<TournamentStanding, "rank">>();
  let bots = 0;
  for (const game of games) {
    for (const seat of game.seats) {
      const key = seat.user ? `user:${seat.user.username}` : `bot:${++bots}`;
      const total = totals.get(key) ?? {
        user: seat.user,
        name: seat.user ? seat.user.display : `Bot ${bots}`,
        stars: 0,
        coins: 0,
        minigamesWon: 0,
        gamesPlayed: 0,
      };
      totals.set(key, {
        ...total,
        stars: total.stars + seat.stars,
        coins: total.coins + seat.coins,
        minigamesWon: total.minigamesWon + seat.minigamesWon,
        gamesPlayed: total.gamesPlayed + 1,
      });
    }
  }
  // A stable sort, so equal players stay in the order they first played in
  return [...totals.values()].sort((a, b) => b.stars - a.stars || b.coins - a.coins);
}

/**
 * A tournament's leaderboard. Once its schedule has started, these are its
 * official standings (see `officialStandings`), so the leaderboard always
 * agrees with who advances and who wins. Before that, they come from every
 * board game linked to it so far (such as example games).
 *
 * @param tournamentId - The tournament
 * @returns each player's totals and overall rank, best first
 */
export async function getTournamentLeaderboard(
  tournamentId: string,
): Promise<TournamentLeaderboard> {
  const schedule = (await TournamentRepo.find(tournamentId))?.schedule;
  if (schedule) return { tournamentId, standings: await officialStandings(schedule) };
  const ordered = rankStandings(await getTournamentGamePreviews(tournamentId));
  return {
    tournamentId,
    standings: ordered.map((player) => ({
      ...player,
      rank:
        1 +
        ordered.filter(
          (other) =>
            other.stars > player.stars ||
            (other.stars === player.stars && other.coins > player.coins),
        ).length,
    })),
  };
}

/**
 * A schedule's official standings, as a leaderboard: every contestant ranked
 * by placement points, then stars and coins (see `scheduleStandings`), with
 * the player who holds each slot now, or "Bot N" for the Nth bot slot. Empty
 * until a game has a result, so a leaderboard never shows a round of zeros.
 *
 * @param schedule - The tournament's schedule
 * @returns the standings, best first
 */
export async function officialStandings(
  schedule: TournamentScheduleRecord,
): Promise<TournamentStanding[]> {
  const standings = scheduleStandings(schedule);
  if (standings.every(({ gamesPlayed }) => gamesPlayed === 0)) return [];
  const botSlots = schedule.slots.flatMap((userId, slot) => (userId === null ? [slot] : []));
  return Promise.all(
    standings.map(async (standing) => {
      const userId = schedule.slots[standing.slot];
      const user = userId === null ? null : await populateSafeUserInfo(userId);
      return {
        user,
        name: user ? user.display : `Bot ${botSlots.indexOf(standing.slot) + 1}`,
        stars: standing.stars,
        coins: standing.coins,
        minigamesWon: standing.minigamesWon,
        gamesPlayed: standing.gamesPlayed,
        rank: standing.rank,
        points: standing.points,
      };
    }),
  );
}

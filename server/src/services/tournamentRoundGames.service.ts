/*
 * The board games a tournament's rounds are played in. When a round becomes
 * active (the schedule starts, or the round before it is completed), each of
 * its scheduled games gets a Jamboree game:
 *
 * - its people seated in the schedule's order, then a bot for each bot
 *   contestant and each empty seat
 * - its mini-games following the round's level mix (`scheduledMiniGameRound`)
 * - linked to its scheduled game (`TournamentScheduledGame.gameId`), and
 *   marked with it (`GameRecord.tournamentGame`)
 *
 * A game with people waits for one of them to start it (or starts itself
 * after `TOURNAMENT_GAME_START_MS`, with bots in the seats of anyone who never
 * opened it). A game with only bots has nobody to play it, so it is played
 * out at once, by Jamboree's rules.
 *
 * Making a round's games never makes two for one scheduled game: each board
 * game's id comes from its scheduled game (`tournamentGameId`), so games
 * already linked are kept, and a game made but never linked (if the server
 * stopped partway) is found and linked instead of made again. If making one fails, the games made in that attempt are deleted and
 * nothing is linked, so the round can simply be tried again.
 */
import { randomUUID } from "node:crypto";
import {
  BOARD_GAME_PLAYER_COUNT,
  type BoardGameLobbyConfig,
  type BoardGameState,
  scheduledMiniGameRound,
} from "@gamenite/shared";
import { jamboreeLogic } from "../games/jamboree.ts";
import { type GameRecord, type TournamentScheduleRecord } from "../models.ts";
import { ChatRepo, GameRepo } from "../repository.ts";
import { createChat } from "./chat.service.ts";
import { playOutGame } from "./tournamentGameSeed.service.ts";

/** How long a tournament's game waits for a player to start it, before it starts itself */
export const TOURNAMENT_GAME_START_MS = 5 * 60 * 1000;

/**
 * The id of the board game played for one scheduled game. It is the same
 * every time, so a scheduled game can only ever have one board game, and
 * finding it takes one lookup.
 *
 * @param tournamentId - The tournament
 * @param round - The round's number
 * @param game - The game's place in the round, from 0
 */
export function tournamentGameId(tournamentId: string, round: number, game: number): string {
  return `${tournamentId}-round-${round}-game-${game}`;
}

/** The board game's settings for one scheduled game */
function lobbyFor(
  schedule: TournamentScheduleRecord,
  gameRoundCount: BoardGameLobbyConfig["rounds"],
  round: number,
  game: number,
  people: number,
): BoardGameLobbyConfig {
  return {
    rounds: gameRoundCount,
    boardLayoutId: "classic",
    characterIds: Array<null>(BOARD_GAME_PLAYER_COUNT).fill(null),
    botCount: BOARD_GAME_PLAYER_COUNT - people,
    tournament: scheduledMiniGameRound(schedule, round, game),
  };
}

/**
 * A new game record for one scheduled game. A game with people waits for
 * them; a game with only bots is played out at once.
 */
function newGameRecord(
  tournamentId: string,
  host: string,
  schedule: TournamentScheduleRecord,
  gameRoundCount: BoardGameLobbyConfig["rounds"],
  { round, game, chatId, now }: { round: number; game: number; chatId: string; now: Date },
): GameRecord {
  const scheduled = schedule.rounds.find((r) => r.round === round)!.games[game];
  // The people seated, in the schedule's order; bots hold the other seats
  const people = scheduled.slots.flatMap((slot) => schedule.slots[slot] ?? []);
  const lobby = lobbyFor(schedule, gameRoundCount, round, game, people.length);
  const createdAt = now.toISOString();
  const record: GameRecord = {
    type: "jamboree",
    done: false,
    chat: chatId,
    players: people,
    createdAt,
    createdBy: host,
    tournamentId,
    tournamentGame: { round, game },
    boardGameLobby: lobby,
  };
  if (people.length > 0) return record;

  return { ...record, state: playedOutByBots(lobby), done: true, startedAt: createdAt };
}

/**
 * A game of bots, played out at once by Jamboree's rules, since nobody can
 * play it. Jamboree seats at least one person, so a bot takes that seat. Like
 * the example games, it is stored without a finish time, so it is never
 * recorded in anyone's activity history.
 *
 * @param lobby - The game's settings (its seats all go to bots)
 * @returns the finished game
 */
export function playedOutByBots(lobby: BoardGameLobbyConfig): BoardGameState {
  const state = jamboreeLogic.start(1, { ...lobby, botCount: BOARD_GAME_PLAYER_COUNT - 1 }, [
    `bot:${randomUUID()}`,
  ]);
  state.players[0].isBot = true;
  return playOutGame(state);
}

/**
 * Makes sure every game of a round has a board game, making any it is
 * missing, and links them in the schedule. Nothing is saved here: the caller
 * saves the schedule it returns, in one write, so the round is either fully
 * linked or not at all.
 *
 * @param tournamentId - The tournament
 * @param tournament - The tournament's host, and how many game rounds its board games have
 * @param schedule - The tournament's schedule
 * @param round - The round's number (an active round)
 * @param now - The current time
 * @returns the schedule, with every game of the round linked to its board game
 * @throws if a board game can't be made; any made in this attempt are deleted
 */
export async function withRoundGames(
  tournamentId: string,
  tournament: { host: string; gameRoundCount: BoardGameLobbyConfig["rounds"] },
  schedule: TournamentScheduleRecord,
  round: number,
  now: Date,
): Promise<TournamentScheduleRecord> {
  const scheduled = schedule.rounds.find((r) => r.round === round);
  if (!scheduled) throw new Error(`There is no round ${round}`);
  const missing = scheduled.games.flatMap(({ gameId }, game) => (gameId ? [] : [game]));
  if (missing.length === 0) return schedule;

  // Everything made in this attempt, so a failure can take it all back
  const made: { chatId: string; gameId?: string }[] = [];
  const gameIds = new Map<number, string>();
  try {
    for (const game of missing) {
      // A game made for it before, but never linked, is kept rather than made again
      const gameId = tournamentGameId(tournamentId, round, game);
      if (await GameRepo.find(gameId)) {
        gameIds.set(game, gameId);
        continue;
      }
      const { chatId } = await createChat(now);
      const created: { chatId: string; gameId?: string } = { chatId };
      made.push(created);
      const record = newGameRecord(
        tournamentId,
        tournament.host,
        schedule,
        tournament.gameRoundCount,
        {
          round,
          game,
          chatId,
          now,
        },
      );
      await GameRepo.set(gameId, record);
      created.gameId = gameId;
      gameIds.set(game, gameId);
    }
  } catch (error) {
    // Leave nothing behind, so trying again starts clean
    for (const { gameId, chatId } of made) {
      if (gameId) await GameRepo.delete(gameId);
      await ChatRepo.delete(chatId);
    }
    throw error;
  }

  return {
    ...schedule,
    rounds: schedule.rounds.map((r) =>
      r.round !== round
        ? r
        : {
            ...r,
            games: r.games.map((g, game) =>
              gameIds.has(game) ? { ...g, gameId: gameIds.get(game)! } : g,
            ),
          },
    ),
  };
}

/**
 * The schedule with its active round's games linked to board games, if it
 * has an active round (see `withRoundGames`)
 */
export async function withActiveRoundGames(
  tournamentId: string,
  tournament: { host: string; gameRoundCount: BoardGameLobbyConfig["rounds"] },
  schedule: TournamentScheduleRecord,
  now: Date,
): Promise<TournamentScheduleRecord> {
  const active = schedule.rounds.find(({ status }) => status === "active");
  if (!active || schedule.completedAt !== undefined) return schedule;
  return withRoundGames(tournamentId, tournament, schedule, active.round, now);
}

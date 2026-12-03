import { randomInt } from "node:crypto";
import {
  BOARD_GAME_PLAYER_COUNT,
  type TournamentGameAction,
  type TournamentGameResultPayload,
  type TournamentInfo,
  type TournamentRoundAction,
  type TournamentScheduleStart,
  tournamentFormatOf,
} from "@gamenite/shared";
import { isOrganizer, populateTournamentInfo } from "./tournament.service.ts";
import { previewGame } from "./tournamentGames.service.ts";
import {
  buildSchedule,
  completeRound,
  type SeatScore,
  withAbandonedGame,
  withGameResult,
  withLinkedGame,
} from "./tournamentFormat.ts";
import { type UserWithId } from "../types.ts";
import {
  type GameRecord,
  type TournamentRecord,
  type TournamentScheduleRecord,
} from "../models.ts";
import { GameRepo, TournamentRepo } from "../repository.ts";
import { awardTournamentXp } from "./xp.service.ts";
import { withActiveRoundGames } from "./tournamentRoundGames.service.ts";
import { serializeTournament } from "./tournamentQueue.ts";
import { sendTournamentUpdate } from "../realtime.ts";

/*
 * Running a tournament's schedule: an organizer starts it once the lineup is
 * final, games' results are recorded, and an organizer completes each round,
 * which makes the next one (see `completeRound` in `tournamentFormat.ts` for
 * how each format moves on).
 *
 * Every function here changes a tournament, so callers run it through
 * `serializeTournament`. Together with the checks on each round's status,
 * that keeps two requests from completing the same round, or recording two
 * results for one game, at once.
 */

/**
 * Loads a tournament, or says it doesn't exist.
 */
async function load(tournamentId: string): Promise<TournamentRecord> {
  const tournament = await TournamentRepo.find(tournamentId);
  if (!tournament) throw new Error("Tournament not found");
  return tournament;
}

/**
 * Loads a tournament an organizer is changing the schedule of.
 *
 * @throws if there is no such tournament, the user isn't its host or cohost,
 *   or its schedule hasn't started
 */
async function loadForOrganizer(
  user: UserWithId,
  tournamentId: string,
): Promise<TournamentRecord & { schedule: TournamentScheduleRecord }> {
  const tournament = await load(tournamentId);
  if (!isOrganizer(tournament, user.userId)) {
    throw new Error("Only the host or cohost can run this tournament");
  }
  return withSchedule(tournament);
}

/**
 * Narrows a tournament to one whose schedule has started.
 *
 * @throws if it hasn't
 */
function withSchedule(
  tournament: TournamentRecord,
): TournamentRecord & { schedule: TournamentScheduleRecord } {
  if (!tournament.schedule) throw new Error("This tournament hasn't started yet");
  return tournament as TournamentRecord & { schedule: TournamentScheduleRecord };
}

/**
 * Stores a tournament's new schedule.
 *
 * @returns the updated tournament's info object
 */
async function saveSchedule(
  tournamentId: string,
  tournament: TournamentRecord,
  schedule: TournamentScheduleRecord,
): Promise<TournamentInfo> {
  await TournamentRepo.set(tournamentId, { ...tournament, schedule });
  return populateTournamentInfo(tournamentId);
}

/**
 * Starts a tournament's schedule. The contestants become its slots: the
 * accepted players in the order they joined, then the AI bots that filled the
 * lineup. The tournament's format and round count decide the rounds, and the
 * first round's board games are made (see `tournamentRoundGames.service.ts`).
 *
 * @param user - The host or cohost
 * @param tournamentId - Ostensible tournament id
 * @param payload - The seed to shuffle with, if the organizer chooses one
 * @param now - The current time
 * @returns the updated tournament's info object
 * @throws if the user isn't an organizer, the schedule has already started,
 *   the lineup isn't final yet, the tournament has no format or round count,
 *   or the round count doesn't suit the format
 */
export async function startTournamentSchedule(
  user: UserWithId,
  tournamentId: string,
  payload: TournamentScheduleStart,
  now: Date,
): Promise<TournamentInfo> {
  const tournament = await load(tournamentId);
  if (!isOrganizer(tournament, user.userId)) {
    throw new Error("Only the host or cohost can run this tournament");
  }
  if (tournament.schedule) throw new Error("This tournament has already started");
  if (!tournament.lineupFilledAt) {
    throw new Error("The tournament can't start until its lineup is final");
  }
  const format = tournamentFormatOf(tournament);
  if (!format) throw new Error("Choose a format before starting the tournament");
  if (tournament.roundCount === undefined) {
    throw new Error("Choose how many rounds the tournament has before starting it");
  }

  const slots: (string | null)[] = [
    ...tournament.participants
      .filter(({ status }) => status === "accepted")
      .map(({ userId }) => userId),
    ...Array<null>(tournament.botCount ?? 0).fill(null),
  ];
  const seed = payload.seed ?? randomInt(0x100000000);
  const initial = buildSchedule(
    format,
    slots.length,
    BOARD_GAME_PLAYER_COUNT,
    tournament.roundCount,
    { rotations: tournament.rotations },
    seed,
  );
  const schedule: TournamentScheduleRecord = {
    format,
    seed,
    playersPerGame: BOARD_GAME_PLAYER_COUNT,
    slots,
    ...initial,
    startedAt: now.toISOString(),
  };
  // The first round's board games, made before anything is saved, so the
  // schedule never starts without them
  return saveSchedule(
    tournamentId,
    tournament,
    await withActiveRoundGames(tournamentId, tournament, schedule, now),
  );
}

/**
 * Records how a game of the active round ended, as reported by an organizer.
 *
 * @param user - The host or cohost
 * @param tournamentId - Ostensible tournament id
 * @param payload - The game, and every seat's final score
 * @returns the updated tournament's info object
 * @throws if the user isn't an organizer, the round isn't being played, the
 *   seats don't match the game, or the game already has a different result
 */
export async function recordGameResult(
  user: UserWithId,
  tournamentId: string,
  { round, game, seats }: TournamentGameResultPayload,
): Promise<TournamentInfo> {
  const tournament = await loadForOrganizer(user, tournamentId);
  return saveSchedule(
    tournamentId,
    tournament,
    withGameResult(tournament.schedule, round, game, seats),
  );
}

/**
 * Links a game of the active round to the board game being played for it, so
 * its result can be read from that game (`recordLinkedGameResult`) and an
 * abandoned game keeps the score it had.
 *
 * @param tournamentId - Ostensible tournament id
 * @param round - The round's number
 * @param game - The game's place in the round
 * @param gameId - The board game
 * @returns the updated tournament's info object
 */
export async function linkScheduledGame(
  tournamentId: string,
  round: number,
  game: number,
  gameId: string,
): Promise<TournamentInfo> {
  const tournament = withSchedule(await load(tournamentId));
  return saveSchedule(
    tournamentId,
    tournament,
    withLinkedGame(tournament.schedule, round, game, gameId),
  );
}

/**
 * Each seat's score in a board game, matched to the scheduled game's slots.
 * Seats played by a slot's player get that slot. Then any other seat with a
 * person (someone a replacement has since taken over from) gets one of the
 * remaining slots, and bot seats get whatever slots are left (bots are
 * interchangeable); any other seats are seat fillers.
 *
 * @param gameId - The board game
 * @param game - The board game's record
 * @param slots - The scheduled game's slots
 * @param holders - Who holds each slot now (null for a bot)
 * @returns each seat's score, or null if the game hasn't started
 */
async function seatScores(
  gameId: string,
  game: GameRecord,
  slots: number[],
  holders: (string | null)[],
): Promise<SeatScore[] | null> {
  const preview = await previewGame(gameId, game);
  if (!preview) return null;
  const playerIds = (game.state as { playerIds?: string[] }).playerIds ?? [];
  const seatSlot: (number | null)[] = preview.seats.map(() => null);
  const unclaimed = [...slots];
  const claim = (seat: number, slot: number) => {
    seatSlot[seat] = slot;
    unclaimed.splice(unclaimed.indexOf(slot), 1);
  };
  playerIds.forEach((playerId, seat) => {
    const slot = unclaimed.find((s) => holders[s] === playerId);
    if (slot !== undefined) claim(seat, slot);
  });
  for (const people of [true, false]) {
    preview.seats.forEach((seat, index) => {
      if (seatSlot[index] !== null || (seat.user !== null) !== people || !unclaimed.length) return;
      claim(index, unclaimed.find((s) => (holders[s] !== null) === people) ?? unclaimed[0]);
    });
  }
  return preview.seats.map((seat, index) => ({
    slot: seatSlot[index],
    stars: seat.stars,
    coins: seat.coins,
    minigamesWon: seat.minigamesWon,
  }));
}

/**
 * Records a game's result from the board game linked to it. The result is
 * final once the board game reaches its finale.
 *
 * @param tournamentId - Ostensible tournament id
 * @param round - The round's number
 * @param game - The game's place in the round
 * @returns the updated tournament's info object
 * @throws if the game isn't linked to a board game, or it hasn't finished
 */
export async function recordLinkedGameResult(
  tournamentId: string,
  round: number,
  game: number,
): Promise<TournamentInfo> {
  const tournament = withSchedule(await load(tournamentId));
  const scheduled = tournament.schedule.rounds.find((r) => r.round === round)?.games[game];
  if (!scheduled?.gameId) throw new Error(`Game ${game} of round ${round} has no board game`);
  const record = await GameRepo.find(scheduled.gameId);
  const finished =
    record?.done || (record?.state as { finale?: unknown } | undefined)?.finale !== undefined;
  if (!record || !finished) throw new Error(`Game ${game} of round ${round} hasn't finished`);
  const seats = await seatScores(
    scheduled.gameId,
    record,
    scheduled.slots,
    tournament.schedule.slots,
  );
  if (!seats) throw new Error(`Game ${game} of round ${round} hasn't finished`);
  return saveSchedule(
    tournamentId,
    tournament,
    withGameResult(tournament.schedule, round, game, seats),
  );
}

/**
 * Ends a game that won't finish. If it is linked to a board game that has
 * started, the result is the score it had; otherwise every seat ties with
 * nothing. The result is marked `abandoned`.
 *
 * @param user - The host or cohost
 * @param tournamentId - Ostensible tournament id
 * @param payload - The game
 * @returns the updated tournament's info object
 * @throws if the user isn't an organizer, the round isn't being played, or
 *   the game already has a result
 */
export async function abandonScheduledGame(
  user: UserWithId,
  tournamentId: string,
  { round, game }: TournamentGameAction,
): Promise<TournamentInfo> {
  const tournament = await loadForOrganizer(user, tournamentId);
  const scheduled = tournament.schedule.rounds.find((r) => r.round === round)?.games[game];
  const record = scheduled?.gameId ? await GameRepo.find(scheduled.gameId) : undefined;
  const seats =
    scheduled?.gameId && record
      ? await seatScores(scheduled.gameId, record, scheduled.slots, tournament.schedule.slots)
      : null;
  return saveSchedule(
    tournamentId,
    tournament,
    withAbandonedGame(tournament.schedule, round, game, seats),
  );
}

/**
 * Awards the players of a finished tournament XP: the winner gets the most, and every other
 * player who held a slot at the end gets a smaller amount for taking part. AI bots hold
 * slots with no user, so they earn nothing. Each player is only awarded once per tournament.
 *
 * @param tournamentId - The finished tournament
 * @param schedule - Its schedule, which has a completion time
 */
async function awardFinishedTournamentXp(
  tournamentId: string,
  schedule: TournamentScheduleRecord,
): Promise<void> {
  const completedAt = new Date(schedule.completedAt ?? Date.now());
  const winner = schedule.winner === undefined || schedule.winner === null ? null : schedule.winner;
  for (const [slot, userId] of schedule.slots.entries()) {
    if (userId !== null)
      await awardTournamentXp(userId, tournamentId, slot === winner, completedAt);
  }
}

/**
 * Completes the active round once every game has a result, and moves the
 * tournament on to its next round, whose board games are made, or to its end.
 *
 * @param user - The host or cohost
 * @param tournamentId - Ostensible tournament id
 * @param payload - The round
 * @param now - The current time
 * @returns the updated tournament's info object
 * @throws if the user isn't an organizer, the round isn't being played, or a
 *   game has no result
 */
export async function completeScheduledRound(
  user: UserWithId,
  tournamentId: string,
  { round }: TournamentRoundAction,
  now: Date,
): Promise<TournamentInfo> {
  const tournament = await loadForOrganizer(user, tournamentId);
  // The next round's board games, made before anything is saved, so the round
  // is never completed without them
  const schedule = await withActiveRoundGames(
    tournamentId,
    tournament,
    completeRound(tournament.schedule, round, now),
    now,
  );
  const info = await saveSchedule(tournamentId, tournament, schedule);
  if (schedule.completedAt !== undefined) {
    try {
      await awardFinishedTournamentXp(tournamentId, schedule);
    } catch (error) {
      // The result is already saved, so it must not fail now.
      // eslint-disable-next-line no-console
      console.error(`Could not award XP for tournament ${tournamentId}`, error);
    }
  }
  return info;
}

/**
 * Makes any board games missing from tournaments' active rounds. A round's
 * games are normally made as it starts; this catches a round left without
 * them (if the server stopped partway). Run once a minute.
 *
 * @param now - The current time
 * @returns how many tournaments' rounds were filled in
 */
export async function fillActiveRoundGames(now: Date): Promise<number> {
  const keys = await TournamentRepo.getAllKeys();
  const tournaments = await TournamentRepo.getMany(keys);
  const missingGames = (tournament: TournamentRecord) =>
    !tournament.schedule?.completedAt &&
    tournament.schedule?.rounds.some(
      ({ status, games }) => status === "active" && games.some(({ gameId }) => !gameId),
    );
  let filled = 0;
  for (const tournamentId of keys.filter((_, i) => missingGames(tournaments[i]))) {
    const info = await serializeTournament(tournamentId, async () => {
      // Load it again, in case it changed while waiting
      const tournament = await TournamentRepo.find(tournamentId);
      if (!tournament?.schedule || !missingGames(tournament)) return null;
      const schedule = await withActiveRoundGames(
        tournamentId,
        tournament,
        tournament.schedule,
        now,
      );
      return saveSchedule(tournamentId, tournament, schedule);
    });
    if (info) {
      sendTournamentUpdate(info);
      filled += 1;
    }
  }
  return filled;
}

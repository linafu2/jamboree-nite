import {
  isLineupLocked,
  type TournamentCreatePayload,
  type TournamentInfo,
  type TournamentSettings,
} from "@gamenite/shared";
import { getUserByUsername } from "./auth.service.ts";
import { populateSafeUserInfo } from "./user.service.ts";
import { type UserWithId } from "../types.ts";
import { type TournamentRecord } from "../models.ts";
import { TournamentInviteRepo, TournamentRepo } from "../repository.ts";

/**
 * Counts a tournament's contestants: the participants who were accepted.
 *
 * @param tournament - The stored tournament
 * @returns how many participants have the status `accepted`
 */
export function acceptedCount(tournament: TournamentRecord): number {
  return tournament.participants.filter(({ status }) => status === "accepted").length;
}

/**
 * Whether a tournament's contestants have ever reached capacity. Once they
 * have, new players can only join the waitlist, even if a spot opens up later.
 * A tournament that is full right now counts, even if it was stored before
 * the flag existed.
 *
 * @param tournament - The stored tournament
 * @returns true if the tournament is, or has ever been, full
 */
export function hasBeenFull(tournament: TournamentRecord): boolean {
  return tournament.hasBeenFull === true || acceptedCount(tournament) >= tournament.capacity;
}

/**
 * Sets a tournament's `hasBeenFull` flag if its contestants are at capacity.
 * Call this on a tournament before storing it after its participants or
 * capacity change. The flag is never cleared.
 *
 * @param tournament - The tournament about to be stored
 * @returns the same tournament, flagged if it is full
 */
export function withFullFlag(tournament: TournamentRecord): TournamentRecord {
  return hasBeenFull(tournament) ? { ...tournament, hasBeenFull: true } : tournament;
}

/**
 * Says why a tournament's lineup can't change any more, if it can't: it has
 * started, or starts within `TOURNAMENT_LINEUP_LOCK_MINUTES`.
 *
 * @param tournament - The stored tournament
 * @param now - The current time
 * @returns the reason to show, or null if the lineup can still change
 */
export function lineupLockedReason(tournament: TournamentRecord, now: Date): string | null {
  const date = new Date(tournament.date);
  if (date.getTime() <= now.getTime()) return "This tournament has already started";
  if (isLineupLocked(date, now)) return "This tournament is about to begin, so the lineup is final";
  return null;
}

/**
 * Expand a stored tournament
 *
 * @param tournamentId - Valid tournament id
 * @returns the expanded tournament info object
 */
export async function populateTournamentInfo(tournamentId: string): Promise<TournamentInfo> {
  const tournament = await TournamentRepo.get(tournamentId);
  return {
    tournamentId,
    tournamentName: tournament.tournamentName,
    description: tournament.description,
    rules: tournament.rules,
    createdBy: await populateSafeUserInfo(tournament.createdBy),
    createdAt: new Date(tournament.createdAt),
    host: await populateSafeUserInfo(tournament.host),
    ...(tournament.coHost ? { coHost: await populateSafeUserInfo(tournament.coHost) } : {}),
    participants: await Promise.all(
      tournament.participants.map(async ({ userId, status }) => ({
        user: await populateSafeUserInfo(userId),
        status,
      })),
    ),
    roundRobin: tournament.roundRobin,
    bracket: tournament.bracket,
    bannedWords: tournament.bannedWords,
    ...(tournament.bannedWordLimit !== undefined
      ? { bannedWordLimit: tournament.bannedWordLimit }
      : {}),
    kickOut: tournament.kickOut,
    ...(tournament.roundCount !== undefined ? { roundCount: tournament.roundCount } : {}),
    gameRoundCount: tournament.gameRoundCount,
    capacity: tournament.capacity,
    hasBeenFull: hasBeenFull(tournament),
    botCount: tournament.botCount ?? 0,
    leaveRequests: await Promise.all(
      (tournament.leaveRequests ?? []).map(
        async ({ requestId, userId, createdAt, interested }) => ({
          requestId,
          user: await populateSafeUserInfo(userId),
          createdAt: new Date(createdAt),
          interested: await Promise.all(interested.map(populateSafeUserInfo)),
        }),
      ),
    ),
    ...(tournament.editedAt ? { editedAt: new Date(tournament.editedAt) } : {}),
    date: new Date(tournament.date),
  };
}

/**
 * Checks whether a user organizes a tournament, as its host or cohost.
 *
 * @param tournament - The tournament
 * @param userId - The user's id
 * @returns true if the user is the host or cohost
 */
export function isOrganizer(tournament: TournamentRecord, userId: string): boolean {
  return tournament.host === userId || tournament.coHost === userId;
}

/**
 * Looks up a user's id from their username.
 *
 * @param username - Ostensible username
 * @returns the user's id
 * @throws if there is no user with that username
 */
async function userIdOf(username: string): Promise<string> {
  const user = await getUserByUsername(username);
  if (!user) throw new Error(`No user ${username}`);
  return user.userId;
}

/**
 * Create and store a new tournament, hosted by the user who creates it. Every
 * invited player becomes a participant with the status `invited`.
 *
 * @param user - The tournament host
 * @param payload - The tournament details
 * @param createdAt - Creation time for this tournament
 * @returns the new tournament's info object
 * @throws if the cohost or an invited player does not exist, if the host is
 * the cohost or invited, or if the tournament date is not in the future
 */
export async function createTournament(
  user: UserWithId,
  payload: TournamentCreatePayload,
  createdAt: Date,
): Promise<TournamentInfo> {
  const date = new Date(payload.date);
  if (date.getTime() <= createdAt.getTime()) {
    throw new Error("The tournament must be in the future");
  }

  const coHost = payload.coHost ? await userIdOf(payload.coHost) : undefined;
  if (coHost === user.userId) throw new Error("The host cannot also be the cohost");

  const invited = await Promise.all([...new Set(payload.invited)].map(userIdOf));
  if (invited.includes(user.userId)) throw new Error("The host cannot invite themself");

  const tournamentId = await TournamentRepo.add({
    tournamentName: payload.tournamentName,
    description: payload.description,
    rules: payload.rules,
    createdBy: user.userId,
    createdAt: createdAt.toISOString(),
    host: user.userId,
    ...(coHost ? { coHost } : {}),
    participants: invited.map((userId) => ({ userId, status: "invited" })),
    roundRobin: payload.roundRobin,
    bracket: payload.bracket,
    bannedWords: payload.bannedWords,
    ...(payload.bannedWordLimit !== undefined ? { bannedWordLimit: payload.bannedWordLimit } : {}),
    kickOut: payload.kickOut,
    roundCount: payload.roundCount,
    gameRoundCount: payload.gameRoundCount,
    capacity: payload.capacity,
    date: date.toISOString(),
  });
  return populateTournamentInfo(tournamentId);
}

/**
 * Retrieves a single tournament from the database.
 *
 * @param tournamentId - Ostensible tournament id
 * @returns the tournament's info object, or null
 */
export async function getTournamentById(tournamentId: string): Promise<TournamentInfo | null> {
  const tournament = await TournamentRepo.find(tournamentId);
  if (!tournament) return null;
  return populateTournamentInfo(tournamentId);
}

/**
 * Get a list of all tournaments
 *
 * @returns a list of tournament info objects, ordered reverse chronologically by creation
 */
export async function getTournaments(): Promise<TournamentInfo[]> {
  const keys = await TournamentRepo.getAllKeys();
  const unsorted = await Promise.all(keys.map(populateTournamentInfo));

  return unsorted.toSorted((t1, t2) => t2.createdAt.getTime() - t1.createdAt.getTime());
}

/**
 * Changes a tournament's settings. Only the host or cohost can do this, and
 * only before the tournament starts.
 *
 * @param user - The host or cohost making the change
 * @param tournamentId - Ostensible tournament id
 * @param settings - The tournament's new settings
 * @param editedAt - When the change is made
 * @returns the updated tournament's info object, or null if there is no such tournament
 * @throws if the user is not the host or cohost, the tournament has started,
 * the new date is not in the future, or the new capacity is less than the
 * number of accepted players
 */
export async function updateTournament(
  user: UserWithId,
  tournamentId: string,
  settings: TournamentSettings,
  editedAt: Date,
): Promise<TournamentInfo | null> {
  const tournament = await TournamentRepo.find(tournamentId);
  if (!tournament) return null;
  if (!isOrganizer(tournament, user.userId)) {
    throw new Error("Only the host or cohost can edit this tournament");
  }
  const locked = lineupLockedReason(tournament, editedAt);
  if (locked) throw new Error(locked);

  const date = new Date(settings.date);
  if (date.getTime() <= editedAt.getTime()) {
    throw new Error("The tournament must be in the future");
  }
  const accepted = acceptedCount(tournament);
  if (settings.capacity < accepted) {
    throw new Error(`Capacity can't be less than the ${accepted} accepted players`);
  }

  // Leave out the old banned word limit, so clearing it in the settings removes it
  const { bannedWordLimit: _oldLimit, ...unchanged } = tournament;
  // Lowering the capacity to the number of contestants fills the tournament
  await TournamentRepo.set(
    tournamentId,
    withFullFlag({
      ...unchanged,
      tournamentName: settings.tournamentName,
      description: settings.description,
      rules: settings.rules,
      roundRobin: settings.roundRobin,
      bracket: settings.bracket,
      bannedWords: settings.bannedWords,
      ...(settings.bannedWordLimit !== undefined
        ? { bannedWordLimit: settings.bannedWordLimit }
        : {}),
      kickOut: settings.kickOut,
      roundCount: settings.roundCount,
      gameRoundCount: settings.gameRoundCount,
      capacity: settings.capacity,
      date: date.toISOString(),
      editedAt: editedAt.toISOString(),
    }),
  );
  return populateTournamentInfo(tournamentId);
}

/**
 * Deletes a tournament and its invite links. Only the host or cohost can do this.
 *
 * @param user - The host or cohost deleting the tournament
 * @param tournamentId - Ostensible tournament id
 * @returns false if there is no such tournament, true once it is deleted
 * @throws if the user is not the host or cohost
 */
export async function deleteTournament(user: UserWithId, tournamentId: string): Promise<boolean> {
  const tournament = await TournamentRepo.find(tournamentId);
  if (!tournament) return false;
  if (!isOrganizer(tournament, user.userId)) {
    throw new Error("Only the host or cohost can delete this tournament");
  }

  const inviteIds = await TournamentInviteRepo.getAllKeys();
  const invites = await TournamentInviteRepo.getMany(inviteIds);
  await Promise.all(
    inviteIds
      .filter((_inviteId, i) => invites[i].tournamentId === tournamentId)
      .map((inviteId) => TournamentInviteRepo.delete(inviteId)),
  );
  await TournamentRepo.delete(tournamentId);
  return true;
}

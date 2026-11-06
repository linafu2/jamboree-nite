import { type TournamentCreatePayload, type TournamentInfo } from "@gamenite/shared";
import { getUserByUsername } from "./auth.service.ts";
import { populateSafeUserInfo } from "./user.service.ts";
import { type UserWithId } from "../types.ts";
import { TournamentRepo } from "../repository.ts";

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
    capacity: tournament.capacity,
    ...(tournament.editedAt ? { editedAt: new Date(tournament.editedAt) } : {}),
    date: new Date(tournament.date),
  };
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
 * Generates a tournament link invite players.
 *
 * @returns a URL that
 */

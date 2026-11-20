import { isLineupLocked, type TournamentInfo } from "@gamenite/shared";

/**
 * Checks whether a user organizes a tournament, as its host or cohost.
 */
export function isOrganizer(tournament: TournamentInfo, username: string): boolean {
  return tournament.host.username === username || tournament.coHost?.username === username;
}

/**
 * Checks whether a tournament's start time has arrived.
 */
export function hasStarted(tournament: TournamentInfo, now: Date = new Date()): boolean {
  return new Date(tournament.date).getTime() <= now.getTime();
}

/**
 * Checks whether a tournament's lineup has locked: it starts within
 * `TOURNAMENT_LINEUP_LOCK_MINUTES`, or has started. From then on nobody can
 * join, leave, or edit it, and open spots are filled with waitlisted players
 * and bots.
 */
export function isLocked(tournament: TournamentInfo, now: Date = new Date()): boolean {
  return isLineupLocked(new Date(tournament.date), now);
}

/**
 * Checks whether a user can edit a tournament: they must be its host or
 * cohost, and its lineup must not have locked (it is about to begin, or has
 * begun).
 */
export function canEdit(tournament: TournamentInfo, username: string, now?: Date): boolean {
  return isOrganizer(tournament, username) && !isLocked(tournament, now);
}

/**
 * Where a tournament's link goes for a user: the live lobby once it has
 * started; before that, the edit page if they can edit it, and the waiting
 * room otherwise (including for hosts once it is about to begin).
 */
export function tournamentLinkFor(tournament: TournamentInfo, username: string): string {
  if (hasStarted(tournament)) return `/tournament/${tournament.tournamentId}/live`;
  return canEdit(tournament, username)
    ? `/tournament/${tournament.tournamentId}/edit`
    : `/tournament/${tournament.tournamentId}`;
}

import type { TournamentInfo } from "@gamenite/shared";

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
 * Checks whether a user can edit a tournament: they must be its host or
 * cohost, and it must not have started.
 */
export function canEdit(tournament: TournamentInfo, username: string, now?: Date): boolean {
  return isOrganizer(tournament, username) && !hasStarted(tournament, now);
}

/**
 * Where a tournament's link in the list goes for a user: the edit page if
 * they can edit it, and the lobby otherwise.
 */
export function tournamentLinkFor(tournament: TournamentInfo, username: string): string {
  return canEdit(tournament, username)
    ? `/tournament/${tournament.tournamentId}/edit`
    : `/tournament/${tournament.tournamentId}`;
}

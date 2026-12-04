import type { TournamentInfo } from "@gamenite/shared";
import useAsyncData from "./useAsyncData.ts";
import { getAwardCeremony, getProfileTournamentBadges } from "../services/tournamentService.ts";
import type { AwardCeremony, ProfileTournamentBadge } from "../types/awardCeremony.ts";

/*
 * Where the award ceremony gets its data: the server makes each finished
 * tournament's ceremony from its schedule (see `awardCeremony.service.ts`).
 */

/**
 * Loads a tournament's award ceremony.
 *
 * @param tournamentId - The tournament
 * @returns A message to display (Loading... or an error message), or the ceremony
 */
export default function useAwardCeremony(
  tournamentId: string,
): { message: string } | AwardCeremony {
  return useAsyncData(`ceremony:${tournamentId}`, () => getAwardCeremony(tournamentId));
}

/**
 * Whether a tournament has finished, so its award ceremony can be watched.
 *
 * @param tournament - The tournament
 */
export function isTournamentFinished(tournament: TournamentInfo): boolean {
  return tournament.schedule?.done === true;
}

/**
 * The tournament badges to show on a profile: every badge its player has
 * earned at an award ceremony. While they load, or if they can't be loaded,
 * there are none to show.
 *
 * @param username - Whose profile it is
 * @returns the badges, each with the tournament it came from
 */
export function useProfileTournamentBadges(username: string): ProfileTournamentBadge[] {
  const badges = useAsyncData(`tournament-badges:${username}`, () =>
    getProfileTournamentBadges(username),
  );
  return "message" in badges ? [] : badges;
}

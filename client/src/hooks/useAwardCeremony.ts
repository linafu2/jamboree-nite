import { useSearchParams } from "react-router-dom";
import useAsyncData from "./useAsyncData.ts";
import useLoginContext from "./useLoginContext.ts";
import {
  loadAwardCeremonyMock,
  MOCK_TOURNAMENTS_FINISHED,
  type MockScenario,
  profileTournamentBadgesMock,
} from "../mocks/awardCeremonyMock.ts";
import type { AwardCeremony, ProfileTournamentBadge } from "../types/awardCeremony.ts";

/*
 * Where the award ceremony gets its data. For now, everything comes from
 * `mocks/awardCeremonyMock.ts`; connecting the real API means changing only
 * the functions in this file.
 */

/** The development scenario picked with `?mock=` on the URL, if any */
function useMockScenario(): MockScenario | null {
  const [params] = useSearchParams();
  if (!import.meta.env.DEV) return null;
  const scenario = params.get("mock");
  return scenario === "loading" || scenario === "empty" || scenario === "error" ? scenario : null;
}

/**
 * Loads a tournament's award ceremony.
 *
 * @param tournamentId - The tournament
 * @returns A message to display (Loading... or an error message), or the ceremony
 */
export default function useAwardCeremony(
  tournamentId: string,
): { message: string } | AwardCeremony {
  const { user } = useLoginContext();
  const scenario = useMockScenario();
  return useAsyncData(`${tournamentId}:${user.username}:${scenario}`, () =>
    loadAwardCeremonyMock(tournamentId, user, scenario),
  );
}

/**
 * Whether a tournament has finished, so its award ceremony can be watched.
 *
 * @param _tournamentId - The tournament
 */
export function isTournamentFinished(_tournamentId: string): boolean {
  return MOCK_TOURNAMENTS_FINISHED;
}

/**
 * The tournament badges to show on a profile: the logged-in user's own, on
 * their own profile, and nobody else's (yet). Like the ceremony buttons, the
 * mock badges only show during development.
 *
 * @param username - Whose profile it is
 * @returns the badges, each with the tournament it came from
 */
export function useProfileTournamentBadges(username: string): ProfileTournamentBadge[] {
  const { user } = useLoginContext();
  if (!MOCK_TOURNAMENTS_FINISHED || user.username !== username) return [];
  return profileTournamentBadgesMock(user);
}

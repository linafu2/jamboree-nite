import { api } from "./api.ts";
import type { ErrorMsg, TournamentCreatePayload, TournamentInfo, UserAuth } from "@gamenite/shared";

const TOURNAMENT_API_URL = `/api/tournament`;

/**
 * Sends a POST request to create a tournament hosted by the logged-in user
 *
 * @param auth - The logged-in user's credentials
 * @param payload - The tournament details
 * @returns The new tournament
 */
export const createTournament = async (
  auth: UserAuth,
  payload: TournamentCreatePayload,
): Promise<TournamentInfo> => {
  // Accept 4xx responses so the server's error message reaches the page
  const res = await api.post<TournamentInfo | ErrorMsg>(
    `${TOURNAMENT_API_URL}/create`,
    { auth, payload },
    { validateStatus: (status) => status < 500 },
  );
  if ("error" in res.data) throw new Error(res.data.error);
  return res.data;
};

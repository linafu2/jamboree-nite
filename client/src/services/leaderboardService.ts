import { api } from "./api.ts";
import type {
  ErrorMsg,
  GlobalLeaderboard,
  LeaderboardQuery,
  TournamentFullLeaderboard,
} from "@gamenite/shared";

/**
 * Sends a GET request for one page of the global leaderboard
 *
 * @param query - The page, page size, and the username of the player looking
 * @returns The page, with the viewer's own row
 */
export const getGlobalLeaderboard = async (
  query: Partial<LeaderboardQuery>,
): Promise<GlobalLeaderboard> => {
  const res = await api.get<GlobalLeaderboard | ErrorMsg>(`/api/leaderboard`, {
    params: query,
    validateStatus: (status) => status < 500,
  });
  if ("error" in res.data) throw new Error(res.data.error);
  return res.data;
};

/**
 * Sends a GET request for a tournament's full leaderboard
 *
 * @param tournamentId - The tournament's id
 * @param viewer - The username of the player looking
 * @returns Every player in the tournament, ranked
 */
export const getTournamentFullLeaderboard = async (
  tournamentId: string,
  viewer: string,
): Promise<TournamentFullLeaderboard> => {
  const res = await api.get<TournamentFullLeaderboard | ErrorMsg>(
    `/api/tournament/${tournamentId}/leaderboard/full`,
    { params: { viewer }, validateStatus: (status) => status < 500 },
  );
  if ("error" in res.data) throw new Error(res.data.error);
  return res.data;
};

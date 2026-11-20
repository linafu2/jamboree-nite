import { api } from "./api.ts";
import type {
  ErrorMsg,
  TournamentCreatePayload,
  TournamentInfo,
  TournamentInviteAudience,
  TournamentInviteInfo,
  TournamentSettings,
  UserAuth,
} from "@gamenite/shared";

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

/**
 * Sends a GET request to get a tournament
 *
 * @param tournamentId - The tournament's id
 * @returns The tournament
 */
export const getTournamentById = async (tournamentId: string): Promise<TournamentInfo> => {
  const res = await api.get<TournamentInfo | ErrorMsg>(`${TOURNAMENT_API_URL}/${tournamentId}`, {
    validateStatus: (status) => status < 500,
  });
  if ("error" in res.data) throw new Error(res.data.error);
  return res.data;
};

/**
 * Sends a GET request for all tournaments
 *
 * @returns Every tournament, newest first
 */
export const tournamentList = async (): Promise<TournamentInfo[]> => {
  const res = await api.get<TournamentInfo[] | ErrorMsg>(`${TOURNAMENT_API_URL}/list`);
  if ("error" in res.data) throw new Error(res.data.error);
  return res.data;
};

/**
 * Sends a POST request to change a tournament's settings, as its host or cohost
 *
 * @param auth - The logged-in user's credentials
 * @param tournamentId - The tournament's id
 * @param settings - The tournament's new settings
 * @returns The updated tournament
 */
export const editTournament = async (
  auth: UserAuth,
  tournamentId: string,
  settings: TournamentSettings,
): Promise<TournamentInfo> => {
  const res = await api.post<TournamentInfo | ErrorMsg>(
    `${TOURNAMENT_API_URL}/${tournamentId}/edit`,
    { auth, payload: settings },
    { validateStatus: (status) => status < 500 },
  );
  if ("error" in res.data) throw new Error(res.data.error);
  return res.data;
};

/**
 * Sends a POST request to delete a tournament, as its host or cohost
 *
 * @param auth - The logged-in user's credentials
 * @param tournamentId - The tournament's id
 */
export const deleteTournament = async (auth: UserAuth, tournamentId: string): Promise<void> => {
  const res = await api.post<{ tournamentId: string } | ErrorMsg>(
    `${TOURNAMENT_API_URL}/${tournamentId}/delete`,
    { auth, payload: {} },
    { validateStatus: (status) => status < 500 },
  );
  if ("error" in res.data) throw new Error(res.data.error);
};

/**
 * Sends a POST request to create an invite link for a tournament the user
 * hosts or cohosts
 *
 * @param auth - The logged-in user's credentials
 * @param tournamentId - The tournament to invite players to
 * @param audience - One user, or every member of a chat
 * @returns The new invite
 */
export const createTournamentInvite = async (
  auth: UserAuth,
  tournamentId: string,
  audience: TournamentInviteAudience,
): Promise<TournamentInviteInfo> => {
  const res = await api.post<TournamentInviteInfo | ErrorMsg>(
    `${TOURNAMENT_API_URL}/invite/create`,
    { auth, payload: { tournamentId, audience } },
    { validateStatus: (status) => status < 500 },
  );
  if ("error" in res.data) throw new Error(res.data.error);
  return res.data;
};

/**
 * Sends a POST request to check whether an invite link works for the user
 *
 * @param inviteId - The invite in the link
 * @returns The tournament the link is for
 * @throws with the reason, if the link doesn't work for the user
 */
export const checkTournamentInvite = async (
  auth: UserAuth,
  inviteId: string,
): Promise<TournamentInfo> => {
  const res = await api.post<TournamentInfo | ErrorMsg>(
    `${TOURNAMENT_API_URL}/invite/check`,
    { auth, payload: { inviteId } },
    { validateStatus: (status) => status < 500 },
  );
  if ("error" in res.data) throw new Error(res.data.error);
  return res.data;
};

/**
 * Sends a POST request to join a tournament with an invite link
 *
 * @param inviteId - The invite in the link
 * @returns The updated tournament
 */
export const joinWithTournamentInvite = async (
  auth: UserAuth,
  inviteId: string,
): Promise<TournamentInfo> => {
  const res = await api.post<TournamentInfo | ErrorMsg>(
    `${TOURNAMENT_API_URL}/invite/join`,
    { auth, payload: { inviteId } },
    { validateStatus: (status) => status < 500 },
  );
  if ("error" in res.data) throw new Error(res.data.error);
  return res.data;
};

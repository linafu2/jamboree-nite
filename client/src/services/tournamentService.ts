import { api } from "./api.ts";
import type {
  AwardCeremony,
  ErrorMsg,
  ProfileTournamentBadge,
  TournamentChatInfo,
  TournamentCreatePayload,
  TournamentGamePreview,
  TournamentLeaderboard,
  TournamentInfo,
  TournamentInviteAudience,
  TournamentInviteInfo,
  TournamentParticipantDecision,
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
 * Sends a GET request for the board games being played in a tournament
 *
 * @param tournamentId - The tournament's id
 * @returns A preview of each game that has started, oldest first
 */
export const getTournamentGames = async (
  tournamentId: string,
): Promise<TournamentGamePreview[]> => {
  const res = await api.get<TournamentGamePreview[] | ErrorMsg>(
    `${TOURNAMENT_API_URL}/${tournamentId}/games`,
    { validateStatus: (status) => status < 500 },
  );
  if ("error" in res.data) throw new Error(res.data.error);
  return res.data;
};

/**
 * Sends a GET request for a tournament's leaderboard
 *
 * @param tournamentId - The tournament's id
 * @returns Each player's totals across the tournament's games, best first
 */
export const getTournamentLeaderboard = async (
  tournamentId: string,
): Promise<TournamentLeaderboard> => {
  const res = await api.get<TournamentLeaderboard | ErrorMsg>(
    `${TOURNAMENT_API_URL}/${tournamentId}/leaderboard`,
    { validateStatus: (status) => status < 500 },
  );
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

/**
 * Sends a POST request for a lobby action that only needs the user's credentials
 *
 * @param path - The route under the tournament, such as "join"
 * @param auth - The logged-in user's credentials
 * @param tournamentId - The tournament's id
 * @param payload - The data for the route
 * @returns The updated tournament
 * @throws with the server's reason, if the action isn't allowed
 */
const postLobby = async (
  path: string,
  auth: UserAuth,
  tournamentId: string,
  payload: object = {},
): Promise<TournamentInfo> => {
  const res = await api.post<TournamentInfo | ErrorMsg>(
    `${TOURNAMENT_API_URL}/${tournamentId}/${path}`,
    { auth, payload },
    { validateStatus: (status) => status < 500 },
  );
  if ("error" in res.data) throw new Error(res.data.error);
  return res.data;
};

/**
 * Sends a POST request for a tournament's live lobby chat, as the user sees it
 *
 * @throws if the user is banned from the tournament
 */
export const getTournamentChat = async (
  auth: UserAuth,
  tournamentId: string,
): Promise<TournamentChatInfo> => {
  const res = await api.post<TournamentChatInfo | ErrorMsg>(
    `${TOURNAMENT_API_URL}/${tournamentId}/chat`,
    { auth, payload: {} },
    { validateStatus: (status) => status < 500 },
  );
  if ("error" in res.data) throw new Error(res.data.error);
  return res.data;
};

/**
 * As the host or cohost, mutes or unmutes someone in a tournament's chat
 *
 * @returns the chat, as the host or cohost now sees it
 */
export const setTournamentChatMute = async (
  auth: UserAuth,
  tournamentId: string,
  username: string,
  muted: boolean,
): Promise<TournamentChatInfo> => {
  const res = await api.post<TournamentChatInfo | ErrorMsg>(
    `${TOURNAMENT_API_URL}/${tournamentId}/chat/mute`,
    { auth, payload: { username, muted } },
    { validateStatus: (status) => status < 500 },
  );
  if ("error" in res.data) throw new Error(res.data.error);
  return res.data;
};

/** As the host or cohost, bans someone from a tournament */
export const banFromTournament = (auth: UserAuth, tournamentId: string, username: string) =>
  postLobby("ban", auth, tournamentId, { username });

/** Joins a tournament with an invite link the user was sent in a chat */
export const joinTournament = (auth: UserAuth, tournamentId: string) =>
  postLobby("join", auth, tournamentId);

/** Asks the tournament's hosts to let the user join */
export const requestToJoinTournament = (auth: UserAuth, tournamentId: string) =>
  postLobby("request", auth, tournamentId);

/** Joins the tournament's waitlist */
export const joinTournamentWaitlist = (auth: UserAuth, tournamentId: string) =>
  postLobby("waitlist", auth, tournamentId);

/** Leaves the tournament, as a contestant or from the waitlist */
export const leaveTournament = (auth: UserAuth, tournamentId: string) =>
  postLobby("leave", auth, tournamentId);

/**
 * As the host or cohost, accepts or removes a player on the waitlist or one
 * who asked to join
 */
export const decideTournamentParticipant = (
  auth: UserAuth,
  tournamentId: string,
  decision: TournamentParticipantDecision,
) => postLobby("participant", auth, tournamentId, decision);

/** As the host or cohost, starts the tournament's rounds, once its lineup is final */
export const startTournamentSchedule = (auth: UserAuth, tournamentId: string) =>
  postLobby("schedule/start", auth, tournamentId);

/** As the host or cohost, completes a round once all its games have results */
export const completeTournamentRound = (auth: UserAuth, tournamentId: string, round: number) =>
  postLobby("schedule/complete-round", auth, tournamentId, { round });

/** As the host or cohost, ends a game that won't finish, with the score it has */
export const abandonTournamentGame = (
  auth: UserAuth,
  tournamentId: string,
  round: number,
  game: number,
) => postLobby("schedule/abandon", auth, tournamentId, { round, game });

/**
 * Sends a GET request for a finished tournament's award ceremony
 *
 * @param tournamentId - The tournament
 * @returns the ceremony
 * @throws if the tournament doesn't exist or hasn't finished
 */
export const getAwardCeremony = async (tournamentId: string): Promise<AwardCeremony> => {
  const res = await api.get<AwardCeremony | ErrorMsg>(
    `${TOURNAMENT_API_URL}/${tournamentId}/ceremony`,
    { validateStatus: (status) => status < 500 },
  );
  if ("error" in res.data) throw new Error(res.data.error);
  return { ...res.data, date: new Date(res.data.date) };
};

/**
 * Sends a GET request for every tournament badge a player has earned
 *
 * @param username - The player
 * @returns their badges, newest tournament first
 */
export const getProfileTournamentBadges = async (
  username: string,
): Promise<ProfileTournamentBadge[]> => {
  const res = await api.get<ProfileTournamentBadge[] | ErrorMsg>(
    `/api/user/${encodeURIComponent(username)}/tournament-badges`,
    { validateStatus: (status) => status < 500 },
  );
  if ("error" in res.data) throw new Error(res.data.error);
  return res.data.map((badge) => ({ ...badge, date: new Date(badge.date) }));
};

/**
 * Sends a POST request to check whether the user has an invite link they
 * could use right now to join a tournament
 *
 * @returns true if they do
 */
export const hasTournamentInvite = async (
  auth: UserAuth,
  tournamentId: string,
): Promise<boolean> => {
  const res = await api.post<{ hasInvite: boolean } | ErrorMsg>(
    `${TOURNAMENT_API_URL}/${tournamentId}/invited`,
    { auth, payload: {} },
    { validateStatus: (status) => status < 500 },
  );
  if ("error" in res.data) throw new Error(res.data.error);
  return res.data.hasInvite;
};

/** What a leave action returns: the updated tournament, and whether a bot took the spot */
export interface LeaveOutcome {
  tournament: TournamentInfo;
  replacedByBot?: boolean;
}

/**
 * Sends a POST request for an action on a tournament's leave requests
 *
 * @param path - The route under `leave-request`, or "" to ask to leave
 * @param auth - The logged-in user's credentials
 * @param tournamentId - The tournament's id
 * @param payload - The data for the route
 * @returns The updated tournament, and whether a bot took the spot
 * @throws with the server's reason, if the action isn't allowed
 */
const postLeaveRequest = async (
  path: string,
  auth: UserAuth,
  tournamentId: string,
  payload: object = {},
): Promise<LeaveOutcome> => {
  const res = await api.post<LeaveOutcome | ErrorMsg>(
    `${TOURNAMENT_API_URL}/${tournamentId}/leave-request${path ? `/${path}` : ""}`,
    { auth, payload },
    { validateStatus: (status) => status < 500 },
  );
  if ("error" in res.data) throw new Error(res.data.error);
  return res.data;
};

/** As a contestant, asks to leave a tournament whose lineup has locked */
export const requestToLeaveTournament = (auth: UserAuth, tournamentId: string) =>
  postLeaveRequest("", auth, tournamentId);

/** Cancels the user's own request to leave */
export const cancelLeaveRequest = (auth: UserAuth, tournamentId: string, requestId: string) =>
  postLeaveRequest("cancel", auth, tournamentId, { requestId });

/** As a waitlisted player, says you'd like the spot a contestant is leaving */
export const expressInterestInSpot = (auth: UserAuth, tournamentId: string, requestId: string) =>
  postLeaveRequest("interest", auth, tournamentId, { requestId });

/** As the host or cohost, elects a waitlisted player to take a leaving contestant's spot */
export const electReplacement = (
  auth: UserAuth,
  tournamentId: string,
  requestId: string,
  username: string,
) => postLeaveRequest("elect", auth, tournamentId, { requestId, username });

/** As the host or cohost, gives a leaving contestant's spot to an AI bot */
export const replaceWithBot = (auth: UserAuth, tournamentId: string, requestId: string) =>
  postLeaveRequest("bot", auth, tournamentId, { requestId });

/**
 * Sends a GET request for the tournament an invite link is for
 *
 * @returns the tournament's id
 * @throws if there is no such invite
 */
export const getInviteTournamentId = async (inviteId: string): Promise<string> => {
  const res = await api.get<{ tournamentId: string } | ErrorMsg>(
    `${TOURNAMENT_API_URL}/invite/${inviteId}/tournament`,
    { validateStatus: (status) => status < 500 },
  );
  if ("error" in res.data) throw new Error(res.data.error);
  return res.data.tournamentId;
};

import type { ErrorMsg, PresenceInfo, UserAuth } from "@gamenite/shared";
import { api } from "./api.ts";

/**
 * Sends a POST request to a presence route, and turns the dates in the
 * response back into Date objects.
 * @param url - The presence route
 * @param auth - The logged-in user's credentials
 * @returns each player's presence
 */
const postPresence = async (url: string, auth: UserAuth): Promise<PresenceInfo[]> => {
  const res = await api.post<PresenceInfo[] | ErrorMsg>(
    url,
    { auth, payload: {} },
    { validateStatus: (status) => status < 500 },
  );
  if ("error" in res.data) throw new Error(res.data.error);
  // Dates arrive as strings over JSON
  return res.data.map((presence) => ({
    ...presence,
    lastActiveAt: presence.lastActiveAt ? new Date(presence.lastActiveAt) : null,
  }));
};

/**
 * Gets the presence of each of the logged-in user's friends.
 * @param auth - The logged-in user's credentials
 * @returns one entry per friend
 */
export const getFriendPresence = (auth: UserAuth): Promise<PresenceInfo[]> =>
  postPresence("/api/friend/presence", auth);

/**
 * Gets the presence of everyone the logged-in user shares a chat with.
 * @param auth - The logged-in user's credentials
 * @returns one entry per person
 */
export const getChatPresence = (auth: UserAuth): Promise<PresenceInfo[]> =>
  postPresence("/api/friend/chats/presence", auth);

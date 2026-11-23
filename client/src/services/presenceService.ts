import type { ErrorMsg, PresenceInfo, UserAuth } from "@gamenite/shared";
import { api } from "./api.ts";

/**
 * Gets the presence of each of the logged-in user's friends.
 * @param auth - The logged-in user's credentials
 * @returns one entry per friend
 */
export const getFriendPresence = async (auth: UserAuth): Promise<PresenceInfo[]> => {
  const res = await api.post<PresenceInfo[] | ErrorMsg>(
    `/api/friend/presence`,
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

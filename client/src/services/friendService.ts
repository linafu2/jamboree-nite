import type { ConversationSummary, ErrorMsg, FriendRequestInfo, UserAuth } from "@gamenite/shared";
import { api } from "./api.ts";

const FRIEND_API_URL = `/api/friend`;

/**
 * Sends a POST request to a friend route. Every friend route returns the
 * user's updated friends and pending requests.
 *
 * @param path - The friend route, such as "info" or "accept"
 * @param auth - The logged-in user's credentials
 * @param payload - The data for the route
 * @returns The user's friends and pending requests
 */
const postFriend = async (
  path: string,
  auth: UserAuth,
  payload: object,
): Promise<FriendRequestInfo> => {
  // Accept 4xx responses so the server's error message reaches the page
  const res = await api.post<FriendRequestInfo | ErrorMsg>(
    `${FRIEND_API_URL}/${path}`,
    { auth, payload },
    { validateStatus: (status) => status < 500 },
  );
  if ("error" in res.data) throw new Error(res.data.error);
  return res.data;
};

/**
 * Opens the direct chat with a friend, creating it if needed.
 */
export const getDirectChat = async (
  auth: UserAuth,
  username: string,
): Promise<{ chatId: string; friendReadCount: number }> => {
  const res = await api.post<{ chatId: string; friendReadCount: number } | ErrorMsg>(
    `${FRIEND_API_URL}/chat`,
    { auth, payload: { username } },
    { validateStatus: (status) => status < 500 },
  );
  if ("error" in res.data) throw new Error(res.data.error);
  return res.data;
};

/**
 * Gets the user's conversations, most recent first.
 */
export const getConversations = async (auth: UserAuth): Promise<ConversationSummary[]> => {
  const res = await api.post<ConversationSummary[] | ErrorMsg>(
    `${FRIEND_API_URL}/chats`,
    { auth, payload: {} },
    { validateStatus: (status) => status < 500 },
  );
  if ("error" in res.data) throw new Error(res.data.error);
  return res.data;
};

/**
 * Gets the logged-in user's friends and pending requests.
 */
export const getFriendInfo = (auth: UserAuth) => postFriend("info", auth, {});

/**
 * Sends a friend request to another player.
 */
export const sendFriendRequest = (auth: UserAuth, username: string) =>
  postFriend("request", auth, { username });

/**
 * Accepts a friend request the user received.
 */
export const acceptFriendRequest = (auth: UserAuth, requestID: string) =>
  postFriend("accept", auth, { requestID });

/**
 * Declines a friend request the user received.
 */
export const declineFriendRequest = (auth: UserAuth, requestID: string) =>
  postFriend("decline", auth, { requestID });

/**
 * Cancels a friend request the user sent.
 */
export const revokeFriendRequest = (auth: UserAuth, requestID: string) =>
  postFriend("revoke", auth, { requestID });

/**
 * Removes a friend.
 */
export const removeFriend = (auth: UserAuth, username: string) =>
  postFriend("remove", auth, { username });

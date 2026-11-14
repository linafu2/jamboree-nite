import type { ConversationSummary, ErrorMsg, UserAuth } from "@gamenite/shared";
import { api } from "./api.ts";

const GROUP_API_URL = `/api/group`;

/**
 * Sends a POST request to a group route. Every group route except create
 * returns the user's updated conversations.
 *
 * @param path - The group route, such as "add" or "leave"
 * @param auth - The logged-in user's credentials
 * @param payload - The data for the route
 * @returns The user's conversations
 */
const postGroup = async (
  path: string,
  auth: UserAuth,
  payload: object,
): Promise<ConversationSummary[]> => {
  // Accept 4xx responses so the server's error message reaches the page
  const res = await api.post<ConversationSummary[] | ErrorMsg>(
    `${GROUP_API_URL}/${path}`,
    { auth, payload },
    { validateStatus: (status) => status < 500 },
  );
  if ("error" in res.data) throw new Error(res.data.error);
  return res.data;
};

/**
 * Creates a group chat owned by the user.
 *
 * @param name - The group's name
 * @param usernames - The players to add
 * @returns The new group's chat id
 */
export const createGroup = async (
  auth: UserAuth,
  name: string,
  usernames: string[],
): Promise<string> => {
  // Accept 4xx responses so the server's error message reaches the page
  const res = await api.post<{ chatId: string } | ErrorMsg>(
    `${GROUP_API_URL}/create`,
    { auth, payload: { name, usernames } },
    { validateStatus: (status) => status < 500 },
  );
  if ("error" in res.data) throw new Error(res.data.error);
  return res.data.chatId;
};

/**
 * Adds a player to a group the user owns.
 */
export const addGroupMember = (auth: UserAuth, chatId: string, username: string) =>
  postGroup("add", auth, { chatId, username });

/**
 * Removes a player from a group the user owns.
 */
export const removeGroupMember = (auth: UserAuth, chatId: string, username: string) =>
  postGroup("remove", auth, { chatId, username });

/**
 * Leaves a group.
 */
export const leaveGroup = (auth: UserAuth, chatId: string) => postGroup("leave", auth, { chatId });

import { type PresenceInfo } from "@gamenite/shared";
import { ConversationRepo, PresenceRepo } from "../repository.ts";
import { getFriendInvolving, toSafeUserInfoById } from "./friend.service.ts";

const socketUsers = new Map<string, string>();
const userSockets = new Map<string, Set<string>>();

/**
 * Records that a user is active on one of their pages, and counts that page
 * as connected until it leaves or disconnects.
 * @param socketId - The page's socket
 * @param userId - The user
 * @param now - The current time
 */
export async function markActive(socketId: string, userId: string, now: Date): Promise<void> {
  // The same socket can be reused after logging out and in as someone else
  if (socketUsers.get(socketId) !== userId) removeSocket(socketId);

  socketUsers.set(socketId, userId);
  const sockets = userSockets.get(userId) ?? new Set<string>();
  sockets.add(socketId);
  userSockets.set(userId, sockets);
  await PresenceRepo.set(userId, { lastActiveAt: now.toISOString() });
}

/**
 * Stops counting a page as connected. Does nothing if it wasn't.
 * @param socketId - The page's socket
 */
export function removeSocket(socketId: string): void {
  const userId = socketUsers.get(socketId);
  if (!userId) return;
  socketUsers.delete(socketId);
  const sockets = userSockets.get(userId);
  sockets?.delete(socketId);
  if (sockets?.size === 0) userSockets.delete(userId);
}

/**
 * Gets one user's presence.
 * @param userId - The user
 * @returns whether they are connected and when they were last active
 */
export async function getPresence(userId: string): Promise<PresenceInfo> {
  const [user, record] = await Promise.all([toSafeUserInfoById(userId), PresenceRepo.find(userId)]);
  return {
    username: user.username,
    connected: userSockets.has(userId),
    lastActiveAt: record ? new Date(record.lastActiveAt) : null,
  };
}

/**
 * Gets the presence of each of a user's friends.
 * @param userId - The user
 * @returns one entry per friend
 */
export async function getFriendPresence(userId: string): Promise<PresenceInfo[]> {
  const records = await getFriendInvolving(userId);
  const friendIds = records
    .filter(({ record }) => record.status === "accepted")
    .map(({ record }) => (record.sentBy === userId ? record.sentTo : record.sentBy));
  return await Promise.all(friendIds.map((id) => getPresence(id)));
}

/**
 * Gets the presence of everyone the user shares a direct or group chat with.
 * @param userId - The user
 * @returns one entry per person, even if they share several chats with the user
 */
export async function getChatPresence(userId: string): Promise<PresenceInfo[]> {
  const keys = await ConversationRepo.getAllKeys();
  if (keys.length === 0) return [];
  const conversations = await ConversationRepo.getMany(keys);
  const otherIds = new Set(
    conversations
      .filter(({ members }) => members.includes(userId))
      .flatMap(({ members }) => members.filter((id) => id !== userId)),
  );
  return await Promise.all([...otherIds].map((id) => getPresence(id)));
}

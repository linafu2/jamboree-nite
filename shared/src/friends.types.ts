import { z } from "zod";
import type { SafeUserInfo } from "./user.types.ts";

/**
 * The different status of a friend request
 */
export type FriendRequestStatus = "pending" | "accepted" | "declined";

/**
 * Represents a friend request that can be sent to players.
 * - `requestID`: the id of a request
 * - `sentBy`: the user that sent the request
 * - `sentTo`: the player that the request is sent to
 * - `status`: the status of the request
 * - `createdAt`: the time the request was created at
 */
export interface FriendRequest {
  requestID: string;
  sentBy: SafeUserInfo;
  sentTo: SafeUserInfo;
  status: FriendRequestStatus;
  createdAt: Date;
}

/**
 * Represents the friends, incoming, and outgoing requests players have.
 * - `friends`: the list of friends the player has
 * - `incomingRequests`: the list of friend requests the player received
 * - `outgoingRequests`: the list of friend requests the player sent
 */
export interface FriendRequestInfo {
  friends: SafeUserInfo[];
  incomingRequests: FriendRequest[];
  outgoingRequests: FriendRequest[];
}

/*** TYPES USED IN THE FRIEND API ***/

/**
 * A request naming another player, used to send them a friend request or to
 * remove them as a friend.
 * - `username`: the username of the other player
 */
export type FriendUsernameRequest = z.infer<typeof zFriendUsernameRequest>;
export const zFriendUsernameRequest = z.object({
  username: z.string().min(1),
});

/**
 * A request to accept, decline, or revoke a friend request.
 * - `requestID`: the id of the friend request
 */
export type FriendRequestAction = z.infer<typeof zFriendRequestAction>;
export const zFriendRequestAction = z.object({
  requestID: z.string().min(1),
});

/**
 * One conversation in the player's chat list.
 * - `chatId`: the chat that holds the messages
 * - `friend`: the other player in the conversation
 * - `lastMessage`: the most recent message, or null if there are none yet
 * - `unread`: the number of messages the player hasn't read yet
 */
export interface ConversationSummary {
  chatId: string;
  friend: SafeUserInfo;
  lastMessage: { text: string; fromMe: boolean; createdAt: Date } | null;
  unread: number;
}

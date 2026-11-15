import { z } from "zod";
import type { SafeUserInfo } from "./user.types.ts";

/**
 * One conversation in the player's chat list.
 * - `chatId`: the chat that holds the messages
 * - `kind`: a direct chat or a group chat
 * - `title`: friend's display name, or the group's name
 * - `members`: everyone in the conversation except this player
 * - `lastMessage`: the most recent message, or null if there are none yet
 * - `unread`: the number of messages the player hasn't read yet
 * - `isOwner`: whether this player owns the group; always false for direct chats
 */
export interface ConversationSummary {
  chatId: string;
  kind: "direct" | "group";
  title: string;
  members: SafeUserInfo[];
  lastMessage: { text: string; fromMe: boolean; senderName: string; createdAt: Date } | null;
  unread: number;
  isOwner: boolean;
}

/*** TYPES USED IN THE GROUP API ***/

/**
 * A request to create a group chat.
 * - `name`: the group's name
 * - `usernames`: the players to add, not including the creator
 */
export type CreateGroupRequest = z.infer<typeof zCreateGroupRequest>;
export const zCreateGroupRequest = z.object({
  name: z.string().trim().min(1).max(50),
  usernames: z.array(z.string().min(1)).min(1),
});

/**
 * A request naming a group chat and one player, used to add or remove them.
 * - `chatId`: the group's chat
 * - `username`: the player to add or remove
 */
export type GroupMemberRequest = z.infer<typeof zGroupMemberRequest>;
export const zGroupMemberRequest = z.object({
  chatId: z.string().min(1),
  username: z.string().min(1),
});

/**
 * A request naming a group chat, used to leave it.
 * - `chatId`: the group's chat
 */
export type GroupRequest = z.infer<typeof zGroupRequest>;
export const zGroupRequest = z.object({
  chatId: z.string().min(1),
});

import type { SafeUserInfo } from "./user.types.ts";

/**
 * One conversation in the player's chat list.
 * - `chatId`: the chat that holds the messages
 * - `kind`: a direct chat or a group chat
 * - `title`: friend's display name, or the group's name
 * - `members`: everyone in the conversation except this player
 * - `lastMessage`: the most recent message, or null if there are none yet
 * - `unread`: the number of messages the player hasn't read yet
 */
export interface ConversationSummary {
  chatId: string;
  kind: "direct" | "group";
  title: string;
  members: SafeUserInfo[];
  lastMessage: { text: string; fromMe: boolean; senderName: string; createdAt: Date } | null;
  unread: number;
}

import { type ChatInfo } from "@gamenite/shared";
import { getMessagesById } from "./message.service.ts";
import { type UserWithId } from "../types.ts";
import type { ChatRecord, RecordId } from "../models.ts";
import { ChatRepo } from "../repository.ts";
import { areFriends } from "./friend.service.ts";
import { withLock } from "../lock.ts";
import { enforceTournamentChatAccess } from "./tournamentChat.service.ts";

/**
 * Expand a stored chat
 *
 * @param chatId - Valid chat id
 * @returns the expanded chat info object
 */
async function populateChatInfo(chatId: RecordId): Promise<ChatInfo> {
  const chat = await ChatRepo.get(chatId);
  return {
    chatId,
    createdAt: new Date(chat.createdAt),
    messages: await getMessagesById(chat.messages),
  };
}

/**
 * Creates and store a new chat
 *
 * @param createdAt - Time of chat creation
 * @param privateTo - For a private chat, its kind and the only users who may use it
 * @returns the chat's info object
 */
export async function createChat(
  createdAt: Date,
  privateTo?: { kind: "direct" | "group"; members: RecordId[]; conversationId: RecordId },
): Promise<ChatInfo> {
  const id = await ChatRepo.add({
    createdAt: createdAt.toISOString(),
    messages: [],
    ...privateTo,
  });
  return await populateChatInfo(id);
}

/**
 * Checks that a user may use a chat. Public chats, such as game chats, are
 * open to everyone, except that a tournament's chat is closed to its banned
 * players. Private chats are open only to their members, and the two
 * members of a direct chat must still be friends.
 *
 * @param chatId - Ostensible chat id
 * @param user - Authenticated user
 * @throws if the chat id is not valid or the user may not use the chat
 */
export async function enforceChatAccess(chatId: string, user: UserWithId): Promise<void> {
  const chat = await ChatRepo.find(chatId);
  if (!chat) throw new Error(`user ${user.username} accessed invalid chat id '${chatId}'`);
  if (chat.tournamentId) await enforceTournamentChatAccess(chat.tournamentId, user);
  if (!chat.members) return; //public chat

  if (!chat.members.includes(user.userId))
    throw new Error(`user ${user.username} is not a member of chat '${chatId}'`);
  if (chat.kind === "direct") {
    const other = chat.members.find((id) => user.userId !== id)!;
    const areFriend = await areFriends(user.userId, other);
    if (!areFriend)
      throw new Error(
        `user ${user.username} is no longer friends with the other member of chat '${chatId}'`,
      );
  }
}

/**
 * Produces the chat for a given id
 *
 * @param chatId - Ostensible chat id
 * @param user - Authenticated user
 * @returns the chat's info object
 * @throws if the chat id is not valid
 */
export async function forceChatById(chatId: string, user: UserWithId): Promise<ChatInfo> {
  const chat = await ChatRepo.find(chatId);
  if (!chat) throw new Error(`user ${user.username} accessed invalid chat id '${chatId}'`);

  return await populateChatInfo(chatId);
}

/**
 * Adds a message to a chat, updating the chat
 *
 * @param chatId - Ostensible chat id
 * @param user - Authenticated user
 * @param message - Valid message id
 * @returns the updated chat info object
 * @throws if the chat id is not valid
 */
export async function addMessageToChat(
  chatId: string,
  user: UserWithId,
  messageId: RecordId,
): Promise<ChatInfo> {
  // One message at a time, so two players sending at once can't drop each other's message
  await withLock(`chat:${chatId}`, async () => {
    const chat = await ChatRepo.find(chatId);
    if (!chat) throw new Error(`user ${user.username} sent to invalid chat id`);
    const newChat: ChatRecord = {
      ...chat,
      messages: [...chat.messages, messageId],
    };
    await ChatRepo.set(chatId, newChat);
  });
  return populateChatInfo(chatId);
}

/**
 * Gets the members of a group chat.
 *
 * @param chatId - Ostensible chat id
 * @returns the user ids of the chat's members, or null if there is no such
 * chat or it isn't a group chat
 */
export async function getChatMemberIds(chatId: string): Promise<RecordId[] | null> {
  const chat = await ChatRepo.find(chatId);
  return chat?.members ?? null;
}

/**
 * Checks that a message was sent in a chat, so a player can't react to a
 * message in a chat they can't see
 *
 * @param chatId - The chat
 * @param messageId - The message
 * @throws if the chat doesn't exist or the message isn't in it
 */
export async function enforceMessageInChat(chatId: string, messageId: string): Promise<void> {
  const chat = await ChatRepo.find(chatId);
  if (!chat?.messages.includes(messageId)) {
    throw new Error(`message ${messageId} is not in chat ${chatId}`);
  }
}

/**
 * The tournament a chat is the live lobby chat of.
 *
 * @param chatId - Ostensible chat id
 * @returns the tournament's id, or null if there is no such chat or it isn't
 * a tournament's chat
 */
export async function getChatTournamentId(chatId: string): Promise<RecordId | null> {
  const chat = await ChatRepo.find(chatId);
  return chat?.tournamentId ?? null;
}

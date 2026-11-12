import type { ConversationSummary } from "@gamenite/shared";
import { ChatRepo, ConversationRepo, MessageRepo } from "../repository.ts";
import { createChat } from "./chat.service.ts";
import { areFriends, friendKey, toSafeUserInfoById } from "./friend.service.ts";

export async function createPrivateChat(userId: string, friendId: string): Promise<string> {
  const areFriend = await areFriends(userId, friendId);
  if (!areFriend) throw new Error("Can only message between friends.");

  const key = friendKey(userId, friendId);
  const existingChat = await ConversationRepo.find(key);
  if (existingChat) return existingChat.chat;

  const members = [userId, friendId];
  const { chatId } = await createChat(new Date(), { kind: "direct", members });

  await ConversationRepo.set(key, {
    kind: "direct",
    members: members,
    chat: chatId,
    createdAt: new Date().toISOString(),
  });
  return chatId;
}

/**
 * Lists a player's direct conversations, most recent message first.
 * @param userId the id of the player
 * @returns a summary of each conversation
 */
export async function getConversations(userId: string): Promise<ConversationSummary[]> {
  // get all conversations
  const keys = (await ConversationRepo.getAllKeys()).filter((key) =>
    key.split(":").includes(userId),
  );
  if (keys.length === 0) return [];
  const conversations = await ConversationRepo.getMany(keys);

  // sumamry for each conversation
  const summaries = await Promise.all(
    conversations.map(async (conversation) => {
      const friendId = conversation.members.find((id) => id !== userId)!;
      const friend = await toSafeUserInfoById(friendId);
      const chat = await ChatRepo.get(conversation.chat);
      const lastId = chat.messages.at(-1);
      const lastMessage = lastId ? await MessageRepo.find(lastId) : null;

      return {
        chatId: conversation.chat,
        friend: friend,
        lastMessage: lastMessage
          ? {
              text: lastMessage.text,
              fromMe: lastMessage.createdBy === userId,
              createdAt: new Date(lastMessage.createdAt),
            }
          : null,
        unread: chat.messages.length - (conversation.readCounts?.[userId] ?? 0),
      };
    }),
  );

  // sort by most recent text
  return summaries
    .filter((summary) => summary.lastMessage !== null)
    .sort(
      (a, b) =>
        (b.lastMessage?.createdAt.getTime() ?? 0) - (a.lastMessage?.createdAt.getTime() ?? 0),
    );
}

/**
 * Marks every message in a private chat as read by a player.
 * @param chatId the chat that was read
 * @param userId the player who read it
 */
export async function markChatRead(chatId: string, userId: string): Promise<number | null> {
  const chat = await ChatRepo.find(chatId);
  if (!chat?.members || chat.kind !== "direct") return null;

  const key = friendKey(chat.members[0], chat.members[1]);
  const conversation = await ConversationRepo.find(key);
  if (!conversation) return null;

  const readCount = chat.messages.length;
  await ConversationRepo.set(key, {
    ...conversation,
    readCounts: { ...conversation.readCounts, [userId]: readCount },
  });

  return readCount;
}

/**
 * How many messages a player has read in their direct chat with a friend.
 * @param userId the player whose read count to get
 * @param friendId the other player in the chat
 * @returns the number of messages read, or 0 if there is no chat yet
 */
export async function getReadCount(userId: string, friendId: string): Promise<number> {
  const conversation = await ConversationRepo.find(friendKey(userId, friendId));
  return conversation?.readCounts?.[userId] ?? 0;
}

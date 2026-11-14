import type { ConversationSummary } from "@gamenite/shared";
import { ChatRepo, ConversationRepo, MessageRepo } from "../repository.ts";
import { createChat } from "./chat.service.ts";
import { areFriends, friendKey, toSafeUserInfoById } from "./friend.service.ts";

/**
 * Finds if there is an existing private and create one if not.
 * @param userId the id of the player
 * @param friendId the id of the player's friend
 * @returns creates a new private chat or return the previous one
 */
export async function createPrivateChat(userId: string, friendId: string): Promise<string> {
  const areFriend = await areFriends(userId, friendId);
  if (!areFriend) throw new Error("Can only message between friends.");

  const key = friendKey(userId, friendId);
  const existingChat = await ConversationRepo.find(key);
  if (existingChat) return existingChat.chat;

  const members = [userId, friendId];
  const { chatId } = await createChat(new Date(), { kind: "direct", members, conversationId: key });

  await ConversationRepo.set(key, {
    kind: "direct",
    members: members,
    chat: chatId,
    createdAt: new Date().toISOString(),
  });
  return chatId;
}

/**
 * Lists a player’s conversations, direct and group, most recent message first.
 * Conversations without messages are not listed.
 * @param userId the id of the player
 * @returns a summary of each conversation
 */
export async function getConversations(userId: string): Promise<ConversationSummary[]> {
  // get all conversations, dm or group
  const keys = await ConversationRepo.getAllKeys();
  if (keys.length === 0) return [];
  const conversations = (await ConversationRepo.getMany(keys)).filter((conversation) =>
    conversation.members.includes(userId),
  );
  if (conversations.length === 0) return [];

  // sumamry for each conversation
  const summaries = await Promise.all(
    conversations.map(async (conversation) => {
      const others = await Promise.all(
        conversation.members.filter((id) => id !== userId).map((id) => toSafeUserInfoById(id)),
      );

      const chat = await ChatRepo.get(conversation.chat);
      const lastId = chat.messages.at(-1);
      const lastMessage = lastId ? await MessageRepo.find(lastId) : null;
      const sender = lastMessage ? await toSafeUserInfoById(lastMessage.createdBy) : null;

      return {
        chatId: conversation.chat,
        kind: conversation.kind,
        title:
          conversation.kind === "group"
            ? (conversation.name ?? "Group chat")
            : (others[0]?.display ?? "Unknown player"),
        members: others,
        lastMessage:
          lastMessage && sender
            ? {
                text: lastMessage.text,
                fromMe: lastMessage.createdBy === userId,
                senderName: sender.display,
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
 * Marks every message in a chat as read by a player.
 * @param chatId the chat that was read
 * @param userId the player who read it
 */
export async function markChatRead(chatId: string, userId: string): Promise<number | null> {
  const chat = await ChatRepo.find(chatId);
  if (!chat?.conversationId) return null;

  const conversation = await ConversationRepo.find(chat.conversationId);
  if (!conversation) return null;

  const readCount = chat.messages.length;
  await ConversationRepo.set(chat.conversationId, {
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

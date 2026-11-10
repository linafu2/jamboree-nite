import { ConversationRepo } from "../repository.ts";
import { createChat } from "./chat.service.ts";
import { areFriends, friendKey } from "./friend.service.ts";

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

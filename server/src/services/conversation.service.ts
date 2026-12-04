import type { ConversationSummary } from "@gamenite/shared";
import { ChatRepo, ConversationRepo, MessageRepo } from "../repository.ts";
import { createChat } from "./chat.service.ts";
import { areFriends, friendKey, toSafeUserInfoById } from "./friend.service.ts";
import { randomUUID } from "node:crypto";
import type { ConversationRecord } from "../models.ts";
import { withLock } from "../lock.ts";

/**
 * Finds if there is an existing private and create one if not.
 * Chats made before chats stored their conversation are filled in here, so
 * read counts and notifications work for them too.
 * @param userId the id of the player
 * @param friendId the id of the player's friend
 * @returns creates a new private chat or return the previous one
 */
export async function createPrivateChat(userId: string, friendId: string): Promise<string> {
  const areFriend = await areFriends(userId, friendId);
  if (!areFriend) throw new Error("Can only message between friends.");

  const key = friendKey(userId, friendId);
  const members = [userId, friendId];
  const existing = await ConversationRepo.find(key);

  if (existing) {
    const chat = await ChatRepo.find(existing.chat);
    if (chat) {
      // Repair an old chat that doesn't know its conversation or members
      if (chat.conversationId !== key || !chat.members || chat.kind !== "direct") {
        await ChatRepo.set(existing.chat, {
          ...chat,
          kind: "direct",
          members: existing.members,
          conversationId: key,
        });
      }
      return existing.chat;
    }
    // The conversation points at a chat that no longer exists: start a new one
    const { chatId } = await createChat(new Date(), {
      kind: "direct",
      members,
      conversationId: key,
    });
    await ConversationRepo.set(key, { ...existing, chat: chatId, readCounts: {} });
    return chatId;
  }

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
        isOwner: conversation.owner === userId,
      };
    }),
  );

  // sort by most recent text
  return summaries
    .filter((summary) => summary.kind === "group" || summary.lastMessage !== null)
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
  if (!chat) return null;

  // Older chats don't store their conversation, so find it by chat id and
  // fill it in on the chat
  let conversationId = chat.conversationId;
  if (!conversationId) {
    const keys = await ConversationRepo.getAllKeys();
    const records = await ConversationRepo.getMany(keys);
    const index = records.findIndex((record) => record.chat === chatId);
    if (index === -1) return null;
    conversationId = keys[index];
    await ChatRepo.set(chatId, {
      ...chat,
      kind: records[index].kind,
      members: records[index].members,
      conversationId,
    });
  }

  // One read count update at a time, so two players marking the chat read
  // at once can't overwrite each other's counts
  return await withLock(`conversation:${conversationId}`, async () => {
    const conversation = await ConversationRepo.find(conversationId);
    if (!conversation) return null;

    // Count the messages inside the lock, so the count is up to date
    const readCount = (await ChatRepo.find(chatId))?.messages.length ?? 0;
    await ConversationRepo.set(conversationId, {
      ...conversation,
      readCounts: { ...conversation.readCounts, [userId]: readCount },
    });

    return readCount;
  });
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

/**
 * Creates a group chat. The creator becomes its owner and first member.
 * @param ownerId the id of the player creating the group
 * @param name the group's name
 * @param memberIds the ids of the other players to add
 * @returns the id of the group's chat
 * @throws if the group would have fewer than two members
 */
export async function createGroupChat(
  ownerId: string,
  name: string,
  memberIds: string[],
): Promise<string> {
  const members = [...new Set([ownerId, ...memberIds])];
  if (members.length < 2) throw new Error("A group needs at least two members");

  const key = randomUUID();
  const { chatId } = await createChat(new Date(), {
    kind: "group",
    members,
    conversationId: key,
  });
  await ConversationRepo.set(key, {
    kind: "group",
    name,
    owner: ownerId,
    members,
    chat: chatId,
    createdAt: new Date().toISOString(),
    readCounts: Object.fromEntries(members.map((id) => [id, 0])),
  });
  return chatId;
}

/**
 * Loads a group chat's conversation from its chat id.
 * @param chatId the group's chat
 * @returns the conversation's key and record
 * @throws if the chat is not a group chat
 */
async function getGroup(chatId: string): Promise<{ key: string; group: ConversationRecord }> {
  const chat = await ChatRepo.find(chatId);
  const key = chat?.conversationId;
  const group = key ? await ConversationRepo.find(key) : undefined;
  if (!key || !group || group.kind !== "group") throw new Error("Group not found");
  return { key, group };
}

/**
 * Saves a group's new members and other changes, keeping the chat's member
 * list (which controls who may use the chat) in step with the conversation.
 * @param key the conversation's key
 * @param group the updated conversation
 */
async function saveGroup(key: string, group: ConversationRecord): Promise<void> {
  const chat = await ChatRepo.get(group.chat);
  await ChatRepo.set(group.chat, { ...chat, members: group.members });
  await ConversationRepo.set(key, group);
}

/**
 * Adds a player to a group chat. Only the owner may add members. The new
 * member starts with the existing messages marked as read.
 * @param chatId the group's chat
 * @param ownerId the id of the player adding the member
 * @param memberId the id of the player to add
 * @throws if the player is not the owner or the new member is already in the group
 */
export async function addGroupMember(
  chatId: string,
  ownerId: string,
  memberId: string,
): Promise<void> {
  const { key, group } = await getGroup(chatId);
  if (group.owner !== ownerId) throw new Error("Only the owner can add members");
  if (group.members.includes(memberId)) throw new Error("Already in the group");

  const chat = await ChatRepo.get(chatId);
  await saveGroup(key, {
    ...group,
    members: [...group.members, memberId],
    readCounts: { ...group.readCounts, [memberId]: chat.messages.length },
  });
}

/**
 * Removes a player from a group chat. Only the owner may remove members, and
 * the owner can't remove themself (they leave instead).
 * @param chatId the group's chat
 * @param ownerId the id of the player removing the member
 * @param memberId the id of the player to remove
 * @throws if the player is not the owner, or the member is the owner or not in the group
 */
export async function removeGroupMember(
  chatId: string,
  ownerId: string,
  memberId: string,
): Promise<void> {
  const { key, group } = await getGroup(chatId);
  if (group.owner !== ownerId) throw new Error("Only the owner can remove members");
  if (memberId === ownerId) throw new Error("The owner can leave the group instead");
  if (!group.members.includes(memberId)) throw new Error("Not in the group");

  await saveGroup(key, withoutMember(group, memberId));
}

/**
 * Leaves a group chat. If the owner leaves, the next member becomes the owner.
 * If the last member leaves, the group is deleted.
 * @param chatId the group's chat
 * @param userId the id of the player leaving
 * @throws if the player is not in the group
 */
export async function leaveGroup(chatId: string, userId: string): Promise<void> {
  const { key, group } = await getGroup(chatId);
  if (!group.members.includes(userId)) throw new Error("Not in the group");

  const updated = withoutMember(group, userId);
  if (updated.members.length === 0) {
    await ConversationRepo.delete(key);
    return;
  }
  if (group.owner === userId) updated.owner = updated.members[0];
  await saveGroup(key, updated);
}

/**
 * A copy of a group without one member, including their read count.
 * @param group the group
 * @param memberId the member to take out
 * @returns the updated group
 */
function withoutMember(group: ConversationRecord, memberId: string): ConversationRecord {
  const { [memberId]: _removed, ...readCounts } = group.readCounts ?? {};
  return {
    ...group,
    members: group.members.filter((id) => id !== memberId),
    readCounts,
  };
}

/**
 * The user ids of a private chat's members.
 * @param chatId the chat
 * @returns the members' ids, or an empty list if there is no such chat
 */
export async function getGroupMemberIds(chatId: string): Promise<string[]> {
  return (await ChatRepo.find(chatId))?.members ?? [];
}

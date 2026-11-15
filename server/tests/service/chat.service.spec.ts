import { describe, expect, it } from "vitest";
import { getUserByUsername } from "../../src/services/auth.service.ts";
import {
  addMessageToChat,
  createChat,
  enforceChatAccess,
  forceChatById,
  getChatMemberIds,
} from "../../src/services/chat.service.ts";
import { createMessage } from "../../src/services/message.service.ts";
import { ChatRepo } from "../../src/repository.ts";
import { createPrivateChat } from "../../src/services/conversation.service.ts";
import { deleteFriend } from "../../src/services/friend.service.ts";

const user = async (username: string) => (await getUserByUsername(username))!;

/** Creates a group chat with the given members */
async function groupChat(usernames: string[]) {
  const { chatId } = await createChat(new Date());
  const members = await Promise.all(usernames.map(async (name) => (await user(name)).userId));
  await ChatRepo.set(chatId, { ...(await ChatRepo.get(chatId)), members });
  return { chatId, members };
}

/** Opens the direct chat between two players */
async function openChat(username1: string, username2: string) {
  return createPrivateChat((await user(username1)).userId, (await user(username2)).userId);
}

describe("chats without members", () => {
  it("should be created without a members field", async () => {
    const { chatId } = await createChat(new Date());
    expect(await ChatRepo.get(chatId)).not.toHaveProperty("members");
    expect(await getChatMemberIds(chatId)).toBeNull();
  });

  it("should not be group chats, including game chats", async () => {
    const user1 = await user("user1");
    const { chatId } = await createChat(new Date());
    const message = await createMessage(user1, "hi", new Date());
    await addMessageToChat(chatId, user1, message.messageId);
    expect(await getChatMemberIds(chatId)).toBeNull();
  });

  it("should return null for a chat that does not exist", async () => {
    expect(await getChatMemberIds("not-a-chat")).toBeNull();
  });
});

describe("group chats", () => {
  it("should return their members", async () => {
    const { chatId, members } = await groupChat(["user1", "user2"]);
    expect(await getChatMemberIds(chatId)).toStrictEqual(members);
  });

  it("should keep their members when messages are added", async () => {
    const user1 = await user("user1");
    const { chatId, members } = await groupChat(["user1", "user2"]);
    for (const text of ["first", "second"]) {
      const message = await createMessage(user1, text, new Date());
      await addMessageToChat(chatId, user1, message.messageId);
    }
    expect(await getChatMemberIds(chatId)).toStrictEqual(members);
    expect((await ChatRepo.get(chatId)).messages).toHaveLength(2);
  });

  it("should not send members to the client", async () => {
    const user1 = await user("user1");
    const { chatId } = await groupChat(["user1", "user2"]);
    const message = await createMessage(user1, "hi", new Date());
    const fromAdd = await addMessageToChat(chatId, user1, message.messageId);
    const fromJoin = await forceChatById(chatId, user1);
    for (const info of [fromAdd, fromJoin]) {
      expect(Object.keys(info).sort()).toStrictEqual(["chatId", "createdAt", "messages"]);
    }
  });
});

describe("direct chats", () => {
  it("should be created as private chats with both friends as members", async () => {
    const chatId = await openChat("user0", "user1");
    const chat = await ChatRepo.get(chatId);
    expect(chat.kind).toBe("direct");
    expect(chat.members?.sort()).toStrictEqual(
      [(await user("user0")).userId, (await user("user1")).userId].sort(),
    );
  });

  it("should return their members", async () => {
    const chatId = await openChat("user0", "user1");
    expect(await getChatMemberIds(chatId)).toHaveLength(2);
  });
});

describe("enforceChatAccess", () => {
  it("should let anyone use a chat without members, such as a game chat", async () => {
    const { chatId } = await createChat(new Date());
    await expect(enforceChatAccess(chatId, await user("user2"))).resolves.toBeUndefined();
  });

  it("should let both friends use their direct chat", async () => {
    const chatId = await openChat("user0", "user1");
    await expect(enforceChatAccess(chatId, await user("user0"))).resolves.toBeUndefined();
    await expect(enforceChatAccess(chatId, await user("user1"))).resolves.toBeUndefined();
  });

  it("should keep everyone else out of a direct chat", async () => {
    const chatId = await openChat("user0", "user1");
    await expect(enforceChatAccess(chatId, await user("user2"))).rejects.toThrow(
      "is not a member of chat",
    );
  });

  it("should lock a direct chat after the players stop being friends", async () => {
    const user0 = await user("user0");
    const user1 = await user("user1");
    const chatId = await openChat("user0", "user1");
    await deleteFriend(user0.userId, user1.userId);

    await expect(enforceChatAccess(chatId, user0)).rejects.toThrow("is no longer friends");
    await expect(enforceChatAccess(chatId, user1)).rejects.toThrow("is no longer friends");
  });

  it("should let group members in and keep others out", async () => {
    const { chatId } = await groupChat(["user1", "user2"]);
    await expect(enforceChatAccess(chatId, await user("user1"))).resolves.toBeUndefined();
    await expect(enforceChatAccess(chatId, await user("user3"))).rejects.toThrow(
      "is not a member of chat",
    );
  });

  it("should not require group members to be friends", async () => {
    // user1 and user2 are not friends in the seed data
    const { chatId } = await groupChat(["user1", "user2"]);
    await expect(enforceChatAccess(chatId, await user("user2"))).resolves.toBeUndefined();
  });

  it("should reject chats that do not exist", async () => {
    await expect(enforceChatAccess("not-a-chat", await user("user0"))).rejects.toThrow(
      "accessed invalid chat id",
    );
  });
});

describe("missing chats", () => {
  it("should reject loading a chat that does not exist", async () => {
    await expect(forceChatById("not-a-chat", await user("user1"))).rejects.toThrow(
      "accessed invalid chat id 'not-a-chat'",
    );
  });

  it("should reject adding a message to a chat that does not exist", async () => {
    const user1 = await user("user1");
    const message = await createMessage(user1, "hi", new Date());
    await expect(addMessageToChat("not-a-chat", user1, message.messageId)).rejects.toThrow(
      "sent to invalid chat id",
    );
  });
});

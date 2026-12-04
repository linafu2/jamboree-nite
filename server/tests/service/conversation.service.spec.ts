import { beforeEach, describe, expect, it } from "vitest";
import { getUserByUsername } from "../../src/services/auth.service.ts";
import { addMessageToChat, createChat } from "../../src/services/chat.service.ts";
import {
  createPrivateChat,
  getConversations,
  getReadCount,
  markChatRead,
} from "../../src/services/conversation.service.ts";
import { createMessage } from "../../src/services/message.service.ts";
import { friendKey } from "../../src/services/friend.service.ts";
import { ChatRepo, ConversationRepo } from "../../src/repository.ts";
import { resetEverythingToDefaults } from "../../src/initRepository.ts";

/** Looks up a seeded user */
const user = async (username: string) => (await getUserByUsername(username))!;

/** Opens the direct chat between two players */
async function openChat(username1: string, username2: string): Promise<string> {
  return createPrivateChat((await user(username1)).userId, (await user(username2)).userId);
}

/**
 * Stores a message the same way the socket handler does: the sender's own
 * messages count as read.
 */
async function sendMessage(username: string, chatId: string, text: string, sentAt = new Date()) {
  const sender = await user(username);
  const message = await createMessage(sender, text, sentAt);
  await addMessageToChat(chatId, sender, message.messageId);
  await markChatRead(chatId, sender.userId);
}

/** A player's conversation list */
async function conversationsOf(username: string) {
  return getConversations((await user(username)).userId);
}

/** A player's summary of one conversation */
async function summary(username: string, chatId: string) {
  return (await conversationsOf(username)).find((c) => c.chatId === chatId);
}

beforeEach(async () => {
  await resetEverythingToDefaults();
});

describe("createPrivateChat", () => {
  it("should create a chat for two friends", async () => {
    await expect(openChat("user0", "user1")).resolves.toEqual(expect.any(String));
  });

  it("should reject players who are not friends", async () => {
    // user1 and user2 are not friends in the seed data
    await expect(openChat("user1", "user2")).rejects.toThrow("Can only message between friends");
  });

  it("should return the same chat every time, from either friend", async () => {
    const first = await openChat("user0", "user1");
    expect(await openChat("user0", "user1")).toBe(first);
    expect(await openChat("user1", "user0")).toBe(first);
  });

  it("should give each pair of friends a different chat", async () => {
    const withUser1 = await openChat("user0", "user1");
    const withUser2 = await openChat("user0", "user2");
    expect(withUser2).not.toBe(withUser1);
  });
});

describe("createPrivateChat, for chats made by older versions", () => {
  it("should fill in what an old chat does not know about its conversation", async () => {
    const chatId = await openChat("user0", "user1");
    const chat = await ChatRepo.get(chatId);
    await ChatRepo.set(chatId, { messages: chat.messages, createdAt: chat.createdAt });

    await expect(openChat("user0", "user1")).resolves.toBe(chatId);
    const key = friendKey((await user("user0")).userId, (await user("user1")).userId);
    expect(await ChatRepo.get(chatId)).toMatchObject({
      kind: "direct",
      conversationId: key,
      members: (await ConversationRepo.get(key)).members,
    });
  });

  it("should start a new chat when the conversation's chat is gone", async () => {
    const oldChatId = await openChat("user0", "user1");
    const sender = await user("user0");
    await sendMessage("user0", oldChatId, "lost");
    await ChatRepo.delete(oldChatId);

    const chatId = await openChat("user0", "user1");
    expect(chatId).not.toBe(oldChatId);
    const key = friendKey(sender.userId, (await user("user1")).userId);
    // The conversation now points at the new chat, and nothing has been read in it yet
    expect(await ConversationRepo.get(key)).toMatchObject({ chat: chatId, readCounts: {} });
    expect(await ChatRepo.get(chatId)).toMatchObject({ kind: "direct", conversationId: key });
  });
});

describe("getConversations", () => {
  it("should return nothing for a player with no chats", async () => {
    expect(await conversationsOf("user2")).toStrictEqual([]);
  });

  it("should not list a chat until it has a message", async () => {
    const chatId = await openChat("user0", "user1");
    expect(await summary("user0", chatId)).toBeUndefined();

    await sendMessage("user0", chatId, "hi");
    expect(await summary("user0", chatId)).toMatchObject({ members: [{ username: "user1" }] });
  });

  it("should show the last message and who sent it", async () => {
    const chatId = await openChat("user0", "user1");
    await sendMessage("user0", chatId, "hi", new Date(Date.now() - 2000));
    await sendMessage("user1", chatId, "hello back", new Date(Date.now() - 1000));

    expect(await summary("user0", chatId)).toMatchObject({
      members: [{ username: "user1" }],
      lastMessage: { text: "hello back", fromMe: false },
    });
    expect(await summary("user1", chatId)).toMatchObject({
      members: [{ username: "user0" }],
      lastMessage: { text: "hello back", fromMe: true },
    });
  });

  it("should list the most recent conversation first, and hide empty ones", async () => {
    const older = await openChat("user0", "user1");
    const newer = await openChat("user0", "user2");
    await openChat("user0", "user3"); // no messages
    await sendMessage("user0", older, "earlier", new Date(Date.now() - 60 * 1000));
    await sendMessage("user0", newer, "later", new Date(Date.now() - 1000));

    expect((await conversationsOf("user0")).map((c) => c.members[0].username)).toStrictEqual([
      "user2",
      "user1",
    ]);
  });

  it("should only list the player's own conversations", async () => {
    const chatId = await openChat("user0", "user1");
    await sendMessage("user0", chatId, "just between us");
    expect(await conversationsOf("user2")).toStrictEqual([]);
  });
});

describe("unread counts", () => {
  it("should count new messages as unread for the receiver only", async () => {
    const chatId = await openChat("user0", "user1");
    await sendMessage("user0", chatId, "hi");

    expect(await summary("user1", chatId)).toMatchObject({ unread: 1 });
    expect(await summary("user0", chatId)).toMatchObject({ unread: 0 });
  });

  it("should count every message since the receiver last read the chat", async () => {
    const chatId = await openChat("user0", "user1");
    await sendMessage("user0", chatId, "one", new Date(Date.now() - 3000));
    await sendMessage("user0", chatId, "two", new Date(Date.now() - 2000));
    await sendMessage("user0", chatId, "three", new Date(Date.now() - 1000));

    expect(await summary("user1", chatId)).toMatchObject({ unread: 3 });
  });

  it("should only count messages sent after the chat was last read", async () => {
    const chatId = await openChat("user0", "user1");
    await sendMessage("user0", chatId, "one", new Date(Date.now() - 2000));
    await markChatRead(chatId, (await user("user1")).userId);
    await sendMessage("user0", chatId, "two", new Date(Date.now() - 1000));

    expect(await summary("user1", chatId)).toMatchObject({ unread: 1 });
  });

  it("should mark the chat read when the receiver replies", async () => {
    const chatId = await openChat("user0", "user1");
    await sendMessage("user0", chatId, "hi", new Date(Date.now() - 1000));
    await sendMessage("user1", chatId, "hey");

    expect(await summary("user1", chatId)).toMatchObject({ unread: 0 });
    expect(await summary("user0", chatId)).toMatchObject({ unread: 1 });
  });

  it("should only count unread messages in that conversation", async () => {
    const withUser1 = await openChat("user0", "user1");
    const withUser2 = await openChat("user0", "user2");
    await sendMessage("user1", withUser1, "from user1");
    await sendMessage("user0", withUser2, "from user0");

    expect(await summary("user0", withUser1)).toMatchObject({ unread: 1 });
    expect(await summary("user0", withUser2)).toMatchObject({ unread: 0 });
  });
});

describe("markChatRead", () => {
  it("should clear unread messages for that player only", async () => {
    const chatId = await openChat("user0", "user1");
    await sendMessage("user0", chatId, "hi");
    await sendMessage("user1", chatId, "hey");
    await sendMessage("user0", chatId, "how are you?");

    await markChatRead(chatId, (await user("user1")).userId);
    expect(await summary("user1", chatId)).toMatchObject({ unread: 0 });
    expect(await summary("user0", chatId)).toMatchObject({ unread: 0 });
  });

  it("should leave the other player's unread count alone", async () => {
    const chatId = await openChat("user0", "user1");
    await sendMessage("user1", chatId, "hey");

    await markChatRead(chatId, (await user("user1")).userId);
    expect(await summary("user0", chatId)).toMatchObject({ unread: 1 });
  });

  it("should do nothing for a public chat, such as a game chat", async () => {
    const { chatId } = await createChat(new Date());
    await expect(markChatRead(chatId, (await user("user0")).userId)).resolves.toBeNull();
  });

  it("should do nothing for a chat that does not exist", async () => {
    await expect(markChatRead("not-a-chat", (await user("user0")).userId)).resolves.toBeNull();
  });

  it("should find the conversation of an old chat that does not name it, and name it", async () => {
    const chatId = await openChat("user0", "user1");
    await sendMessage("user0", chatId, "hi");
    const chat = await ChatRepo.get(chatId);
    await ChatRepo.set(chatId, { messages: chat.messages, createdAt: chat.createdAt });

    await expect(markChatRead(chatId, (await user("user1")).userId)).resolves.toBe(1);
    const key = friendKey((await user("user0")).userId, (await user("user1")).userId);
    expect(await ChatRepo.get(chatId)).toMatchObject({ kind: "direct", conversationId: key });
    expect(await summary("user1", chatId)).toMatchObject({ unread: 0 });
  });
});

describe("getReadCount", () => {
  it("should be 0 for a new chat", async () => {
    await openChat("user0", "user1");
    expect(await getReadCount((await user("user1")).userId, (await user("user0")).userId)).toBe(0);
  });

  it("should count the messages a player has read", async () => {
    const chatId = await openChat("user0", "user1");
    await sendMessage("user0", chatId, "one");
    await sendMessage("user0", chatId, "two");
    const user0 = (await user("user0")).userId;
    const user1 = (await user("user1")).userId;

    expect(await getReadCount(user1, user0)).toBe(0);
    await markChatRead(chatId, user1);
    expect(await getReadCount(user1, user0)).toBe(2);
  });

  it("should be 0 when the players have no chat", async () => {
    expect(await getReadCount((await user("user0")).userId, (await user("user2")).userId)).toBe(0);
  });
});

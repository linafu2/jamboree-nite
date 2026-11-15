import { describe, expect, it } from "vitest";
import { ChatRepo } from "../../src/repository.ts";
import { getUserByUsername } from "../../src/services/auth.service.ts";
import {
  addMessageToChat,
  createChat,
  enforceChatAccess,
} from "../../src/services/chat.service.ts";
import {
  addGroupMember,
  createGroupChat,
  createPrivateChat,
  getConversations,
  getGroupMemberIds,
  getReadCount,
  leaveGroup,
  markChatRead,
  removeGroupMember,
} from "../../src/services/conversation.service.ts";
import { createMessage } from "../../src/services/message.service.ts";

/** Looks up a seeded user */
const user = async (username: string) => (await getUserByUsername(username))!;

/** A seeded user's id */
const idOf = async (username: string) => (await user(username)).userId;

/** Opens the direct chat between two players */
async function openChat(username1: string, username2: string): Promise<string> {
  return createPrivateChat(await idOf(username1), await idOf(username2));
}

/** Creates a group chat owned by the first player */
async function openGroup(name: string, owner: string, others: string[]): Promise<string> {
  return createGroupChat(await idOf(owner), name, await Promise.all(others.map(idOf)));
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
  return getConversations(await idOf(username));
}

/** A player's summary of one conversation */
async function summary(username: string, chatId: string) {
  return (await conversationsOf(username)).find((c) => c.chatId === chatId);
}

/** The usernames of a conversation's other members, as a player sees them, sorted */
async function membersSeenBy(username: string, chatId: string) {
  return (await summary(username, chatId))?.members.map((m) => m.username).sort();
}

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
    expect(await openChat("user0", "user2")).not.toBe(await openChat("user0", "user1"));
  });

  it("should create a private chat linked to its conversation", async () => {
    const chatId = await openChat("user0", "user1");
    const chat = await ChatRepo.get(chatId);
    expect(chat.kind).toBe("direct");
    expect(chat.members?.sort()).toStrictEqual([await idOf("user0"), await idOf("user1")].sort());
    expect(chat.conversationId).toEqual(expect.any(String));
  });
});

describe("getConversations", () => {
  it("should return nothing for a player with no chats", async () => {
    expect(await conversationsOf("user2")).toStrictEqual([]);
  });

  it("should not list a direct chat until it has a message", async () => {
    const chatId = await openChat("user0", "user1");
    expect(await summary("user0", chatId)).toBeUndefined();

    await sendMessage("user0", chatId, "hi");
    expect(await summary("user0", chatId)).toMatchObject({
      kind: "direct",
      title: "Yāo",
      members: [{ username: "user1" }],
      isOwner: false,
    });
  });

  it("should show the last message and who sent it", async () => {
    const chatId = await openChat("user0", "user1");
    await sendMessage("user0", chatId, "hi", new Date(Date.now() - 2000));
    await sendMessage("user1", chatId, "hello back", new Date(Date.now() - 1000));

    expect(await summary("user0", chatId)).toMatchObject({
      lastMessage: { text: "hello back", fromMe: false, senderName: "Yāo" },
    });
    expect(await summary("user1", chatId)).toMatchObject({
      lastMessage: { text: "hello back", fromMe: true },
    });
  });

  it("should list the most recent conversation first, and hide empty direct chats", async () => {
    const older = await openChat("user0", "user1");
    const newer = await openChat("user0", "user2");
    await openChat("user0", "user3"); // no messages, so not listed
    await sendMessage("user0", older, "earlier", new Date(Date.now() - 60 * 1000));
    await sendMessage("user0", newer, "later", new Date(Date.now() - 1000));

    const usernames = (await conversationsOf("user0")).map((c) => c.members[0].username);
    expect(usernames).toStrictEqual(["user2", "user1"]);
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
    await markChatRead(chatId, await idOf("user1"));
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
  it("should return how many messages the player has now read", async () => {
    const chatId = await openChat("user0", "user1");
    await sendMessage("user0", chatId, "one");
    await sendMessage("user0", chatId, "two");
    expect(await markChatRead(chatId, await idOf("user1"))).toBe(2);
  });

  it("should leave the other player's unread count alone", async () => {
    const chatId = await openChat("user0", "user1");
    await sendMessage("user1", chatId, "hey");

    await markChatRead(chatId, await idOf("user1"));
    expect(await summary("user0", chatId)).toMatchObject({ unread: 1 });
  });

  it("should do nothing for a public chat, such as a game chat", async () => {
    const { chatId } = await createChat(new Date());
    expect(await markChatRead(chatId, await idOf("user0"))).toBeNull();
  });

  it("should do nothing for a chat that does not exist", async () => {
    expect(await markChatRead("not-a-chat", await idOf("user0"))).toBeNull();
  });
});

describe("getReadCount", () => {
  it("should be 0 for a new chat", async () => {
    await openChat("user0", "user1");
    expect(await getReadCount(await idOf("user1"), await idOf("user0"))).toBe(0);
  });

  it("should count the messages a player has read", async () => {
    const chatId = await openChat("user0", "user1");
    await sendMessage("user0", chatId, "one");
    await sendMessage("user0", chatId, "two");

    expect(await getReadCount(await idOf("user1"), await idOf("user0"))).toBe(0);
    await markChatRead(chatId, await idOf("user1"));
    expect(await getReadCount(await idOf("user1"), await idOf("user0"))).toBe(2);
  });

  it("should be 0 when the players have no chat", async () => {
    expect(await getReadCount(await idOf("user0"), await idOf("user2"))).toBe(0);
  });
});

describe("createGroupChat", () => {
  it("should create a group every member can see, even before any messages", async () => {
    const chatId = await openGroup("Study group", "user0", ["user1", "user2"]);

    expect(await summary("user0", chatId)).toMatchObject({
      kind: "group",
      title: "Study group",
      isOwner: true,
      lastMessage: null,
      unread: 0,
    });
    expect(await summary("user1", chatId)).toMatchObject({ title: "Study group", isOwner: false });
    expect(await membersSeenBy("user0", chatId)).toStrictEqual(["user1", "user2"]);
    expect(await membersSeenBy("user1", chatId)).toStrictEqual(["user0", "user2"]);
  });

  it("should create a private group chat linked to its conversation", async () => {
    const chatId = await openGroup("Study group", "user0", ["user1"]);
    const chat = await ChatRepo.get(chatId);
    expect(chat.kind).toBe("group");
    expect(chat.conversationId).toEqual(expect.any(String));
  });

  it("should allow members who are not friends", async () => {
    // user1 and user2 are not friends in the seed data
    await expect(openGroup("Mixed", "user1", ["user2"])).resolves.toEqual(expect.any(String));
  });

  it("should not add anyone twice", async () => {
    const chatId = await openGroup("Twice", "user0", ["user1", "user1", "user0"]);
    expect(await getGroupMemberIds(chatId)).toHaveLength(2);
  });

  it("should need at least one other member", async () => {
    await expect(openGroup("Alone", "user0", [])).rejects.toThrow(
      "A group needs at least two members",
    );
    await expect(openGroup("Alone", "user0", ["user0"])).rejects.toThrow(
      "A group needs at least two members",
    );
  });

  it("should show who sent the last message", async () => {
    const chatId = await openGroup("Study group", "user0", ["user1", "user2"]);
    await sendMessage("user1", chatId, "gg");

    expect(await summary("user2", chatId)).toMatchObject({
      lastMessage: { text: "gg", fromMe: false, senderName: "Yāo" },
    });
  });

  it("should count unread messages for each member", async () => {
    const chatId = await openGroup("Study group", "user0", ["user1", "user2"]);
    await sendMessage("user0", chatId, "hi everyone");

    expect(await summary("user0", chatId)).toMatchObject({ unread: 0 });
    expect(await summary("user1", chatId)).toMatchObject({ unread: 1 });
    expect(await summary("user2", chatId)).toMatchObject({ unread: 1 });

    await markChatRead(chatId, await idOf("user1"));
    expect(await summary("user1", chatId)).toMatchObject({ unread: 0 });
    expect(await summary("user2", chatId)).toMatchObject({ unread: 1 });
  });
});

describe("addGroupMember", () => {
  it("should let the owner add a member who can then use the chat", async () => {
    const chatId = await openGroup("Study group", "user0", ["user1"]);
    await addGroupMember(chatId, await idOf("user0"), await idOf("user2"));

    await expect(enforceChatAccess(chatId, await user("user2"))).resolves.toBeUndefined();
    expect(await membersSeenBy("user0", chatId)).toStrictEqual(["user1", "user2"]);
  });

  it("should not count earlier messages as unread for the new member", async () => {
    const chatId = await openGroup("Study group", "user0", ["user1"]);
    await sendMessage("user0", chatId, "earlier message");
    await addGroupMember(chatId, await idOf("user0"), await idOf("user2"));

    expect(await summary("user2", chatId)).toMatchObject({ unread: 0 });
  });

  it("should only let the owner add members", async () => {
    const chatId = await openGroup("Study group", "user0", ["user1"]);
    await expect(addGroupMember(chatId, await idOf("user1"), await idOf("user2"))).rejects.toThrow(
      "Only the owner can add members",
    );
  });

  it("should reject adding someone who is already in the group", async () => {
    const chatId = await openGroup("Study group", "user0", ["user1"]);
    await expect(addGroupMember(chatId, await idOf("user0"), await idOf("user1"))).rejects.toThrow(
      "Already in the group",
    );
  });

  it("should reject chats that are not groups", async () => {
    const chatId = await openChat("user0", "user1");
    await expect(addGroupMember(chatId, await idOf("user0"), await idOf("user2"))).rejects.toThrow(
      "Group not found",
    );
  });
});

describe("removeGroupMember", () => {
  it("should remove the member and their access", async () => {
    const chatId = await openGroup("Study group", "user0", ["user1", "user2"]);
    await removeGroupMember(chatId, await idOf("user0"), await idOf("user2"));

    await expect(enforceChatAccess(chatId, await user("user2"))).rejects.toThrow(
      "is not a member of chat",
    );
    expect(await summary("user2", chatId)).toBeUndefined();
    expect(await membersSeenBy("user0", chatId)).toStrictEqual(["user1"]);
  });

  it("should only let the owner remove members", async () => {
    const chatId = await openGroup("Study group", "user0", ["user1", "user2"]);
    await expect(
      removeGroupMember(chatId, await idOf("user1"), await idOf("user2")),
    ).rejects.toThrow("Only the owner can remove members");
  });

  it("should not let the owner remove themself", async () => {
    const chatId = await openGroup("Study group", "user0", ["user1"]);
    const owner = await idOf("user0");
    await expect(removeGroupMember(chatId, owner, owner)).rejects.toThrow(
      "The owner can leave the group instead",
    );
  });

  it("should reject removing someone who is not in the group", async () => {
    const chatId = await openGroup("Study group", "user0", ["user1"]);
    await expect(
      removeGroupMember(chatId, await idOf("user0"), await idOf("user2")),
    ).rejects.toThrow("Not in the group");
  });
});

describe("leaveGroup", () => {
  it("should remove the player and their access", async () => {
    const chatId = await openGroup("Study group", "user0", ["user1", "user2"]);
    await leaveGroup(chatId, await idOf("user1"));

    await expect(enforceChatAccess(chatId, await user("user1"))).rejects.toThrow(
      "is not a member of chat",
    );
    expect(await summary("user1", chatId)).toBeUndefined();
    expect(await membersSeenBy("user0", chatId)).toStrictEqual(["user2"]);
  });

  it("should pass ownership on when the owner leaves", async () => {
    const chatId = await openGroup("Study group", "user0", ["user1", "user2"]);
    await leaveGroup(chatId, await idOf("user0"));

    // user1 was added next, so they are now the owner
    expect(await summary("user1", chatId)).toMatchObject({ isOwner: true });
    expect(await summary("user2", chatId)).toMatchObject({ isOwner: false });
    await expect(
      addGroupMember(chatId, await idOf("user1"), await idOf("user3")),
    ).resolves.toBeUndefined();
  });

  it("should delete the group when the last member leaves", async () => {
    const chatId = await openGroup("Study group", "user0", ["user1"]);
    await leaveGroup(chatId, await idOf("user0"));
    await leaveGroup(chatId, await idOf("user1"));

    await expect(leaveGroup(chatId, await idOf("user1"))).rejects.toThrow("Group not found");
  });

  it("should not mark a chat read after its group was deleted", async () => {
    const chatId = await openGroup("Study group", "user0", ["user1"]);
    await leaveGroup(chatId, (await user("user0")).userId);
    await leaveGroup(chatId, (await user("user1")).userId);

    await expect(markChatRead(chatId, (await user("user0")).userId)).resolves.toBeNull();
  });

  it("should reject leaving a group the player is not in", async () => {
    const chatId = await openGroup("Study group", "user0", ["user1"]);
    await expect(leaveGroup(chatId, await idOf("user2"))).rejects.toThrow("Not in the group");
  });
});

describe("getGroupMemberIds", () => {
  it("should return a private chat's members", async () => {
    const chatId = await openGroup("Study group", "user0", ["user1"]);
    expect((await getGroupMemberIds(chatId)).sort()).toStrictEqual(
      [await idOf("user0"), await idOf("user1")].sort(),
    );
  });

  it("should return an empty list for a public chat or a missing chat", async () => {
    const { chatId } = await createChat(new Date());
    expect(await getGroupMemberIds(chatId)).toStrictEqual([]);
    expect(await getGroupMemberIds("not-a-chat")).toStrictEqual([]);
  });
});

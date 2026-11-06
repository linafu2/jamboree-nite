import { describe, expect, it } from "vitest";
import { getUserByUsername } from "../../src/services/auth.service.ts";
import {
  addMessageToChat,
  createChat,
  forceChatById,
  getChatMemberIds,
} from "../../src/services/chat.service.ts";
import { createMessage } from "../../src/services/message.service.ts";
import { ChatRepo } from "../../src/repository.ts";

const user = async (username: string) => (await getUserByUsername(username))!;

/** Creates a group chat with the given members */
async function groupChat(usernames: string[]) {
  const { chatId } = await createChat(new Date());
  const members = await Promise.all(usernames.map(async (name) => (await user(name)).userId));
  await ChatRepo.set(chatId, { ...(await ChatRepo.get(chatId)), members });
  return { chatId, members };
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

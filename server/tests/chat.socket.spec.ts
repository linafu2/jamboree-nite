import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import type { AddressInfo } from "node:net";
import { io as connect, type Socket } from "socket.io-client";
import type {
  ChatInfo,
  ClientToServerEvents,
  MessageInfo,
  ReactionEmoji,
  ServerToClientEvents,
} from "@gamenite/shared";
import { httpServer } from "../src/app.ts";
import { getUserByUsername } from "../src/services/auth.service.ts";
import { createPrivateChat } from "../src/services/conversation.service.ts";
import { getPresence } from "../src/services/presence.service.ts";
import { createChat } from "../src/services/chat.service.ts";

type Client = Socket<ServerToClientEvents, ClientToServerEvents>;

// user0 and user1 are friends in the seed data. user3 is in none of the chats here
const auth0 = { username: "user0", password: "pwd0000" };
const auth1 = { username: "user1", password: "pwd1111" };
const auth3 = { username: "user3", password: "pwd3333" };

let url: string;
let clients: Client[] = [];

beforeAll(async () => {
  await new Promise<void>((resolve) => httpServer.listen(0, () => resolve()));
  url = `http://localhost:${(httpServer.address() as AddressInfo).port}`;
});

afterAll(async () => {
  httpServer.closeAllConnections();
  await new Promise<void>((resolve) => httpServer.close(() => resolve()));
});

afterEach(() => {
  for (const client of clients) client.disconnect();
  clients = [];
});

/** Connects a new client to the test server, like a page opening */
async function connectClient(): Promise<Client> {
  const client: Client = connect(url, { transports: ["websocket"], forceNew: true });
  clients.push(client);
  await new Promise<void>((resolve) => client.once("connect", () => resolve()));
  return client;
}

/** Sends an event with any body, including ones the types wouldn't allow */
function send(client: Client, event: keyof ClientToServerEvents, body: unknown) {
  (client as unknown as { emit: (event: string, body: unknown) => void }).emit(event, body);
}

/** The next payload a client gets for an event */
function next(client: Client, event: keyof ServerToClientEvents): Promise<unknown> {
  return new Promise((resolve) => {
    (client as unknown as { once: (event: string, cb: (p: unknown) => void) => void }).once(
      event,
      resolve,
    );
  });
}

/** Whether a client gets an event within a short wait */
function receivesWithin(
  client: Client,
  event: keyof ServerToClientEvents,
  ms = 300,
): Promise<boolean> {
  return Promise.race([
    next(client, event).then(() => true),
    new Promise<boolean>((resolve) => setTimeout(() => resolve(false), ms)),
  ]);
}

/** Waits for something the server does in the background */
async function eventually(check: () => Promise<boolean>) {
  for (let i = 0; i < 50; i += 1) {
    if (await check()) return;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error("Timed out waiting");
}

/** The direct chat between user0 and user1 */
async function directChat(): Promise<string> {
  const user0 = (await getUserByUsername("user0"))!;
  const user1 = (await getUserByUsername("user1"))!;
  return createPrivateChat(user0.userId, user1.userId);
}

/** A game chat with no member list */
async function gameChat(): Promise<string> {
  const { chatId } = await createChat(new Date());
  return chatId;
}

/** Joins a chat and waits until the server confirms it */
async function join(client: Client, auth: object, chatId: string) {
  const joined = next(client, "chatJoined");
  send(client, "chatJoin", { auth, payload: chatId });
  return (await joined) as ChatInfo;
}

describe("Joining and leaving a chat", () => {
  it("sends the chat to the player who joins, and tells the others", async () => {
    const chatId = await directChat();
    const a = await connectClient();
    const b = await connectClient();

    expect(await join(a, auth0, chatId)).toMatchObject({ chatId, messages: [] });
    const otherJoined = next(a, "chatUserJoined");
    await join(b, auth1, chatId);
    expect(await otherJoined).toMatchObject({ chatId, user: { username: "user1" } });
  });

  it("doesn't let someone outside a private chat join it", async () => {
    const chatId = await directChat();
    const outsider = await connectClient();
    const got = receivesWithin(outsider, "chatJoined");
    send(outsider, "chatJoin", { auth: auth3, payload: chatId });
    expect(await got).toBe(false);
  });

  it("tells the others when a player leaves", async () => {
    const chatId = await directChat();
    const a = await connectClient();
    const b = await connectClient();
    await join(a, auth0, chatId);
    await join(b, auth1, chatId);

    const left = next(a, "chatUserLeft");
    send(b, "chatLeave", { auth: auth1, payload: chatId });
    expect(await left).toMatchObject({ chatId, user: { username: "user1" } });
  });

  it("ignores leaving a chat the player never joined", async () => {
    const chatId = await directChat();
    const a = await connectClient();
    const b = await connectClient();
    await join(a, auth0, chatId);

    const got = receivesWithin(a, "chatUserLeft");
    send(b, "chatLeave", { auth: auth1, payload: chatId });
    expect(await got).toBe(false);
  });
});

describe("Sending messages", () => {
  it("delivers a message to everyone in the chat and updates the members' lists", async () => {
    const chatId = await directChat();
    const a = await connectClient();
    const b = await connectClient();
    send(b, "userSubscribe", { auth: auth1, payload: null });
    await join(a, auth0, chatId);
    await join(b, auth1, chatId);

    const toA = next(a, "chatNewMessage");
    const toB = next(b, "chatNewMessage");
    const updated = next(b, "conversationUpdated");
    send(a, "chatSendMessage", { auth: auth0, payload: { chatId, text: "hello" } });

    expect(await toB).toMatchObject({
      chatId,
      message: { text: "hello", createdBy: { username: "user0" } },
    });
    await toA;
    expect(await updated).toStrictEqual({ chatId });
  });

  it("refuses messages from outside the chat, or with the wrong password", async () => {
    const chatId = await directChat();
    const a = await connectClient();
    const outsider = await connectClient();
    await join(a, auth0, chatId);

    const got = receivesWithin(a, "chatNewMessage");
    send(outsider, "chatSendMessage", { auth: auth3, payload: { chatId, text: "let me in" } });
    send(outsider, "chatSendMessage", {
      auth: { ...auth1, password: "wrong" },
      payload: { chatId, text: "it's me" },
    });
    expect(await got).toBe(false);
  });
});

describe("Reading a chat", () => {
  it("tells the chat how much the reader has read, and updates the reader's other pages", async () => {
    const chatId = await directChat();
    const a = await connectClient();
    const b = await connectClient();
    send(b, "userSubscribe", { auth: auth1, payload: null });
    await join(a, auth0, chatId);
    await join(b, auth1, chatId);
    const delivered = next(b, "chatNewMessage");
    send(a, "chatSendMessage", { auth: auth0, payload: { chatId, text: "read me" } });
    await delivered;

    const readUpdate = next(a, "chatReadUpdate");
    const updated = next(b, "conversationUpdated");
    send(b, "chatRead", { auth: auth1, payload: chatId });
    expect(await readUpdate).toStrictEqual({ chatId, username: "user1", readCount: 1 });
    await updated;
  });

  it("ignores reading a chat the player isn't in", async () => {
    const chatId = await directChat();
    const a = await connectClient();
    const outsider = await connectClient();
    await join(a, auth0, chatId);

    const got = receivesWithin(a, "chatReadUpdate");
    send(outsider, "chatRead", { auth: auth3, payload: chatId });
    expect(await got).toBe(false);
  });
});

/** Sends a message to a chat both players are in, and returns its id */
async function sendText(sender: Client, receiver: Client, auth: object, chatId: string) {
  const delivered = next(receiver, "chatNewMessage");
  send(sender, "chatSendMessage", { auth, payload: { chatId, text: "react to me" } });
  const { message } = (await delivered) as { message: MessageInfo };
  return message.messageId;
}

/**
 * Reacts to a message and returns the message as everyone in the chat is told about it. Both
 * players are told every time, so each is waited for, or an unread update would be mistaken for
 * the answer to the next reaction.
 */
async function react(
  reactor: Client,
  other: Client,
  auth: object,
  chatId: string,
  messageId: string,
  emoji: ReactionEmoji,
): Promise<MessageInfo> {
  const toReactor = next(reactor, "chatMessageUpdated");
  const toOther = next(other, "chatMessageUpdated");
  send(reactor, "chatReact", { auth, payload: { chatId, messageId, emoji } });
  const { message } = (await toReactor) as { chatId: string; message: MessageInfo };
  expect(await toOther).toMatchObject({ chatId, message: { messageId } });
  return message;
}

/** Each reaction as a pair of the emoji and who reacted with it */
const summarize = (message: MessageInfo) =>
  (message.reactions ?? []).map((r) => [r.emoji, r.users.map((u) => u.username)]);

describe("Reacting to a message", () => {
  it("adds a reaction and tells everyone in the chat, and a second one takes it away", async () => {
    const chatId = await directChat();
    const a = await connectClient();
    const b = await connectClient();
    await join(a, auth0, chatId);
    await join(b, auth1, chatId);
    const messageId = await sendText(a, b, auth0, chatId);

    const added = await react(b, a, auth1, chatId, messageId, "👍");
    expect(summarize(added)).toStrictEqual([["👍", ["user1"]]]);

    const removed = await react(b, a, auth1, chatId, messageId, "👍");
    expect(removed.reactions).toBeUndefined();
  });

  it("keeps each player's reactions apart, in the order of the emoji", async () => {
    const chatId = await directChat();
    const a = await connectClient();
    const b = await connectClient();
    await join(a, auth0, chatId);
    await join(b, auth1, chatId);
    const messageId = await sendText(a, b, auth0, chatId);

    await react(a, b, auth0, chatId, messageId, "🎉");
    await react(b, a, auth1, chatId, messageId, "👍");
    const both = await react(a, b, auth0, chatId, messageId, "👍");
    expect(summarize(both)).toStrictEqual([
      ["👍", ["user1", "user0"]],
      ["🎉", ["user0"]],
    ]);

    // One player taking theirs back leaves the other's
    const oneLeft = await react(b, a, auth1, chatId, messageId, "👍");
    expect(summarize(oneLeft)).toStrictEqual([
      ["👍", ["user0"]],
      ["🎉", ["user0"]],
    ]);
  });

  it("refuses reactions from outside the chat, to other chats' messages, or with an unknown emoji", async () => {
    const chatId = await directChat();
    const a = await connectClient();
    const b = await connectClient();
    const outsider = await connectClient();
    await join(a, auth0, chatId);
    await join(b, auth1, chatId);
    const messageId = await sendText(a, b, auth0, chatId);

    const got = receivesWithin(a, "chatMessageUpdated");
    send(outsider, "chatReact", { auth: auth3, payload: { chatId, messageId, emoji: "👍" } });
    send(b, "chatReact", {
      auth: auth1,
      payload: { chatId, messageId: "not-a-message", emoji: "👍" },
    });
    send(b, "chatReact", { auth: auth1, payload: { chatId, messageId, emoji: "🙈" } });
    expect(await got).toBe(false);
  });
});

describe("Subscribing to a player's chat list", () => {
  it("does nothing for someone who cannot prove who they are", async () => {
    const chatId = await directChat();
    const a = await connectClient();
    const b = await connectClient();
    send(b, "userSubscribe", { auth: { ...auth1, password: "wrong" }, payload: null });
    await join(a, auth0, chatId);

    const listUpdate = receivesWithin(b, "conversationUpdated");
    send(a, "chatSendMessage", { auth: auth0, payload: { chatId, text: "hello" } });
    expect(await listUpdate).toBe(false);
  });
});

describe("Socket connections", () => {
  it("ignores a message with no credentials", async () => {
    const a = await connectClient();
    const got = receivesWithin(a, "chatJoined");
    send(a, "chatJoin", "not an object");
    expect(await got).toBe(false);
  });

  it("counts a page as connected until it disconnects", async () => {
    const user0 = (await getUserByUsername("user0"))!;
    const a = await connectClient();
    send(a, "presenceActive", { auth: auth0, payload: null });
    await eventually(async () => (await getPresence(user0.userId)).connected);

    a.disconnect();
    await eventually(async () => !(await getPresence(user0.userId)).connected);
  });
});

describe("Public chats, like a game's", () => {
  it("delivers messages without touching anyone's chat list", async () => {
    const chatId = await gameChat();
    const a = await connectClient();
    const b = await connectClient();
    send(b, "userSubscribe", { auth: auth1, payload: null });
    await join(a, auth0, chatId);
    await join(b, auth1, chatId);

    const toB = next(b, "chatNewMessage");
    const listUpdate = receivesWithin(b, "conversationUpdated");
    send(a, "chatSendMessage", { auth: auth0, payload: { chatId, text: "gg" } });

    expect(await toB).toMatchObject({ chatId, message: { text: "gg" } });
    expect(await listUpdate).toBe(false);
  });

  it("ignores marking a public chat read, since it has no read counts", async () => {
    const chatId = await gameChat();
    const a = await connectClient();
    const b = await connectClient();
    send(b, "userSubscribe", { auth: auth1, payload: null });
    await join(a, auth0, chatId);
    await join(b, auth1, chatId);

    const readUpdate = receivesWithin(a, "chatReadUpdate");
    const listUpdate = receivesWithin(b, "conversationUpdated");
    send(b, "chatRead", { auth: auth1, payload: chatId });
    expect(await readUpdate).toBe(false);
    expect(await listUpdate).toBe(false);
  });
});

import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import type { AddressInfo } from "node:net";
import supertest from "supertest";
import { io as connect, type Socket } from "socket.io-client";
import type {
  ChatInfo,
  ChatNewMessagePayload,
  ClientToServerEvents,
  ServerToClientEvents,
  TournamentChatInfo,
} from "@gamenite/shared";
import { app, httpServer } from "../src/app.ts";
import { TournamentRepo } from "../src/repository.ts";
import { getUserByUsername } from "../src/services/auth.service.ts";
import { censorBannedWords } from "../src/services/tournamentChat.service.ts";

type Client = Socket<ServerToClientEvents, ClientToServerEvents>;

const host = { username: "user0", password: "pwd0000" };
const player = { username: "user2", password: "pwd2222" };
const banned = { username: "user3", password: "pwd3333" };
const viewer = { username: "user4", password: "pwd4444" };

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

async function connectClient(): Promise<Client> {
  const client: Client = connect(url, { transports: ["websocket"], forceNew: true });
  clients.push(client);
  await new Promise<void>((resolve) => client.once("connect", () => resolve()));
  return client;
}

function send(client: Client, event: keyof ClientToServerEvents, body: unknown) {
  (client as unknown as { emit: (event: string, body: unknown) => void }).emit(event, body);
}

function next<T>(client: Client, event: keyof ServerToClientEvents): Promise<T> {
  return new Promise((resolve) => {
    (client as unknown as { once: (event: string, cb: (p: T) => void) => void }).once(
      event,
      resolve,
    );
  });
}

function receivesWithin(client: Client, event: keyof ServerToClientEvents, ms = 300) {
  return Promise.race([
    next(client, event).then(() => true),
    new Promise<boolean>((resolve) => setTimeout(() => resolve(false), ms)),
  ]);
}

/**
 * A started tournament hosted by user0, with user2 as a contestant and user3
 * banned, whose banned words are "boo" and "bad apple"
 */
async function startedTournament(bannedWordLimit: number | null = 3): Promise<string> {
  const userId = async (username: string) => (await getUserByUsername(username))!.userId;
  const now = new Date();
  return TournamentRepo.add({
    tournamentName: "Chat Night",
    description: "",
    rules: "",
    createdBy: await userId("user0"),
    createdAt: now.toISOString(),
    host: await userId("user0"),
    participants: [
      { userId: await userId("user2"), status: "accepted" },
      { userId: await userId("user3"), status: "banned" },
    ],
    roundRobin: true,
    bracket: false,
    bannedWords: ["boo", "bad apple"],
    ...(bannedWordLimit !== null && { bannedWordLimit }),
    kickOut: false,
    gameRoundCount: 10,
    capacity: 8,
    date: new Date(now.getTime() - 60_000).toISOString(),
  });
}

function getChat(tournamentId: string, auth: object) {
  return supertest(app).post(`/api/tournament/${tournamentId}/chat`).send({ auth, payload: {} });
}

async function joinChat(client: Client, auth: object, chatId: string) {
  const joined = next<ChatInfo>(client, "chatJoined");
  send(client, "chatJoin", { auth, payload: chatId });
  return joined;
}

describe("censorBannedWords", () => {
  it("hides whole banned words and phrases, ignoring case, and counts them", () => {
    expect(censorBannedWords("Boo! booking a BAD APPLE, boo", ["boo", "bad apple"])).toEqual({
      text: "***! booking a *********, ***",
      count: 3,
    });
  });

  it("leaves a message without banned words alone", () => {
    expect(censorBannedWords("hello there", ["boo"])).toEqual({ text: "hello there", count: 0 });
    expect(censorBannedWords("boo", [])).toEqual({ text: "boo", count: 0 });
  });

  it("treats a banned word's special characters literally", () => {
    expect(censorBannedWords("a.b axb", ["a.b"])).toEqual({ text: "*** axb", count: 1 });
  });
});

describe("A tournament's live lobby chat", () => {
  it("gives everyone but banned players the same chat", async () => {
    const tournamentId = await startedTournament();
    const first = await getChat(tournamentId, player);
    expect(first.status).toBe(200);
    expect(first.body).toMatchObject({
      tournamentId,
      strikes: 0,
      bannedWordLimit: 3,
      chatBanned: false,
    });
    const forViewer = await getChat(tournamentId, viewer);
    expect((forViewer.body as TournamentChatInfo).chatId).toBe(
      (first.body as TournamentChatInfo).chatId,
    );

    const forBanned = await getChat(tournamentId, banned);
    expect(forBanned.status).toBe(400);
    expect(forBanned.body).toEqual({ error: "You are banned from this tournament" });
    expect((await getChat("nope", player)).status).toBe(404);
  });

  it("doesn't let banned players join it or send to it", async () => {
    const tournamentId = await startedTournament();
    const { chatId } = (await getChat(tournamentId, player)).body as TournamentChatInfo;
    const watcher = await connectClient();
    await joinChat(watcher, player, chatId);

    const outsider = await connectClient();
    const joined = receivesWithin(outsider, "chatJoined");
    send(outsider, "chatJoin", { auth: banned, payload: chatId });
    expect(await joined).toBe(false);

    const got = receivesWithin(watcher, "chatNewMessage");
    send(outsider, "chatSendMessage", { auth: banned, payload: { chatId, text: "hi" } });
    expect(await got).toBe(false);
  });

  it("hides banned words and bans a player from chat once they reach the limit", async () => {
    const tournamentId = await startedTournament(3);
    const { chatId } = (await getChat(tournamentId, player)).body as TournamentChatInfo;
    const sender = await connectClient();
    const watcher = await connectClient();
    await joinChat(sender, player, chatId);
    await joinChat(watcher, viewer, chatId);

    // A clean message goes through unchanged, with no update
    let message = next<ChatNewMessagePayload>(watcher, "chatNewMessage");
    const noUpdate = receivesWithin(sender, "tournamentChatUpdated");
    send(sender, "chatSendMessage", { auth: player, payload: { chatId, text: "good luck" } });
    expect((await message).message.text).toBe("good luck");
    expect(await noUpdate).toBe(false);

    // Each banned word counts
    message = next<ChatNewMessagePayload>(watcher, "chatNewMessage");
    let update = next<TournamentChatInfo>(sender, "tournamentChatUpdated");
    send(sender, "chatSendMessage", { auth: player, payload: { chatId, text: "boo, BOO" } });
    expect((await message).message.text).toBe("***, ***");
    expect(await update).toMatchObject({ strikes: 2, chatBanned: false });

    // The message that reaches the limit is still sent, hidden
    message = next<ChatNewMessagePayload>(watcher, "chatNewMessage");
    update = next<TournamentChatInfo>(sender, "tournamentChatUpdated");
    send(sender, "chatSendMessage", { auth: player, payload: { chatId, text: "a bad apple" } });
    expect((await message).message.text).toBe("a *********");
    expect(await update).toMatchObject({ strikes: 3, chatBanned: true });

    // After that, nothing they send goes through, and they're told why
    const blocked = receivesWithin(watcher, "chatNewMessage");
    update = next<TournamentChatInfo>(sender, "tournamentChatUpdated");
    send(sender, "chatSendMessage", { auth: player, payload: { chatId, text: "sorry" } });
    expect(await blocked).toBe(false);
    expect(await update).toMatchObject({ strikes: 3, chatBanned: true });
    expect((await getChat(tournamentId, player)).body).toMatchObject({ chatBanned: true });

    // Others can still chat, and the chat-banned player can still read
    const stillReads = next<ChatNewMessagePayload>(sender, "chatNewMessage");
    send(watcher, "chatSendMessage", { auth: viewer, payload: { chatId, text: "gg" } });
    expect((await stillReads).message.text).toBe("gg");
  });

  it("hides banned words without banning anyone when there is no limit", async () => {
    const tournamentId = await startedTournament(null);
    const { chatId, bannedWordLimit } = (await getChat(tournamentId, player))
      .body as TournamentChatInfo;
    expect(bannedWordLimit).toBeUndefined();
    const sender = await connectClient();
    await joinChat(sender, player, chatId);
    for (let i = 0; i < 5; i += 1) {
      const message = next<ChatNewMessagePayload>(sender, "chatNewMessage");
      send(sender, "chatSendMessage", { auth: player, payload: { chatId, text: "boo" } });
      expect((await message).message.text).toBe("***");
    }
    expect((await getChat(tournamentId, player)).body).toMatchObject({
      strikes: 5,
      chatBanned: false,
    });
  });

  it("still lets the host chat in it", async () => {
    const tournamentId = await startedTournament();
    const { chatId } = (await getChat(tournamentId, host)).body as TournamentChatInfo;
    const client = await connectClient();
    await joinChat(client, host, chatId);
    const message = next<ChatNewMessagePayload>(client, "chatNewMessage");
    send(client, "chatSendMessage", { auth: host, payload: { chatId, text: "welcome" } });
    expect((await message).message.text).toBe("welcome");
  });
});

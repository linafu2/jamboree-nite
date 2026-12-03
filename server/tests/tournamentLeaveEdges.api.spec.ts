import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import supertest from "supertest";
import type { NotificationInfo, TournamentCreatePayload, TournamentInfo } from "@gamenite/shared";
import { app } from "../src/app.ts";
import { setSocketServer } from "../src/realtime.ts";
import {
  ChatRepo,
  MessageRepo,
  NotificationRepo,
  TournamentRepo,
  TournamentWaitlistChatRepo,
} from "../src/repository.ts";
import { getUserByUsername } from "../src/services/auth.service.ts";
import { type GameServer } from "../src/types.ts";

const host = { username: "user0", password: "pwd0000" };
const coHost = { username: "user1", password: "pwd1111" };
const auth2 = { username: "user2", password: "pwd2222" };
const auth3 = { username: "user3", password: "pwd3333" };
const auth4 = { username: "user4", password: "pwd4444" };
const auth5 = { username: "user5", password: "pwd5555" };
const MINUTE = 60 * 1000;

beforeEach(() => {
  setSocketServer({
    to: () => ({ emit: () => {} }),
    in: () => ({ socketsLeave: () => {} }),
  } as unknown as GameServer);
});

afterEach(() => {
  vi.restoreAllMocks();
});

/** Sends a request to a tournament route */
function post(path: string, auth: object, payload: object = {}) {
  return supertest(app).post(`/api/tournament/${path}`).send({ auth, payload });
}

/** Creates a tournament for `capacity` players hosted by user0, with user1 as cohost if asked */
async function hostTournament(capacity: number, withCoHost = true): Promise<string> {
  const payload: TournamentCreatePayload = {
    tournamentName: "Edge Cup",
    description: "",
    rules: "",
    ...(withCoHost ? { coHost: "user1" } : {}),
    invited: [],
    roundRobin: true,
    bracket: false,
    bannedWords: [],
    kickOut: false,
    roundCount: 3,
    gameRoundCount: 10,
    capacity,
    date: new Date(Date.now() + 7 * 24 * 60 * MINUTE).toISOString(),
  };
  const response = await post("create", host, payload);
  expect(response.status, JSON.stringify(response.body)).toBe(200);
  return (response.body as TournamentInfo).tournamentId;
}

/** Sends a player an invite and has them join with it */
async function inviteAndJoin(id: string, auth: { username: string }) {
  await post("invite/create", host, {
    tournamentId: id,
    audience: { kind: "user", username: auth.username },
  });
  expect((await post(`${id}/join`, auth)).status).toBe(200);
}

/** Loads a tournament the way the lobby does */
async function load(id: string): Promise<TournamentInfo> {
  return (await supertest(app).get(`/api/tournament/${id}`)).body as TournamentInfo;
}

/** Moves a tournament's start time to `ms` from now, then loads it so its lineup fills */
async function startsIn(id: string, ms: number) {
  const record = await TournamentRepo.get(id);
  await TournamentRepo.set(id, { ...record, date: new Date(Date.now() + ms).toISOString() });
  await load(id);
}

/** Stores a tournament again without its bot count, as tournaments from before bots were counted */
async function forgetBotCount(id: string) {
  const { botCount: _botCount, ...record } = await TournamentRepo.get(id);
  await TournamentRepo.set(id, record);
}

/** The id of a seeded user */
async function idOf(username: string): Promise<string> {
  return (await getUserByUsername(username))!.userId;
}

/** A player's notifications */
async function notificationsOf(auth: object): Promise<NotificationInfo[]> {
  return (await supertest(app).post("/api/notification/list").send({ auth, payload: {} }))
    .body as NotificationInfo[];
}

/** The id of the group chat the hosts have with one waitlisted player */
async function waitlistChatOf(id: string, username: string): Promise<string> {
  return (await TournamentWaitlistChatRepo.get(`${id}:${await idOf(username)}`)).chatId;
}

/** The pending leave request of a player */
async function requestOf(id: string, username: string) {
  const request = (await load(id)).leaveRequests.find(({ user }) => user.username === username);
  return request!;
}

/**
 * A full tournament for two whose lineup has locked: user2 and user3 are the
 * contestants, and user4 then user5 are on the waitlist
 */
async function lockedWithWaitlist(withCoHost = true): Promise<string> {
  const id = await hostTournament(2, withCoHost);
  await inviteAndJoin(id, auth2);
  await inviteAndJoin(id, auth3);
  await post(`${id}/waitlist`, auth4);
  await post(`${id}/waitlist`, auth5);
  await startsIn(id, 10 * MINUTE);
  return id;
}

describe("A tournament with no cohost", () => {
  it("makes waitlist chats and notifies only the host when a contestant asks to leave", async () => {
    const id = await lockedWithWaitlist(false);
    const response = await post(`${id}/leave-request`, auth2);
    expect(response.status, JSON.stringify(response.body)).toBe(200);

    const hostId = await idOf("user0");
    const chat = await ChatRepo.get(await waitlistChatOf(id, "user4"));
    expect(chat.members?.toSorted()).toEqual([hostId, await idOf("user4")].toSorted());

    expect((await notificationsOf(host)).map(({ kind }) => kind)).toContain(
      "tournamentLeaveRequested",
    );
    // There is no cohost to tell
    expect((await notificationsOf(coHost)).map(({ kind }) => kind)).not.toContain(
      "tournamentLeaveRequested",
    );
  });
});

describe("Waitlist chats that have changed", () => {
  it("makes a new chat when a stored one no longer has the player in it", async () => {
    const id = await lockedWithWaitlist();
    await post(`${id}/leave-request`, auth2);
    const staleChatId = await waitlistChatOf(id, "user4");
    const user4 = await idOf("user4");
    const chat = await ChatRepo.get(staleChatId);
    await ChatRepo.set(staleChatId, {
      ...chat,
      members: chat.members!.filter((member) => member !== user4),
    });

    await post(`${id}/leave-request`, auth3);
    const freshChatId = await waitlistChatOf(id, "user4");
    expect(freshChatId).not.toBe(staleChatId);
    expect((await ChatRepo.get(freshChatId)).members).toContain(user4);
    const [offer] = await MessageRepo.getMany((await ChatRepo.get(freshChatId)).messages);
    expect(offer.tournamentSpot).toMatchObject({ forUserId: user4 });
    // The other waitlisted player's chat is still the one they had
    expect((await ChatRepo.get(await waitlistChatOf(id, "user5"))).messages).toHaveLength(2);
  });

  it("makes a new chat when a stored one is gone", async () => {
    const id = await lockedWithWaitlist();
    await post(`${id}/leave-request`, auth2);
    const goneChatId = await waitlistChatOf(id, "user5");
    await ChatRepo.delete(goneChatId);

    const response = await post(`${id}/leave-request`, auth3);
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    const chatId = await waitlistChatOf(id, "user5");
    expect(chatId).not.toBe(goneChatId);
    expect((await ChatRepo.get(chatId)).messages).toHaveLength(1);
  });

  it("doesn't make chats, or fail, to tell waitlisted players a spot is gone", async () => {
    const id = await lockedWithWaitlist();
    await post(`${id}/leave-request`, auth2);
    const { requestId } = await requestOf(id, "user2");
    // user4 never got the offer's chat, and user5's chat has vanished
    await TournamentWaitlistChatRepo.delete(`${id}:${await idOf("user4")}`);
    await ChatRepo.delete(await waitlistChatOf(id, "user5"));

    const response = await post(`${id}/leave-request/cancel`, auth2, { requestId });
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    expect((response.body as { tournament: TournamentInfo }).tournament.leaveRequests).toEqual([]);
    expect(await TournamentWaitlistChatRepo.find(`${id}:${await idOf("user4")}`)).toBeNull();
  });
});

describe("Several spots open at once", () => {
  it("keeps other requests when one gets an interested player or a replacement", async () => {
    const id = await lockedWithWaitlist();
    await post(`${id}/leave-request`, auth2);
    await post(`${id}/leave-request`, auth3);
    const first = await requestOf(id, "user2");
    const second = await requestOf(id, "user3");

    // user4 is interested in the second spot only; the first request is left alone
    const interest = await post(`${id}/leave-request/interest`, auth4, {
      requestId: second.requestId,
    });
    expect(interest.status, JSON.stringify(interest.body)).toBe(200);
    const requests = (interest.body as { tournament: TournamentInfo }).tournament.leaveRequests;
    expect(requests.find(({ requestId }) => requestId === first.requestId)!.interested).toEqual([]);
    expect(
      requests
        .find(({ requestId }) => requestId === second.requestId)!
        .interested.map(({ username }) => username),
    ).toEqual(["user4"]);

    // Electing user4 for the first spot makes them a contestant, so they are
    // no longer interested in the second
    const elected = await post(`${id}/leave-request/elect`, host, {
      requestId: first.requestId,
      username: "user4",
    });
    expect(elected.status, JSON.stringify(elected.body)).toBe(200);
    const after = (elected.body as { tournament: TournamentInfo }).tournament;
    expect(after.leaveRequests.map(({ user }) => user.username)).toEqual(["user3"]);
    expect(after.leaveRequests[0].interested).toEqual([]);
    expect(after.participants.find(({ user }) => user.username === "user4")!.status).toBe(
      "accepted",
    );
  });
});

describe("Tournaments without a bot count", () => {
  it("counts the first bot when a contestant leaves with an empty waitlist", async () => {
    const id = await hostTournament(2);
    await inviteAndJoin(id, auth2);
    await inviteAndJoin(id, auth3);
    await startsIn(id, -MINUTE);
    await forgetBotCount(id);

    const response = await post(`${id}/leave-request`, auth2);
    expect(response.body).toMatchObject({ replacedByBot: true });
    expect((await load(id)).botCount).toBe(1);
  });

  it("counts the first bot when a host gives a spot to one", async () => {
    const id = await lockedWithWaitlist();
    await forgetBotCount(id);
    await post(`${id}/leave-request`, auth2);
    const { requestId } = await requestOf(id, "user2");

    const response = await post(`${id}/leave-request/bot`, coHost, { requestId });
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    expect((await load(id)).botCount).toBe(1);
  });
});

describe("Leave notifications that fail", () => {
  it("still gives the spot to a bot, and logs, if the player can't be told", async () => {
    const id = await hostTournament(2);
    await inviteAndJoin(id, auth2);
    await inviteAndJoin(id, auth3);
    await startsIn(id, -MINUTE);
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(NotificationRepo, "add").mockRejectedValueOnce(new Error("disk full"));

    const response = await post(`${id}/leave-request`, auth2);
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    expect(response.body).toMatchObject({ replacedByBot: true });
    expect(log).toHaveBeenCalledWith(
      "ERR! couldn't send tournamentReplacedByBot notifications: Error: disk full",
    );
    expect((await load(id)).botCount).toBe(1);
    expect((await notificationsOf(auth2)).map(({ kind }) => kind)).not.toContain(
      "tournamentReplacedByBot",
    );
  });
});

import { beforeEach, describe, expect, it } from "vitest";
import supertest from "supertest";
import type {
  NotificationInfo,
  ParticipantStatus,
  TournamentCreatePayload,
  TournamentInfo,
} from "@gamenite/shared";
import { app } from "../src/app.ts";
import { setSocketServer } from "../src/realtime.ts";
import {
  ChatRepo,
  ConversationRepo,
  MessageRepo,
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

/** Every socket event sent during a test, and the room it went to */
let emitted: { room: string; event: string; payload: unknown }[];

beforeEach(() => {
  emitted = [];
  setSocketServer({
    to: (room: string) => ({
      emit: (event: string, payload: unknown) => emitted.push({ room, event, payload }),
    }),
    in: () => ({ socketsLeave: () => {} }),
  } as unknown as GameServer);
});

/** Sends a request to a tournament route */
function post(path: string, auth: object, payload: object = {}) {
  return supertest(app).post(`/api/tournament/${path}`).send({ auth, payload });
}

/** Creates a tournament for `capacity` players, hosted by user0 with user1 as cohost */
async function hostTournament(capacity: number): Promise<string> {
  const payload: TournamentCreatePayload = {
    tournamentName: "Swap Cup",
    description: "",
    rules: "",
    coHost: "user1",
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
  return ((await post("create", host, payload)).body as TournamentInfo).tournamentId;
}

/** Sends a player an invite and has them join with it */
async function inviteAndJoin(id: string, auth: { username: string }) {
  await post("invite/create", host, {
    tournamentId: id,
    audience: { kind: "user", username: auth.username },
  });
  expect((await post(`${id}/join`, auth)).status).toBe(200);
}

/** Moves a tournament's start time to `ms` from now, then loads it so its lineup fills */
async function startsIn(id: string, ms: number) {
  const record = await TournamentRepo.get(id);
  await TournamentRepo.set(id, { ...record, date: new Date(Date.now() + ms).toISOString() });
  await load(id);
}

/** Loads a tournament the way the lobby does */
async function load(id: string): Promise<TournamentInfo> {
  return (await supertest(app).get(`/api/tournament/${id}`)).body as TournamentInfo;
}

/** A player's status in a tournament, if they have one */
function statusOf(tournament: TournamentInfo, username: string): ParticipantStatus | undefined {
  return tournament.participants.find(({ user }) => user.username === username)?.status;
}

/** A player's notifications */
async function notificationsOf(auth: object): Promise<NotificationInfo[]> {
  return (await supertest(app).post("/api/notification/list").send({ auth, payload: {} }))
    .body as NotificationInfo[];
}

/** The id of a seeded user */
async function idOf(username: string): Promise<string> {
  return (await getUserByUsername(username))!.userId;
}

/** The group chat a tournament's hosts have with one waitlisted player, if there is one */
async function waitlistChatOf(id: string, username: string): Promise<string | undefined> {
  return (await TournamentWaitlistChatRepo.find(`${id}:${await idOf(username)}`))?.chatId;
}

/** The messages in a chat, oldest first */
async function messagesIn(chatId: string) {
  const chat = await ChatRepo.get(chatId);
  return MessageRepo.getMany(chat.messages);
}

/**
 * A full tournament for two whose lineup has locked: user2 and user3 are the
 * contestants, and user4 then user5 are on the waitlist
 */
async function lockedWithWaitlist(): Promise<string> {
  const id = await hostTournament(2);
  await inviteAndJoin(id, auth2);
  await inviteAndJoin(id, auth3);
  await post(`${id}/waitlist`, auth4);
  await post(`${id}/waitlist`, auth5);
  await startsIn(id, 10 * MINUTE);
  return id;
}

/** The pending leave request of a player */
async function requestOf(id: string, username: string): Promise<string> {
  const request = (await load(id)).leaveRequests.find(({ user }) => user.username === username);
  return request!.requestId;
}

describe("Leaving before the lineup locks", () => {
  it("is direct, and asking to leave isn't needed", async () => {
    const id = await hostTournament(4);
    await inviteAndJoin(id, auth2);
    expect((await post(`${id}/leave-request`, auth2)).body).toEqual({
      error: "You can still leave the tournament directly",
    });
    const res = await post(`${id}/leave`, auth2);
    expect(statusOf(res.body as TournamentInfo, "user2")).toBeUndefined();
  });
});

describe("Once the lineup has locked", () => {
  it("contestants can't leave directly", async () => {
    const id = await lockedWithWaitlist();
    expect((await post(`${id}/leave`, auth2)).body).toEqual({
      error: "This tournament is about to begin, so the lineup is final",
    });
  });

  it("the waitlist can't be joined, but can be left", async () => {
    const id = await lockedWithWaitlist();
    expect((await post(`${id}/waitlist`, host)).status).toBe(400);
    const res = await post(`${id}/leave`, auth5);
    expect(statusOf(res.body as TournamentInfo, "user5")).toBeUndefined();
  });

  it("fills open spots with bots when the tournament starts", async () => {
    const id = await hostTournament(4);
    await inviteAndJoin(id, auth2);
    await startsIn(id, -MINUTE);
    expect((await load(id)).botCount).toBe(3);
    // Everyone watching the lobby is told
    expect(emitted).toContainEqual(
      expect.objectContaining({ room: `tournament:${id}`, event: "tournamentUpdated" }),
    );
  });
});

describe("Asking to leave", () => {
  it("gives the spot to a bot at once when the waitlist is empty", async () => {
    const id = await hostTournament(2);
    await inviteAndJoin(id, auth2);
    await inviteAndJoin(id, auth3);
    await startsIn(id, -MINUTE);

    const res = await post(`${id}/leave-request`, auth2);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ replacedByBot: true });
    const tournament = await load(id);
    expect(statusOf(tournament, "user2")).toBeUndefined();
    expect(tournament.botCount).toBe(1);
    expect(tournament.leaveRequests).toEqual([]);
    expect((await notificationsOf(auth2)).map(({ kind }) => kind)).toContain(
      "tournamentReplacedByBot",
    );
  });

  it("offers the spot to each waitlisted player in their own group chat with the hosts", async () => {
    const id = await lockedWithWaitlist();
    const res = await post(`${id}/leave-request`, auth2);
    expect(res.body).not.toHaveProperty("replacedByBot");
    const [request] = (res.body as { tournament: TournamentInfo }).tournament.leaveRequests;
    expect(request).toMatchObject({ user: { username: "user2" }, interested: [] });

    for (const username of ["user4", "user5"]) {
      const chatId = (await waitlistChatOf(id, username))!;
      expect((await ChatRepo.get(chatId)).members?.toSorted()).toEqual(
        (await Promise.all(["user0", "user1", username].map(idOf))).toSorted(),
      );
      const [offer] = await messagesIn(chatId);
      expect(offer).toMatchObject({
        automated: true,
        createdBy: await idOf("user0"),
        tournamentSpot: {
          tournamentId: id,
          requestId: request.requestId,
          forUserId: await idOf(username),
        },
      });
      expect(offer.text).toContain("asked to leave");
    }
    // The hosts are told, and the contestant still plays until replaced
    for (const auth of [host, coHost]) {
      expect((await notificationsOf(auth)).map(({ kind }) => kind)).toContain(
        "tournamentLeaveRequested",
      );
    }
    expect(statusOf(await load(id), "user2")).toBe("accepted");
  });

  it("reuses each waitlisted player's chat for later spots", async () => {
    const id = await lockedWithWaitlist();
    await post(`${id}/leave-request`, auth2);
    const chatId = await waitlistChatOf(id, "user4");
    const conversations = (await ConversationRepo.getAllKeys()).length;

    await post(`${id}/leave-request`, auth3);
    expect(await waitlistChatOf(id, "user4")).toBe(chatId);
    expect((await ConversationRepo.getAllKeys()).length).toBe(conversations);
    expect(await messagesIn(chatId!)).toHaveLength(2);
  });

  it("allows one pending request per player, and only from contestants", async () => {
    const id = await lockedWithWaitlist();
    await post(`${id}/leave-request`, auth2);
    expect((await post(`${id}/leave-request`, auth2)).body).toEqual({
      error: "You have already asked to leave",
    });
    expect((await post(`${id}/leave-request`, host)).body).toEqual({
      error: "You are hosting this tournament",
    });
    expect((await post(`${id}/leave-request`, coHost)).body).toEqual({
      error: "You are hosting this tournament",
    });
    expect((await post(`${id}/leave-request`, auth4)).body).toEqual({
      error: "Only contestants can ask to leave",
    });
  });
});

describe("Cancelling a request to leave", () => {
  it("is only for the player who asked, and tells the waitlist", async () => {
    const id = await lockedWithWaitlist();
    await post(`${id}/leave-request`, auth2);
    const requestId = await requestOf(id, "user2");

    for (const auth of [auth3, host]) {
      expect((await post(`${id}/leave-request/cancel`, auth, { requestId })).body).toEqual({
        error: "Only the player who asked to leave can cancel the request",
      });
    }
    const res = await post(`${id}/leave-request/cancel`, auth2, { requestId });
    expect(res.status).toBe(200);
    expect((await load(id)).leaveRequests).toEqual([]);
    const messages = await messagesIn((await waitlistChatOf(id, "user4"))!);
    expect(messages.at(-1)!.text).toContain("no longer available");
  });
});

describe("Saying you're interested", () => {
  it("shows the hosts who is interested, and is only for the waitlist", async () => {
    const id = await lockedWithWaitlist();
    await post(`${id}/leave-request`, auth2);
    const requestId = await requestOf(id, "user2");

    const res = await post(`${id}/leave-request/interest`, auth5, { requestId });
    expect(res.status).toBe(200);
    // Saying it twice changes nothing
    await post(`${id}/leave-request/interest`, auth5, { requestId });
    const [request] = (await load(id)).leaveRequests;
    expect(request.interested.map(({ username }) => username)).toEqual(["user5"]);
    const messages = await messagesIn((await waitlistChatOf(id, "user5"))!);
    expect(messages.at(-1)).toMatchObject({ createdBy: await idOf("user5"), automated: true });

    expect((await post(`${id}/leave-request/interest`, auth3, { requestId })).body).toEqual({
      error: "Only players on the waitlist can take this spot",
    });
  });

  it("is dropped when the player leaves the waitlist", async () => {
    const id = await lockedWithWaitlist();
    await post(`${id}/leave-request`, auth2);
    const requestId = await requestOf(id, "user2");
    await post(`${id}/leave-request/interest`, auth4, { requestId });
    await post(`${id}/leave`, auth4);
    expect((await load(id)).leaveRequests[0].interested).toEqual([]);
  });
});

describe("Electing a replacement", () => {
  it("swaps the players, tells them both, and tells the rest of the waitlist", async () => {
    const id = await lockedWithWaitlist();
    await post(`${id}/leave-request`, auth2);
    const requestId = await requestOf(id, "user2");

    const res = await post(`${id}/leave-request/elect`, coHost, { requestId, username: "user5" });
    expect(res.status).toBe(200);
    const tournament = await load(id);
    expect(statusOf(tournament, "user2")).toBeUndefined();
    expect(statusOf(tournament, "user5")).toBe("accepted");
    expect(statusOf(tournament, "user4")).toBe("waitlist");
    expect(tournament.leaveRequests).toEqual([]);

    expect((await notificationsOf(auth2)).map(({ kind }) => kind)).toContain("tournamentReplaced");
    expect((await notificationsOf(auth5)).map(({ kind }) => kind)).toContain(
      "tournamentReplacementElected",
    );
    const others = await messagesIn((await waitlistChatOf(id, "user4"))!);
    expect(others.at(-1)!.text).toContain("has been filled");
    const mine = await messagesIn((await waitlistChatOf(id, "user5"))!);
    expect(mine.at(-1)!.text).toContain("You're in!");
  });

  it("is only for the host and cohost, and only from the waitlist", async () => {
    const id = await lockedWithWaitlist();
    await post(`${id}/leave-request`, auth2);
    const requestId = await requestOf(id, "user2");

    expect(
      (await post(`${id}/leave-request/elect`, auth3, { requestId, username: "user4" })).body,
    ).toEqual({ error: "Only the host or cohost can elect a replacement" });
    expect(
      (await post(`${id}/leave-request/elect`, host, { requestId, username: "user3" })).body,
    ).toEqual({ error: "user3 isn't on the waitlist" });
    expect(statusOf(await load(id), "user2")).toBe("accepted");
  });

  it("fills a spot only once when two hosts elect at the same time", async () => {
    const id = await lockedWithWaitlist();
    await post(`${id}/leave-request`, auth2);
    const requestId = await requestOf(id, "user2");

    const results = await Promise.all([
      post(`${id}/leave-request/elect`, host, { requestId, username: "user4" }),
      post(`${id}/leave-request/elect`, coHost, { requestId, username: "user5" }),
    ]);
    expect(results.map(({ status }) => status).sort()).toEqual([200, 400]);
    expect(results.find(({ status }) => status === 400)!.body).toEqual({
      error: "This spot has already been filled",
    });
    const tournament = await load(id);
    const contestants = tournament.participants.filter(({ status }) => status === "accepted");
    expect(contestants).toHaveLength(2);
    expect(tournament.leaveRequests).toEqual([]);
  });

  it("can't give one waitlisted player two spots at once", async () => {
    const id = await lockedWithWaitlist();
    await post(`${id}/leave`, auth5); // Only user4 is left on the waitlist
    await post(`${id}/leave-request`, auth2);
    await post(`${id}/leave-request`, auth3);
    const first = await requestOf(id, "user2");
    const second = await requestOf(id, "user3");

    const results = await Promise.all([
      post(`${id}/leave-request/elect`, host, { requestId: first, username: "user4" }),
      post(`${id}/leave-request/elect`, coHost, { requestId: second, username: "user4" }),
    ]);
    expect(results.map(({ status }) => status).sort()).toEqual([200, 400]);
    expect(results.find(({ status }) => status === 400)!.body).toEqual({
      error: "user4 isn't on the waitlist",
    });
    // The other spot stays open for a host to fill, for example with a bot
    expect((await load(id)).leaveRequests).toHaveLength(1);
  });
});

describe("Replacing a player with a bot", () => {
  it("is only for the host and cohost, and closes the request", async () => {
    const id = await lockedWithWaitlist();
    await post(`${id}/leave-request`, auth2);
    const requestId = await requestOf(id, "user2");

    expect((await post(`${id}/leave-request/bot`, auth4, { requestId })).body).toEqual({
      error: "Only the host or cohost can replace a player with a bot",
    });
    const res = await post(`${id}/leave-request/bot`, host, { requestId });
    expect(res.status).toBe(200);
    const tournament = await load(id);
    expect(statusOf(tournament, "user2")).toBeUndefined();
    expect(tournament.botCount).toBe(1);
    expect(tournament.leaveRequests).toEqual([]);
    expect((await notificationsOf(auth2)).map(({ kind }) => kind)).toContain(
      "tournamentReplacedByBot",
    );
    // A filled spot can't be filled again
    expect((await post(`${id}/leave-request/bot`, host, { requestId })).body).toEqual({
      error: "This spot has already been filled",
    });
  });
});

describe("Invite links once the tournament has started", () => {
  it("still say which tournament they're for, so the page can go to the live lobby", async () => {
    const id = await hostTournament(4);
    const invite = await post("invite/create", host, {
      tournamentId: id,
      audience: { kind: "user", username: "user2" },
    });
    const { inviteId } = invite.body as { inviteId: string };
    await startsIn(id, -MINUTE);
    expect(
      (await supertest(app).get(`/api/tournament/invite/${inviteId}/tournament`)).body,
    ).toEqual({
      tournamentId: id,
    });
    expect((await supertest(app).get("/api/tournament/invite/nope/tournament")).status).toBe(404);
  });
});

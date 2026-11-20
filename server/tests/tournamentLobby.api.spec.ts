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
import { TournamentRepo } from "../src/repository.ts";
import { getUserByUsername } from "../src/services/auth.service.ts";
import { type GameServer } from "../src/types.ts";

const host = { username: "user0", password: "pwd0000" };
const coHost = { username: "user1", password: "pwd1111" };
const auth2 = { username: "user2", password: "pwd2222" };
const auth3 = { username: "user3", password: "pwd3333" };
const auth4 = { username: "user4", password: "pwd4444" };
const auth5 = { username: "user5", password: "pwd5555" };

beforeEach(() => {
  // Notifications are sent to a fake socket server
  setSocketServer({
    to: () => ({ emit: () => {} }),
  } as unknown as GameServer);
});

/** Sends a request to a tournament route */
function post(path: string, auth: object, payload: object = {}) {
  return supertest(app).post(`/api/tournament/${path}`).send({ auth, payload });
}

/** Creates a tournament hosted by user0 with user1 as cohost */
async function hostTournament(capacity = 8): Promise<string> {
  const payload: TournamentCreatePayload = {
    tournamentName: "Lobby Night",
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
    date: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
  };
  return ((await post("create", host, payload)).body as TournamentInfo).tournamentId;
}

/** Sends a player a direct invite link, as the host */
async function invite(tournamentId: string, username: string) {
  const res = await post("invite/create", host, {
    tournamentId,
    audience: { kind: "user", username },
  });
  expect(res.status).toBe(200);
}

/** A player's status in a tournament, if they have one */
function statusOf(tournament: TournamentInfo, username: string): ParticipantStatus | undefined {
  return tournament.participants.find(({ user }) => user.username === username)?.status;
}

/** The tournament, as everyone sees it */
async function load(tournamentId: string): Promise<TournamentInfo> {
  return (await supertest(app).get(`/api/tournament/${tournamentId}`)).body as TournamentInfo;
}

/** A player's notifications */
async function notificationsOf(auth: object): Promise<NotificationInfo[]> {
  const res = await supertest(app).post("/api/notification/list").send({ auth, payload: {} });
  return res.body as NotificationInfo[];
}

/** Moves a tournament's start time into the past */
async function start(tournamentId: string) {
  const record = await TournamentRepo.get(tournamentId);
  await TournamentRepo.set(tournamentId, {
    ...record,
    date: new Date(Date.now() - 1000).toISOString(),
  });
}

describe("Joining with an invite", () => {
  it("lists a player who is sent an invite as invited, and lets them join", async () => {
    const id = await hostTournament();
    await invite(id, "user2");
    expect(statusOf(await load(id), "user2")).toBe("invited");

    expect((await post(`${id}/invited`, auth2)).body).toEqual({ hasInvite: true });
    const res = await post(`${id}/join`, auth2);
    expect(res.status).toBe(200);
    expect(statusOf(res.body as TournamentInfo, "user2")).toBe("accepted");
    // The invite is used up
    expect((await post(`${id}/invited`, auth2)).body).toEqual({ hasInvite: false });
  });

  it("works with an invite sent to a group chat the player is in", async () => {
    const id = await hostTournament();
    const group = await supertest(app)
      .post("/api/group/create")
      .send({ auth: host, payload: { name: "Squad", usernames: ["user2"] } });
    const chatId = (group.body as { chatId: string }).chatId;
    await post("invite/create", host, { tournamentId: id, audience: { kind: "group", chatId } });

    expect((await post(`${id}/invited`, auth2)).body).toEqual({ hasInvite: true });
    expect(statusOf((await post(`${id}/join`, auth2)).body as TournamentInfo, "user2")).toBe(
      "accepted",
    );
  });

  it("refuses a player without an invite, and the hosts", async () => {
    const id = await hostTournament();
    expect((await post(`${id}/invited`, auth3)).body).toEqual({ hasInvite: false });
    expect((await post(`${id}/join`, auth3)).body).toEqual({
      error: "You haven't been invited to this tournament",
    });
    expect((await post(`${id}/join`, coHost)).body).toEqual({
      error: "You are hosting this tournament",
    });
  });
});

describe("Requests to join", () => {
  it("lets a host accept a request, and tells the player", async () => {
    const id = await hostTournament();
    const requested = await post(`${id}/request`, auth3);
    expect(statusOf(requested.body as TournamentInfo, "user3")).toBe("requested");
    expect((await post(`${id}/request`, auth3)).body).toEqual({
      error: "You have already asked to join",
    });

    const res = await post(`${id}/participant`, coHost, { username: "user3", action: "accept" });
    expect(res.status).toBe(200);
    expect(statusOf(res.body as TournamentInfo, "user3")).toBe("accepted");
    expect(await notificationsOf(auth3)).toEqual([
      expect.objectContaining({
        kind: "tournamentAccepted",
        sentBy: expect.objectContaining({ username: "user1" }),
        tournamentName: "Lobby Night",
        link: `/tournament/${id}`,
      }),
    ]);
  });

  it("lets a host turn down a request, and tells the player", async () => {
    const id = await hostTournament();
    await post(`${id}/request`, auth3);
    const res = await post(`${id}/participant`, host, { username: "user3", action: "remove" });
    expect(statusOf(res.body as TournamentInfo, "user3")).toBeUndefined();
    expect((await notificationsOf(auth3)).map(({ kind }) => kind)).toEqual([
      "tournamentRequestDeclined",
    ]);
  });

  it("puts an accepted request on the waitlist when the contestants are full", async () => {
    const id = await hostTournament(2);
    await post(`${id}/request`, auth2);
    await post(`${id}/request`, auth3);
    await post(`${id}/request`, auth4);
    await post(`${id}/participant`, host, { username: "user2", action: "accept" });
    await post(`${id}/participant`, host, { username: "user3", action: "accept" });
    const res = await post(`${id}/participant`, host, { username: "user4", action: "accept" });
    expect(statusOf(res.body as TournamentInfo, "user4")).toBe("waitlist");
    expect((await notificationsOf(auth4)).map(({ kind }) => kind)).toEqual([
      "tournamentWaitlisted",
    ]);
  });

  it("tells a player with an invite to use it instead", async () => {
    const id = await hostTournament();
    await invite(id, "user2");
    expect((await post(`${id}/request`, auth2)).body).toEqual({
      error: "You have an invite; join with it instead",
    });
  });
});

describe("The waitlist", () => {
  /** A tournament for two that user2 and user3 filled, then user2 left */
  async function filledThenLeft(): Promise<string> {
    const id = await hostTournament(2);
    await invite(id, "user2");
    await invite(id, "user3");
    await post(`${id}/join`, auth2);
    await post(`${id}/join`, auth3);
    expect((await load(id)).hasBeenFull).toBe(true);
    await post(`${id}/leave`, auth2);
    return id;
  }

  it("only opens once the tournament has been full", async () => {
    const id = await hostTournament(2);
    expect((await load(id)).hasBeenFull).toBe(false);
    expect((await post(`${id}/waitlist`, auth4)).body).toEqual({
      error: "The waitlist opens once the tournament is full",
    });
  });

  it("stays the only way in after a contestant leaves", async () => {
    const id = await filledThenLeft();
    const after = await load(id);
    expect(after.hasBeenFull).toBe(true);
    expect(statusOf(after, "user2")).toBeUndefined();

    // A new invitee is waitlisted even though a spot is open
    await invite(id, "user4");
    expect(statusOf((await post(`${id}/join`, auth4)).body as TournamentInfo, "user4")).toBe(
      "waitlist",
    );
    // Requests are closed; the waitlist is open to anyone
    expect((await post(`${id}/request`, auth5)).body).toEqual({
      error: "This tournament is full; join the waitlist",
    });
    expect(statusOf((await post(`${id}/waitlist`, auth5)).body as TournamentInfo, "user5")).toBe(
      "waitlist",
    );
  });

  it("lets a host move a waitlisted player in while there is room, and tells them", async () => {
    const id = await filledThenLeft();
    await post(`${id}/waitlist`, auth4);
    await post(`${id}/waitlist`, auth5);

    const res = await post(`${id}/participant`, host, { username: "user4", action: "accept" });
    expect(statusOf(res.body as TournamentInfo, "user4")).toBe("accepted");
    expect((await notificationsOf(auth4)).map(({ kind }) => kind)).toEqual(["tournamentAccepted"]);

    // Now full again
    expect(
      (await post(`${id}/participant`, host, { username: "user5", action: "accept" })).body,
    ).toEqual({ error: "The tournament is full" });
  });

  it("lets a host remove a waitlisted player, and tells them", async () => {
    const id = await filledThenLeft();
    await post(`${id}/waitlist`, auth4);
    const res = await post(`${id}/participant`, host, { username: "user4", action: "remove" });
    expect(statusOf(res.body as TournamentInfo, "user4")).toBeUndefined();
    expect((await notificationsOf(auth4)).map(({ kind }) => kind)).toEqual(["tournamentRemoved"]);
  });

  it("lets a player leave the waitlist", async () => {
    const id = await filledThenLeft();
    await post(`${id}/waitlist`, auth4);
    const res = await post(`${id}/leave`, auth4);
    expect(statusOf(res.body as TournamentInfo, "user4")).toBeUndefined();
    expect((await post(`${id}/leave`, auth4)).body).toEqual({
      error: "You aren't in this tournament",
    });
  });
});

describe("Host decisions", () => {
  it("are only for the host and cohost", async () => {
    const id = await hostTournament();
    await post(`${id}/request`, auth3);
    expect(
      (await post(`${id}/participant`, auth2, { username: "user3", action: "accept" })).body,
    ).toEqual({ error: "Only the host or cohost can do this" });
    expect(statusOf(await load(id), "user3")).toBe("requested");
  });

  it("only apply to players on the waitlist or asking to join", async () => {
    const id = await hostTournament();
    await invite(id, "user2");
    await post(`${id}/join`, auth2);
    expect(
      (await post(`${id}/participant`, host, { username: "user2", action: "remove" })).body,
    ).toEqual({ error: "user2 isn't on the waitlist or asking to join" });
  });

  it("are not allowed once the tournament has started, and nor is joining or leaving", async () => {
    const id = await hostTournament();
    await post(`${id}/request`, auth3);
    await invite(id, "user2");
    await start(id);
    const started = { error: "This tournament has already started" };
    expect(
      (await post(`${id}/participant`, host, { username: "user3", action: "accept" })).body,
    ).toEqual(started);
    expect((await post(`${id}/join`, auth2)).body).toEqual(started);
    expect((await post(`${id}/request`, auth4)).body).toEqual(started);
    expect((await post(`${id}/leave`, auth3)).body).toEqual(started);
    expect(await notificationsOf(auth3)).toEqual([]);
  });
});

describe("Lobby routes", () => {
  it("reject bad credentials, malformed requests, and unknown tournaments", async () => {
    const id = await hostTournament();
    expect((await post(`${id}/request`, { username: "user3", password: "nope" })).status).toBe(403);
    expect((await supertest(app).post(`/api/tournament/${id}/leave`).send({})).status).toBe(400);
    expect((await post(`${id}/participant`, host, { username: "user3" })).status).toBe(400);
    expect((await post("not-a-tournament/request", auth3)).status).toBe(404);
  });
});

describe("Who can get in", () => {
  /** Bans a player from a tournament, as kick out would */
  async function ban(tournamentId: string, username: string) {
    const record = await TournamentRepo.get(tournamentId);
    const userId = (await getUserByUsername(username))!.userId;
    await TournamentRepo.set(tournamentId, {
      ...record,
      participants: [
        ...record.participants.filter((participant) => participant.userId !== userId),
        { userId, status: "banned" },
      ],
    });
  }

  it("keeps a banned player out, even with an invite", async () => {
    const id = await hostTournament(2);
    await invite(id, "user2");
    await ban(id, "user2");
    const banned = { error: "You are banned from this tournament" };
    expect((await post(`${id}/join`, auth2)).body).toEqual(banned);
    expect((await post(`${id}/request`, auth2)).body).toEqual(banned);

    // Even once the waitlist opens
    await invite(id, "user3");
    await invite(id, "user4");
    await post(`${id}/join`, auth3);
    await post(`${id}/join`, auth4);
    expect((await post(`${id}/waitlist`, auth2)).body).toEqual(banned);
    expect(statusOf(await load(id), "user2")).toBe("banned");
  });

  it("doesn't let the hosts join their own tournament in any way", async () => {
    const id = await hostTournament(2);
    const hosting = { error: "You are hosting this tournament" };
    expect((await post(`${id}/request`, host)).body).toEqual(hosting);
    expect((await post(`${id}/request`, coHost)).body).toEqual(hosting);
    // Fill it, so the waitlist is open
    await invite(id, "user2");
    await invite(id, "user3");
    await post(`${id}/join`, auth2);
    await post(`${id}/join`, auth3);
    expect((await post(`${id}/waitlist`, coHost)).body).toEqual(hosting);
    expect((await post(`${id}/invited`, host)).body).toEqual({ hasInvite: false });
  });

  it("lets a player whose group invite no longer works ask to join instead", async () => {
    const id = await hostTournament();
    const group = await supertest(app)
      .post("/api/group/create")
      .send({ auth: host, payload: { name: "Squad", usernames: ["user2", "user3"] } });
    const chatId = (group.body as { chatId: string }).chatId;
    await post("invite/create", host, { tournamentId: id, audience: { kind: "group", chatId } });
    expect(statusOf(await load(id), "user2")).toBe("invited");

    // Leaving the group means the group's link no longer works for them
    await supertest(app).post("/api/group/leave").send({ auth: auth2, payload: { chatId } });
    expect((await post(`${id}/invited`, auth2)).body).toEqual({ hasInvite: false });
    const res = await post(`${id}/request`, auth2);
    expect(statusOf(res.body as TournamentInfo, "user2")).toBe("requested");
  });

  it("replaces a pending request when the player joins the waitlist", async () => {
    const id = await hostTournament(2);
    await post(`${id}/request`, auth5);
    await invite(id, "user2");
    await invite(id, "user3");
    await post(`${id}/join`, auth2);
    await post(`${id}/join`, auth3);
    expect((await load(id)).hasBeenFull).toBe(true);

    const res = await post(`${id}/waitlist`, auth5);
    expect(statusOf(res.body as TournamentInfo, "user5")).toBe("waitlist");
    expect(
      (res.body as TournamentInfo).participants.filter(({ user }) => user.username === "user5"),
    ).toHaveLength(1);
  });

  it("can't take a contestant out through a host decision", async () => {
    const id = await hostTournament();
    expect(
      (await post(`${id}/participant`, host, { username: "nobody-here", action: "accept" })).body,
    ).toEqual({ error: "nobody-here isn't on the waitlist or asking to join" });
  });

  it("can't be left by someone who only asked to join", async () => {
    const id = await hostTournament();
    await post(`${id}/request`, auth3);
    expect((await post(`${id}/leave`, auth3)).body).toEqual({
      error: "You aren't in this tournament",
    });
    expect(statusOf(await load(id), "user3")).toBe("requested");
  });
});

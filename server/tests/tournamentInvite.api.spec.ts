import { beforeEach, describe, expect, it } from "vitest";
import supertest, { type Response } from "supertest";
import type {
  TournamentCreatePayload,
  TournamentInfo,
  TournamentInviteAudience,
  TournamentInviteInfo,
} from "@gamenite/shared";
import { app } from "../src/app.ts";
import { ChatRepo, TournamentRepo } from "../src/repository.ts";
import { getUserByUsername } from "../src/services/auth.service.ts";
import { createChat } from "../src/services/chat.service.ts";

let response: Response;
const auth0 = { username: "user0", password: "pwd0000" };
const auth1 = { username: "user1", password: "pwd1111" };
const auth2 = { username: "user2", password: "pwd2222" };
const auth3 = { username: "user3", password: "pwd3333" };
const auth4 = { username: "user4", password: "pwd4444" };
const auth5 = { username: "user5", password: "pwd5555" };

/** Sends a request to a tournament route */
function post(path: string, auth: object, payload: object) {
  return supertest(app).post(`/api/tournament/${path}`).send({ auth, payload });
}

/** The id of a seeded user */
async function idOf(username: string): Promise<string> {
  return (await getUserByUsername(username))!.userId;
}

/** Creates a tournament hosted by user0, with user1 as cohost */
async function hostTournament(changes: Partial<TournamentCreatePayload> = {}) {
  const payload: TournamentCreatePayload = {
    tournamentName: "Jamboree Night",
    description: "Weekly Jamboree",
    rules: "",
    coHost: "user1",
    invited: [],
    roundRobin: true,
    bracket: false,
    bannedWords: [],
    kickOut: false,
    roundCount: 3,
    gameRoundCount: 10,
    capacity: 8,
    date: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
    ...changes,
  };
  return ((await post("create", auth0, payload)).body as TournamentInfo).tournamentId;
}

/** Creates a group chat with the given members */
async function groupChat(usernames: string[]): Promise<string> {
  const { chatId } = await createChat(new Date());
  const chat = await ChatRepo.get(chatId);
  await ChatRepo.set(chatId, { ...chat, members: await Promise.all(usernames.map(idOf)) });
  return chatId;
}

/** Creates an invite link and returns its id */
async function invite(tournamentId: string, audience: TournamentInviteAudience, auth = auth0) {
  const res = await post("invite/create", auth, { tournamentId, audience });
  expect(res.status).toBe(200);
  return (res.body as TournamentInviteInfo).inviteId;
}

/** Each participant's username and status */
function statuses(info: TournamentInfo) {
  return info.participants.map(({ user, status }) => [user.username, status]);
}

let tournamentId: string;
beforeEach(async () => {
  tournamentId = await hostTournament();
});

describe("POST /api/tournament/invite/create", () => {
  it("should return 400 for a poorly-formed request", async () => {
    response = await post("invite/create", auth0, { tournamentId, audience: { kind: "team" } });
    expect(response.status).toBe(400);
    expect(response.body).toStrictEqual({ error: "Poorly-formed request" });
  });

  it("should reject invalid authorization", async () => {
    response = await post(
      "invite/create",
      { ...auth0, password: "wrong" },
      { tournamentId, audience: { kind: "user", username: "user2" } },
    );
    expect(response.status).toBe(403);
  });

  it("should create a link for one user", async () => {
    response = await post("invite/create", auth0, {
      tournamentId,
      audience: { kind: "user", username: "user2" },
    });
    expect(response.status).toBe(200);
    const info = response.body as TournamentInviteInfo;
    expect(info.inviteId).toEqual(expect.any(String));
    expect(info.tournamentId).toBe(tournamentId);
    expect(info.audience).toMatchObject({ kind: "user", user: { username: "user2" } });
    expect(info.createdBy.username).toBe("user0");
  });

  it("should let the cohost create a link for a group chat", async () => {
    const chatId = await groupChat(["user2", "user3"]);
    response = await post("invite/create", auth1, {
      tournamentId,
      audience: { kind: "group", chatId },
    });
    expect(response.status).toBe(200);
    expect((response.body as TournamentInviteInfo).audience).toStrictEqual({
      kind: "group",
      chatId,
    });
  });

  it.each([
    ["someone who isn't the host or cohost", auth2, { kind: "user", username: "user3" }],
    ["a user who doesn't exist", auth0, { kind: "user", username: "nobody" }],
    ["the host", auth0, { kind: "user", username: "user0" }],
    ["a chat that doesn't exist", auth0, { kind: "group", chatId: "not-a-chat" }],
  ])("should reject a link made by or for %s", async (_name, auth, audience) => {
    response = await post("invite/create", auth, { tournamentId, audience });
    expect(response.status).toBe(400);
    expect(response.body).toStrictEqual({ error: expect.any(String) });
  });

  it("should reject a group link for a chat that isn't a group chat", async () => {
    const { chatId } = await createChat(new Date());
    response = await post("invite/create", auth0, {
      tournamentId,
      audience: { kind: "group", chatId },
    });
    expect(response.status).toBe(400);
    expect(response.body).toStrictEqual({
      error: "Invite links can only be sent to group chats",
    });
  });

  it("should reject a link for a tournament that doesn't exist", async () => {
    response = await post("invite/create", auth0, {
      tournamentId: "not-a-tournament",
      audience: { kind: "user", username: "user2" },
    });
    expect(response.status).toBe(400);
    expect(response.body).toStrictEqual({ error: "Tournament not found" });
  });
});

describe("individual invite links", () => {
  it("should work for the user it was made for", async () => {
    const inviteId = await invite(tournamentId, { kind: "user", username: "user2" });
    response = await post("invite/check", auth2, { inviteId });
    expect(response.status).toBe(200);
    expect((response.body as TournamentInfo).tournamentId).toBe(tournamentId);
  });

  it("should not work for anyone else", async () => {
    const inviteId = await invite(tournamentId, { kind: "user", username: "user2" });
    response = await post("invite/join", auth3, { inviteId });
    expect(response.status).toBe(400);
    expect(response.body).toStrictEqual({ error: "This invite link isn't for you" });
  });

  it("should join the user, then stop working", async () => {
    const inviteId = await invite(tournamentId, { kind: "user", username: "user2" });
    response = await post("invite/join", auth2, { inviteId });
    expect(response.status).toBe(200);
    expect(statuses(response.body as TournamentInfo)).toStrictEqual([["user2", "accepted"]]);

    for (const path of ["invite/check", "invite/join"]) {
      response = await post(path, auth2, { inviteId });
      expect(response.status).toBe(400);
      expect(response.body).toStrictEqual({ error: "You have already used this invite link" });
    }
  });

  it("should accept a player who was invited by username", async () => {
    const id = await hostTournament({ invited: ["user2", "user3"] });
    const inviteId = await invite(id, { kind: "user", username: "user2" });
    response = await post("invite/join", auth2, { inviteId });
    expect(statuses(response.body as TournamentInfo)).toStrictEqual([
      ["user3", "invited"],
      ["user2", "accepted"],
    ]);
  });

  it("should not work for a banned player", async () => {
    const tournament = await TournamentRepo.get(tournamentId);
    await TournamentRepo.set(tournamentId, {
      ...tournament,
      participants: [{ userId: await idOf("user2"), status: "banned" }],
    });
    const inviteId = await invite(tournamentId, { kind: "user", username: "user2" });
    response = await post("invite/join", auth2, { inviteId });
    expect(response.status).toBe(400);
    expect(response.body).toStrictEqual({ error: "You are banned from this tournament" });
  });

  it("should not work once the tournament has started", async () => {
    const inviteId = await invite(tournamentId, { kind: "user", username: "user2" });
    const tournament = await TournamentRepo.get(tournamentId);
    await TournamentRepo.set(tournamentId, {
      ...tournament,
      date: new Date(Date.now() - 1000).toISOString(),
    });
    response = await post("invite/join", auth2, { inviteId });
    expect(response.status).toBe(400);
    expect(response.body).toStrictEqual({ error: "This tournament has already started" });
  });
});

describe("group invite links", () => {
  it("should list the members as invited, but not the hosts or anyone already listed", async () => {
    const before = await supertest(app).get(`/api/tournament/${tournamentId}`);
    const listed = statuses(before.body as TournamentInfo);
    // user0 hosts and user1 cohosts; user2 is in the group and gets listed once
    const chatId = await groupChat(["user0", "user1", "user2", "user3"]);
    await invite(tournamentId, { kind: "group", chatId });
    await invite(tournamentId, { kind: "group", chatId });

    const after = await supertest(app).get(`/api/tournament/${tournamentId}`);
    const added = statuses(after.body as TournamentInfo).slice(listed.length);
    expect(added).toStrictEqual(
      [
        ["user2", "invited"],
        ["user3", "invited"],
      ].filter(([username]) => !listed.some(([name]) => name === username)),
    );
  });

  it("should work for each member once, and keep working for the others", async () => {
    const chatId = await groupChat(["user2", "user3", "user4"]);
    const inviteId = await invite(tournamentId, { kind: "group", chatId });

    expect((await post("invite/join", auth2, { inviteId })).status).toBe(200);
    response = await post("invite/check", auth2, { inviteId });
    expect(response.body).toStrictEqual({ error: "You have already used this invite link" });

    expect((await post("invite/check", auth3, { inviteId })).status).toBe(200);
    response = await post("invite/join", auth3, { inviteId });
    // Sending the group invite listed every member as invited; user4 hasn't joined yet
    expect(statuses(response.body as TournamentInfo)).toStrictEqual([
      ["user4", "invited"],
      ["user2", "accepted"],
      ["user3", "accepted"],
    ]);
  });

  it("should not work for someone outside the group", async () => {
    const chatId = await groupChat(["user2", "user3"]);
    const inviteId = await invite(tournamentId, { kind: "group", chatId });
    response = await post("invite/check", auth5, { inviteId });
    expect(response.status).toBe(400);
    expect(response.body).toStrictEqual({ error: "This invite link isn't for you" });
  });

  it("should check membership when the link is used, not when it was made", async () => {
    const chatId = await groupChat(["user2", "user3"]);
    const inviteId = await invite(tournamentId, { kind: "group", chatId });

    // user3 leaves the group chat and user5 joins it, after the link was sent
    const chat = await ChatRepo.get(chatId);
    await ChatRepo.set(chatId, {
      ...chat,
      members: [await idOf("user2"), await idOf("user5")],
    });

    expect((await post("invite/join", auth5, { inviteId })).status).toBe(200);
    response = await post("invite/join", auth3, { inviteId });
    expect(response.status).toBe(400);
    expect(response.body).toStrictEqual({ error: "This invite link isn't for you" });
  });

  it("should waitlist members once the tournament is at capacity", async () => {
    const id = await hostTournament({ capacity: 2 });
    const chatId = await groupChat(["user2", "user3", "user4"]);
    const inviteId = await invite(id, { kind: "group", chatId });

    await post("invite/join", auth2, { inviteId });
    await post("invite/join", auth3, { inviteId });
    response = await post("invite/join", auth4, { inviteId });
    expect(response.status).toBe(200);
    expect(statuses(response.body as TournamentInfo)).toStrictEqual([
      ["user2", "accepted"],
      ["user3", "accepted"],
      ["user4", "waitlist"],
    ]);

    // Being waitlisted uses up the link too
    response = await post("invite/join", auth4, { inviteId });
    expect(response.body).toStrictEqual({ error: "You have already used this invite link" });
  });

  it("should not let a member who already joined another way use it", async () => {
    const chatId = await groupChat(["user2", "user3"]);
    const groupInvite = await invite(tournamentId, { kind: "group", chatId });
    const userInvite = await invite(tournamentId, { kind: "user", username: "user2" });

    await post("invite/join", auth2, { inviteId: userInvite });
    response = await post("invite/join", auth2, { inviteId: groupInvite });
    expect(response.status).toBe(400);
    expect(response.body).toStrictEqual({ error: "You have already joined this tournament" });
  });

  it("should not work for the host, even if they are in the group", async () => {
    const chatId = await groupChat(["user0", "user2"]);
    const inviteId = await invite(tournamentId, { kind: "group", chatId });
    response = await post("invite/join", auth0, { inviteId });
    expect(response.status).toBe(400);
    expect(response.body).toStrictEqual({ error: "You are hosting this tournament" });
  });
});

describe("POST /api/tournament/invite/check and /invite/join", () => {
  it.each(["invite/check", "invite/join"])("%s should reject an unknown link", async (path) => {
    response = await post(path, auth2, { inviteId: "not-a-link" });
    expect(response.status).toBe(400);
    expect(response.body).toStrictEqual({ error: "Invite link not found" });
  });

  it.each(["invite/check", "invite/join"])(
    "%s should reject invalid authorization",
    async (path) => {
      response = await post(path, { ...auth2, password: "wrong" }, { inviteId: "x" });
      expect(response.status).toBe(403);
    },
  );

  it.each(["invite/check", "invite/join"])(
    "%s should return 400 for a poorly-formed request",
    async (path) => {
      response = await post(path, auth2, {});
      expect(response.status).toBe(400);
      expect(response.body).toStrictEqual({ error: "Poorly-formed request" });
    },
  );
});

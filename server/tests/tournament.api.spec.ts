import { describe, expect, it } from "vitest";
import supertest, { type Response } from "supertest";
import type { TournamentCreatePayload, TournamentInfo } from "@gamenite/shared";
import { app } from "../src/app.ts";
import { TournamentInviteRepo, TournamentRepo } from "../src/repository.ts";
import { getUserByUsername } from "../src/services/auth.service.ts";
import { createTournament } from "../src/services/tournament.service.ts";

let response: Response;
const auth0 = { username: "user0", password: "pwd0000" };

/** A valid tournament, a week from now */
function tournament(changes: object = {}): TournamentCreatePayload {
  return {
    tournamentName: "Jamboree Night",
    description: "Weekly Jamboree",
    rules: "Be kind",
    invited: ["user2", "user3"],
    roundRobin: true,
    bracket: false,
    bannedWords: ["midterm", "deadlines"],
    bannedWordLimit: 3,
    kickOut: true,
    roundCount: 4,
    gameRoundCount: 10,
    capacity: 8,
    date: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
    ...changes,
  };
}

/** Sends a request to create a tournament */
function postCreate(auth: object, payload: object) {
  return supertest(app).post("/api/tournament/create").send({ auth, payload });
}

describe("POST /api/tournament/create", () => {
  it("should return 400 without credentials", async () => {
    response = await supertest(app).post("/api/tournament/create").send({ payload: tournament() });
    expect(response.status).toBe(400);
  });

  it("should reject invalid authorization", async () => {
    response = await postCreate({ ...auth0, password: "wrong" }, tournament());
    expect(response.status).toBe(403);
  });

  it("should create a tournament hosted by the user", async () => {
    const payload = tournament({ coHost: "user1" });
    response = await postCreate(auth0, payload);
    expect(response.status).toBe(200);
    const info = response.body as TournamentInfo;
    expect(info.tournamentId).toEqual(expect.any(String));
    expect(info.host.username).toBe("user0");
    expect(info.createdBy.username).toBe("user0");
    expect(info.coHost?.username).toBe("user1");
    expect(info.participants.map(({ user, status }) => [user.username, status])).toStrictEqual([
      ["user2", "invited"],
      ["user3", "invited"],
    ]);
    expect(info).toMatchObject({
      tournamentName: "Jamboree Night",
      description: "Weekly Jamboree",
      rules: "Be kind",
      roundRobin: true,
      bracket: false,
      bannedWords: ["midterm", "deadlines"],
      bannedWordLimit: 3,
      kickOut: true,
      roundCount: 4,
      gameRoundCount: 10,
      capacity: 8,
      date: payload.date,
    });
  });

  it("should allow a tournament without a cohost, invites, or banned word limit", async () => {
    response = await postCreate(
      auth0,
      tournament({ invited: [], bannedWords: [], bannedWordLimit: undefined, kickOut: false }),
    );
    expect(response.status).toBe(200);
    const info = response.body as TournamentInfo;
    expect(info.coHost).toBeUndefined();
    expect(info.bannedWordLimit).toBeUndefined();
    expect(info.participants).toStrictEqual([]);
  });

  it("should only invite each player once", async () => {
    response = await postCreate(auth0, tournament({ invited: ["user2", "user2"] }));
    const info = response.body as TournamentInfo;
    expect(info.participants.map(({ user }) => user.username)).toStrictEqual(["user2"]);
  });

  it.each([
    ["a missing name", { tournamentName: undefined }],
    ["a blank name", { tournamentName: "   " }],
    ["too many rounds", { roundCount: 11 }],
    ["zero rounds", { roundCount: 0 }],
    ["a fractional round count", { roundCount: 2.5 }],
    ["a banned word limit over 1000", { bannedWordLimit: 1001 }],
    ["a missing rounds per game", { gameRoundCount: undefined }],
    ["a rounds per game that is not 5, 10, or 15", { gameRoundCount: 7 }],
    ["a capacity under 2", { capacity: 1 }],
    ["a capacity over 100", { capacity: 101 }],
    ["a missing capacity", { capacity: undefined }],
    ["kicking out without a banned word limit", { bannedWordLimit: undefined }],
    ["a date that is not an ISO string", { date: "next Tuesday" }],
    ["an empty banned word", { bannedWords: ["  "] }],
  ])("should return 400 for %s", async (_name, changes) => {
    response = await postCreate(auth0, tournament(changes));
    expect(response.status).toBe(400);
    expect(response.body).toStrictEqual({ error: "Poorly-formed request" });
  });

  it.each([
    ["a date in the past", { date: new Date(Date.now() - 1000).toISOString() }],
    ["a cohost who does not exist", { coHost: "nobody" }],
    ["the host as cohost", { coHost: "user0" }],
    ["an invited player who does not exist", { invited: ["user2", "nobody"] }],
    ["the host inviting themself", { invited: ["user0"] }],
  ])("should reject %s", async (_name, changes) => {
    response = await postCreate(auth0, tournament(changes));
    expect(response.status).toBe(400);
    expect(response.body).toStrictEqual({ error: expect.any(String) });
  });
});

describe("GET /api/tournament/:id", () => {
  it("should return 404 for a tournament that does not exist", async () => {
    response = await supertest(app).get("/api/tournament/not-a-real-id");
    expect(response.status).toBe(404);
    expect(response.body).toStrictEqual({ error: "Tournament not found" });
  });

  it("should return a created tournament", async () => {
    const created = (await postCreate(auth0, tournament({ coHost: "user1" })))
      .body as TournamentInfo;
    response = await supertest(app).get(`/api/tournament/${created.tournamentId}`);
    expect(response.status).toBe(200);
    expect(response.body).toStrictEqual(created);
  });
});

describe("GET /api/tournament/list", () => {
  it("should return an empty list when there are no tournaments", async () => {
    response = await supertest(app).get("/api/tournament/list");
    expect(response.status).toBe(200);
    expect(response.body).toStrictEqual([]);
  });

  it("should list tournaments newest first", async () => {
    const user0 = (await getUserByUsername("user0"))!;
    const payload = (description: string) =>
      tournament({ description, date: new Date("2100-01-01").toISOString() });
    const middle = await createTournament(user0, payload("middle"), new Date("2026-02-01"));
    const oldest = await createTournament(user0, payload("oldest"), new Date("2026-01-01"));
    const newest = await createTournament(user0, payload("newest"), new Date("2026-03-01"));

    response = await supertest(app).get("/api/tournament/list");
    expect(response.status).toBe(200);
    const list = response.body as TournamentInfo[];
    expect(list.map(({ description }) => description)).toStrictEqual([
      "newest",
      "middle",
      "oldest",
    ]);
    expect(list.map(({ tournamentId }) => tournamentId)).toStrictEqual([
      newest.tournamentId,
      middle.tournamentId,
      oldest.tournamentId,
    ]);
  });
});

const auth1 = { username: "user1", password: "pwd1111" };
const auth2 = { username: "user2", password: "pwd2222" };

/** Creates a tournament hosted by user0, with user1 as cohost, and returns its id */
async function hosted(changes: object = {}): Promise<string> {
  const res = await postCreate(auth0, tournament({ coHost: "user1", ...changes }));
  expect(res.status).toBe(200);
  return (res.body as TournamentInfo).tournamentId;
}

/** Settings for editing a tournament: the defaults, with some changes */
function settings(changes: object = {}) {
  const { invited: _invited, ...rest } = tournament(changes);
  return rest;
}

/** Sends a request to edit or delete a tournament */
function postById(id: string, action: "edit" | "delete", auth: object, payload: object) {
  return supertest(app).post(`/api/tournament/${id}/${action}`).send({ auth, payload });
}

describe("POST /api/tournament/:id/edit", () => {
  it.each([
    ["the host", auth0],
    ["the cohost", auth1],
  ])("should let %s change the settings", async (_name, auth) => {
    const id = await hosted();
    const changes = {
      tournamentName: "Renamed",
      description: "New description",
      rules: "New rules",
      roundRobin: false,
      bracket: true,
      bannedWords: ["finals"],
      bannedWordLimit: 5,
      kickOut: false,
      // A bracket for 4 players is just its final
      roundCount: 1,
      gameRoundCount: 15,
      capacity: 4,
      date: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString(),
    };
    response = await postById(id, "edit", auth, settings(changes));
    expect(response.status).toBe(200);
    const info = response.body as TournamentInfo;
    expect(info).toMatchObject({ tournamentId: id, ...changes });
    expect(info.editedAt).toEqual(expect.any(String));
    // Things that settings don't cover stay the same
    expect(info.host.username).toBe("user0");
    expect(info.coHost?.username).toBe("user1");
    expect(info.participants.map(({ user }) => user.username)).toStrictEqual(["user2", "user3"]);

    const fetched = await supertest(app).get(`/api/tournament/${id}`);
    expect(fetched.body).toStrictEqual(info);
  });

  it("should remove the banned word limit when it is left out", async () => {
    const id = await hosted();
    response = await postById(
      id,
      "edit",
      auth0,
      settings({ bannedWordLimit: undefined, kickOut: false }),
    );
    expect(response.status).toBe(200);
    expect((response.body as TournamentInfo).bannedWordLimit).toBeUndefined();
  });

  it("should not let someone who isn't the host or cohost edit", async () => {
    const id = await hosted();
    response = await postById(id, "edit", auth2, settings({ tournamentName: "Mine now" }));
    expect(response.status).toBe(400);
    expect(response.body).toStrictEqual({
      error: "Only the host or cohost can edit this tournament",
    });
  });

  it("should not edit a tournament that has started", async () => {
    const id = await hosted();
    const stored = await TournamentRepo.get(id);
    await TournamentRepo.set(id, { ...stored, date: new Date(Date.now() - 1000).toISOString() });
    response = await postById(id, "edit", auth0, settings());
    expect(response.status).toBe(400);
    expect(response.body).toStrictEqual({ error: "This tournament has already started" });
  });

  it("should not move the tournament into the past", async () => {
    const id = await hosted();
    response = await postById(
      id,
      "edit",
      auth0,
      settings({ date: new Date(Date.now() - 1000).toISOString() }),
    );
    expect(response.status).toBe(400);
    expect(response.body).toStrictEqual({ error: "The tournament must be in the future" });
  });

  it("should not lower capacity below the accepted players", async () => {
    const id = await hosted();
    const stored = await TournamentRepo.get(id);
    const accepted = await Promise.all(
      ["user2", "user3", "user4"].map(async (username) => ({
        userId: (await getUserByUsername(username))!.userId,
        status: "accepted" as const,
      })),
    );
    await TournamentRepo.set(id, { ...stored, participants: accepted });
    response = await postById(id, "edit", auth0, settings({ capacity: 2 }));
    expect(response.status).toBe(400);
    expect(response.body).toStrictEqual({
      error: "Capacity can't be less than the 3 accepted players",
    });
    response = await postById(id, "edit", auth0, settings({ capacity: 3 }));
    expect(response.status).toBe(200);
  });

  it.each([
    ["a blank name", { tournamentName: " " }],
    ["a rounds per game that is not 5, 10, or 15", { gameRoundCount: 8 }],
    ["kicking out without a banned word limit", { bannedWordLimit: undefined }],
  ])("should return 400 for %s", async (_name, changes) => {
    const id = await hosted();
    response = await postById(id, "edit", auth0, settings(changes));
    expect(response.status).toBe(400);
    expect(response.body).toStrictEqual({ error: "Poorly-formed request" });
  });

  it("should reject invalid authorization", async () => {
    const id = await hosted();
    response = await postById(id, "edit", { ...auth0, password: "wrong" }, settings());
    expect(response.status).toBe(403);
  });

  it("should return 404 for a tournament that does not exist", async () => {
    response = await postById("not-a-real-id", "edit", auth0, settings());
    expect(response.status).toBe(404);
    expect(response.body).toStrictEqual({ error: "Tournament not found" });
  });
});

describe("POST /api/tournament/:id/delete", () => {
  it.each([
    ["the host", auth0],
    ["the cohost", auth1],
  ])("should let %s delete the tournament and its invite links", async (_name, auth) => {
    const id = await hosted();
    const other = await hosted({ tournamentName: "Other" });
    for (const tournamentId of [id, other]) {
      const res = await supertest(app)
        .post("/api/tournament/invite/create")
        .send({
          auth: auth0,
          payload: { tournamentId, audience: { kind: "user", username: "user4" } },
        });
      expect(res.status).toBe(200);
    }

    response = await postById(id, "delete", auth, {});
    expect(response.status).toBe(200);
    expect(response.body).toStrictEqual({ tournamentId: id });

    expect((await supertest(app).get(`/api/tournament/${id}`)).status).toBe(404);
    const invites = await TournamentInviteRepo.getMany(await TournamentInviteRepo.getAllKeys());
    expect(invites.map(({ tournamentId }) => tournamentId)).toStrictEqual([other]);
  });

  it("should not let someone who isn't the host or cohost delete", async () => {
    const id = await hosted();
    response = await postById(id, "delete", auth2, {});
    expect(response.status).toBe(400);
    expect(response.body).toStrictEqual({
      error: "Only the host or cohost can delete this tournament",
    });
    expect((await supertest(app).get(`/api/tournament/${id}`)).status).toBe(200);
  });

  it("should reject invalid authorization", async () => {
    const id = await hosted();
    response = await postById(id, "delete", { ...auth0, password: "wrong" }, {});
    expect(response.status).toBe(403);
  });

  it("should return 404 for a tournament that does not exist", async () => {
    response = await postById("not-a-real-id", "delete", auth0, {});
    expect(response.status).toBe(404);
    expect(response.body).toStrictEqual({ error: "Tournament not found" });
  });
});

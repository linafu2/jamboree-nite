import { describe, expect, it } from "vitest";
import supertest, { type Response } from "supertest";
import type { TournamentCreatePayload, TournamentInfo } from "@gamenite/shared";
import { app } from "../src/app.ts";
import { getUserByUsername } from "../src/services/auth.service.ts";
import { createTournament } from "../src/services/tournament.service.ts";

let response: Response;
const auth0 = { username: "user0", password: "pwd0000" };

/** A valid tournament, a week from now */
function tournament(changes: object = {}): TournamentCreatePayload {
  return {
    description: "Weekly Jamboree",
    rules: "Be kind",
    invited: ["user2", "user3"],
    roundRobin: true,
    bracket: false,
    bannedWords: ["midterm", "deadlines"],
    bannedWordLimit: 3,
    kickOut: true,
    roundCount: 4,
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
      description: "Weekly Jamboree",
      rules: "Be kind",
      roundRobin: true,
      bracket: false,
      bannedWords: ["midterm", "deadlines"],
      bannedWordLimit: 3,
      kickOut: true,
      roundCount: 4,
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
    ["too many rounds", { roundCount: 11 }],
    ["zero rounds", { roundCount: 0 }],
    ["a fractional round count", { roundCount: 2.5 }],
    ["a banned word limit over 1000", { bannedWordLimit: 1001 }],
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

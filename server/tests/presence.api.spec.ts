import { describe, expect, it } from "vitest";
import supertest, { type Response } from "supertest";
import { app } from "../src/app.ts";
import { getUserByUsername } from "../src/services/auth.service.ts";
import { createGroupChat } from "../src/services/conversation.service.ts";
import { markActive } from "../src/services/presence.service.ts";

let response: Response;
const auth1 = { username: "user1", password: "pwd1111" };
const auth5 = { username: "user5", password: "pwd5555" };
const ROUTES = ["presence", "chats/presence"];

const userId = async (username: string) => (await getUserByUsername(username))!.userId;

/** Sends a request to a presence route */
function post(path: string, auth: object, payload: unknown) {
  return supertest(app).post(`/api/friend/${path}`).send({ auth, payload });
}

/** A presence list as it arrives over JSON, sorted by username */
function byUsername(body: unknown) {
  return (body as { username: string }[]).toSorted((a, b) => a.username.localeCompare(b.username));
}

describe("every presence route", () => {
  it("should return 400 without credentials", async () => {
    for (const path of ROUTES) {
      response = await supertest(app).post(`/api/friend/${path}`).send({ payload: {} });
      expect(response.status, path).toBe(400);
      expect(response.body, path).toStrictEqual({ error: "Poorly-formed request" });
    }
  });

  it("should return 400 on ill-formed payloads", async () => {
    for (const path of ROUTES) {
      for (const payload of [4, "x", null, [], undefined]) {
        response = await post(path, auth1, payload);
        expect(response.status, `${path} ${JSON.stringify(payload)}`).toBe(400);
        expect(response.body).toStrictEqual({ error: "Poorly-formed request" });
      }
    }
  });

  it("should reject invalid authorization", async () => {
    for (const path of ROUTES) {
      response = await post(path, { ...auth1, password: "wrong" }, {});
      expect(response.status, path).toBe(403);
      expect(response.body, path).toStrictEqual({ error: "Invalid credentials" });
    }
  });
});

describe("POST /api/friend/presence", () => {
  it("should return each friend's presence, with dates as ISO strings", async () => {
    const activeAt = new Date("2026-11-23T12:00:00.000Z");
    await markActive("api-tab", await userId("user0"), activeAt);

    response = await post("presence", auth1, {});
    expect(response.status).toBe(200);
    expect(byUsername(response.body)).toStrictEqual([
      { username: "user0", connected: true, lastActiveAt: activeAt.toISOString() },
      { username: "user4", connected: false, lastActiveAt: null },
    ]);
  });
});

describe("POST /api/friend/chats/presence", () => {
  it("should return an empty list when the player has no chats", async () => {
    response = await post("chats/presence", auth1, {});
    expect(response.status).toBe(200);
    expect(response.body).toStrictEqual([]);
  });

  it("should list group members who aren't the player's friends", async () => {
    await createGroupChat(await userId("user0"), "Squad", [
      await userId("user1"),
      await userId("user5"),
    ]);

    response = await post("chats/presence", auth5, {});
    expect(response.status).toBe(200);
    expect(byUsername(response.body)).toStrictEqual([
      { username: "user0", connected: false, lastActiveAt: null },
      { username: "user1", connected: false, lastActiveAt: null },
    ]);
  });
});

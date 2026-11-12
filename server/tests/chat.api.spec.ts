import { describe, expect, it } from "vitest";
import supertest, { type Response } from "supertest";
import { app } from "../src/app.ts";

let response: Response;
const auth0 = { username: "user0", password: "pwd0000" };
const auth1 = { username: "user1", password: "pwd1111" };
const auth2 = { username: "user2", password: "pwd2222" };

/** Sends a request to a friend route */
function post(path: string, auth: object, payload: unknown) {
  return supertest(app).post(`/api/friend/${path}`).send({ auth, payload });
}

describe("POST /api/friend/chat", () => {
  it("should return 400 on ill-formed payloads", async () => {
    for (const payload of [4, {}, { username: "" }, { username: 3 }]) {
      response = await post("chat", auth0, payload);
      expect(response.status, JSON.stringify(payload)).toBe(400);
    }
    response = await supertest(app)
      .post("/api/friend/chat")
      .send({ payload: { username: "user1" } });
    expect(response.status).toBe(400);
  });

  it("should reject invalid authorization", async () => {
    response = await post("chat", { ...auth0, password: "wrong" }, { username: "user1" });
    expect(response.status).toBe(403);
    expect(response.body).toStrictEqual({ error: "Invalid credentials" });
  });

  it("should 404 for nonexistent users", async () => {
    response = await post("chat", auth0, { username: "nobody" });
    expect(response.status).toBe(404);
    expect(response.body).toStrictEqual({ error: "User not found" });
  });

  it("should only let friends open a chat", async () => {
    // user1 and user2 are not friends in the seed data
    response = await post("chat", auth2, { username: "user1" });
    expect(response.status).toBe(400);
    expect(response.body).toStrictEqual({ error: "Can only message between friends." });
  });

  it("should return a chat id for two friends", async () => {
    response = await post("chat", auth0, { username: "user1" });
    expect(response.status).toBe(200);
    expect(response.body).toStrictEqual({ chatId: expect.any(String), "friendReadCount": 0 });
  });

  it("should return the same chat every time, from either friend", async () => {
    const first = (await post("chat", auth0, { username: "user1" })).body.chatId;
    const again = (await post("chat", auth0, { username: "user1" })).body.chatId;
    const fromOtherSide = (await post("chat", auth1, { username: "user0" })).body.chatId;
    expect(again).toBe(first);
    expect(fromOtherSide).toBe(first);
  });

  it("should give each pair of friends a different chat", async () => {
    const withUser1 = (await post("chat", auth0, { username: "user1" })).body.chatId;
    const withUser2 = (await post("chat", auth0, { username: "user2" })).body.chatId;
    expect(withUser2).not.toBe(withUser1);
  });
});

describe("POST /api/friend/chats", () => {
  it("should return 400 without credentials", async () => {
    response = await supertest(app).post("/api/friend/chats").send({ payload: {} });
    expect(response.status).toBe(400);
  });

  it("should reject invalid authorization", async () => {
    response = await post("chats", { ...auth0, password: "wrong" }, {});
    expect(response.status).toBe(403);
    expect(response.body).toStrictEqual({ error: "Invalid credentials" });
  });

  it("should return no conversations before any chat is opened", async () => {
    response = await post("chats", auth2, {});
    expect(response.status).toBe(200);
    expect(response.body).toStrictEqual([]);
  });

  it("should not show one player's conversations to another", async () => {
    await post("chat", auth0, { username: "user1" });
    response = await post("chats", auth2, {});
    expect(response.body).toStrictEqual([]);
  });
});

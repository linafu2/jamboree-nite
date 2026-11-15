import { describe, expect, it } from "vitest";
import supertest, { type Response } from "supertest";
import type { ConversationSummary } from "@gamenite/shared";
import { app } from "../src/app.ts";

let response: Response;
const auth0 = { username: "user0", password: "pwd0000" };
const auth1 = { username: "user1", password: "pwd1111" };
const auth2 = { username: "user2", password: "pwd2222" };
const auth3 = { username: "user3", password: "pwd3333" };

const validPayloads: Record<string, unknown> = {
  create: { name: "Group", usernames: ["user1"] },
  add: { chatId: "any-chat", username: "user2" },
  remove: { chatId: "any-chat", username: "user2" },
  leave: { chatId: "any-chat" },
};

const invalidPayloads: Record<string, unknown[]> = {
  remove: [4, {}, { chatId: "abc" }, { username: "user1" }, { chatId: "", username: "user1" }],
};

describe("every group route", () => {
  it("should return 400 without credentials", async () => {
    for (const [path, payload] of Object.entries(validPayloads)) {
      response = await supertest(app).post(`/api/group/${path}`).send({ payload });
      expect(response.status, path).toBe(400);
      expect(response.body, path).toStrictEqual({ error: "Poorly-formed request" });
    }
  });

  it("should return 400 on ill-formed payloads", async () => {
    for (const [path, payloads] of Object.entries(invalidPayloads)) {
      for (const payload of payloads) {
        response = await post(path, auth0, payload);
        expect(response.status, `${path} ${JSON.stringify(payload)}`).toBe(400);
        expect(response.body).toStrictEqual({ error: "Poorly-formed request" });
      }
    }
  });

  it("should reject invalid authorization", async () => {
    for (const [path, payload] of Object.entries(validPayloads)) {
      response = await post(path, { ...auth0, password: "wrong" }, payload);
      expect(response.status, path).toBe(403);
      expect(response.body, path).toStrictEqual({ error: "Invalid credentials" });
    }
  });
});

/** Sends a request to a group route */
function post(path: string, auth: object, payload: unknown) {
  return supertest(app).post(`/api/group/${path}`).send({ auth, payload });
}

/** Creates a group and returns its chat id */
async function createGroup(auth: object, name: string, usernames: string[]): Promise<string> {
  response = await post("create", auth, { name, usernames });
  expect(response.status).toBe(200);
  return response.body.chatId as string;
}

/** A player's view of one group, from their conversation list */
async function groupSeenBy(auth: object, chatId: string) {
  const list = await supertest(app).post("/api/friend/chats").send({ auth, payload: {} });
  return (list.body as ConversationSummary[]).find((c) => c.chatId === chatId);
}

/** The usernames of a group's other members, as a player sees them, sorted */
async function membersSeenBy(auth: object, chatId: string) {
  return (await groupSeenBy(auth, chatId))?.members.map((m) => m.username).sort();
}

describe("POST /api/group/create", () => {
  it("should return 400 on ill-formed payloads", async () => {
    for (const badPayload of [
      4,
      {},
      { name: "Group" },
      { usernames: ["user1"] },
      { name: "", usernames: ["user1"] },
      { name: "   ", usernames: ["user1"] },
      { name: "x".repeat(51), usernames: ["user1"] },
      { name: "Group", usernames: [] },
      { name: "Group", usernames: "user1" },
    ]) {
      response = await post("create", auth0, badPayload);
      expect(response.status, JSON.stringify(badPayload)).toBe(400);
    }
  });

  it("should reject invalid authorization", async () => {
    response = await post(
      "create",
      { ...auth0, password: "wrong" },
      {
        name: "Group",
        usernames: ["user1"],
      },
    );
    expect(response.status).toBe(403);
    expect(response.body).toStrictEqual({ error: "Invalid credentials" });
  });

  it("should 404 if any player does not exist", async () => {
    response = await post("create", auth0, { name: "Group", usernames: ["user1", "nobody"] });
    expect(response.status).toBe(404);
    expect(response.body).toStrictEqual({ error: "User not found" });
  });

  it("should need at least one other player", async () => {
    response = await post("create", auth0, { name: "Group", usernames: ["user0"] });
    expect(response.status).toBe(400);
    expect(response.body).toStrictEqual({ error: "A group needs at least two members" });
  });

  it("should create a group every member can see", async () => {
    const chatId = await createGroup(auth0, "Study group", ["user1", "user2"]);

    expect(await groupSeenBy(auth0, chatId)).toMatchObject({
      kind: "group",
      title: "Study group",
      isOwner: true,
      lastMessage: null,
      unread: 0,
    });
    expect(await groupSeenBy(auth1, chatId)).toMatchObject({
      title: "Study group",
      isOwner: false,
    });
    expect(await membersSeenBy(auth0, chatId)).toStrictEqual(["user1", "user2"]);
    expect(await membersSeenBy(auth2, chatId)).toStrictEqual(["user0", "user1"]);
  });

  it("should not show the group to players who are not in it", async () => {
    const chatId = await createGroup(auth0, "Study group", ["user1"]);
    expect(await groupSeenBy(auth3, chatId)).toBeUndefined();
  });

  it("should allow players who are not friends", async () => {
    // user1 and user2 are not friends in the seed data
    await createGroup(auth1, "New people", ["user2"]);
  });
});

describe("POST /api/group/add", () => {
  it("should return 400 on ill-formed payloads", async () => {
    for (const badPayload of [
      4,
      {},
      { chatId: "abc" },
      { username: "user1" },
      { chatId: "", username: "user1" },
    ]) {
      response = await post("add", auth0, badPayload);
      expect(response.status, JSON.stringify(badPayload)).toBe(400);
    }
  });

  it("should reject invalid authorization", async () => {
    const chatId = await createGroup(auth0, "Study group", ["user1"]);
    response = await post("add", { ...auth0, password: "wrong" }, { chatId, username: "user2" });
    expect(response.status).toBe(403);
  });

  it("should 404 for nonexistent users", async () => {
    const chatId = await createGroup(auth0, "Study group", ["user1"]);
    response = await post("add", auth0, { chatId, username: "nobody" });
    expect(response.status).toBe(404);
  });

  it("should let the owner add a member", async () => {
    const chatId = await createGroup(auth0, "Study group", ["user1"]);
    response = await post("add", auth0, { chatId, username: "user2" });
    expect(response.status).toBe(200);

    expect(await membersSeenBy(auth0, chatId)).toStrictEqual(["user1", "user2"]);
    expect(await groupSeenBy(auth2, chatId)).toMatchObject({ title: "Study group" });
  });

  it("should only let the owner add members", async () => {
    const chatId = await createGroup(auth0, "Study group", ["user1"]);
    response = await post("add", auth1, { chatId, username: "user2" });
    expect(response.status).toBe(400);
    expect(response.body).toStrictEqual({ error: "Only the owner can add members" });
    expect(await groupSeenBy(auth2, chatId)).toBeUndefined();
  });

  it("should reject adding someone already in the group", async () => {
    const chatId = await createGroup(auth0, "Study group", ["user1"]);
    response = await post("add", auth0, { chatId, username: "user1" });
    expect(response.body).toStrictEqual({ error: "Already in the group" });
  });

  it("should reject chats that are not groups", async () => {
    response = await supertest(app)
      .post("/api/friend/chat")
      .send({ auth: auth0, payload: { username: "user1" } });
    const directChatId = response.body.chatId as string;

    response = await post("add", auth0, { chatId: directChatId, username: "user2" });
    expect(response.status).toBe(400);
    expect(response.body).toStrictEqual({ error: "Group not found" });
  });
});

describe("POST /api/group/remove", () => {
  it("should let the owner remove a member", async () => {
    const chatId = await createGroup(auth0, "Study group", ["user1", "user2"]);
    response = await post("remove", auth0, { chatId, username: "user2" });
    expect(response.status).toBe(200);

    expect(await groupSeenBy(auth2, chatId)).toBeUndefined();
    expect(await membersSeenBy(auth0, chatId)).toStrictEqual(["user1"]);
    expect(await membersSeenBy(auth1, chatId)).toStrictEqual(["user0"]);
  });

  it("should only let the owner remove members", async () => {
    const chatId = await createGroup(auth0, "Study group", ["user1", "user2"]);
    response = await post("remove", auth1, { chatId, username: "user2" });
    expect(response.status).toBe(400);
    expect(response.body).toStrictEqual({ error: "Only the owner can remove members" });
    expect(await groupSeenBy(auth2, chatId)).toBeDefined();
  });

  it("should not let the owner remove themself", async () => {
    const chatId = await createGroup(auth0, "Study group", ["user1"]);
    response = await post("remove", auth0, { chatId, username: "user0" });
    expect(response.body).toStrictEqual({ error: "The owner can leave the group instead" });
  });

  it("should reject removing someone who is not in the group", async () => {
    const chatId = await createGroup(auth0, "Study group", ["user1"]);
    response = await post("remove", auth0, { chatId, username: "user3" });
    expect(response.body).toStrictEqual({ error: "Not in the group" });
  });

  it("should 404 for nonexistent users", async () => {
    const chatId = await createGroup(auth0, "Study group", ["user1"]);
    response = await post("remove", auth0, { chatId, username: "nobody" });
    expect(response.status).toBe(404);
    expect(response.body).toStrictEqual({ error: "User not found" });
  });
});

describe("POST /api/group/leave", () => {
  it("should return 400 on ill-formed payloads", async () => {
    for (const payload of [4, {}, { chatId: "" }, { chatId: 5 }]) {
      response = await post("leave", auth0, payload);
      expect(response.status, JSON.stringify(payload)).toBe(400);
    }
  });

  it("should remove the player from the group", async () => {
    const chatId = await createGroup(auth0, "Study group", ["user1", "user2"]);
    response = await post("leave", auth1, { chatId });
    expect(response.status).toBe(200);

    expect(await groupSeenBy(auth1, chatId)).toBeUndefined();
    expect(await membersSeenBy(auth0, chatId)).toStrictEqual(["user2"]);
  });

  it("should pass ownership on when the owner leaves", async () => {
    const chatId = await createGroup(auth0, "Study group", ["user1", "user2"]);
    await post("leave", auth0, { chatId });

    expect(await groupSeenBy(auth1, chatId)).toMatchObject({ isOwner: true });
    expect(await groupSeenBy(auth2, chatId)).toMatchObject({ isOwner: false });

    response = await post("add", auth1, { chatId, username: "user3" });
    expect(response.status).toBe(200);
  });

  it("should delete the group when the last member leaves", async () => {
    const chatId = await createGroup(auth0, "Study group", ["user1"]);
    await post("leave", auth0, { chatId });
    await post("leave", auth1, { chatId });

    response = await post("leave", auth1, { chatId });
    expect(response.body).toStrictEqual({ error: "Group not found" });
  });

  it("should reject leaving a group the player is not in", async () => {
    const chatId = await createGroup(auth0, "Study group", ["user1"]);
    response = await post("leave", auth3, { chatId });
    expect(response.status).toBe(400);
    expect(response.body).toStrictEqual({ error: "Not in the group" });
  });

  it("should reject chats that do not exist", async () => {
    response = await post("leave", auth0, { chatId: "not-a-chat" });
    expect(response.body).toStrictEqual({ error: "Group not found" });
  });
});

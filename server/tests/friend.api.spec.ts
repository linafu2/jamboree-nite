import { describe, expect, it } from "vitest";
import supertest, { type Response } from "supertest";
import type { FriendRequestInfo, ProfileInfo } from "@gamenite/shared";
import { app } from "../src/app.ts";

let response: Response;
const auth0 = { username: "user0", password: "pwd0000" };
const auth1 = { username: "user1", password: "pwd1111" };
const auth2 = { username: "user2", password: "pwd2222" };
const auth3 = { username: "user3", password: "pwd3333" };
const auth5 = { username: "user5", password: "pwd5555" };

/** Sends a request to a friend route */
function post(path: string, auth: object, payload: unknown) {
  return supertest(app).post(`/api/friend/${path}`).send({ auth, payload });
}

/** The usernames in a list of users, sorted */
function names(users: { username: string }[]): string[] {
  return users.map(({ username }) => username).sort();
}

/** A player's friends and pending requests, as usernames */
async function friendsOf(auth: object) {
  const info = (await post("info", auth, {})).body as FriendRequestInfo;
  return {
    friends: names(info.friends),
    incoming: names(info.incomingRequests.map(({ sentBy }) => sentBy)),
    outgoing: names(info.outgoingRequests.map(({ sentTo }) => sentTo)),
  };
}

/** The id of the request a player received from the given username */
async function incomingRequestId(auth: object, from: string): Promise<string> {
  const info = (await post("info", auth, {})).body as FriendRequestInfo;
  return info.incomingRequests.find(({ sentBy }) => sentBy.username === from)!.requestID;
}

/** A player's progress toward Social Butterfly */
async function socialButterfly(username: string) {
  const profile = (await supertest(app).get(`/api/profile/${username}`)).body as ProfileInfo;
  return profile.achievements.find(({ definition }) => definition.id === "social-butterfly")!
    .progress;
}

const validPayloads: Record<string, unknown> = {
  info: {},
  request: { username: "user3" },
  accept: { requestID: "any-id" },
  decline: { requestID: "any-id" },
  revoke: { requestID: "any-id" },
  remove: { username: "user4" },
};

const invalidPayloads: Record<string, unknown[]> = {
  request: [4, {}, { username: "" }, { username: 3 }],
  accept: [4, {}, { requestID: "" }, { requestID: 5 }],
  decline: [4, {}, { requestID: "" }, { requestID: 5 }],
  revoke: [4, {}, { requestID: "" }, { requestID: 5 }],
  remove: [4, {}, { username: "" }, { username: 3 }],
};

describe("every friend route", () => {
  it("should return 400 without credentials", async () => {
    for (const [path, payload] of Object.entries(validPayloads)) {
      response = await supertest(app).post(`/api/friend/${path}`).send({ payload });
      expect(response.status, path).toBe(400);
      expect(response.body, path).toStrictEqual({ error: "Poorly-formed request" });
    }
  });

  it("should return 400 on ill-formed payloads", async () => {
    for (const [path, payloads] of Object.entries(invalidPayloads)) {
      for (const payload of payloads) {
        response = await post(path, auth1, payload);
        expect(response.status, `${path} ${JSON.stringify(payload)}`).toBe(400);
        expect(response.body).toStrictEqual({ error: "Poorly-formed request" });
      }
    }
  });

  it("should reject invalid authorization", async () => {
    for (const [path, payload] of Object.entries(validPayloads)) {
      response = await post(path, { ...auth1, password: "wrong" }, payload);
      expect(response.status, path).toBe(403);
      expect(response.body, path).toStrictEqual({ error: "Invalid credentials" });
    }
  });
});

describe("POST /api/friend/info", () => {
  it("should return 400 without credentials", async () => {
    response = await supertest(app).post("/api/friend/info").send({ payload: {} });
    expect(response.status).toBe(400);
  });

  it("should reject invalid authorization", async () => {
    response = await post("info", { ...auth1, password: "wrong" }, {});
    expect(response.status).toBe(403);
  });

  it("should return the seeded friends and requests", async () => {
    expect(await friendsOf(auth0)).toStrictEqual({
      friends: ["user1", "user2", "user3", "user4", "user5"],
      incoming: [],
      outgoing: [],
    });
    expect(await friendsOf(auth1)).toStrictEqual({
      friends: ["user0", "user4"],
      incoming: ["user3"],
      outgoing: ["user5"],
    });
  });

  it("should return user info, not ids", async () => {
    response = await post("info", auth1, {});
    expect(response.body.incomingRequests[0]).toMatchObject({
      requestID: expect.any(String),
      sentBy: { username: "user3", display: "Frau Drei" },
      sentTo: { username: "user1", display: "Yāo" },
      status: "pending",
    });
  });
});

describe("POST /api/friend/request", () => {
  it("should reject invalid authorization", async () => {
    response = await post("request", { ...auth2, password: "wrong" }, { username: "user3" });
    expect(response.status).toBe(403);
  });

  it("should 404 for nonexistent users", async () => {
    response = await post("request", auth2, { username: "nobody" });
    expect(response.status).toBe(404);
    expect(response.body).toStrictEqual({ error: "User not found" });
  });

  it("should send a request that both players can see", async () => {
    response = await post("request", auth2, { username: "user3" });
    expect(response.status).toBe(200);
    expect(
      names((response.body as FriendRequestInfo).outgoingRequests.map((r) => r.sentTo)),
    ).toStrictEqual(["user3"]);
    expect((await friendsOf(auth3)).incoming).toStrictEqual(["user2"]);
  });

  it("should reject requests to yourself, to friends, and duplicates", async () => {
    response = await post("request", auth2, { username: "user2" });
    expect(response.body).toStrictEqual({ error: "Cannot send friend request to yourself" });

    response = await post("request", auth1, { username: "user0" });
    expect(response.body).toStrictEqual({ error: "Already friends" });

    response = await post("request", auth1, { username: "user5" });
    expect(response.body).toStrictEqual({ error: "Request already sent" });

    response = await post("request", auth5, { username: "user1" });
    expect(response.status).toBe(400);
    expect(response.body).toStrictEqual({ error: "This user already sent you a request" });
  });
});

describe("POST /api/friend/accept", () => {
  it("should make both players friends", async () => {
    const requestID = await incomingRequestId(auth1, "user3");
    response = await post("accept", auth1, { requestID });
    expect(response.status).toBe(200);

    expect(await friendsOf(auth1)).toMatchObject({
      friends: ["user0", "user3", "user4"],
      incoming: [],
    });
    expect(await friendsOf(auth3)).toMatchObject({ friends: ["user0", "user1"], outgoing: [] });
  });

  it("should update both players' Social Butterfly progress", async () => {
    const requestID = await incomingRequestId(auth1, "user3");
    await post("accept", auth1, { requestID });

    expect(await socialButterfly("user1")).toMatchObject({ progress: 3, unlockedAt: null });
    expect(await socialButterfly("user3")).toMatchObject({ progress: 2, unlockedAt: null });
  });

  it("should only let the receiver accept", async () => {
    const requestID = await incomingRequestId(auth1, "user3");
    response = await post("accept", auth3, { requestID });
    expect(response.status).toBe(400);
    expect(response.body).toStrictEqual({ error: "Only the receiver can accept a request" });
    expect((await friendsOf(auth1)).incoming).toStrictEqual(["user3"]);
  });

  it("should return 400 for a request that does not exist", async () => {
    response = await post("accept", auth1, { requestID: "not-a-request" });
    expect(response.status).toBe(400);
    expect(response.body).toStrictEqual({ error: "Request not found" });
  });
});

describe("POST /api/friend/decline", () => {
  it("should remove the request and allow a new one later", async () => {
    const requestID = await incomingRequestId(auth1, "user3");
    response = await post("decline", auth1, { requestID });
    expect(response.status).toBe(200);
    expect((await friendsOf(auth1)).incoming).toStrictEqual([]);
    expect((await friendsOf(auth3)).outgoing).toStrictEqual([]);

    response = await post("request", auth3, { username: "user1" });
    expect(response.status).toBe(200);
  });

  it("should only let the receiver decline", async () => {
    const requestID = await incomingRequestId(auth1, "user3");
    response = await post("decline", auth3, { requestID });
    expect(response.body).toStrictEqual({ error: "Only the receiver can decline a request" });
  });
});

describe("POST /api/friend/revoke", () => {
  it("should cancel the request for both players", async () => {
    const requestID = await incomingRequestId(auth5, "user1");
    response = await post("revoke", auth1, { requestID });
    expect(response.status).toBe(200);
    expect((await friendsOf(auth1)).outgoing).toStrictEqual([]);
    expect((await friendsOf(auth5)).incoming).toStrictEqual([]);
  });

  it("should only let the sender revoke", async () => {
    const requestID = await incomingRequestId(auth5, "user1");
    response = await post("revoke", auth5, { requestID });
    expect(response.body).toStrictEqual({ error: "Only the sender can revoke a request" });
  });
});

describe("POST /api/friend/remove", () => {
  it("should end the friendship for both players", async () => {
    response = await post("remove", auth1, { username: "user4" });
    expect(response.status).toBe(200);
    expect((await friendsOf(auth1)).friends).toStrictEqual(["user0"]);
    expect((await friendsOf({ username: "user4", password: "pwd4444" })).friends).toStrictEqual([
      "user0",
    ]);
  });

  it("should keep Social Butterfly unlocked when a friend is removed", async () => {
    await post("remove", auth0, { username: "user5" });
    const progress = await socialButterfly("user0");
    expect(progress.progress).toBe(4);
    expect(progress.unlockedAt).not.toBeNull();
  });

  it("should reject removing someone who is not a friend", async () => {
    response = await post("remove", auth2, { username: "user3" });
    expect(response.body).toStrictEqual({
      error: "Cannot delete someone that is not your friend",
    });

    // A pending request
    response = await post("remove", auth1, { username: "user5" });
    expect(response.status).toBe(400);
  });

  it("should 404 for nonexistent users", async () => {
    response = await post("remove", auth1, { username: "nobody" });
    expect(response.status).toBe(404);
  });
});

import { describe, expect, it } from "vitest";
import { withAuth } from "./auth.types.ts";
import { zFriendRequestAction, zFriendUsernameRequest } from "./friends.types.ts";

describe("zFriendUsernameRequest", () => {
  it("accepts a username", () => {
    expect(zFriendUsernameRequest.safeParse({ username: "user1" })).toStrictEqual({
      success: true,
      data: { username: "user1" },
    });
  });

  it("rejects missing, empty, or non-string usernames", () => {
    for (const body of [{}, { username: "" }, { username: 3 }, { username: null }, "user1", null]) {
      expect(zFriendUsernameRequest.safeParse(body), JSON.stringify(body)).toMatchObject({
        success: false,
      });
    }
  });
});

describe("zFriendRequestAction", () => {
  it("accepts a request id", () => {
    expect(zFriendRequestAction.safeParse({ requestID: "a1:b2" })).toStrictEqual({
      success: true,
      data: { requestID: "a1:b2" },
    });
  });

  it("rejects missing, empty, or non-string request ids", () => {
    for (const body of [{}, { requestID: "" }, { requestID: 5 }, { requestId: "a1:b2" }]) {
      expect(zFriendRequestAction.safeParse(body), JSON.stringify(body)).toMatchObject({
        success: false,
      });
    }
  });
});

describe("friend requests with auth", () => {
  const auth = { username: "user0", password: "pwd0000" };

  it("accepts a well-formed request with credentials", () => {
    expect(
      withAuth(zFriendUsernameRequest).safeParse({ auth, payload: { username: "user1" } }),
    ).toMatchObject({ success: true });
  });

  it("rejects a request without credentials or payload", () => {
    expect(
      withAuth(zFriendUsernameRequest).safeParse({ payload: { username: "user1" } }),
    ).toMatchObject({
      success: false,
    });
    expect(withAuth(zFriendRequestAction).safeParse({ auth })).toMatchObject({ success: false });
  });
});

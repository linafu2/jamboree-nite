import { describe, expect, it, vi } from "vitest";
import supertest from "supertest";
import { app } from "../../src/app.ts";
import * as friendService from "../../src/services/friend.service.ts";
import * as conversationService from "../../src/services/conversation.service.ts";

vi.mock(import("../../src/services/friend.service.ts"), async (importOriginal) => {
  const original = await importOriginal();
  return {
    ...original,
    sendFriendRequest: vi.fn(original.sendFriendRequest),
    acceptFriendRequest: vi.fn(original.acceptFriendRequest),
    declineFriendRequest: vi.fn(original.declineFriendRequest),
    revokeFriendRequest: vi.fn(original.revokeFriendRequest),
    deleteFriend: vi.fn(original.deleteFriend),
  };
});

vi.mock(import("../../src/services/conversation.service.ts"), async (importOriginal) => {
  const original = await importOriginal();
  return {
    ...original,
    createPrivateChat: vi.fn(original.createPrivateChat),
    createGroupChat: vi.fn(original.createGroupChat),
    addGroupMember: vi.fn(original.addGroupMember),
    removeGroupMember: vi.fn(original.removeGroupMember),
    leaveGroup: vi.fn(original.leaveGroup),
  };
});

const auth0 = { username: "user0", password: "pwd0000" };
const NOT_AN_ERROR = "something that isn't an Error";

/** Each route, how to make its service fail, and a payload that gets that far */
const CASES: { route: string; fail: () => void; payload: object }[] = [
  {
    route: "friend/request",
    fail: () => vi.mocked(friendService.sendFriendRequest).mockRejectedValueOnce(NOT_AN_ERROR),
    payload: { username: "user3" },
  },
  {
    route: "friend/accept",
    fail: () => vi.mocked(friendService.acceptFriendRequest).mockRejectedValueOnce(NOT_AN_ERROR),
    payload: { requestID: "any" },
  },
  {
    route: "friend/decline",
    fail: () => vi.mocked(friendService.declineFriendRequest).mockRejectedValueOnce(NOT_AN_ERROR),
    payload: { requestID: "any" },
  },
  {
    route: "friend/revoke",
    fail: () => vi.mocked(friendService.revokeFriendRequest).mockRejectedValueOnce(NOT_AN_ERROR),
    payload: { requestID: "any" },
  },
  {
    route: "friend/remove",
    fail: () => vi.mocked(friendService.deleteFriend).mockRejectedValueOnce(NOT_AN_ERROR),
    payload: { username: "user1" },
  },
  {
    route: "friend/chat",
    fail: () =>
      vi.mocked(conversationService.createPrivateChat).mockRejectedValueOnce(NOT_AN_ERROR),
    payload: { username: "user1" },
  },
  {
    route: "group/create",
    fail: () => vi.mocked(conversationService.createGroupChat).mockRejectedValueOnce(NOT_AN_ERROR),
    payload: { name: "Group", usernames: ["user1"] },
  },
  {
    route: "group/add",
    fail: () => vi.mocked(conversationService.addGroupMember).mockRejectedValueOnce(NOT_AN_ERROR),
    payload: { chatId: "any", username: "user1" },
  },
  {
    route: "group/remove",
    fail: () =>
      vi.mocked(conversationService.removeGroupMember).mockRejectedValueOnce(NOT_AN_ERROR),
    payload: { chatId: "any", username: "user1" },
  },
  {
    route: "group/leave",
    fail: () => vi.mocked(conversationService.leaveGroup).mockRejectedValueOnce(NOT_AN_ERROR),
    payload: { chatId: "any" },
  },
];

describe("A service failure that isn't an Error", () => {
  for (const { route, fail, payload } of CASES) {
    it(`gives ${route} a general message`, async () => {
      fail();
      const response = await supertest(app).post(`/api/${route}`).send({ auth: auth0, payload });
      expect(response.status).toBe(400);
      expect(response.body).toStrictEqual({ error: "Request failed" });
    });
  }
});

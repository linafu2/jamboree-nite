import { beforeEach, describe, expect, it } from "vitest";
import { resetEverythingToDefaults } from "../../src/initRepository.ts";
import { getUserByUsername } from "../../src/services/auth.service.ts";
import {
  acceptFriendRequest,
  areFriends,
  declineFriendRequest,
  deleteFriend,
  friendKey,
  getFriendInfo,
  revokeFriendRequest,
  sendFriendRequest,
} from "../../src/services/friend.service.ts";

const userId = async (username: string) => (await getUserByUsername(username))!.userId;
const names = (users: { username: string }[]) => users.map((user) => user.username).sort();

beforeEach(async () => {
  // user 0 friends: user1, user2, user3, user4, user5
  // user 1 friends: user0, user4 | user 1 incoming req: user3 | user 1 outgoing req: user5
  // user 3 friends: user0 | user 3 outgoing req: user1
  // user 5 friends: user0 | user 5 incoming req: user1
  await resetEverythingToDefaults();
});

describe("friendKey", () => {
  it("gives the same key in either order", () => {
    expect(friendKey("a", "b")).toBe(friendKey("b", "a"));
  });
});

describe("getFriendInfo", () => {
  it("returns the seeded friends and requests", async () => {
    const info = await getFriendInfo(await userId("user1"));
    expect(names(info.friends)).toEqual(["user0", "user4"]);
    expect(info.incomingRequests.map((request) => request.sentBy.username)).toEqual(["user3"]);
    expect(info.outgoingRequests.map((request) => request.sentTo.username)).toEqual(["user5"]);
  });
});

describe("sendFriendRequest", () => {
  it("creates a pending request seen by both players", async () => {
    await sendFriendRequest(await userId("user2"), await userId("user3"));
    expect((await getFriendInfo(await userId("user2"))).outgoingRequests).toHaveLength(1);
    expect((await getFriendInfo(await userId("user3"))).incomingRequests).toHaveLength(1);
  });

  it("rejects sending to yourself", async () => {
    await expect(sendFriendRequest(await userId("user2"), await userId("user2"))).rejects.toThrow(
      "Cannot send friend request to yourself",
    );
  });

  it("rejects sending to a friend", async () => {
    await expect(sendFriendRequest(await userId("user1"), await userId("user0"))).rejects.toThrow(
      "Already friends",
    );
  });

  it("rejects a duplicate request in either direction", async () => {
    await expect(sendFriendRequest(await userId("user1"), await userId("user5"))).rejects.toThrow(
      "Request already sent",
    );
    await expect(sendFriendRequest(await userId("user5"), await userId("user1"))).rejects.toThrow(
      "This user already sent you a request",
    );
  });
});

describe("acceptFriendRequest", () => {
  it("makes both players friends", async () => {
    const key = friendKey(await userId("user1"), await userId("user3"));
    await acceptFriendRequest(key, await userId("user1"));
    expect(await areFriends(await userId("user1"), await userId("user3"))).toBe(true);
    expect(names((await getFriendInfo(await userId("user3"))).friends)).toContain("user1");
  });

  it("only lets the receiver accept", async () => {
    const key = friendKey(await userId("user1"), await userId("user3"));
    await expect(acceptFriendRequest(key, await userId("user3"))).rejects.toThrow(
      "Only the receiver can accept a request",
    );
  });

  it("rejects a request that does not exist", async () => {
    const key = friendKey(await userId("user2"), await userId("user3"));
    await expect(acceptFriendRequest(key, await userId("user3"))).rejects.toThrow(
      "Request not found",
    );
  });

  it("rejects accepting a request twice", async () => {
    const key = friendKey(await userId("user1"), await userId("user3"));
    await acceptFriendRequest(key, await userId("user1"));
    await expect(acceptFriendRequest(key, await userId("user1"))).rejects.toThrow(
      "Request is no longer pending",
    );
  });
});

describe("declineFriendRequest", () => {
  it("removes the request and allows a new one later", async () => {
    const key = friendKey(await userId("user1"), await userId("user3"));
    await declineFriendRequest(key, await userId("user1"));
    expect((await getFriendInfo(await userId("user1"))).incomingRequests).toHaveLength(0);
    await expect(sendFriendRequest(await userId("user3"), await userId("user1"))).resolves.toBe(
      key,
    );
    expect((await getFriendInfo(await userId("user1"))).incomingRequests).toHaveLength(1);
  });

  it("only lets the receiver decline", async () => {
    const key = friendKey(await userId("user1"), await userId("user3"));
    await expect(declineFriendRequest(key, await userId("user3"))).rejects.toThrow(
      "Only the receiver can decline a request",
    );
  });
});

describe("revokeFriendRequest", () => {
  it("removes the request for both players", async () => {
    const key = friendKey(await userId("user1"), await userId("user5"));
    expect((await getFriendInfo(await userId("user1"))).outgoingRequests).toHaveLength(1);
    expect((await getFriendInfo(await userId("user5"))).incomingRequests).toHaveLength(1);
    await revokeFriendRequest(key, await userId("user1"));
    expect((await getFriendInfo(await userId("user1"))).outgoingRequests).toHaveLength(0);
    expect((await getFriendInfo(await userId("user5"))).incomingRequests).toHaveLength(0);
  });

  it("only lets the sender revoke", async () => {
    const key = friendKey(await userId("user1"), await userId("user5"));
    await expect(revokeFriendRequest(key, await userId("user5"))).rejects.toThrow(
      "Only the sender can revoke a request",
    );
  });
});

describe("deleteFriend", () => {
  it("ends the friendship for both players", async () => {
    expect(await areFriends(await userId("user1"), await userId("user4"))).toBe(true);
    await deleteFriend(await userId("user1"), await userId("user4"));
    expect(await areFriends(await userId("user1"), await userId("user4"))).toBe(false);
    expect(names((await getFriendInfo(await userId("user4"))).friends)).toEqual(["user0"]);
  });

  it("rejects removing someone who is not a friend", async () => {
    await expect(deleteFriend(await userId("user2"), await userId("user3"))).rejects.toThrow(
      "Cannot delete someone that is not your friend",
    );

    // a pending request
    await expect(deleteFriend(await userId("user1"), await userId("user5"))).rejects.toThrow(
      "Cannot delete someone that is not your friend",
    );
  });
});

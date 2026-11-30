import { describe, expect, it } from "vitest";
import { getUserByUsername } from "../../src/services/auth.service.ts";
import {
  createGroupChat,
  createPrivateChat,
  leaveGroup,
} from "../../src/services/conversation.service.ts";
import { createUser } from "../../src/services/user.service.ts";
import {
  getChatPresence,
  getFriendPresence,
  getPresence,
  markActive,
  removeSocket,
} from "../../src/services/presence.service.ts";

// Seeded users get new ids every time the repository resets, so pages left
// connected by earlier tests never count for the users in these tests.

const userId = async (username: string) => (await getUserByUsername(username))!.userId;
const names = (list: { username: string }[]) => list.map((p) => p.username).sort();

const earlier = new Date("2026-11-23T11:00:00.000Z");
const later = new Date("2026-11-23T12:00:00.000Z");

describe("getPresence", () => {
  it("reports a player who was never active as offline with no last active time", async () => {
    expect(await getPresence(await userId("user1"))).toStrictEqual({
      username: "user1",
      connected: false,
      lastActiveAt: null,
    });
  });

  it("reports a player as connected once they are active", async () => {
    await markActive("tab", await userId("user1"), earlier);
    expect(await getPresence(await userId("user1"))).toStrictEqual({
      username: "user1",
      connected: true,
      lastActiveAt: earlier,
    });
  });

  it("keeps the latest activity time", async () => {
    const user1 = await userId("user1");
    await markActive("tab", user1, earlier);
    await markActive("tab", user1, later);
    expect((await getPresence(user1)).lastActiveAt).toStrictEqual(later);
  });
});

describe("removeSocket", () => {
  it("stops counting a page as connected, but keeps the last active time", async () => {
    const user1 = await userId("user1");
    await markActive("tab", user1, earlier);
    removeSocket("tab");
    expect(await getPresence(user1)).toStrictEqual({
      username: "user1",
      connected: false,
      lastActiveAt: earlier,
    });
  });

  it("keeps a player connected while any of their pages is still open", async () => {
    const user1 = await userId("user1");
    await markActive("tab-1", user1, earlier);
    await markActive("tab-2", user1, earlier);

    removeSocket("tab-1");
    expect((await getPresence(user1)).connected).toBe(true);

    removeSocket("tab-2");
    expect((await getPresence(user1)).connected).toBe(false);
  });

  it("ignores pages it doesn't know, and pages removed twice", async () => {
    expect(() => removeSocket("never-seen")).not.toThrow();
    await markActive("tab", await userId("user1"), earlier);
    removeSocket("tab");
    expect(() => removeSocket("tab")).not.toThrow();
  });
});

describe("markActive", () => {
  it("moves a page to whoever logs in on it next", async () => {
    const user1 = await userId("user1");
    const user2 = await userId("user2");
    await markActive("shared-tab", user1, earlier);
    await markActive("shared-tab", user2, later);

    expect(await getPresence(user1)).toStrictEqual({
      username: "user1",
      connected: false,
      lastActiveAt: earlier,
    });
    expect((await getPresence(user2)).connected).toBe(true);
  });

  it("keeps the first player connected on their other pages after one page switches", async () => {
    const user1 = await userId("user1");
    await markActive("tab-1", user1, earlier);
    await markActive("tab-2", user1, earlier);
    await markActive("tab-1", await userId("user2"), later);

    expect((await getPresence(user1)).connected).toBe(true);
  });
});

describe("getFriendPresence", () => {
  it("lists accepted friends only, not pending requests", async () => {
    // user1 is friends with user0 and user4, and has pending requests with user3 and user5
    expect(names(await getFriendPresence(await userId("user1")))).toEqual(["user0", "user4"]);
  });

  it("includes each friend's connection and last active time", async () => {
    await markActive("tab", await userId("user0"), earlier);
    const list = await getFriendPresence(await userId("user1"));
    expect(list.find((p) => p.username === "user0")).toStrictEqual({
      username: "user0",
      connected: true,
      lastActiveAt: earlier,
    });
    expect(list.find((p) => p.username === "user4")).toStrictEqual({
      username: "user4",
      connected: false,
      lastActiveAt: null,
    });
  });

  it("lists nobody for a player with no friends", async () => {
    await createUser("user6", "pwd6666", new Date());
    expect(await getFriendPresence(await userId("user6"))).toStrictEqual([]);
  });
});

describe("getChatPresence", () => {
  it("lists nobody before the player is in any chats", async () => {
    expect(await getChatPresence(await userId("user1"))).toStrictEqual([]);
  });

  it("lists the other player in each direct chat", async () => {
    const user0 = await userId("user0");
    await createPrivateChat(user0, await userId("user1"));
    await createPrivateChat(user0, await userId("user2"));

    expect(names(await getChatPresence(user0))).toEqual(["user1", "user2"]);
    expect(names(await getChatPresence(await userId("user1")))).toEqual(["user0"]);
  });

  it("lists group members even when they aren't the player's friends", async () => {
    // user1 and user5 only have a pending request between them
    await createGroupChat(await userId("user0"), "Squad", [
      await userId("user1"),
      await userId("user5"),
    ]);
    expect(names(await getChatPresence(await userId("user5")))).toEqual(["user0", "user1"]);
  });

  it("lists each person once, even if they share several chats", async () => {
    const user0 = await userId("user0");
    const user1 = await userId("user1");
    await createPrivateChat(user0, user1);
    await createGroupChat(user0, "Squad", [user1, await userId("user2")]);

    expect(names(await getChatPresence(user1))).toEqual(["user0", "user2"]);
  });

  it("leaves out chats the player isn't in", async () => {
    await createGroupChat(await userId("user2"), "Others", [
      await userId("user3"),
      await userId("user4"),
    ]);
    expect(await getChatPresence(await userId("user1"))).toStrictEqual([]);
  });

  it("stops listing someone after they leave the group", async () => {
    const user5 = await userId("user5");
    const chatId = await createGroupChat(await userId("user0"), "Squad", [
      await userId("user1"),
      user5,
    ]);
    await leaveGroup(chatId, user5);

    expect(names(await getChatPresence(await userId("user1")))).toEqual(["user0"]);
  });

  it("includes each person's connection status", async () => {
    const user1 = await userId("user1");
    await createPrivateChat(await userId("user0"), user1);
    await markActive("tab", user1, later);

    expect(await getChatPresence(await userId("user0"))).toStrictEqual([
      { username: "user1", connected: true, lastActiveAt: later },
    ]);
  });
});

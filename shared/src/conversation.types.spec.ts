import { describe, expect, it } from "vitest";
import { zCreateGroupRequest, zGroupMemberRequest, zGroupRequest } from "./conversation.types.ts";

describe("zCreateGroupRequest", () => {
  it("accepts a name and at least one player", () => {
    expect(
      zCreateGroupRequest.safeParse({ name: "Study group", usernames: ["user1"] }),
    ).toStrictEqual({
      success: true,
      data: { name: "Study group", usernames: ["user1"] },
    });
  });

  it("trims spaces around the name", () => {
    expect(
      zCreateGroupRequest.safeParse({ name: "  Study group  ", usernames: ["user1"] }),
    ).toMatchObject({
      success: true,
      data: { name: "Study group" },
    });
  });

  it("accepts a name of exactly 50 characters but not longer", () => {
    const name = "x".repeat(50);
    expect(zCreateGroupRequest.safeParse({ name, usernames: ["user1"] })).toMatchObject({
      success: true,
    });
    expect(zCreateGroupRequest.safeParse({ name: name + "x", usernames: ["user1"] })).toMatchObject(
      {
        success: false,
      },
    );
  });

  it("rejects missing or empty names and player lists", () => {
    for (const body of [
      {},
      { name: "Group" },
      { usernames: ["user1"] },
      { name: "", usernames: ["user1"] },
      { name: "   ", usernames: ["user1"] },
      { name: "Group", usernames: [] },
      { name: "Group", usernames: [""] },
      { name: "Group", usernames: "user1" },
    ]) {
      expect(zCreateGroupRequest.safeParse(body), JSON.stringify(body)).toMatchObject({
        success: false,
      });
    }
  });
});

describe("zGroupMemberRequest", () => {
  it("accepts a chat id and a username", () => {
    expect(zGroupMemberRequest.safeParse({ chatId: "abc", username: "user1" })).toMatchObject({
      success: true,
    });
  });

  it("rejects missing or empty fields", () => {
    for (const body of [
      {},
      { chatId: "abc" },
      { username: "user1" },
      { chatId: "", username: "user1" },
    ]) {
      expect(zGroupMemberRequest.safeParse(body), JSON.stringify(body)).toMatchObject({
        success: false,
      });
    }
  });
});

describe("zGroupRequest", () => {
  it("accepts a chat id", () => {
    expect(zGroupRequest.safeParse({ chatId: "abc" })).toMatchObject({ success: true });
  });

  it("rejects a missing, empty, or non-string chat id", () => {
    for (const body of [{}, { chatId: "" }, { chatId: 5 }]) {
      expect(zGroupRequest.safeParse(body), JSON.stringify(body)).toMatchObject({ success: false });
    }
  });
});

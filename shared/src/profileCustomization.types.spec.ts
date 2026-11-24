import { describe, expect, it } from "vitest";
import { MAX_PROFILE_BADGES, zBadges, zProfileUpdateRequest, zTitle } from "./index.ts";

describe("zTitle", () => {
  it("accepts every title an achievement rewards", () => {
    for (const title of ["Veteran", "Winner"]) {
      expect(zTitle.safeParse(title), title).toStrictEqual({ success: true, data: title });
    }
  });

  it("rejects titles no achievement rewards, with a message", () => {
    for (const title of ["Legend", "", "winner", " Winner"]) {
      const result = zTitle.safeParse(title);
      expect(result.success, JSON.stringify(title)).toBe(false);
      expect(result.error?.issues[0]?.message).toBe("Unknown title");
    }
  });
});

describe("zBadges", () => {
  it("accepts badges that achievements reward, and the empty list", () => {
    expect(zBadges.parse(["flame", "trophy"])).toStrictEqual(["flame", "trophy"]);
    expect(zBadges.parse([])).toStrictEqual([]);
  });

  it("drops repeats before counting, keeping the first of each", () => {
    const badges = zBadges.parse(["trophy", "flame", "trophy", "butterfly", "flame"]);
    expect(badges).toStrictEqual(["trophy", "flame", "butterfly"]);
    expect(badges.length).toBeLessThanOrEqual(MAX_PROFILE_BADGES);
  });

  it("rejects badges no achievement rewards, with a message", () => {
    const result = zBadges.safeParse(["flame", "crown"]);
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe("Unknown badge");
  });
});

describe("a profile update's title and badges", () => {
  it("accepts a title, a null title, and a list of badges", () => {
    for (const payload of [{ title: "Winner" }, { title: null }, { badges: [] }]) {
      expect(zProfileUpdateRequest.safeParse(payload), JSON.stringify(payload)).toMatchObject({
        success: true,
      });
    }
    expect(zProfileUpdateRequest.parse({ title: "Winner", badges: ["trophy"] })).toStrictEqual({
      title: "Winner",
      badges: ["trophy"],
    });
  });

  it("rejects titles and badges of the wrong type", () => {
    for (const payload of [{ title: 3 }, { badges: "flame" }, { badges: null }, { badges: [3] }]) {
      expect(zProfileUpdateRequest.safeParse(payload), JSON.stringify(payload)).toMatchObject({
        success: false,
      });
    }
  });
});

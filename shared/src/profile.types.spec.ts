import { describe, expect, it } from "vitest";
import {
  MAX_BIO_LENGTH,
  PROFILE_THEMES,
  zAchievementCondition,
  zProfileUpdateRequest,
} from "./index.ts";

describe("zProfileUpdateRequest", () => {
  it("accepts partial updates", () => {
    expect(zProfileUpdateRequest.safeParse({})).toMatchObject({ success: true });
    expect(zProfileUpdateRequest.safeParse({ bio: "hi" })).toMatchObject({ success: true });
    expect(zProfileUpdateRequest.safeParse({ avatar: "https://example.com/a.png" })).toMatchObject({
      success: true,
    });
  });

  it("accepts avatar links on any host, including localhost and addresses", () => {
    for (const avatar of [
      "http://localhost:4530/a.png",
      "http://127.0.0.1/a.png",
      "https://a.co/a",
    ]) {
      expect(zProfileUpdateRequest.safeParse({ avatar }), avatar).toMatchObject({ success: true });
    }
  });

  it("accepts a null avatar, which removes the avatar", () => {
    expect(zProfileUpdateRequest.safeParse({ avatar: null })).toStrictEqual({
      success: true,
      data: { avatar: null },
    });
  });

  it("accepts a bio of exactly the maximum length but not longer", () => {
    const bio = "x".repeat(MAX_BIO_LENGTH);
    expect(zProfileUpdateRequest.safeParse({ bio })).toMatchObject({ success: true });
    expect(zProfileUpdateRequest.safeParse({ bio: bio + "x" })).toMatchObject({ success: false });
  });

  it("rejects avatars that are not web links", () => {
    for (const avatar of ["not a url", "javascript:alert(1)", "data:image/png;base64,AAAA", ""]) {
      expect(zProfileUpdateRequest.safeParse({ avatar }), avatar).toMatchObject({ success: false });
    }
  });

  it("accepts every theme, and null to go back to the default", () => {
    for (const theme of [...PROFILE_THEMES, null]) {
      expect(zProfileUpdateRequest.safeParse({ theme }), `${theme}`).toMatchObject({
        success: true,
      });
    }
  });

  it("rejects themes that do not exist", () => {
    for (const theme of ["neon", "", "Ocean", 3]) {
      expect(zProfileUpdateRequest.safeParse({ theme }), `${theme}`).toMatchObject({
        success: false,
      });
    }
  });
});

describe("zAchievementCondition", () => {
  it("accepts a metric with or without a game", () => {
    expect(zAchievementCondition.safeParse({ metric: "wins", target: 5 })).toMatchObject({
      success: true,
    });
    expect(
      zAchievementCondition.safeParse({ metric: "wins", game: "nim", target: 5 }),
    ).toMatchObject({ success: true });
  });

  it("rejects bad targets, metrics, and games", () => {
    expect(zAchievementCondition.safeParse({ metric: "wins", target: 0 })).toMatchObject({
      success: false,
    });
    expect(zAchievementCondition.safeParse({ metric: "xp", target: 5 })).toMatchObject({
      success: false,
    });
    expect(
      zAchievementCondition.safeParse({ metric: "wins", game: "chess", target: 5 }),
    ).toMatchObject({ success: false });
  });

  it("accepts the metrics other features report", () => {
    for (const metric of ["friends", "tournamentWins", "themeChanges"]) {
      expect(zAchievementCondition.safeParse({ metric, target: 1 }), metric).toMatchObject({
        success: true,
      });
    }
  });

  it("rejects limiting anything but match counts to one game", () => {
    for (const metric of ["bestWinStreak", "friends", "tournamentWins", "themeChanges"]) {
      expect(
        zAchievementCondition.safeParse({ metric, game: "nim", target: 3 }),
        metric,
      ).toMatchObject({ success: false });
    }
  });
});

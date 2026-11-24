import { describe, expect, it } from "vitest";
import {
  MAX_BIO_LENGTH,
  MAX_PROFILE_DECORATIONS,
  PROFILE_BANNERS,
  PROFILE_DECORATIONS,
  PROFILE_THEMES,
  describeProfileUpdateError,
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
    for (const theme of ["plaid", "", "Neon", "ocean", 3]) {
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

describe("zProfileUpdateRequest appearance fields", () => {
  it("accepts every banner, and null to remove the banner", () => {
    for (const banner of [...PROFILE_BANNERS, null]) {
      expect(zProfileUpdateRequest.safeParse({ banner }), `${banner}`).toMatchObject({
        success: true,
      });
    }
  });

  it("rejects banners that do not exist", () => {
    for (const banner of ["rainbow", "", "Stars", 3]) {
      expect(zProfileUpdateRequest.safeParse({ banner }), `${banner}`).toMatchObject({
        success: false,
      });
    }
  });

  it("accepts any choice of decorations, including none", () => {
    expect(zProfileUpdateRequest.safeParse({ decorations: [] })).toMatchObject({ success: true });
    for (const decoration of PROFILE_DECORATIONS) {
      expect(zProfileUpdateRequest.safeParse({ decorations: [decoration] })).toMatchObject({
        success: true,
      });
    }
    const most = PROFILE_DECORATIONS.slice(0, MAX_PROFILE_DECORATIONS);
    expect(zProfileUpdateRequest.safeParse({ decorations: most })).toMatchObject({
      success: true,
      data: { decorations: most },
    });
  });

  it("rejects decorations that do not exist, and null, which is not a list", () => {
    for (const decorations of [["fireworks"], ["confetti", ""], "confetti", null, [3]]) {
      expect(
        zProfileUpdateRequest.safeParse({ decorations }),
        JSON.stringify(decorations),
      ).toMatchObject({ success: false });
    }
  });

  it("drops a decoration that is listed twice instead of counting it twice", () => {
    expect(
      zProfileUpdateRequest.safeParse({ decorations: ["confetti", "sparkles", "confetti"] }),
    ).toMatchObject({ success: true, data: { decorations: ["confetti", "sparkles"] } });
    // Four entries but only two different decorations is within the limit
    expect(
      zProfileUpdateRequest.safeParse({
        decorations: ["confetti", "confetti", "confetti", "sparkles"],
      }),
    ).toMatchObject({ success: true });
  });

  it("rejects more decorations than the limit, and says why", () => {
    const tooMany = PROFILE_DECORATIONS.slice(0, MAX_PROFILE_DECORATIONS + 1);
    const result = zProfileUpdateRequest.safeParse({ decorations: tooMany });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(describeProfileUpdateError(result.error)).toBe(
        `Choose at most ${MAX_PROFILE_DECORATIONS} decorations`,
      );
    }
  });

  it("names the unknown banner or decoration in its error", () => {
    const banner = zProfileUpdateRequest.safeParse({ banner: "rainbow" });
    const decoration = zProfileUpdateRequest.safeParse({ decorations: ["fireworks"] });
    expect(banner.success || describeProfileUpdateError(banner.error)).toBe("Unknown banner");
    expect(decoration.success || describeProfileUpdateError(decoration.error)).toBe(
      "Unknown decoration",
    );
  });
});

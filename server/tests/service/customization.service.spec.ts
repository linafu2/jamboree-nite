import { describe, expect, it } from "vitest";
import type { AchievementStatus, ProfileCustomization } from "@gamenite/shared";
import {
  eligibleCustomization,
  limitToEligible,
} from "../../src/services/customization.service.ts";

// An achievement in the shape the profile reports, unlocked or not
function status(
  id: string,
  unlocked: boolean,
  reward?: { title?: string; badge?: string; decoration?: string },
): AchievementStatus {
  return {
    definition: {
      id,
      name: id,
      description: id,
      icon: "⭐",
      condition: { metric: "wins", target: 1 },
      ...(reward ? { reward } : {}),
    },
    progress: {
      achievementId: id,
      progress: unlocked ? 1 : 0,
      unlockedAt: unlocked ? new Date() : null,
    },
  };
}

describe("eligibleCustomization", () => {
  it("allows nothing when no achievement is unlocked", () => {
    const achievements = [
      status("a", false, { title: "A", badge: "a", decoration: "confetti" }),
      status("b", false),
    ];
    expect(eligibleCustomization(achievements)).toStrictEqual({
      titles: [],
      badges: [],
      showcase: [],
      decorations: [],
    });
  });

  it("allows the rewards and the showcase of unlocked achievements only", () => {
    const achievements = [
      status("a", true, { title: "A", badge: "flame", decoration: "confetti" }),
      status("b", false, { title: "B", badge: "trophy", decoration: "hearts" }),
      status("c", true),
    ];
    expect(eligibleCustomization(achievements)).toStrictEqual({
      titles: ["A"],
      badges: ["flame"],
      showcase: ["a", "c"],
      decorations: ["confetti"],
    });
  });

  it("lists a reward once even when two achievements give it", () => {
    const achievements = [
      status("a", true, { title: "Same" }),
      status("b", true, { title: "Same" }),
    ];
    expect(eligibleCustomization(achievements).titles).toStrictEqual(["Same"]);
  });

  it("unlocks a decoration only through the achievement that rewards it", () => {
    const achievements = [
      status("a", true, { decoration: "sparkles" }),
      status("b", false, { decoration: "snowfall" }),
      status("c", true, { decoration: "petals" }),
    ];
    expect(eligibleCustomization(achievements).decorations).toStrictEqual(["sparkles", "petals"]);
  });

  it("lists a decoration once even when two achievements give it", () => {
    const achievements = [
      status("a", true, { decoration: "hearts" }),
      status("b", true, { decoration: "hearts" }),
    ];
    expect(eligibleCustomization(achievements).decorations).toStrictEqual(["hearts"]);
  });
});

describe("limitToEligible", () => {
  const chosen: ProfileCustomization = {
    title: "Veteran",
    badges: ["trophy", "flame", "butterfly"],
    showcase: ["hot-streak", "first-win"],
    theme: "neon",
    banner: "stars",
    decorations: ["confetti", "snowfall", "hearts"],
  };

  it("keeps what is eligible, in the order it was chosen", () => {
    const limited = limitToEligible(chosen, {
      titles: ["Veteran"],
      badges: ["flame", "trophy"],
      showcase: ["first-win", "hot-streak"],
      decorations: ["hearts", "snowfall", "confetti"],
    });
    expect(limited).toStrictEqual({
      ...chosen,
      badges: ["trophy", "flame"],
      showcase: ["hot-streak", "first-win"],
    });
  });

  it("drops a title, badges, and showcase items that are not eligible", () => {
    const limited = limitToEligible(chosen, {
      titles: [],
      badges: [],
      showcase: ["first-win"],
      decorations: ["confetti"],
    });
    expect(limited).toStrictEqual({
      badges: [],
      showcase: ["first-win"],
      theme: "neon",
      banner: "stars",
      decorations: ["confetti"],
    });
    expect("title" in limited).toBe(false);
  });

  it("does not change the theme or banner, which are open to everyone", () => {
    const limited = limitToEligible(chosen, {
      titles: [],
      badges: [],
      showcase: [],
      decorations: [],
    });
    expect(limited).toMatchObject({ theme: "neon", banner: "stars" });
  });

  it("drops the decorations that have not been unlocked, and keeps the order of the rest", () => {
    const limited = limitToEligible(chosen, {
      titles: [],
      badges: [],
      showcase: [],
      decorations: ["hearts", "confetti"],
    });
    expect(limited.decorations).toStrictEqual(["confetti", "hearts"]);

    const none = limitToEligible(chosen, { titles: [], badges: [], showcase: [], decorations: [] });
    expect(none.decorations).toStrictEqual([]);
  });
});

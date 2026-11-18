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
  reward?: { title?: string; badge?: string },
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
    const achievements = [status("a", false, { title: "A", badge: "a" }), status("b", false)];
    expect(eligibleCustomization(achievements)).toStrictEqual({
      titles: [],
      badges: [],
      showcase: [],
    });
  });

  it("allows the rewards and the showcase of unlocked achievements only", () => {
    const achievements = [
      status("a", true, { title: "A", badge: "flame" }),
      status("b", false, { title: "B", badge: "trophy" }),
      status("c", true),
    ];
    expect(eligibleCustomization(achievements)).toStrictEqual({
      titles: ["A"],
      badges: ["flame"],
      showcase: ["a", "c"],
    });
  });

  it("lists a reward once even when two achievements give it", () => {
    const achievements = [
      status("a", true, { title: "Same" }),
      status("b", true, { title: "Same" }),
    ];
    expect(eligibleCustomization(achievements).titles).toStrictEqual(["Same"]);
  });
});

describe("limitToEligible", () => {
  const chosen: ProfileCustomization = {
    title: "Veteran",
    badges: ["trophy", "flame", "butterfly"],
    showcase: ["hot-streak", "first-win"],
    theme: "ocean",
    banner: "stars",
    decorations: ["confetti"],
  };

  it("keeps what is eligible, in the order it was chosen", () => {
    const limited = limitToEligible(chosen, {
      titles: ["Veteran"],
      badges: ["flame", "trophy"],
      showcase: ["first-win", "hot-streak"],
    });
    expect(limited).toStrictEqual({
      ...chosen,
      badges: ["trophy", "flame"],
      showcase: ["hot-streak", "first-win"],
    });
  });

  it("drops a title, badges, and showcase items that are not eligible", () => {
    const limited = limitToEligible(chosen, { titles: [], badges: [], showcase: ["first-win"] });
    expect(limited).toStrictEqual({
      badges: [],
      showcase: ["first-win"],
      theme: "ocean",
      banner: "stars",
      decorations: ["confetti"],
    });
    expect("title" in limited).toBe(false);
  });

  it("does not change the theme, banner, or decorations", () => {
    const limited = limitToEligible(chosen, { titles: [], badges: [], showcase: [] });
    expect(limited).toMatchObject({ theme: "ocean", banner: "stars", decorations: ["confetti"] });
  });
});

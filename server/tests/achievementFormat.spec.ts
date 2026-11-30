import { describe, expect, it } from "vitest";
import { ACHIEVEMENT_CATALOG } from "@gamenite/shared";
import { progressUnit, rewardText } from "../../client/src/util/achievementFormat.ts";

describe("progressUnit", () => {
  it("says what each metric counts", () => {
    expect(progressUnit({ metric: "played", target: 25 })).toBe("matches played");
    expect(progressUnit({ metric: "wins", target: 1 })).toBe("wins");
    expect(progressUnit({ metric: "losses", target: 1 })).toBe("losses");
    expect(progressUnit({ metric: "draws", target: 1 })).toBe("draws");
    expect(progressUnit({ metric: "bestWinStreak", target: 3 })).toBe("wins in a row");
    expect(progressUnit({ metric: "friends", target: 5 })).toBe("friends");
    expect(progressUnit({ metric: "tournamentWins", target: 1 })).toBe("tournaments won");
    expect(progressUnit({ metric: "themeChanges", target: 1 })).toBe("theme changes");
  });

  it("names the game when one is given", () => {
    expect(progressUnit({ metric: "wins", game: "nim", target: 5 }, "Nim")).toBe("wins in Nim");
    expect(progressUnit({ metric: "played", game: "guess", target: 2 }, "Number Guesser")).toBe(
      "matches played in Number Guesser",
    );
  });

  it("leaves the game out when no name is given", () => {
    expect(progressUnit({ metric: "wins", game: "nim", target: 5 })).toBe("wins");
  });

  it("has a unit for every achievement in the catalog", () => {
    for (const { id, condition } of ACHIEVEMENT_CATALOG) {
      expect(progressUnit(condition), id).not.toMatch(/undefined/);
    }
  });
});

describe("rewardText", () => {
  it("is null for an achievement with no reward", () => {
    expect(rewardText(undefined)).toBeNull();
    expect(rewardText({})).toBeNull();
  });

  it("lists the title, badge, and decoration, in that order", () => {
    expect(rewardText({ title: "Winner", badge: "trophy", decoration: "bubbles" })).toBe(
      '"Winner" title, a profile badge, Bubbles decoration',
    );
  });

  it("lists only the parts a reward has", () => {
    expect(rewardText({ title: "Veteran", decoration: "snowfall" })).toBe(
      '"Veteran" title, Snowfall decoration',
    );
    expect(rewardText({ badge: "flame", decoration: "sparkles" })).toBe(
      "a profile badge, Sparkles decoration",
    );
    expect(rewardText({ decoration: "confetti" })).toBe("Confetti decoration");
  });

  it("leaves out a decoration this version doesn't know", () => {
    expect(rewardText({ decoration: "lasers" })).toBeNull();
    expect(rewardText({ title: "Winner", decoration: "lasers" })).toBe('"Winner" title');
  });

  it("describes every reward in the catalog", () => {
    for (const { id, reward } of ACHIEVEMENT_CATALOG) {
      if (reward) expect(rewardText(reward), id).not.toBeNull();
    }
  });
});

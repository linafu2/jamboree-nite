import { describe, expect, it } from "vitest";
import { ACHIEVEMENT_CATALOG, PROFILE_DECORATIONS, zAchievementDefinition } from "./index.ts";

describe("ACHIEVEMENT_CATALOG", () => {
  it("has exactly the six predefined achievements, in order", () => {
    expect(ACHIEVEMENT_CATALOG.map(({ name }) => name)).toStrictEqual([
      "First Win",
      "Hot Streak",
      "Veteran",
      "Social Butterfly",
      "Winner",
      "Customizer",
    ]);
  });

  it("asks for what the work breakdown says", () => {
    const byName = Object.fromEntries(
      ACHIEVEMENT_CATALOG.map(({ name, condition }) => [name, condition]),
    );
    expect(byName["First Win"]).toStrictEqual({ metric: "wins", target: 1 });
    expect(byName["Hot Streak"]).toStrictEqual({ metric: "bestWinStreak", target: 3 });
    expect(byName["Veteran"]).toStrictEqual({ metric: "played", target: 25 });
    expect(byName["Social Butterfly"]).toStrictEqual({ metric: "friends", target: 5 });
    expect(byName["Winner"]).toStrictEqual({ metric: "tournamentWins", target: 1 });
    expect(byName["Customizer"]).toStrictEqual({ metric: "themeChanges", target: 1 });
  });

  it("gives every achievement a valid definition", () => {
    for (const achievement of ACHIEVEMENT_CATALOG) {
      const result = zAchievementDefinition.safeParse(achievement);
      expect(result.success, `${achievement.id} should be a valid definition`).toBe(true);
    }
  });

  it("gives every achievement a unique id and name", () => {
    const ids = ACHIEVEMENT_CATALOG.map(({ id }) => id);
    const names = ACHIEVEMENT_CATALOG.map(({ name }) => name);
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(names).size).toBe(names.length);
  });

  it("writes ids in lowercase-with-dashes form", () => {
    for (const { id } of ACHIEVEMENT_CATALOG) {
      expect(id).toMatch(/^[a-z]+(-[a-z]+)*$/);
    }
  });

  it("rewards every profile decoration with exactly one achievement", () => {
    for (const decoration of PROFILE_DECORATIONS) {
      const givers = ACHIEVEMENT_CATALOG.filter(({ reward }) => reward?.decoration === decoration);
      expect(
        givers.map(({ id }) => id),
        decoration,
      ).toHaveLength(1);
    }
  });

  it("only rewards decorations that exist", () => {
    for (const { id, reward } of ACHIEVEMENT_CATALOG) {
      if (reward?.decoration !== undefined) {
        expect(PROFILE_DECORATIONS, id).toContain(reward.decoration);
      }
    }
  });

  it("gives each achievement the decoration that fits it", () => {
    const decorationOf = Object.fromEntries(
      ACHIEVEMENT_CATALOG.map(({ id, reward }) => [id, reward?.decoration]),
    );
    expect(decorationOf).toStrictEqual({
      "first-win": "confetti",
      "hot-streak": "sparkles",
      veteran: "snowfall",
      "social-butterfly": "hearts",
      winner: "bubbles",
      customizer: "petals",
    });
  });
});

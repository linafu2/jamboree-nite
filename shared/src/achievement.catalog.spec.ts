import { describe, expect, it } from "vitest";
import { ACHIEVEMENT_CATALOG, zAchievementDefinition } from "./index.ts";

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
});

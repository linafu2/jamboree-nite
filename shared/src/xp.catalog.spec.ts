import { describe, expect, it } from "vitest";
import {
  ACHIEVEMENT_CATALOG,
  achievementXpTable,
  gameXp,
  tournamentXp,
  XP_SOURCES,
  achievementXp,
  zActivityOutcome,
} from "./index.ts";

const wholeAmount = (amount: number) => Number.isInteger(amount) && amount >= 1;

describe("the XP catalog", () => {
  it("has a positive whole amount for every game outcome", () => {
    for (const outcome of zActivityOutcome.options) {
      expect(wholeAmount(gameXp[outcome]), outcome).toBe(true);
    }
  });

  it("pays more for a win than a draw, and more for a draw than a loss", () => {
    expect(gameXp.win).toBeGreaterThan(gameXp.draw);
    expect(gameXp.draw).toBeGreaterThan(gameXp.loss);
  });

  it("values every achievement in the achievement catalog, and nothing else", () => {
    const ids = ACHIEVEMENT_CATALOG.map(({ id }) => id).sort();
    expect(Object.keys(achievementXpTable).sort()).toStrictEqual(ids);
    for (const id of ids) expect(wholeAmount(achievementXp(id)), id).toBe(true);
  });

  it("gives nothing for an achievement that does not exist", () => {
    expect(achievementXp("no-such-achievement")).toBe(0);
  });

  it("pays more for winning a tournament than for taking part", () => {
    expect(wholeAmount(tournamentXp.participate)).toBe(true);
    expect(tournamentXp.win).toBeGreaterThan(tournamentXp.participate);
  });

  it("lists the kinds of XP", () => {
    expect(XP_SOURCES).toStrictEqual(["game", "achievement", "tournament"]);
  });
});

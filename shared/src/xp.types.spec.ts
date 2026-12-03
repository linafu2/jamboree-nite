import { afterEach, describe, expect, it, vi } from "vitest";
import {
  BASE_LEVEL_XP,
  FIRST_LEVEL,
  LEVEL_XP_STEP,
  MAX_XP,
  levelFromXp,
  xpToAdvanceFrom,
  xpToReachLevel,
} from "./index.ts";

describe("xpToAdvanceFrom", () => {
  it("takes 100 XP to leave level 1, and 25 more for each level after", () => {
    expect([1, 2, 3, 4, 10].map(xpToAdvanceFrom)).toStrictEqual([100, 125, 150, 175, 325]);
  });
});

describe("xpToReachLevel", () => {
  it("starts level 1 at 0 XP", () => {
    expect(xpToReachLevel(FIRST_LEVEL)).toBe(0);
  });

  it("adds up what each earlier level takes", () => {
    expect([1, 2, 3, 4, 5, 6].map(xpToReachLevel)).toStrictEqual([0, 100, 225, 375, 550, 750]);
    for (let level = 1; level < 60; level++) {
      expect(xpToReachLevel(level + 1) - xpToReachLevel(level)).toBe(xpToAdvanceFrom(level));
    }
  });
});

describe("levelFromXp", () => {
  it("makes a player with no XP a level 1 player with an empty bar", () => {
    expect(levelFromXp(0)).toStrictEqual({
      xp: 0,
      level: 1,
      xpIntoLevel: 0,
      xpForNextLevel: BASE_LEVEL_XP,
      xpToNextLevel: BASE_LEVEL_XP,
      progress: 0,
    });
  });

  it("shows progress inside a level", () => {
    expect(levelFromXp(40)).toStrictEqual({
      xp: 40,
      level: 1,
      xpIntoLevel: 40,
      xpForNextLevel: 100,
      xpToNextLevel: 60,
      progress: 0.4,
    });
  });

  it("starts the next level exactly on its threshold", () => {
    expect(levelFromXp(99)).toMatchObject({ level: 1, xpIntoLevel: 99, xpToNextLevel: 1 });
    expect(levelFromXp(100)).toMatchObject({
      level: 2,
      xpIntoLevel: 0,
      xpForNextLevel: 125,
      xpToNextLevel: 125,
      progress: 0,
    });
    expect(levelFromXp(224)).toMatchObject({ level: 2, xpIntoLevel: 124 });
    expect(levelFromXp(225)).toMatchObject({ level: 3, xpIntoLevel: 0, xpForNextLevel: 150 });
  });

  it("agrees with the thresholds at every level around each boundary", () => {
    for (let level = 1; level <= 500; level++) {
      const start = xpToReachLevel(level);
      expect(levelFromXp(start), `start of ${level}`).toMatchObject({ level, xpIntoLevel: 0 });
      expect(levelFromXp(start - 1).level, `just before ${level}`).toBe(Math.max(1, level - 1));
    }
  });

  it("never reaches 100% or a negative amount of what is left", () => {
    for (const xp of [0, 1, 99, 100, 101, 5_000, 123_456]) {
      const info = levelFromXp(xp);
      expect(info.progress).toBeGreaterThanOrEqual(0);
      expect(info.progress).toBeLessThan(1);
      expect(info.xpToNextLevel).toBeGreaterThanOrEqual(1);
      expect(info.xpIntoLevel + info.xpToNextLevel).toBe(info.xpForNextLevel);
    }
  });

  it("rounds down a fractional amount", () => {
    expect(levelFromXp(99.9)).toMatchObject({ xp: 99, level: 1 });
  });

  it("treats an amount that is not a usable number as a new player", () => {
    for (const bad of [-5, Number.NaN, Number.NEGATIVE_INFINITY, Number.POSITIVE_INFINITY]) {
      expect(levelFromXp(bad), `${bad}`).toMatchObject({ xp: 0, level: 1, progress: 0 });
    }
  });

  it("stays fast and sensible for an enormous amount", () => {
    const info = levelFromXp(1e300);
    expect(info.xp).toBe(MAX_XP);
    expect(info.level).toBeGreaterThan(1000);
    expect(info.xpIntoLevel).toBeLessThan(info.xpForNextLevel);
  });

  it("uses the documented curve constants", () => {
    expect(BASE_LEVEL_XP).toBe(100);
    expect(LEVEL_XP_STEP).toBe(25);
  });

  it("never lowers the level when XP goes up", () => {
    let previous = levelFromXp(0).level;
    for (let xp = 0; xp <= 20_000; xp += 7) {
      const { level } = levelFromXp(xp);
      expect(level).toBeGreaterThanOrEqual(previous);
      expect(level - previous).toBeLessThanOrEqual(1);
      previous = level;
    }
  });

  it("agrees with xpToReachLevel: the level is the highest one whose threshold is reached", () => {
    for (let xp = 0; xp <= 5_000; xp += 13) {
      const { level, xpIntoLevel } = levelFromXp(xp);
      expect(xpToReachLevel(level)).toBeLessThanOrEqual(xp);
      expect(xpToReachLevel(level + 1)).toBeGreaterThan(xp);
      expect(xpToReachLevel(level) + xpIntoLevel).toBe(xp);
    }
  });

  describe("when the square root estimate is off by a level", () => {
    afterEach(() => {
      vi.restoreAllMocks();
    });

    it("steps down from an estimate that is too high", () => {
      const sqrt = Math.sqrt;
      vi.spyOn(Math, "sqrt").mockImplementation((n) => sqrt(n) + 40);
      const { level } = levelFromXp(1_000);
      vi.restoreAllMocks();
      expect(level).toBe(levelFromXp(1_000).level);
    });

    it("steps up from an estimate that is too low", () => {
      const sqrt = Math.sqrt;
      vi.spyOn(Math, "sqrt").mockImplementation((n) => sqrt(n) - 40);
      const { level } = levelFromXp(1_000);
      vi.restoreAllMocks();
      expect(level).toBe(levelFromXp(1_000).level);
    });
  });
});

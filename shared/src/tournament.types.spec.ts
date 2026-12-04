import { describe, expect, it } from "vitest";
import {
  TOURNAMENT_LINEUP_LOCK_MINUTES,
  formatFlags,
  isLineupLocked,
  tournamentFormatOf,
  zTournamentFormat,
  zTournamentSettings,
} from "./tournament.types.ts";

describe("tournamentFormatOf", () => {
  it("has no format with neither flag set and no format named", () => {
    expect(tournamentFormatOf({ roundRobin: false, bracket: false })).toBeNull();
  });

  it("takes the format from the flags when none is named", () => {
    expect(tournamentFormatOf({ roundRobin: true, bracket: false })).toBe("roundRobin");
    expect(tournamentFormatOf({ roundRobin: false, bracket: true })).toBe("bracket");
    expect(tournamentFormatOf({ roundRobin: true, bracket: true })).toBe("combination");
  });

  it("prefers a named format over the flags", () => {
    expect(
      tournamentFormatOf({ format: "partialRoundRobin", roundRobin: false, bracket: false }),
    ).toBe("partialRoundRobin");
    expect(tournamentFormatOf({ format: "bracket", roundRobin: true, bracket: false })).toBe(
      "bracket",
    );
  });
});

describe("formatFlags", () => {
  it("gives each format the flags that describe it", () => {
    expect(formatFlags("roundRobin")).toEqual({ roundRobin: true, bracket: false });
    expect(formatFlags("partialRoundRobin")).toEqual({ roundRobin: true, bracket: false });
    expect(formatFlags("bracket")).toEqual({ roundRobin: false, bracket: true });
    expect(formatFlags("combination")).toEqual({ roundRobin: true, bracket: true });
  });

  it("round-trips through tournamentFormatOf, except a partial round robin", () => {
    for (const format of zTournamentFormat.options) {
      const fromFlags = tournamentFormatOf(formatFlags(format));
      // The flags can't tell a partial round robin from a full one
      expect(fromFlags).toBe(format === "partialRoundRobin" ? "roundRobin" : format);
    }
  });
});

describe("isLineupLocked", () => {
  const start = new Date("2026-06-01T12:00:00Z");
  const minutesBefore = (minutes: number) => new Date(start.getTime() - minutes * 60 * 1000);

  it("is open until the lock time", () => {
    expect(isLineupLocked(start, minutesBefore(TOURNAMENT_LINEUP_LOCK_MINUTES + 1))).toBe(false);
  });

  it("locks exactly when the lock time is reached", () => {
    expect(isLineupLocked(start, minutesBefore(TOURNAMENT_LINEUP_LOCK_MINUTES))).toBe(true);
  });

  it("stays locked once the tournament has started", () => {
    expect(isLineupLocked(start, start)).toBe(true);
    expect(isLineupLocked(start, minutesBefore(-30))).toBe(true);
  });

  it("uses the current time when none is given", () => {
    expect(isLineupLocked(new Date(Date.now() - 60_000))).toBe(true);
    expect(isLineupLocked(new Date(Date.now() + 24 * 60 * 60 * 1000))).toBe(false);
  });
});

describe("zTournamentSettings", () => {
  const settings = {
    tournamentName: "Spring Cup",
    description: "",
    rules: "",
    roundRobin: true,
    bracket: false,
    bannedWords: [],
    kickOut: false,
    roundCount: 3,
    gameRoundCount: 5,
    capacity: 8,
    date: "2026-06-01T12:00:00.000Z",
  };

  it("accepts settings that don't kick anyone out", () => {
    expect(zTournamentSettings.safeParse(settings).success).toBe(true);
  });

  it("needs a banned word limit to kick players out", () => {
    const result = zTournamentSettings.safeParse({ ...settings, kickOut: true });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe(
      "A banned word limit is required to kick out players",
    );
  });

  it("accepts kicking players out once there is a limit", () => {
    expect(
      zTournamentSettings.safeParse({ ...settings, kickOut: true, bannedWordLimit: 3 }).success,
    ).toBe(true);
  });
});

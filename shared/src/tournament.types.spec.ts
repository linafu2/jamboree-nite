import { describe, expect, it } from "vitest";
import { formatFlags, tournamentFormatOf, zTournamentFormat } from "./tournament.types.ts";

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

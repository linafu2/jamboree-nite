import { describe, expect, it } from "vitest";
import { formatTime } from "../../client/src/util/formatTime.ts";

// "Now" is Nov 15, 2026 at 6:00 PM, local time
const now = new Date(2026, 10, 15, 18, 0);

describe("formatMessageTime", () => {
  it("should show only the time for messages from today", () => {
    expect(formatTime(new Date(2026, 10, 15, 15, 42), now)).toBe("3:42 PM");
  });

  it("should count the very start of today as today", () => {
    expect(formatTime(new Date(2026, 10, 15, 0, 0), now)).toBe("12:00 AM");
  });

  it("should say Yesterday for messages from yesterday", () => {
    expect(formatTime(new Date(2026, 10, 14, 9, 5), now)).toBe("Yesterday, 9:05 AM");
  });

  it("should show mm/dd/yyyy for older messages", () => {
    expect(formatTime(new Date(2026, 10, 13, 23, 59), now)).toBe("11/13/2026 11:59 PM");
  });

  it("should pad single-digit months and days", () => {
    expect(formatTime(new Date(2026, 2, 5, 8, 0), now)).toBe("03/05/2026 8:00 AM");
  });

  it("should show the year for messages from another year", () => {
    expect(formatTime(new Date(2025, 11, 31, 20, 0), now)).toBe("12/31/2025 8:00 PM");
  });

  it("should accept the date as a string", () => {
    expect(formatTime(new Date(2026, 10, 15, 15, 42).toISOString(), now)).toBe("3:42 PM");
  });
});

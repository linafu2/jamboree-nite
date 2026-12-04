import { describe, expect, it } from "vitest";
import { presenceStatus, type PresenceInfo } from "./presence.types.ts";

const MINUTE = 60 * 1000;
const now = new Date("2026-11-23T12:00:00.000Z");

/**
 * A presence for user1
 * @param connected - Whether they have a page open
 * @param msAgo - How long before `now` they were last active, or null for never
 */
function presence(connected: boolean, msAgo: number | null): PresenceInfo {
  return {
    username: "user1",
    connected,
    lastActiveAt: msAgo === null ? null : new Date(now.getTime() - msAgo),
  };
}

describe("presenceStatus", () => {
  it("is online when connected and active in the last 5 minutes", () => {
    expect(presenceStatus(presence(true, 0), now)).toBe("online");
    expect(presenceStatus(presence(true, 5 * MINUTE - 1), now)).toBe("online");
  });

  it("is idle once a connected player has been inactive for 5 minutes", () => {
    expect(presenceStatus(presence(true, 5 * MINUTE), now)).toBe("idle");
    expect(presenceStatus(presence(true, 90 * MINUTE), now)).toBe("idle");
  });

  it("is idle when connected but never active", () => {
    expect(presenceStatus(presence(true, null), now)).toBe("idle");
  });

  it("is offline with no pages open, however recent the activity", () => {
    expect(presenceStatus(presence(false, 0), now)).toBe("offline");
    expect(presenceStatus(presence(false, 10 * MINUTE), now)).toBe("offline");
    expect(presenceStatus(presence(false, null), now)).toBe("offline");
  });

  it("counts activity slightly in the future (clock differences) as online", () => {
    expect(presenceStatus(presence(true, -30 * 1000), now)).toBe("online");
  });
});

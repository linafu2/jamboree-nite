import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GameServer, GameServerSocket } from "../src/types.ts";
import { logSocketError } from "../src/controllers/socket.controller.ts";
import { socketActive, socketLeave } from "../src/controllers/presence.controller.ts";
import { getUserByUsername } from "../src/services/auth.service.ts";
import { getPresence } from "../src/services/presence.service.ts";

vi.mock(import("../src/controllers/socket.controller.ts"), () => ({
  logSocketError: vi.fn(),
}));

const auth1 = { username: "user1", password: "pwd1111" };
const io = {} as GameServer;
const now = new Date("2026-11-23T12:00:00.000Z");

/** A stand-in for one open page's socket */
const page = (id: string) => ({ id }) as GameServerSocket;

/** user1's presence */
async function user1Presence() {
  return await getPresence((await getUserByUsername("user1"))!.userId);
}

beforeEach(() => {
  vi.useFakeTimers({ now, toFake: ["Date"] });
});

afterEach(() => {
  vi.useRealTimers();
  vi.mocked(logSocketError).mockClear();
});

describe("presenceActive", () => {
  it("marks the page's player as connected and active now", async () => {
    await socketActive(page("active-tab"), io)({ auth: auth1, payload: null });
    expect(await user1Presence()).toStrictEqual({
      username: "user1",
      connected: true,
      lastActiveAt: now,
    });
    expect(logSocketError).not.toHaveBeenCalled();
  });

  it("ignores messages with bad credentials, and logs the error", async () => {
    await socketActive(
      page("bad-tab"),
      io,
    )({
      auth: { ...auth1, password: "wrong" },
      payload: null,
    });
    expect((await user1Presence()).connected).toBe(false);
    expect(logSocketError).toHaveBeenCalledOnce();
  });

  it("ignores ill-formed messages, and logs each one", async () => {
    const bodies = [null, {}, { auth: auth1 }, { auth: auth1, payload: "hi" }];
    for (const body of bodies) {
      await socketActive(page("odd-tab"), io)(body);
    }
    expect((await user1Presence()).connected).toBe(false);
    expect(logSocketError).toHaveBeenCalledTimes(bodies.length);
  });
});

describe("presenceLeave", () => {
  it("stops counting the page as connected", async () => {
    const tab = page("leave-tab");
    await socketActive(tab, io)({ auth: auth1, payload: null });
    await socketLeave(tab, io)({ auth: auth1, payload: null });
    expect(await user1Presence()).toStrictEqual({
      username: "user1",
      connected: false,
      lastActiveAt: now,
    });
  });

  it("keeps the player connected on their other pages", async () => {
    await socketActive(page("tab-1"), io)({ auth: auth1, payload: null });
    await socketActive(page("tab-2"), io)({ auth: auth1, payload: null });
    await socketLeave(page("tab-1"), io)({ auth: auth1, payload: null });
    expect((await user1Presence()).connected).toBe(true);
  });

  it("does nothing for a page that was never active", async () => {
    await expect(
      socketLeave(page("unknown-tab"), io)({ auth: auth1, payload: null }),
    ).resolves.toBeUndefined();
    expect((await user1Presence()).connected).toBe(false);
  });
});

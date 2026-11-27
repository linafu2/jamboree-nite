import { afterEach, describe, expect, it, vi } from "vitest";
import type { GameServerSocket } from "../src/types.ts";
import { logSocketError } from "../src/controllers/socket.controller.ts";

const socket = { id: "test-socket" } as GameServerSocket;

afterEach(() => {
  vi.restoreAllMocks();
});

describe("logSocketError", () => {
  it("logs an error's message", () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    logSocketError(socket, new Error("Something broke"));
    expect(log).toHaveBeenCalledWith('ERR! [test-socket] error message: "Something broke"');
  });

  it("logs anything else that was thrown as JSON", () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    logSocketError(socket, { code: 7 });
    expect(log).toHaveBeenCalledWith('ERR! [test-socket] unexpected error {"code":7}');
  });
});

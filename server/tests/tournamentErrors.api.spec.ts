import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import supertest from "supertest";
import type {
  NotificationInfo,
  TournamentCreatePayload,
  TournamentInfo,
  TournamentSettings,
} from "@gamenite/shared";
import { app } from "../src/app.ts";
import { socketUnwatch, socketWatch } from "../src/controllers/tournament.controller.ts";
import { logSocketError } from "../src/controllers/socket.controller.ts";
import { setSocketServer, tournamentRoom } from "../src/realtime.ts";
import { NotificationRepo, TournamentRepo } from "../src/repository.ts";
import * as tournamentService from "../src/services/tournament.service.ts";
import * as inviteService from "../src/services/tournamentInvite.service.ts";
import * as lobbyService from "../src/services/tournamentLobby.service.ts";
import { type GameServer, type GameServerSocket } from "../src/types.ts";

vi.mock(import("../src/controllers/socket.controller.ts"), () => ({
  logSocketError: vi.fn(),
}));

vi.mock(import("../src/services/tournament.service.ts"), async (importOriginal) => {
  const original = await importOriginal();
  return {
    ...original,
    createTournament: vi.fn(original.createTournament),
    updateTournament: vi.fn(original.updateTournament),
    deleteTournament: vi.fn(original.deleteTournament),
  };
});

vi.mock(import("../src/services/tournamentInvite.service.ts"), async (importOriginal) => {
  const original = await importOriginal();
  return {
    ...original,
    createTournamentInvite: vi.fn(original.createTournamentInvite),
    checkTournamentInvite: vi.fn(original.checkTournamentInvite),
    joinWithTournamentInvite: vi.fn(original.joinWithTournamentInvite),
  };
});

vi.mock(import("../src/services/tournamentLobby.service.ts"), async (importOriginal) => {
  const original = await importOriginal();
  return {
    ...original,
    joinTournament: vi.fn(original.joinTournament),
    decideParticipant: vi.fn(original.decideParticipant),
  };
});

const host = { username: "user0", password: "pwd0000" };
const auth2 = { username: "user2", password: "pwd2222" };
const auth3 = { username: "user3", password: "pwd3333" };
const auth4 = { username: "user4", password: "pwd4444" };
const wrongPassword = { username: "user0", password: "not-the-password" };
const MINUTE = 60 * 1000;
const SEATS = Array.from({ length: 4 }, () => ({
  slot: null,
  stars: 0,
  coins: 0,
  minigamesWon: 0,
}));
const NOT_AN_ERROR = "something that isn't an Error";

beforeEach(() => {
  setSocketServer({ to: () => ({ emit: () => {} }) } as unknown as GameServer);
});

afterEach(() => {
  vi.mocked(logSocketError).mockClear();
  vi.restoreAllMocks();
});

/** Sends a request to a tournament route */
function post(path: string, auth: object, payload: object = {}) {
  return supertest(app).post(`/api/tournament/${path}`).send({ auth, payload });
}

/** Settings for a tournament for `capacity` players, a week from now */
function settings(capacity = 4): TournamentCreatePayload {
  return {
    tournamentName: "Error Cup",
    description: "",
    rules: "",
    invited: [],
    roundRobin: true,
    bracket: false,
    bannedWords: [],
    kickOut: false,
    roundCount: 3,
    gameRoundCount: 10,
    capacity,
    date: new Date(Date.now() + 7 * 24 * 60 * MINUTE).toISOString(),
  };
}

/** Creates a tournament hosted by user0 */
async function hostTournament(capacity = 4): Promise<string> {
  const response = await post("create", host, settings(capacity));
  expect(response.status, JSON.stringify(response.body)).toBe(200);
  return (response.body as TournamentInfo).tournamentId;
}

/** Sends a player an invite and has them join with it */
async function inviteAndJoin(id: string, auth: { username: string }) {
  await post("invite/create", host, {
    tournamentId: id,
    audience: { kind: "user", username: auth.username },
  });
  expect((await post(`${id}/join`, auth)).status).toBe(200);
}

/** A player's notifications */
async function notificationsOf(auth: object): Promise<NotificationInfo[]> {
  return (await supertest(app).post("/api/notification/list").send({ auth, payload: {} }))
    .body as NotificationInfo[];
}

describe("Tournament routes with a poorly-formed request or bad credentials", () => {
  const { coHost: _coHost, invited: _invited, ...editSettings } = settings();
  const routes: { route: string; payload: object }[] = [
    { route: "create", payload: settings() },
    { route: "any/edit", payload: editSettings satisfies TournamentSettings },
    { route: "any/delete", payload: {} },
    {
      route: "invite/create",
      payload: { tournamentId: "any", audience: { kind: "user", username: "user2" } },
    },
    { route: "invite/check", payload: { inviteId: "any" } },
    { route: "invite/join", payload: { inviteId: "any" } },
    { route: "any/join", payload: {} },
    { route: "any/request", payload: {} },
    { route: "any/waitlist", payload: {} },
    { route: "any/leave", payload: {} },
    { route: "any/invited", payload: {} },
    { route: "any/participant", payload: { username: "user2", action: "accept" } },
    { route: "any/leave-request", payload: {} },
    { route: "any/leave-request/cancel", payload: { requestId: "any" } },
    { route: "any/leave-request/interest", payload: { requestId: "any" } },
    { route: "any/leave-request/elect", payload: { requestId: "any", username: "user2" } },
    { route: "any/leave-request/bot", payload: { requestId: "any" } },
    { route: "any/schedule/start", payload: {} },
    { route: "any/schedule/result", payload: { round: 1, game: 0, seats: SEATS } },
    { route: "any/schedule/abandon", payload: { round: 1, game: 0 } },
    { route: "any/schedule/complete-round", payload: { round: 1 } },
  ];

  it.each(routes)("$route: 400 without credentials", async ({ route }) => {
    for (const body of [{}, { payload: {} }, "null"]) {
      const response = await supertest(app).post(`/api/tournament/${route}`).send(body);
      expect(response.status, JSON.stringify(body)).toBe(400);
      expect(response.body).toEqual({ error: "Poorly-formed request" });
    }
  });

  it.each(routes)("$route: 403 with the wrong password", async ({ route, payload }) => {
    const response = await post(route, wrongPassword, payload);
    expect(response.status).toBe(403);
    expect(response.body).toEqual({ error: "Invalid credentials" });
  });
});

describe("Tournaments that don't exist", () => {
  it("has no games, leaderboard or schedule, and no invite link tournament", async () => {
    for (const path of ["games", "leaderboard", "schedule"]) {
      const response = await supertest(app).get(`/api/tournament/missing/${path}`);
      expect(response.status, path).toBe(404);
      expect(response.body).toEqual({ error: "Tournament not found" });
    }
    const invite = await supertest(app).get("/api/tournament/invite/missing/tournament");
    expect(invite.status).toBe(404);
    expect(invite.body).toEqual({ error: "Invite link not found" });
  });

  it("answers organizer actions on it with 404", async () => {
    const actions: [string, object][] = [
      ["join", {}],
      ["leave-request", {}],
      ["leave-request/cancel", { requestId: "any" }],
      ["leave-request/interest", { requestId: "any" }],
      ["leave-request/elect", { requestId: "any", username: "user2" }],
      ["leave-request/bot", { requestId: "any" }],
      ["participant", { username: "user2", action: "accept" }],
      ["schedule/start", {}],
      ["schedule/result", { round: 1, game: 0, seats: SEATS }],
      ["schedule/abandon", { round: 1, game: 0 }],
      ["schedule/complete-round", { round: 1 }],
    ];
    for (const [action, payload] of actions) {
      const response = await post(`missing/${action}`, host, payload);
      expect(response.status, action).toBe(404);
      expect(response.body, action).toEqual({ error: "Tournament not found" });
    }
    expect((await post("missing/delete", host)).status).toBe(404);
    expect((await post("missing/edit", host, settings())).status).toBe(404);
  });

  it("has no schedule until the tournament starts", async () => {
    const id = await hostTournament();
    const response = await supertest(app).get(`/api/tournament/${id}/schedule`);
    expect(response.status).toBe(404);
    expect(response.body).toEqual({ error: "This tournament hasn't started yet" });
  });
});

describe("Failures that aren't Errors", () => {
  it("answers each with a general 400", async () => {
    const id = await hostTournament();
    const { coHost: _coHost, invited: _invited, ...edit } = settings();
    const cases: { route: string; payload: object; fail: () => void }[] = [
      {
        route: "create",
        payload: settings(),
        fail: () =>
          vi.mocked(tournamentService.createTournament).mockRejectedValueOnce(NOT_AN_ERROR),
      },
      {
        route: `${id}/edit`,
        payload: edit,
        fail: () =>
          vi.mocked(tournamentService.updateTournament).mockRejectedValueOnce(NOT_AN_ERROR),
      },
      {
        route: `${id}/delete`,
        payload: {},
        fail: () =>
          vi.mocked(tournamentService.deleteTournament).mockRejectedValueOnce(NOT_AN_ERROR),
      },
      {
        route: "invite/create",
        payload: { tournamentId: id, audience: { kind: "user", username: "user2" } },
        fail: () =>
          vi.mocked(inviteService.createTournamentInvite).mockRejectedValueOnce(NOT_AN_ERROR),
      },
      {
        route: "invite/check",
        payload: { inviteId: "any" },
        fail: () =>
          vi.mocked(inviteService.checkTournamentInvite).mockRejectedValueOnce(NOT_AN_ERROR),
      },
      {
        route: "invite/join",
        payload: { inviteId: "any" },
        fail: () =>
          vi.mocked(inviteService.joinWithTournamentInvite).mockRejectedValueOnce(NOT_AN_ERROR),
      },
      {
        route: `${id}/join`,
        payload: {},
        fail: () => vi.mocked(lobbyService.joinTournament).mockRejectedValueOnce(NOT_AN_ERROR),
      },
    ];
    for (const { route, payload, fail } of cases) {
      fail();
      const response = await post(route, host, payload);
      expect(response.status, route).toBe(400);
      expect(response.body, route).toEqual({ error: "Request failed" });
    }
    // Nothing was changed by the failed requests
    expect(await TournamentRepo.find(id)).toBeDefined();
  });
});

describe("Notifications that fail", () => {
  it("still makes an invite, and logs, if the invited player can't be notified", async () => {
    const id = await hostTournament();
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(NotificationRepo, "add").mockRejectedValueOnce(new Error("disk full"));
    const response = await post("invite/create", host, {
      tournamentId: id,
      audience: { kind: "user", username: "user2" },
    });
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    expect(log).toHaveBeenCalledWith("ERR! couldn't send invite notifications: Error: disk full");
  });

  it("still answers an invite for a tournament deleted meanwhile", async () => {
    const id = await hostTournament();
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    // The tournament disappears while the invited player is being notified
    vi.spyOn(NotificationRepo, "add").mockImplementationOnce(async () => {
      await TournamentRepo.delete(id);
      throw new Error("tournament gone");
    });
    const response = await post("invite/create", host, {
      tournamentId: id,
      audience: { kind: "user", username: "user2" },
    });
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    expect(response.body).toMatchObject({ tournamentId: id });
    expect(log).toHaveBeenCalledWith(
      "ERR! couldn't send invite notifications: Error: tournament gone",
    );
  });

  /** A full tournament for two, with user4 on the waitlist */
  async function withWaitlistedPlayer(): Promise<string> {
    const id = await hostTournament(2);
    await inviteAndJoin(id, auth2);
    await inviteAndJoin(id, auth3);
    expect((await post(`${id}/waitlist`, auth4)).status).toBe(200);
    return id;
  }

  it("still decides on a waitlisted player, and logs, if they can't be told", async () => {
    const id = await withWaitlistedPlayer();
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(NotificationRepo, "add").mockRejectedValueOnce(new Error("disk full"));
    const response = await post(`${id}/participant`, host, { username: "user4", action: "remove" });
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    expect((response.body as TournamentInfo).participants.map(({ user }) => user.username)).toEqual(
      expect.not.arrayContaining(["user4"]),
    );
    expect(log).toHaveBeenCalledWith("ERR! couldn't send lobby notification: Error: disk full");
    expect(await notificationsOf(auth4)).toEqual([]);
  });

  it("sends no lobby notification for a decision that asks for an invite one", async () => {
    const id = await withWaitlistedPlayer();
    const tournament = (await supertest(app).get(`/api/tournament/${id}`)).body as TournamentInfo;
    const { userId } = (await TournamentRepo.get(id)).participants.find(
      ({ status }) => status === "waitlist",
    )!;
    vi.mocked(lobbyService.decideParticipant).mockResolvedValueOnce({
      tournament,
      playerId: userId,
      notify: "tournamentInvite",
    });
    const response = await post(`${id}/participant`, host, { username: "user4", action: "remove" });
    expect(response.status).toBe(200);
    expect(response.body).toEqual(tournament);
    expect(await notificationsOf(auth4)).toEqual([]);
  });
});

describe("Watching a tournament over a socket", () => {
  const io = {} as GameServer;
  const socket = () => {
    const rooms = new Set<string>();
    return {
      rooms,
      id: "watcher",
      join: vi.fn((room: string) => {
        rooms.add(room);
        return Promise.resolve();
      }),
      leave: vi.fn((room: string) => {
        rooms.delete(room);
        return Promise.resolve();
      }),
    };
  };
  const asSocket = (fake: ReturnType<typeof socket>) => fake as unknown as GameServerSocket;

  it("joins the tournament's room, and leaves it again", async () => {
    const fake = socket();
    await socketWatch(asSocket(fake), io)({ auth: auth2, payload: "tournament-1" });
    expect([...fake.rooms]).toEqual([tournamentRoom("tournament-1")]);
    await socketUnwatch(asSocket(fake), io)({ payload: "tournament-1" });
    expect(fake.rooms.size).toBe(0);
    expect(logSocketError).not.toHaveBeenCalled();
  });

  it("doesn't need credentials to leave", async () => {
    const fake = socket();
    await socketUnwatch(asSocket(fake), io)({ payload: "tournament-1", auth: "ignored" });
    expect(fake.leave).toHaveBeenCalledWith(tournamentRoom("tournament-1"));
  });

  it("won't let anyone with bad credentials or a bad message watch", async () => {
    const fake = socket();
    const bodies = [
      { auth: { ...auth2, password: "wrong" }, payload: "tournament-1" },
      { auth: auth2, payload: 7 },
      { auth: auth2 },
      null,
    ];
    for (const body of bodies) {
      await socketWatch(asSocket(fake), io)(body);
    }
    expect(fake.join).not.toHaveBeenCalled();
    expect(logSocketError).toHaveBeenCalledTimes(bodies.length);
  });

  it("logs a message to leave that has no room, and leaves nothing", async () => {
    const fake = socket();
    for (const body of [{}, { payload: 3 }, null]) {
      await socketUnwatch(asSocket(fake), io)(body);
    }
    expect(fake.leave).not.toHaveBeenCalled();
    expect(logSocketError).toHaveBeenCalledTimes(3);
  });
});

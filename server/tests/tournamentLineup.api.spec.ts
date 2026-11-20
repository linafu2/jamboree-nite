import { beforeEach, describe, expect, it } from "vitest";
import supertest from "supertest";
import type {
  NotificationInfo,
  ParticipantStatus,
  TournamentCreatePayload,
  TournamentInfo,
} from "@gamenite/shared";
import { app } from "../src/app.ts";
import { setSocketServer } from "../src/realtime.ts";
import { TournamentRepo } from "../src/repository.ts";
import { fillDueLineups, fillLineupIfDue } from "../src/services/tournamentLineup.service.ts";
import { type GameServer } from "../src/types.ts";

const host = { username: "user0", password: "pwd0000" };
const auth2 = { username: "user2", password: "pwd2222" };
const auth3 = { username: "user3", password: "pwd3333" };
const auth4 = { username: "user4", password: "pwd4444" };
const auth5 = { username: "user5", password: "pwd5555" };
const MINUTE = 60 * 1000;

beforeEach(() => {
  setSocketServer({ to: () => ({ emit: () => {} }) } as unknown as GameServer);
});

/** Sends a request to a tournament route */
function post(path: string, auth: object, payload: object = {}) {
  return supertest(app).post(`/api/tournament/${path}`).send({ auth, payload });
}

/** The settings for a tournament hosted by user0 a week from now */
function settings(capacity: number): TournamentCreatePayload {
  return {
    tournamentName: "Lineup Cup",
    description: "",
    rules: "",
    coHost: "user1",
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

/** Creates a tournament for `capacity` players, a week from now */
async function hostTournament(capacity: number): Promise<string> {
  return ((await post("create", host, settings(capacity))).body as TournamentInfo).tournamentId;
}

/** Sends a player an invite and has them join with it */
async function inviteAndJoin(id: string, auth: { username: string }) {
  await post("invite/create", host, {
    tournamentId: id,
    audience: { kind: "user", username: auth.username },
  });
  expect((await post(`${id}/join`, auth)).status).toBe(200);
}

/** Moves a tournament's start time to `ms` from now */
async function startsIn(id: string, ms: number) {
  const record = await TournamentRepo.get(id);
  await TournamentRepo.set(id, { ...record, date: new Date(Date.now() + ms).toISOString() });
}

/** Loads a tournament the way the lobby does */
async function load(id: string): Promise<TournamentInfo> {
  return (await supertest(app).get(`/api/tournament/${id}`)).body as TournamentInfo;
}

/** Each participant's status, by username */
function statuses(tournament: TournamentInfo): Record<string, ParticipantStatus> {
  return Object.fromEntries(
    tournament.participants.map(({ user, status }) => [user.username, status]),
  );
}

/** A player's notifications */
async function notificationsOf(auth: object): Promise<NotificationInfo[]> {
  return (await supertest(app).post("/api/notification/list").send({ auth, payload: {} }))
    .body as NotificationInfo[];
}

/**
 * A tournament for two: user2 and user3 filled it, user2 left, then user4 and
 * user5 joined the waitlist, in that order
 */
async function oneSpotTwoWaiting(): Promise<string> {
  const id = await hostTournament(2);
  await inviteAndJoin(id, auth2);
  await inviteAndJoin(id, auth3);
  await post(`${id}/leave`, auth2);
  await post(`${id}/waitlist`, auth4);
  await post(`${id}/waitlist`, auth5);
  return id;
}

describe("Filling the lineup", () => {
  it("leaves the lineup alone until 15 minutes before the start", async () => {
    const id = await hostTournament(4);
    await startsIn(id, 16 * MINUTE);
    expect((await load(id)).botCount).toBe(0);
    expect((await TournamentRepo.get(id)).lineupFilledAt).toBeUndefined();
  });

  it("fills every open spot with bots once the lineup locks", async () => {
    const id = await hostTournament(4);
    await inviteAndJoin(id, auth2);
    await startsIn(id, 10 * MINUTE);
    const tournament = await load(id);
    expect(tournament.botCount).toBe(3);
    expect(statuses(tournament)).toEqual({ user2: "accepted" });
  });

  it("moves waitlisted players in first, in order, and tells them", async () => {
    const id = await oneSpotTwoWaiting();
    await startsIn(id, 10 * MINUTE);
    const tournament = await load(id);
    expect(statuses(tournament)).toMatchObject({
      user3: "accepted",
      user4: "accepted",
      user5: "waitlist",
    });
    expect(tournament.botCount).toBe(0);
    expect(await notificationsOf(auth4)).toEqual([
      expect.objectContaining({
        kind: "tournamentAccepted",
        sentBy: expect.objectContaining({ username: "user0" }),
        link: `/tournament/${id}`,
      }),
    ]);
    expect(await notificationsOf(auth5)).toEqual([]);
  });

  it("fills a tournament that has already started, and only once", async () => {
    const id = await oneSpotTwoWaiting();
    await startsIn(id, -MINUTE);
    await load(id);
    await load(id);
    await Promise.all([fillLineupIfDue(id, new Date()), fillLineupIfDue(id, new Date())]);
    expect(statuses(await load(id))).toMatchObject({ user4: "accepted", user5: "waitlist" });
    expect(await notificationsOf(auth4)).toHaveLength(1);
  });

  it("fills from the tournament list too, and from the server's check", async () => {
    const listed = await hostTournament(3);
    const checked = await hostTournament(5);
    await startsIn(listed, 5 * MINUTE);
    await startsIn(checked, 5 * MINUTE);

    await supertest(app).get("/api/tournament/list");
    expect((await TournamentRepo.get(listed)).botCount).toBe(3);

    await fillDueLineups(new Date());
    expect((await TournamentRepo.get(checked)).botCount).toBe(5);
  });
});

describe("A locked lineup", () => {
  it("can't be joined, left, changed by the hosts, or invited to", async () => {
    const id = await oneSpotTwoWaiting();
    await startsIn(id, 10 * MINUTE);
    const locked = { error: "This tournament is about to begin, so the lineup is final" };

    expect((await post(`${id}/request`, auth2)).body).toEqual(locked);
    expect((await post(`${id}/waitlist`, auth2)).body).toEqual(locked);
    expect((await post(`${id}/leave`, auth3)).body).toEqual(locked);
    expect(
      (await post(`${id}/participant`, host, { username: "user5", action: "remove" })).body,
    ).toEqual(locked);
    expect(
      (
        await post("invite/create", host, {
          tournamentId: id,
          audience: { kind: "user", username: "user2" },
        })
      ).body,
    ).toEqual(locked);
    expect(statuses(await load(id))).toMatchObject({ user3: "accepted", user5: "waitlist" });
  });

  it("can't be edited, even by the host", async () => {
    const id = await hostTournament(4);
    await startsIn(id, 10 * MINUTE);
    const res = await post(`${id}/edit`, host, settings(6));
    expect(res.status).toBe(400);
    expect(res.body).toEqual({
      error: "This tournament is about to begin, so the lineup is final",
    });
  });

  it("still says the tournament has started once it has", async () => {
    const id = await hostTournament(4);
    await startsIn(id, -MINUTE);
    expect((await post(`${id}/request`, auth2)).body).toEqual({
      error: "This tournament has already started",
    });
  });
});

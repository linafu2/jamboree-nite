import { expect, type APIRequestContext, type Page } from "@playwright/test";
import type { TournamentInfo, TournamentScheduleInfo } from "@gamenite/shared";

/*
 * Running real tournaments through the API, for tests of what players see as
 * a tournament is played: making one with contestants, starting its rounds,
 * and recording results the way a host does.
 */

export const HOST = { username: "user0", password: "pwd0000" };
export const COHOST = { username: "user1", password: "pwd1111" };
export const PLAYERS = [
  { username: "user2", password: "pwd2222" },
  { username: "user3", password: "pwd3333" },
  { username: "user4", password: "pwd4444" },
  { username: "user5", password: "pwd5555" },
];

export type Format = "roundRobin" | "bracket" | "combination";

/** The settings for a tournament hosted by user0, with user1 as cohost */
export function tournamentSettings(
  name: string,
  format: Format,
  capacity: number,
  roundCount: number,
  date: Date,
) {
  return {
    tournamentName: name,
    description: "A tournament played in a test",
    rules: "",
    roundRobin: format !== "bracket",
    bracket: format !== "roundRobin",
    bannedWords: [],
    kickOut: false,
    roundCount,
    gameRoundCount: 5,
    capacity,
    date: date.toISOString(),
  };
}

/** Posts to a tournament route through the API, as a user, and checks it worked */
export async function api(
  request: APIRequestContext,
  path: string,
  auth: object,
  payload: object = {},
) {
  const res = await request.post(`/api/tournament/${path}`, { data: { auth, payload } });
  expect(res.ok(), await res.text()).toBe(true);
  return res;
}

/**
 * Makes a tournament with the given players as contestants (bots fill the
 * rest of its lineup), and waits for its start time to pass. Its rounds
 * haven't started yet.
 *
 * @returns the tournament's id and name
 */
export async function startedTournament(
  request: APIRequestContext,
  {
    format = "bracket",
    capacity = 8,
    roundCount = 2,
    players = PLAYERS,
    prefix = "Play",
  }: {
    format?: Format;
    capacity?: number;
    roundCount?: number;
    players?: typeof PLAYERS;
    prefix?: string;
  } = {},
) {
  const name = `${prefix} ${Math.floor(Math.random() * 1_000_000_000)}`;
  const week = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  const res = await api(request, "create", HOST, {
    ...tournamentSettings(name, format, capacity, roundCount, week),
    coHost: COHOST.username,
    invited: [],
  });
  const { tournamentId } = (await res.json()) as { tournamentId: string };
  for (const user of players) {
    await api(request, "invite/create", HOST, {
      tournamentId,
      audience: { kind: "user", username: user.username },
    });
    await api(request, `${tournamentId}/join`, user);
  }
  await api(
    request,
    `${tournamentId}/edit`,
    HOST,
    tournamentSettings(name, format, capacity, roundCount, new Date(Date.now() + 3000)),
  );
  await new Promise((resolve) => setTimeout(resolve, 3500));
  return { tournamentId, name };
}

/** Starts a tournament's rounds, as its host, with a fixed seed */
export async function startRounds(request: APIRequestContext, tournamentId: string) {
  const res = await api(request, `${tournamentId}/schedule/start`, HOST, { seed: 7 });
  return ((await res.json()) as TournamentInfo).schedule!;
}

/** The tournament's schedule, as the server has it now */
export async function scheduleOf(request: APIRequestContext, tournamentId: string) {
  const res = await request.get(`/api/tournament/${tournamentId}/schedule`);
  expect(res.ok(), await res.text()).toBe(true);
  return (await res.json()) as TournamentScheduleInfo;
}

/**
 * Records every game of the active round that has no result yet, as the host:
 * each player scores `stars(username)` stars, and bots score nothing
 */
export async function reportRound(
  request: APIRequestContext,
  tournamentId: string,
  stars: (username: string) => number,
) {
  const schedule = await scheduleOf(request, tournamentId);
  const active = schedule.rounds.find(({ status }) => status === "active")!;
  for (const [game, { slots, result }] of active.games.entries()) {
    if (result) continue; // A game of bots has a result as soon as it is made
    const seats = [
      ...slots.map((slot) => {
        const user = schedule.slots[slot].user;
        return { slot, stars: user ? stars(user.username) : 0, coins: 0, minigamesWon: 0 };
      }),
      ...Array.from({ length: schedule.playersPerGame - slots.length }, () => ({
        slot: null,
        stars: 0,
        coins: 0,
        minigamesWon: 0,
      })),
    ];
    await api(request, `${tournamentId}/schedule/result`, HOST, {
      round: active.round,
      game,
      seats,
    });
  }
  return active.round;
}

/** Records the active round, and completes it */
export async function playRound(
  request: APIRequestContext,
  tournamentId: string,
  stars: (username: string) => number,
) {
  const round = await reportRound(request, tournamentId, stars);
  const res = await api(request, `${tournamentId}/schedule/complete-round`, HOST, { round });
  return ((await res.json()) as TournamentInfo).schedule!;
}

/** Plays every round until the tournament is over */
export async function playOut(
  request: APIRequestContext,
  tournamentId: string,
  stars: (username: string) => number,
) {
  for (let guard = 0; guard < 10 && !(await scheduleOf(request, tournamentId)).done; guard += 1) {
    await playRound(request, tournamentId, stars);
  }
}

/** user5 scores most, then user4, user3, and user2 least */
export const byUsername = (username: string) => Number(username.slice(-1));

/** Moves to a page inside the app without reloading (which would log the user out) */
export async function goTo(page: Page, to: string) {
  await page.evaluate((path) => {
    window.history.pushState({}, "", path);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, to);
}

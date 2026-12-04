import {
  expect,
  type APIRequestContext,
  type Browser,
  type BrowserContextOptions,
  type Page,
  type WebSocketRoute,
} from "@playwright/test";
import { deleteGroup, deleteTournaments } from "./testUtils.ts";

/** A signed-up player in its own browser context, with the credentials the API wants */
export interface Player {
  page: Page;
  username: string;
  auth: { username: string; password: string };
  close: () => Promise<void>;
}

/** What a test made, so it can be cleaned up afterwards */
export interface Made {
  tournaments: { auth: Player["auth"]; id: string }[];
  groups: { chatId: string; members: Player["auth"][] }[];
}

/** A random number, to keep names unique across runs */
export const unique = () => Math.floor(Math.random() * 1_000_000_000);

/**
 * Signs up a brand-new player in its own browser context, left on the home page
 *
 * @param contextOptions - Browser options for the player, such as `{ timezoneId }`
 * @param prepare - Runs on the new page before anything loads, such as to tap its socket
 */
export async function signUp(
  browser: Browser,
  contextOptions: BrowserContextOptions = {},
  prepare?: (page: Page) => Promise<void>,
): Promise<Player> {
  const context = await browser.newContext(contextOptions);
  const page = await context.newPage();
  await prepare?.(page);
  const username = "user" + Math.floor(Math.random() * 2_000_000_000);
  const password = "pwd_for_" + username;
  await page.goto("/login");
  await page.getByRole("button", { name: "Create New Account" }).click();
  await page.getByLabel("Username").fill(username);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByLabel("Confirm Password").fill(password);
  await page.getByRole("button", { name: "Sign Up" }).click();
  await page.waitForURL("/");
  return { page, username, auth: { username, password }, close: () => context.close() };
}

/** Goes to a page without reloading the app, so the user stays logged in */
export async function open(page: Page, path: string) {
  await page.evaluate((to) => {
    window.history.pushState({}, "", to);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, path);
}

/** The settings for a tournament, as the API takes them */
export function settings(name: string, startsInMs: number, changes: object = {}) {
  return {
    tournamentName: name,
    description: "A coverage test",
    rules: "Be nice",
    roundRobin: true,
    bracket: false,
    bannedWords: [],
    kickOut: false,
    roundCount: 3,
    gameRoundCount: 10,
    capacity: 4,
    date: new Date(Date.now() + startsInMs).toISOString(),
    ...changes,
  };
}

export const WEEK = 7 * 24 * 60 * 60 * 1000;

/** Posts to an API route as a user, expecting success */
export async function post(
  request: APIRequestContext,
  path: string,
  auth: object,
  payload: object = {},
) {
  const res = await request.post(`/api/${path}`, { data: { auth, payload } });
  expect(res.ok(), await res.text()).toBe(true);
  return res;
}

/**
 * Creates a tournament through the API
 *
 * @param made - Records the tournament for cleanup
 * @param host - Its host
 * @param startsInMs - When it starts, from now (default: a week)
 * @param changes - Settings (and `coHost` / `invited`) to override
 */
export async function createTournament(
  request: APIRequestContext,
  made: Made,
  host: Player,
  startsInMs = WEEK,
  changes: object = {},
) {
  const name = `Cov ${unique()}`;
  const res = await post(request, "tournament/create", host.auth, {
    ...settings(name, startsInMs),
    invited: [],
    ...changes,
  });
  const { tournamentId } = (await res.json()) as { tournamentId: string };
  made.tournaments.push({ auth: host.auth, id: tournamentId });
  return { tournamentId, name };
}

/**
 * Creates a tournament a week away with the given settings, then moves its
 * start a few seconds ahead and waits until it has started
 *
 * @param changes - Settings to override, for both the creation and the edit
 * @param createExtra - Anything only creating takes, such as `coHost`
 */
export async function startTournament(
  request: APIRequestContext,
  made: Made,
  host: Player,
  changes: object = {},
  createExtra: object = {},
) {
  const { tournamentId, name } = await createTournament(request, made, host, WEEK, {
    ...changes,
    ...createExtra,
  });
  await moveStart(request, host, tournamentId, name, changes);
  return { tournamentId, name };
}

/** Moves a tournament's start to a few seconds from now, and waits until it has started */
export async function moveStart(
  request: APIRequestContext,
  host: Player,
  tournamentId: string,
  name: string,
  changes: object = {},
) {
  await post(request, `tournament/${tournamentId}/edit`, host.auth, settings(name, 2500, changes));
  await new Promise((resolve) => setTimeout(resolve, 3000));
}

/** Invites a player to a tournament with a direct link, and has them join it */
export async function inviteAndJoin(
  request: APIRequestContext,
  host: Player,
  tournamentId: string,
  player: Player,
) {
  await post(request, "tournament/invite/create", host.auth, {
    tournamentId,
    audience: { kind: "user", username: player.username },
  });
  await post(request, `tournament/${tournamentId}/join`, player.auth);
}

/** Creates a group chat through the API, owned by `owner` */
export async function createGroup(
  request: APIRequestContext,
  made: Made,
  owner: Player,
  members: Player[],
  name = `Group ${unique()}`,
) {
  const res = await post(request, "group/create", owner.auth, {
    name,
    usernames: members.map(({ username }) => username),
  });
  const { chatId } = (await res.json()) as { chatId: string };
  made.groups.push({ chatId, members: [owner.auth, ...members.map(({ auth }) => auth)] });
  return { chatId, name };
}

/** Deletes everything a test made */
export async function cleanUp(request: APIRequestContext, made: Made) {
  for (const { auth, id } of made.tournaments) await deleteTournaments(request, auth, [id]);
  for (const { chatId, members } of made.groups) await deleteGroup(request, chatId, members);
  made.tournaments = [];
  made.groups = [];
}

/** Finds the ids of the tournaments with this exact name, through the API */
export async function findTournamentIds(request: APIRequestContext, name: string) {
  const res = await request.get("/api/tournament/list");
  const all = (await res.json()) as { tournamentId: string; tournamentName: string }[];
  return all.filter((t) => t.tournamentName === name).map((t) => t.tournamentId);
}

/** The `datetime-local` text for a moment `days` days from now, at noon */
export function localDate(days: number): string {
  const d = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  const pad = (n: number) => n.toString().padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T12:00`;
}

/** Lets the settings form submit its own validation messages instead of the browser's */
export async function skipBrowserValidation(page: Page) {
  await page.locator("form.newTournament").evaluate((form: HTMLFormElement) => {
    form.noValidate = true;
  });
}

/** Answers a request with the server's usual error shape */
export async function failRoute(page: Page, url: string, message: string, status = 400) {
  await page.route(url, (route) => route.fulfill({ status, json: { error: message } }));
}

/**
 * Closes the players' browser contexts, after giving an instrumented page time
 * to report its coverage
 */
export async function closePlayers(players: Player[]) {
  if (players.length > 0) await players[0].page.waitForTimeout(400).catch(() => undefined);
  for (const player of players) await player.close();
}

/** Handles the page's live socket, so a test can send it events the server never would */
export interface SocketTap {
  /** Sends the page a socket event, as if the server had emitted it */
  emit: (event: string, payload: unknown) => Promise<void>;
  /** Closes the page's live socket, so the app reconnects */
  drop: () => Promise<void>;
}

/** Call before the user logs in; the live socket then passes through to the server */
export async function tapSocket(page: Page): Promise<SocketTap> {
  let live: WebSocketRoute | null = null;
  await page.routeWebSocket(/\/socket\.io\//, (ws) => {
    const server = ws.connectToServer();
    ws.onMessage((message) => server.send(message));
    server.onMessage((message) => ws.send(message));
    ws.onClose(() => {
      if (live === ws) live = null;
    });
    live = ws;
  });
  const ready = async () => {
    await expect.poll(() => live !== null, { timeout: 15_000 }).toBe(true);
    return live!;
  };
  return {
    emit: async (event, payload) => {
      (await ready()).send("42" + JSON.stringify([event, payload]));
    },
    drop: async () => {
      await (await ready()).close();
    },
  };
}

/**
 * Changes what the page is told about a tournament, as a function of what the server says
 * (the tournament's own route only, not the routes under it)
 */
export async function patchTournament(
  page: Page,
  tournamentId: string,
  change: (tournament: Record<string, unknown>) => Record<string, unknown>,
) {
  await page.route(`**/api/tournament/${tournamentId}`, async (route) => {
    try {
      const response = await route.fetch();
      const tournament = (await response.json()) as Record<string, unknown>;
      await route.fulfill({ response, json: change(tournament) });
    } catch (err) {
      // A request that was still in flight when the test finished and closed the page is not a failure
      if (!page.isClosed()) throw err;
    }
  });
}

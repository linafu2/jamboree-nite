import { expect, type Page } from "@playwright/test";

export type PanelConfig = Parameters<typeof import("./fixtures/covGames").mountPanel>[0];

export const me = { username: "cov-me", display: "Cov Me", createdAt: new Date() };
export const other = { username: "cov-other", display: "Cov Other", createdAt: new Date() };
export const third = { username: "cov-third", display: "Cov Third", createdAt: new Date() };
export const fourth = { username: "cov-fourth", display: "Cov Fourth", createdAt: new Date() };
export const nameless = { username: "cov-blank", display: "", createdAt: new Date() };

export function gameInfo(over: Partial<PanelConfig["game"]> = {}): PanelConfig["game"] {
  return {
    gameId: "covgame",
    type: "nim",
    status: "waiting",
    chat: "covchat",
    players: [me],
    createdAt: new Date(),
    createdBy: me,
    minPlayers: 2,
    maxPlayers: 2,
    ...over,
  };
}

export const lobby = {
  rounds: 5 as 5 | 10 | 15,
  boardLayoutId: "classic",
  characterIds: [null, null, null, null],
  botCount: 0,
};

/** Mounts a game panel on a fake socket (see fixtures/covGames.tsx) */
export async function mountPanel(page: Page, config: PanelConfig) {
  await page.goto("/login");
  await page.evaluate(async (cfg) => {
    const path = "/tests/e2e/fixtures/covGames.tsx";
    const fixture = (await import(/* @vite-ignore */ path)) as typeof import("./fixtures/covGames");
    fixture.mountPanel(cfg);
  }, config);
  await expect.poll(() => page.evaluate(() => !!window.cov)).toBe(true);
}

type BoardConfig = Parameters<typeof import("./fixtures/covGames").mountBoard>[0];

/** Mounts a Jamboree board (or just its minigame) on a hand-made view */
export async function mountBoard(page: Page, config: BoardConfig) {
  await page.goto("/login");
  await page.evaluate(async (cfg) => {
    const path = "/tests/e2e/fixtures/covGames.tsx";
    const fixture = (await import(/* @vite-ignore */ path)) as typeof import("./fixtures/covGames");
    fixture.mountBoard(cfg);
  }, config);
  await expect.poll(() => page.evaluate(() => !!window.cov)).toBe(true);
}

/** Pushes a server event to the fake socket */
export async function trigger(page: Page, event: string, ...args: unknown[]) {
  await page.evaluate(([name, payload]) => window.cov!.trigger(name, ...payload), [
    event,
    args,
  ] as const);
}

/** The server's answer to the watch request, for the panel's own game by default */
export async function watched(page: Page, payload: Record<string, unknown>) {
  await trigger(page, "gameWatched", { gameId: "covgame", view: null, players: [me], ...payload });
}

export interface EmittedEntry {
  event: string;
  payload: { payload: { move?: { type?: string } } };
}

/** Everything the page sent through the fake socket */
export async function emitted(page: Page): Promise<EmittedEntry[]> {
  const entries = await page.evaluate(() => JSON.stringify(window.cov!.emitted()));
  return JSON.parse(entries) as EmittedEntry[];
}

/** The moves the directly-mounted Jamboree components asked to make so far */
export async function moves(page: Page) {
  return page.evaluate(() => window.cov!.moves);
}

export function consoleErrors(page: Page) {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  return errors;
}

/**
 * Coverage is reported from the page on a short timer, so give the last action time to be
 * reported before the page goes away.
 */
export async function settle(page: Page) {
  await page.waitForTimeout(250);
}

/** A Jamboree board with four human-looking players, replaced piece by piece in each test */
export function boardView(over: Record<string, unknown> = {}) {
  return {
    phase: "turn",
    round: 1,
    totalRounds: 5,
    turnOrder: [0, 1, 2, 3],
    currentPlayerIndex: 0,
    players: (["mario", "luigi", "peach", "toad"] as const).map((characterId) => ({
      characterId,
      position: 0,
      coins: 10,
      stars: 0,
      isBot: false,
    })),
    spaces: Array.from({ length: 24 }, (_, index) => ({
      index,
      kind: index % 2 ? "red" : "blue",
    })),
    starSpaceIndex: 5,
    lastRoll: null,
    activityLog: [],
    miniGame: null,
    ...over,
  };
}

/** Times are `{ $rel: ms }`: milliseconds from the moment the page receives the view */
export function miniGameState(kind: string, over: Record<string, unknown> = {}) {
  return {
    kind,
    round: 1,
    startedAt: { $rel: -6000 },
    scores: [0, 0, 0, 0],
    completed: [false, false, false, false],
    ready: [false, false, false, false],
    hazardLane: kind === "lumber-tumble" ? 50 : null,
    ...over,
  };
}

export function lumberMiniGame(over: Record<string, unknown> = {}) {
  return miniGameState("lumber-tumble", {
    lumber: {
      positions: [20, 40, 60, 80],
      horizontalPositions: [60, 60, 60, 60],
      alive: [true, true, true, true],
      wave: 0,
      botsMoved: false,
    },
    ...over,
  });
}

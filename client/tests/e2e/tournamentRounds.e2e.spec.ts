import { test, expect, type APIRequestContext, type Browser, type Page } from "@playwright/test";
import type { TournamentInfo, TournamentScheduleInfo } from "@gamenite/shared";
import { flushCoverage } from "./covShellHelpers.ts";
import { deleteGroup, deleteTournaments, logInUser } from "./testUtils.ts";

/*
 * The tournament preview's rounds, in the live lobby. Each test makes a real
 * tournament through the API, starts its schedule, and records results as its
 * host, so everything shown comes from the server's own scheduling.
 */

const host = { username: "user0", password: "pwd0000" };
const coHost = { username: "user1", password: "pwd1111" };
const PLAYERS = [
  { username: "user2", password: "pwd2222" },
  { username: "user3", password: "pwd3333" },
  { username: "user4", password: "pwd4444" },
  { username: "user5", password: "pwd5555" },
];
const EVERYONE = [host, coHost, ...PLAYERS];

/** What the current test made, deleted after it finishes */
let created: { tournamentId: string; name: string }[] = [];

test.afterEach(async ({ request }) => {
  const chats = await request.post("/api/friend/chats", { data: { auth: host, payload: {} } });
  const names = new Set(created.map(({ name }) => `${name}: waitlist`));
  for (const { chatId, title } of (await chats.json()) as { chatId: string; title: string }[]) {
    if (names.has(title)) await deleteGroup(request, chatId, EVERYONE);
  }
  await deleteTournaments(
    request,
    host,
    created.map(({ tournamentId }) => tournamentId),
  );
  created = [];
  for (const auth of EVERYONE) {
    await request.post("/api/notification/clear", { data: { auth, payload: {} } });
  }
});

type Format = "roundRobin" | "bracket" | "combination";

/** The settings for a tournament of 8 or 16 hosted by user0 */
function settings(name: string, format: Format, capacity: number, roundCount: number, date: Date) {
  return {
    tournamentName: name,
    description: "A rounds test",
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

/** Posts to a tournament route through the API, as a user */
async function api(request: APIRequestContext, path: string, auth: object, payload: object = {}) {
  const res = await request.post(`/api/tournament/${path}`, { data: { auth, payload } });
  expect(res.ok(), await res.text()).toBe(true);
  return res;
}

/**
 * Makes a tournament with the four players as contestants (bots fill the
 * rest of the lineup), waits for it to start, and optionally starts its
 * schedule
 */
async function tournament(
  request: APIRequestContext,
  format: Format,
  capacity: number,
  roundCount: number,
  { schedule = true }: { schedule?: boolean } = {},
) {
  const name = `Rounds ${Math.floor(Math.random() * 1_000_000_000)}`;
  const week = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  const res = await api(request, "create", host, {
    ...settings(name, format, capacity, roundCount, week),
    coHost: coHost.username,
    invited: [],
  });
  const { tournamentId } = (await res.json()) as { tournamentId: string };
  created.push({ tournamentId, name });
  for (const user of PLAYERS) {
    await api(request, "invite/create", host, {
      tournamentId,
      audience: { kind: "user", username: user.username },
    });
    await api(request, `${tournamentId}/join`, user);
  }
  await api(
    request,
    `${tournamentId}/edit`,
    host,
    settings(name, format, capacity, roundCount, new Date(Date.now() + 3000)),
  );
  await new Promise((resolve) => setTimeout(resolve, 3500));
  if (schedule) await api(request, `${tournamentId}/schedule/start`, host, { seed: 7 });
  return tournamentId;
}

/** The tournament's schedule, as the server has it now */
async function scheduleOf(request: APIRequestContext, tournamentId: string) {
  const res = await request.get(`/api/tournament/${tournamentId}/schedule`);
  expect(res.ok(), await res.text()).toBe(true);
  return (await res.json()) as TournamentScheduleInfo;
}

/**
 * Records every game of the active round: each player scores `stars(username)`
 * stars, bots score nothing
 */
async function reportRound(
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
    await api(request, `${tournamentId}/schedule/result`, host, {
      round: active.round,
      game,
      seats,
    });
  }
  return active.round;
}

/** Records the active round, and completes it */
async function playRound(
  request: APIRequestContext,
  tournamentId: string,
  stars: (username: string) => number,
) {
  const round = await reportRound(request, tournamentId, stars);
  const res = await api(request, `${tournamentId}/schedule/complete-round`, host, { round });
  return ((await res.json()) as TournamentInfo).schedule!;
}

/** Logs in on a new page and opens a tournament's live lobby */
async function openLive(browser: Browser, user: typeof host, tournamentId: string) {
  const page = await browser.newPage();
  await logInUser(page, user.username, user.password);
  await page.evaluate((to) => {
    window.history.pushState({}, "", to);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, `/tournament/${tournamentId}/live`);
  await expect(rounds(page)).toBeVisible({ timeout: 15_000 });
  return page;
}

const rounds = (page: Page) => page.getByRole("region", { name: "Tournament rounds" });
const round = (page: Page, number: number) =>
  rounds(page).getByRole("region", { name: new RegExp(`^Round ${number}\\b`) });
const game = (page: Page, number: number, index: number) =>
  round(page, number).getByRole("article", { name: new RegExp(`^Game ${index + 1}\\b`) });
const positions = (page: Page, number: number, index: number) =>
  game(page, number, index).getByRole("listitem");
const nextButton = (page: Page) => page.getByRole("button", { name: /^Next/ });

/** Who plays in a scheduled game, as its positions name them */
function expectedNames(schedule: TournamentScheduleInfo, slots: number[]) {
  const bots = schedule.slots.filter(({ user }) => user === null).map(({ slot }) => slot);
  return slots.map((slot) => {
    const user = schedule.slots[slot].user;
    return user ? `${user.display} @${user.username}` : `Bot ${bots.indexOf(slot) + 1}`;
  });
}

/** Checks each made round's games seat exactly the scheduled contestants, in order */
async function expectScheduledPlacement(page: Page, schedule: TournamentScheduleInfo) {
  for (const { round: number, games } of schedule.rounds) {
    await expect(round(page, number).getByRole("article")).toHaveCount(games.length);
    for (const [index, { slots }] of games.entries()) {
      const items = positions(page, number, index);
      await expect(items).toHaveCount(schedule.playersPerGame);
      for (const [seat, name] of expectedNames(schedule, slots).entries()) {
        await expect(items.nth(seat)).toContainText(name);
      }
      // Seats without a contestant are filled by bots
      for (let seat = slots.length; seat < schedule.playersPerGame; seat += 1) {
        await expect(items.nth(seat)).toContainText("fills seat");
      }
    }
  }
}

/** user5 scores most, then user4, user3, and user2 least */
const byUsername = (username: string) => Number(username.slice(-1));

test.describe("The tournament preview's rounds", () => {
  test("seats a bracket's players, with empty positions in the rounds to come", async ({
    browser,
    request,
  }) => {
    const tournamentId = await tournament(request, "bracket", 8, 2);
    const schedule = await scheduleOf(request, tournamentId);
    const page = await openLive(browser, PLAYERS[0], tournamentId);

    await expect(page.getByText("Bracket: the top two players in each game advance")).toBeVisible();
    await expectScheduledPlacement(page, schedule);
    await expect(round(page, 1)).toHaveAttribute("aria-current", "step");
    await expect(round(page, 1)).toContainText("In progress");

    // The final hasn't been made: its positions are empty until players advance
    const [{ gameSizes }] = schedule.progression!.upcomingRounds;
    await expect(round(page, 2)).toContainText("Coming up");
    await expect(round(page, 2).getByRole("listitem", { name: "Empty position" })).toHaveCount(
      gameSizes[0],
    );

    // The current user's own position
    const mine = rounds(page).getByRole("listitem").filter({ hasText: "You" });
    await expect(mine).toHaveCount(1);
    await expect(mine).toContainText(`@${PLAYERS[0].username}`);
    await flushCoverage(page);
    await page.close();
  });

  test("marks who advances and who is eliminated as results come in, live", async ({
    browser,
    request,
  }) => {
    const tournamentId = await tournament(request, "bracket", 8, 2);
    const page = await openLive(browser, host, tournamentId);
    await expect(rounds(page).getByText("Advances")).toHaveCount(0);

    // Results recorded while the page is open
    await reportRound(request, tournamentId, byUsername);
    const { progression, rounds: made, slots } = await scheduleOf(request, tournamentId);
    const advancing = progression!.advancing.flatMap(({ slots: advanced }) => advanced);
    await expect(rounds(page).getByText(/^↗ Advances/)).toHaveCount(advancing.length);
    const firstRoundSlots = made[0].games.flatMap(({ slots: seated }) => seated);
    await expect(round(page, 1).getByText(/^✕ Eliminated/)).toHaveCount(
      firstRoundSlots.length - advancing.length,
    );
    for (const slot of advancing) {
      const name = slots[slot].user!.username;
      await expect(
        round(page, 1)
          .getByRole("listitem")
          .filter({ hasText: `@${name}` }),
      ).toContainText("Advances");
    }
    // Bots never advance
    await expect(
      round(page, 1).getByRole("listitem").filter({ hasText: "AI contestant" }).first(),
    ).toContainText("Eliminated");

    // Completing the round seats the advancers in the final, and says where each went
    await api(request, `${tournamentId}/schedule/complete-round`, host, { round: 1 });
    await expect(round(page, 2)).toHaveAttribute("aria-current", "step");
    await expect(round(page, 2).getByRole("listitem", { name: "Empty position" })).toHaveCount(0);
    for (const slot of advancing) {
      const name = `@${slots[slot].user!.username}`;
      await expect(round(page, 1).getByRole("listitem").filter({ hasText: name })).toContainText(
        "Advances to Round 2, Game 1",
      );
      await expect(round(page, 2).getByRole("listitem").filter({ hasText: name })).toContainText(
        /from Round 1, Game \d/,
      );
    }

    // The final decides the winner
    await reportRound(request, tournamentId, byUsername);
    await api(request, `${tournamentId}/schedule/complete-round`, host, { round: 2 });
    await expect(round(page, 2).getByRole("listitem").filter({ hasText: "@user5" })).toContainText(
      "Winner",
    );
    await flushCoverage(page);
    await page.close();
  });

  test("shows every round robin round seated from the start, with nobody eliminated", async ({
    browser,
    request,
  }) => {
    const tournamentId = await tournament(request, "roundRobin", 8, 3);
    const schedule = await scheduleOf(request, tournamentId);
    const page = await openLive(browser, PLAYERS[1], tournamentId);

    await expect(page.getByText("Round robin: everyone plays every round")).toBeVisible();
    await expect(rounds(page).getByRole("region")).toHaveCount(3);
    await expectScheduledPlacement(page, schedule);
    await expect(rounds(page).getByRole("listitem", { name: "Empty position" })).toHaveCount(0);

    await playRound(request, tournamentId, byUsername);
    await expect(round(page, 2)).toHaveAttribute("aria-current", "step");
    await expect(rounds(page).getByText(/Advances|Eliminated/)).toHaveCount(0);
    await flushCoverage(page);
    await page.close();
  });

  test("sends a combination's best round robin players into its bracket", async ({
    browser,
    request,
  }) => {
    // It plays every round robin round through the API, and each round makes its board games
    test.setTimeout(90_000);
    const tournamentId = await tournament(request, "combination", 16, 7);
    let schedule = await scheduleOf(request, tournamentId);
    const page = await openLive(browser, host, tournamentId);
    const firstBracket = schedule.roundRobinRounds + 1;

    await expect(page.getByText(/^Round robin, then bracket: the top 8/)).toBeVisible();
    await expectScheduledPlacement(page, schedule);
    await expect(round(page, firstBracket)).toContainText("Bracket");
    await expect(round(page, firstBracket)).toContainText("Top 8 of the round robin advance here.");
    // Only the four players can advance, into one game
    await expect(
      round(page, firstBracket).getByRole("listitem", { name: "Empty position" }),
    ).toHaveCount(4);

    for (let played = 0; played < schedule.roundRobinRounds; played += 1) {
      schedule = await playRound(request, tournamentId, byUsername);
    }
    await expect(round(page, firstBracket)).toHaveAttribute("aria-current", "step");
    const lastRoundRobin = round(page, schedule.roundRobinRounds);
    for (const { username } of PLAYERS) {
      await expect(
        lastRoundRobin.getByRole("listitem").filter({ hasText: `@${username}` }),
      ).toContainText(`Advances to Round ${firstBracket}, Game 1`);
    }
    await expect(
      lastRoundRobin.getByRole("listitem").filter({ hasText: "AI contestant" }).first(),
    ).toContainText("Eliminated");
    await expectScheduledPlacement(page, schedule);
    await flushCoverage(page);
    await page.close();
  });

  test("scrolls a large tournament's rounds inside the preview, not the page", async ({
    browser,
    request,
  }) => {
    const tournamentId = await tournament(request, "combination", 16, 7);
    const page = await openLive(browser, host, tournamentId);
    await page.setViewportSize({ width: 390, height: 844 });
    const pageWidth = () => page.evaluate(() => document.documentElement.scrollWidth);
    const withRounds = await pageWidth();
    // The page is no wider with the rounds than without them
    await page.addStyleTag({ content: ".tournamentRounds { display: none !important; }" });
    expect(withRounds).toBe(await pageWidth());
    await page.addStyleTag({ content: ".tournamentRounds { display: flex !important; }" });
    const scroller = await rounds(page).evaluate((el) => ({
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
    }));
    expect(scroller.scrollWidth).toBeGreaterThan(scroller.clientWidth);
    await flushCoverage(page);
    await page.close();
  });
});

test.describe("The tournament preview's Next button", () => {
  test("can't go anywhere before the schedule starts", async ({ browser, request }) => {
    const tournamentId = await tournament(request, "bracket", 8, 2, { schedule: false });
    const page = await browser.newPage();
    await logInUser(page, PLAYERS[0].username, PLAYERS[0].password);
    await page.evaluate((to) => {
      window.history.pushState({}, "", to);
      window.dispatchEvent(new PopStateEvent("popstate"));
    }, `/tournament/${tournamentId}/live`);
    await expect(nextButton(page)).toBeDisabled({ timeout: 15_000 });
    await expect(page.getByText("Rounds begin when the host starts the tournament.")).toBeVisible();
    await expect(rounds(page)).toHaveCount(0);
    await flushCoverage(page);
    await page.close();
  });

  test("takes a player to their own game in the current round", async ({ browser, request }) => {
    const tournamentId = await tournament(request, "bracket", 8, 2);
    const schedule = await scheduleOf(request, tournamentId);
    const page = await openLive(browser, PLAYERS[0], tournamentId);
    const mySlot = schedule.slots.find(({ user }) => user?.username === PLAYERS[0].username)!.slot;
    const myGame = schedule.rounds[0].games.findIndex(({ slots }) => slots.includes(mySlot));

    await nextButton(page).focus();
    await page.keyboard.press("Enter");
    await expect(game(page, 1, myGame)).toBeFocused();
    await expect(page.getByRole("status").filter({ hasText: "Your game" })).toContainText(
      `Your game: Round 1, Game ${myGame + 1}.`,
    );
    await flushCoverage(page);
    await page.close();
  });

  test("takes someone who isn't playing to the current round", async ({ browser, request }) => {
    const tournamentId = await tournament(request, "roundRobin", 8, 3);
    await playRound(request, tournamentId, byUsername);
    const page = await openLive(browser, host, tournamentId);

    await nextButton(page).click();
    await expect(round(page, 2)).toBeFocused();
    await expect(page.getByText("You aren't playing in this tournament.")).toBeVisible();
    await flushCoverage(page);
    await page.close();
  });

  test("tells an eliminated player where they were knocked out", async ({ browser, request }) => {
    const tournamentId = await tournament(request, "bracket", 8, 2);
    // user2 scores least, so is knocked out in round 1
    await playRound(request, tournamentId, byUsername);
    const schedule = await scheduleOf(request, tournamentId);
    const mySlot = schedule.slots.find(({ user }) => user?.username === PLAYERS[0].username)!.slot;
    expect(schedule.rounds[1].games[0].slots).not.toContain(mySlot);
    const myGame = schedule.rounds[0].games.findIndex(({ slots }) => slots.includes(mySlot));
    const page = await openLive(browser, PLAYERS[0], tournamentId);

    await nextButton(page).click();
    await expect(round(page, 2)).toBeFocused();
    await expect(page.getByText("You were eliminated in Round 1.")).toBeVisible();
    await page.getByRole("button", { name: "See your last game" }).click();
    await expect(game(page, 1, myGame)).toBeFocused();
    await expect(
      game(page, 1, myGame).getByRole("listitem").filter({ hasText: "You" }),
    ).toContainText("Eliminated");
    await flushCoverage(page);
    await page.close();
  });

  test("goes to the final round once the tournament is over", async ({ browser, request }) => {
    const tournamentId = await tournament(request, "bracket", 8, 2);
    await playRound(request, tournamentId, byUsername);
    await playRound(request, tournamentId, byUsername);
    const page = await openLive(browser, host, tournamentId);

    await nextButton(page).click();
    await expect(round(page, 2)).toBeFocused();
    await expect(page.getByText("The tournament is over.")).toBeVisible();
    await flushCoverage(page);
    await page.close();
  });
});

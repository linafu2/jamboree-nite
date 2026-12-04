import { test, expect, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { flushCoverage, SocketTap } from "./covSocketTap.ts";

/** Every kind of notification, with what the notification says */
const KINDS: [string, string][] = [
  ["tournamentInvite", "host has sent you a tournament invite"],
  ["tournamentAccepted", "host added you to Spring Cup"],
  ["tournamentWaitlisted", "host put you on the waitlist for Spring Cup"],
  ["tournamentRemoved", "host removed you from the waitlist for Spring Cup"],
  ["tournamentRequestDeclined", "host declined your request to join Spring Cup"],
  ["tournamentLeaveRequested", "host asked to leave Spring Cup"],
  ["tournamentReplaced", "host found a replacement for you in Spring Cup, so you've left"],
  ["tournamentReplacementElected", "host picked you to take an open spot in Spring Cup"],
  ["tournamentReplacedByBot", "An AI bot took your spot in Spring Cup, so you've left"],
];

/** A notification as the server describes it */
function notification(id: string, kind: string, link = "/friends") {
  return {
    notificationId: id,
    kind,
    sentBy: { username: "host", display: "Host", createdAt: new Date().toISOString() },
    tournamentId: "tournament-1",
    tournamentName: "Spring Cup",
    link,
    createdAt: new Date().toISOString(),
  };
}

/** What a notification of this kind says, on a page where the sender is "host" */
const textOf = (message: string) => (message.startsWith("An AI bot") ? message : `${message}`);

/** How a test steers the notifications the server "has" for the player */
interface Notifications {
  stored: ReturnType<typeof notification>[];
  /** How many times the page has asked for the list */
  listed: number;
  failList: boolean;
  failDelete: boolean;
  failClear: boolean;
}

let context: BrowserContext;
let page: Page;
let tap: SocketTap;
let server: Notifications;

/** Signs up a brand-new player, whose notifications are whatever `server` says */
async function signUp(browser: Browser) {
  context = await browser.newContext();
  page = await context.newPage();
  tap = new SocketTap(page);
  await tap.install();
  await page.clock.install();

  await page.route("**/api/notification/list", (route) => {
    server.listed += 1;
    return server.failList
      ? route.fulfill({ status: 400, json: { error: "Notifications are down" } })
      : route.fulfill({ json: server.stored });
  });
  await page.route("**/api/notification/delete", (route) => {
    if (server.failDelete) return route.fulfill({ status: 500, body: "" });
    const { notificationId } = route.request().postDataJSON().payload;
    server.stored = server.stored.filter((n) => n.notificationId !== notificationId);
    return route.fulfill({ json: server.stored });
  });
  await page.route("**/api/notification/clear", (route) => {
    if (server.failClear) return route.fulfill({ status: 500, body: "" });
    server.stored = [];
    return route.fulfill({ json: [] });
  });

  const username = "user" + Math.floor(Math.random() * 2_000_000_000);
  await page.goto("/login");
  await page.getByRole("button", { name: "Create New Account" }).click();
  await page.getByLabel("Username").fill(username);
  await page.getByLabel("Password", { exact: true }).fill("pwd_for_" + username);
  await page.getByLabel("Confirm Password").fill("pwd_for_" + username);
  await page.getByRole("button", { name: "Sign Up" }).click();
  await page.waitForURL("/");
  await expect.poll(() => server.listed).toBeGreaterThan(0);
}

const toasts = () => page.getByRole("region", { name: "New notifications" });
const panel = () => page.getByRole("region", { name: "Notifications", exact: true });
const bell = () => page.getByRole("button", { name: /^Open notifications/ });

test.beforeEach(() => {
  server = { stored: [], listed: 0, failList: false, failDelete: false, failClear: false };
});

test.afterEach(async () => {
  await flushCoverage(context);
  await context.close();
});

test.describe("Notification toasts", () => {
  test.beforeEach(async ({ browser }) => {
    await signUp(browser);
  });

  test("should pop up the newest three, and go away after a while", async () => {
    for (const [index, [kind]] of KINDS.slice(0, 4).entries()) {
      await tap.say("notificationNew", notification(`n${index}`, kind));
    }
    await expect(bell()).toHaveAccessibleName("Open notifications (4)");

    // The newest is on top, and only three show
    const shown = toasts()
      .getByRole("button", { name: /^host |^An AI/ })
      .filter({
        hasNot: page.getByLabel("Dismiss notification"),
      });
    await expect(shown).toHaveCount(3);
    await expect(shown.first()).toHaveText(/host removed you from the waitlist for Spring Cup/);
    await expect(toasts().getByText("host has sent you a tournament invite")).toHaveCount(0);

    // The same notification again replaces itself
    await tap.say("notificationNew", notification("n3", "tournamentRemoved"));
    await expect(bell()).toHaveAccessibleName("Open notifications (4)");

    // Toasts disappear by themselves, but the notifications stay
    await page.clock.fastForward(9000);
    await expect(shown).toHaveCount(0);
    await expect(bell()).toHaveAccessibleName("Open notifications (4)");
  });

  test("should put a toast away when it is dismissed, before its time is up", async () => {
    await tap.say("notificationNew", notification("only", "tournamentAccepted"));
    const toast = toasts().getByRole("button", { name: "host added you to Spring Cup" });
    await expect(toast).toBeVisible();

    await toasts().getByRole("button", { name: "Dismiss notification" }).click();
    await expect(toast).toHaveCount(0);
    await expect(bell()).toHaveAccessibleName("Open notifications");
    await expect.poll(() => server.stored.length).toBe(0);

    // Nothing is left of its timer to go off later
    await page.clock.fastForward(9000);
    await expect(toasts().getByRole("button")).toHaveCount(0);
  });
});

test.describe("The notification panel", () => {
  test("should say what each kind of notification is about, and open where it points", async ({
    browser,
  }) => {
    server.stored = KINDS.map(([kind], index) => notification(`k${index}`, kind));
    await signUp(browser);
    await expect(bell()).toHaveAccessibleName(`Open notifications (${KINDS.length})`);

    await bell().click();
    await expect(panel().getByRole("listitem")).toHaveCount(KINDS.length);
    for (const [, text] of KINDS) {
      await expect(panel().getByRole("button", { name: textOf(text) })).toBeVisible();
    }

    // Escape closes the panel and puts focus back on the bell
    await page.keyboard.press("Escape");
    await expect(panel()).toHaveCount(0);
    await expect(bell()).toBeFocused();

    // A key press that isn't Escape does nothing
    await bell().click();
    await page.keyboard.press("Tab");
    await expect(panel()).toBeVisible();

    // Opening one goes to its link and removes it
    await panel().getByRole("button", { name: "host added you to Spring Cup" }).click();
    await page.waitForURL("/friends");
    await expect(panel()).toHaveCount(0);
    await expect(bell()).toHaveAccessibleName(`Open notifications (${KINDS.length - 1})`);
    expect(server.stored.map((n) => n.notificationId)).not.toContain("k1");

    // The bell closes the panel, too
    await bell().click();
    await expect(panel()).toBeVisible();
    await bell().click();
    await expect(panel()).toHaveCount(0);
  });

  test("should count 99+ for a long list, and catch up with the server when a change fails", async ({
    browser,
  }) => {
    server.stored = Array.from({ length: 120 }, (_, index) =>
      notification(`many${index}`, "tournamentInvite"),
    );
    await signUp(browser);
    await expect(bell()).toHaveAccessibleName("Open notifications (120)");
    await expect(bell()).toContainText("99+");

    await bell().click();
    const listedBefore = server.listed;
    server.failDelete = true;
    await panel().getByRole("button", { name: "Dismiss notification" }).first().click();
    // The page forgets it at once, then asks the server what is really there
    await expect.poll(() => server.listed).toBeGreaterThan(listedBefore);
    await expect(bell()).toHaveAccessibleName("Open notifications (120)");

    const listedAgain = server.listed;
    server.failClear = true;
    await panel().getByRole("button", { name: "Clear all notifications" }).click();
    await expect.poll(() => server.listed).toBeGreaterThan(listedAgain);
    await expect(bell()).toHaveAccessibleName("Open notifications (120)");

    // Once the server cooperates, clearing works for good
    server.failClear = false;
    await panel().getByRole("button", { name: "Clear all notifications" }).click();
    await expect(panel().getByText("No notifications")).toBeVisible();
    await expect(bell()).toHaveAccessibleName("Open notifications");
    expect(server.stored).toEqual([]);

    // Clicking outside closes it
    await page.mouse.click(700, 300);
    await expect(panel()).toHaveCount(0);
  });

  test("should keep working when the list can't be loaded", async ({ browser }) => {
    server.failList = true;
    server.stored = [notification("hidden", "tournamentInvite")];
    await signUp(browser);
    await bell().click();
    await expect(panel().getByText("No notifications")).toBeVisible();

    // A new notification still arrives
    await tap.say("notificationNew", notification("fresh", "tournamentAccepted"));
    await expect(
      panel().getByRole("button", { name: "host added you to Spring Cup" }),
    ).toBeVisible();
    await expect(bell()).toHaveAccessibleName("Open notifications (1)");
  });
});

import { expect, type APIRequestContext, type Page } from "@playwright/test";

/** A username/password pair, as sent to the API */
export interface ShellAuth {
  username: string;
  password: string;
}

/**
 * Signs up a brand-new player on the given page and waits for the home page.
 * Routes installed on the page beforehand apply to everything the app loads
 * after signing up.
 * @returns the new player's credentials
 */
export async function signUp(page: Page, prefix = "shell"): Promise<ShellAuth> {
  const username = `${prefix}${Math.floor(Math.random() * 2_000_000_000)}`;
  const password = `pwd_for_${username}`;
  await page.goto("/login");
  await page.getByRole("button", { name: "Create New Account" }).click();
  await page.getByLabel("Username").fill(username);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByLabel("Confirm Password").fill(password);
  await page.getByRole("button", { name: "Sign Up" }).click();
  await page.waitForURL("/");
  // Wait for the home page itself, or moving to another page could race the app's own navigation
  await expect(page.getByRole("heading", { name: "Recent games" })).toBeVisible();
  return { username, password };
}

/**
 * Goes to a page without reloading, so the player stays logged in (`page.goto`
 * reloads the app, which logs the player out)
 */
export async function navigateInApp(page: Page, path: string) {
  await page.evaluate((to) => {
    window.history.pushState({}, "", to);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, path);
}

/** Creates a forum thread through the API and returns its id */
export async function createThreadViaApi(
  request: APIRequestContext,
  auth: ShellAuth,
  title: string,
  text: string,
) {
  const res = await request.post("/api/thread/create", {
    data: { auth, payload: { title, text } },
  });
  expect(res.ok()).toBe(true);
  const { threadId } = (await res.json()) as { threadId: string };
  return threadId;
}

/**
 * Gives the coverage-measuring build a chance to report what the page just did
 * (it reports on `pagehide` and every 120 ms). It does nothing in a normal run.
 */
export async function flushCoverage(page: Page) {
  await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
  await page.waitForTimeout(300);
}

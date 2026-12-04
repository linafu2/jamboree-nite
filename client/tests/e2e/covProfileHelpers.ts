import { expect, test, type Page } from "@playwright/test";
import { logInUser } from "./testUtils.ts";

/**
 * Makes the instrumented client report what it has run, so that the work a test did in
 * the page right before it ended is not lost when the page is closed (it reports now and
 * then, and when the page is hidden). It does nothing outside of a coverage run.
 */
export async function flushCoverage(page: Page) {
  await page
    .evaluate(
      () =>
        new Promise<void>((resolve) => {
          window.dispatchEvent(new Event("pagehide"));
          setTimeout(resolve, 150);
        }),
    )
    .catch(() => {});
}

/** Registers a hook that flushes the coverage of every test's page after the test */
export function flushCoverageAfterEach() {
  test.afterEach(async ({ page }) => {
    await flushCoverage(page);
  });
}

/** Moves to a page inside the app without reloading (which would log the user out) */
export async function goTo(page: Page, to: string) {
  await page.evaluate((path) => {
    window.history.pushState({}, "", path);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, to);
}

/** Logs in and opens a page inside the app, without reloading */
export async function openAs(page: Page, username: string, password: string, path: string) {
  await logInUser(page, username, password);
  await goTo(page, path);
}

/**
 * Lets requests that match `url` through to the server, but changes the JSON
 * that comes back before the page sees it. This reaches data that the seeded
 * users do not have.
 *
 * @param page - The page whose requests are changed
 * @param url - A glob for the requests
 * @param change - Edits the real response body in place
 */
export async function changeJson<T>(page: Page, url: string, change: (body: T) => void) {
  await page.route(url, async (route) => {
    try {
      const response = await route.fetch();
      const body = (await response.json()) as T;
      change(body);
      await route.fulfill({ response, json: body });
    } catch (err) {
      // A request that was still in flight when the test finished and closed the page is not a failure
      if (!page.isClosed()) throw err;
    }
  });
}

/** Answers POST requests that match `url` with an error message that the server could have sent */
export async function failPostWith(page: Page, url: string, error: string) {
  await page.route(url, (route) =>
    route.request().method() === "POST"
      ? route.fulfill({ status: 200, json: { error } })
      : route.fallback(),
  );
}

/** Signs up a brand new user, who has no games and no achievements, and leaves them on the home page */
export async function signUp(page: Page): Promise<{ username: string; password: string }> {
  const username = "user" + Math.floor(Math.random() * 2_000_000_000);
  const password = "pwd_for_" + username;
  await page.goto("/login");
  await page.getByRole("button", { name: "Create New Account" }).click();
  await page.getByLabel("Username").fill(username);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByLabel("Confirm Password").fill(password);
  await page.getByRole("button", { name: "Sign Up" }).click();
  await page.waitForURL("/");
  await expect(page.getByText(`signed in as ${username}`)).toBeVisible();
  return { username, password };
}

/** Signs up a brand new user and opens their edit profile page by clicking through the app */
export async function signUpAndEdit(page: Page) {
  const auth = await signUp(page);
  await page.getByRole("link", { name: "Profile", exact: true }).click();
  await page.waitForURL(`/profile/${auth.username}`);
  await page.getByRole("button", { name: "Edit Profile" }).click();
  await page.waitForURL(`/profile/${auth.username}/edit`);
  return auth;
}

import { expect, type Page } from "@playwright/test";

type Fixture = typeof import("./fixtures/covLast");

/** The things the fixture can mount */
export type Probe = {
  [K in keyof Fixture]: Fixture[K] extends (...args: never[]) => void ? K : never;
}[keyof Fixture];

/**
 * Loads the page's own copy of a module of the app (so the page's state is shared),
 * by the URL the dev server serves it at
 */
async function loadFixture(page: Page, name: Probe, args: unknown[]) {
  await page.evaluate(
    async ([probe, probeArgs]) => {
      const path = "/tests/e2e/fixtures/covLast.tsx";
      const fixture = (await import(/* @vite-ignore */ path)) as Record<
        string,
        (...mountArgs: unknown[]) => void
      >;
      fixture[probe as string](...probeArgs);
    },
    [name, args] as const,
  );
}

/**
 * Mounts one of the fixture's probes on the page that is open: a small component
 * that uses one hook or component of the app with controlled arguments
 */
export async function mountOnOpenPage<K extends Probe>(
  page: Page,
  name: K,
  ...args: Parameters<Fixture[K]>
) {
  await loadFixture(page, name, args);
  await expect.poll(() => page.evaluate(() => !!window.covLast)).toBe(true);
}

/** Opens the app's login page, then mounts one of the fixture's probes on it */
export async function mount<K extends Probe>(page: Page, name: K, ...args: Parameters<Fixture[K]>) {
  await page.goto("/login");
  await mountOnOpenPage(page, name, ...args);
}

/** Waits long enough for the page to have reacted to something that changes nothing visible */
export async function settle(page: Page) {
  await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 150)));
}

/** Pushes a server event to the fake socket */
export async function trigger(page: Page, event: string, ...args: unknown[]) {
  await page.evaluate(([name, payload]) => window.covLast!.trigger(name, ...payload), [
    event,
    args,
  ] as const);
}

/** What the page sent through the fake socket */
export async function emitted(page: Page) {
  const entries = await page.evaluate(() => JSON.stringify(window.covLast!.emitted()));
  return JSON.parse(entries) as { event: string; payload: unknown }[];
}

/** The number of listeners the page has on a socket event */
export async function listenerCount(page: Page, event: string) {
  return page.evaluate((name) => window.covLast!.listenerCount(name), event);
}

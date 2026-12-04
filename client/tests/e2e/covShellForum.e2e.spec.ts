import { test, expect, type Page, type Route } from "@playwright/test";
import {
  createThreadViaApi,
  navigateInApp,
  signUp,
  type ShellAuth,
  flushCoverage,
} from "./covShellHelpers.ts";

test.afterEach(async ({ page }) => {
  await flushCoverage(page);
});

/** A made-up person, as the API describes users */
const mockUser = (username: string) => ({
  username,
  display: `Display ${username}`,
  createdAt: new Date().toISOString(),
});

/** Answers a request with JSON */
const json = (route: Route, body: unknown, status = 200) =>
  route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });

/** Opens the forum from the side bar */
async function openForum(page: Page) {
  await page.getByRole("link", { name: "Forum", exact: true }).click();
  await page.waitForURL("/forum");
  await expect(page.getByRole("heading", { name: "All forum posts" })).toBeVisible();
}

/** The list entry of a thread in a list of threads */
const threadEntry = (page: Page, title: string) =>
  page.getByRole("listitem").filter({ has: page.getByRole("link", { name: title, exact: true }) });

/** Adds a comment to a thread through the API */
async function commentViaApi(page: Page, auth: ShellAuth, threadId: string, text: string) {
  const res = await page.request.post(`/api/thread/${threadId}/comment`, {
    data: { auth, payload: text },
  });
  expect(res.ok()).toBe(true);
}

test.describe("Starting a forum thread", () => {
  test("needs a title and contents, then opens the new thread", async ({ page }) => {
    const author = await signUp(page);
    await openForum(page);
    await page.getByRole("button", { name: "Create New Post" }).click();
    await page.waitForURL("/forum/post/new");

    await page.getByRole("button", { name: "Create", exact: true }).click();
    await expect(page.getByText("A title is required")).toBeVisible();

    await page.locator("input.widefill").fill("A title with no text");
    await page.getByRole("button", { name: "Create", exact: true }).click();
    await expect(page.getByText("The post is required to have contents")).toBeVisible();
    await expect(page.getByText("A title is required")).not.toBeVisible();

    const title = `Shell thread ${Math.floor(Math.random() * 1_000_000_000)}`;
    await page.locator("input.widefill").fill(title);
    await page.locator("textarea").fill("Who wants to play a round of Nim?");
    await page.getByRole("button", { name: "Create", exact: true }).click();

    await page.waitForURL(/\/forum\/post\/(?!new$)[\w-]+$/);
    await expect(page.getByRole("heading", { name: title })).toBeVisible();
    await expect(page.getByText("Who wants to play a round of Nim?")).toBeVisible();
    await expect(
      page.getByText(new RegExp(`Posted by ${author.username} (just now|seconds ago)`)),
    ).toBeVisible();
    await expect(page.getByPlaceholder("Be the first to comment")).toBeVisible();
  });

  test("starts from the home page too", async ({ page }) => {
    await signUp(page);
    await expect(page.getByRole("heading", { name: "Recent forum posts" })).toBeVisible();
    await page.getByRole("button", { name: "Create New Game" }).click();
    await page.waitForURL("/game/new");
    await page.getByRole("link", { name: "Home", exact: true }).click();
    await page.waitForURL("/");
    await page.getByRole("button", { name: "Create New Post" }).click();
    await page.waitForURL("/forum/post/new");
    await expect(page.getByRole("heading", { name: "Create new post" })).toBeVisible();
  });

  test("reports a post the server rejects, and allows trying again", async ({ page }) => {
    await signUp(page);
    await page.route("**/api/thread/create", (route) =>
      json(route, { error: "Posting is closed" }),
    );
    await navigateInApp(page, "/forum/post/new");
    await page.locator("input.widefill").fill("Rejected title");
    await page.locator("textarea").fill("Rejected contents");
    await page.getByRole("button", { name: "Create", exact: true }).click();
    await expect(page.getByText("Error: Posting is closed")).toBeVisible();
    await expect(page).toHaveURL(/\/forum\/post\/new$/);

    await page.unroute("**/api/thread/create");
    await page.route("**/api/thread/create", (route) => json(route, {}, 500));
    await page.getByRole("button", { name: "Create", exact: true }).click();
    await expect(page.getByText(/Request failed with status code 500/)).toBeVisible();
  });
});

test.describe("A forum thread", () => {
  test("collects comments, marks the original poster, and counts replies", async ({
    page,
    browser,
  }) => {
    const author = await signUp(page);
    const title = `Shell replies ${Math.floor(Math.random() * 1_000_000_000)}`;
    const threadId = await createThreadViaApi(page.request, author, title, "Nim strategy, anyone?");

    // The thread is in the forum list, with no replies yet
    await openForum(page);
    const entry = threadEntry(page, title);
    await expect(entry).toContainText("0 replies");
    await expect(entry).toContainText(
      new RegExp(`${author.username} posted (just now|seconds ago)`),
    );
    await entry.getByRole("link", { name: title, exact: true }).click();
    await page.waitForURL(`/forum/post/${threadId}`);
    await expect(page.getByRole("heading", { name: title })).toBeVisible();

    // Comments are checked before they are sent
    const box = page.getByPlaceholder("Be the first to comment");
    await page.getByRole("button", { name: "Add Comment" }).click();
    await expect(page.getByText("Please put some text in the comment")).toBeVisible();
    await box.fill("First!");
    await page.getByRole("button", { name: "Add Comment" }).click();
    await expect(page.getByText("Please put some effort into the comment")).toBeVisible();

    await box.fill("First, but with an actual thought to share");
    await page.getByRole("button", { name: "Add Comment" }).click();
    const comments = page.getByRole("listitem");
    await expect(comments).toHaveCount(1);
    await expect(comments.first()).toContainText("First, but with an actual thought to share");
    await expect(comments.first()).toContainText(
      new RegExp(`Reply by ${author.username} OP (just now|seconds ago)`),
    );
    await expect(page.getByText("Please put some effort into the comment")).not.toBeVisible();
    await expect(page.getByPlaceholder("Share your thoughts")).toHaveValue("");

    // Once there are comments, "first" is an ordinary start to a comment
    await page.getByPlaceholder("Share your thoughts").fill("First of many follow-ups");
    await page.getByRole("button", { name: "Add Comment" }).click();
    await expect(comments).toHaveCount(2);

    // Another player replies without the original poster's label
    const context = await browser.newContext();
    const otherPage = await context.newPage();
    const other = await signUp(otherPage);
    await openForum(otherPage);
    await expect(threadEntry(otherPage, title)).toContainText("2 replies");
    await threadEntry(otherPage, title).getByRole("link", { name: title, exact: true }).click();
    await otherPage.waitForURL(`/forum/post/${threadId}`);
    await otherPage.getByPlaceholder("Share your thoughts").fill("Try to take the last stone");
    await otherPage.getByRole("button", { name: "Add Comment" }).click();
    const reply = otherPage.getByRole("listitem").filter({ hasText: "Try to take the last stone" });
    await expect(reply).toContainText(`Reply by ${other.username}`);
    await expect(reply).not.toContainText("OP");
    await expect(otherPage.getByRole("listitem")).toHaveCount(3);
    await context.close();

    // The reply count in the forum list follows, and its number opens the thread
    await openForum(page);
    await expect(threadEntry(page, title)).toContainText("3 replies");
    await page.getByText("3 replies").click();
    await page.waitForURL(`/forum/post/${threadId}`);
  });

  test("is listed as 1 reply, and opens from the home page", async ({ page }) => {
    const author = await signUp(page);
    const title = `Shell single ${Math.floor(Math.random() * 1_000_000_000)}`;
    const threadId = await createThreadViaApi(page.request, author, title, "One reply only");
    await commentViaApi(page, author, threadId, "The only reply to this thread");

    // Signing up lands on the home page, which listed threads before this one existed. Leaving
    // it first makes the Home link load the list again.
    await openForum(page);
    await page.getByRole("link", { name: "Home", exact: true }).click();
    await page.waitForURL("/");
    const entry = threadEntry(page, title);
    await expect(entry).toContainText("1 reply");
    await expect(entry).not.toContainText("1 replies");
    await entry.getByText("1 reply").click();
    await page.waitForURL(`/forum/post/${threadId}`);
    await expect(page.getByText("The only reply to this thread")).toBeVisible();
  });

  test("reports a comment the server rejects", async ({ page }) => {
    const author = await signUp(page);
    const threadId = await createThreadViaApi(page.request, author, "Shell rejected", "Hello");
    await navigateInApp(page, `/forum/post/${threadId}`);
    await expect(page.getByRole("heading", { name: "Shell rejected" })).toBeVisible();

    await page.route(`**/api/thread/${threadId}/comment`, (route) =>
      json(route, { error: "Comments are closed" }),
    );
    await page.getByPlaceholder("Be the first to comment").fill("A thoughtful comment");
    await page.getByRole("button", { name: "Add Comment" }).click();
    await expect(page.getByText("Error: Comments are closed")).toBeVisible();
    await expect(page.getByPlaceholder("Be the first to comment")).toHaveValue(
      "A thoughtful comment",
    );
  });

  test("says when it cannot be found or loaded", async ({ page }) => {
    await signUp(page);
    await navigateInApp(page, "/forum/post/0000000000000000000000ff");
    await expect(page.getByText(/Error: .*status code 404/)).toBeVisible();

    await page.route("**/api/thread/refused", (route) => json(route, { error: "Not for you" }));
    await navigateInApp(page, "/forum/post/refused");
    await expect(page.getByText("Error: Error: Not for you")).toBeVisible();
  });

  test("shows Loading... until the thread arrives", async ({ page }) => {
    const author = await signUp(page);
    const threadId = await createThreadViaApi(page.request, author, "Shell slow", "Slow text");
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route(`**/api/thread/${threadId}`, async (route) => {
      await gate;
      await route.continue();
    });
    // The home page has its own Loading... messages, so let it finish before leaving it
    await expect(page.getByText("Loading...")).toHaveCount(0);
    await navigateInApp(page, `/forum/post/${threadId}`);
    await expect(page.getByText("Loading...")).toBeVisible();
    release();
    await expect(page.getByRole("heading", { name: "Shell slow" })).toBeVisible();
    await expect(page.getByText("Loading...")).not.toBeVisible();
  });

  test("shows edits, and never dates anything in the future", async ({ page }) => {
    const hour = 60 * 60 * 1000;
    const op = mockUser("opuser");
    await page.route("**/api/thread/mocked", (route) =>
      json(route, {
        threadId: "mocked",
        title: "A mocked thread",
        text: "From the far future",
        createdBy: op,
        createdAt: new Date(Date.now() + hour).toISOString(),
        comments: [
          {
            commentId: "c1",
            text: "An edited reply",
            createdBy: mockUser("visitor"),
            createdAt: new Date(Date.now() - 5 * hour).toISOString(),
            editedAt: new Date(Date.now() - 2 * hour).toISOString(),
          },
          {
            commentId: "c2",
            text: "A reply from the original poster",
            createdBy: op,
            createdAt: new Date(Date.now() - hour).toISOString(),
          },
        ],
      }),
    );
    await signUp(page);
    await navigateInApp(page, "/forum/post/mocked");
    await expect(page.getByText("Posted by Display opuser just now")).toBeVisible();
    const edited = page.getByRole("listitem").filter({ hasText: "An edited reply" });
    await expect(edited).toContainText("Reply by Display visitor 5 hours ago");
    await expect(edited).toContainText("(last edited 2 hours ago)");
    await expect(edited).not.toContainText("OP");
    const original = page.getByRole("listitem").filter({ hasText: "A reply from the original" });
    await expect(original).toContainText("Reply by Display opuser OP an hour ago");
    await expect(original).not.toContainText("last edited");
  });

  test("keeps its times fresh as the page stays open", async ({ page }) => {
    await page.clock.install({ time: new Date() });
    const author = await signUp(page);
    const threadId = await createThreadViaApi(page.request, author, "Shell fresh", "Fresh text");
    await navigateInApp(page, `/forum/post/${threadId}`);
    await expect(
      page.getByText(new RegExp(`Posted by ${author.username} (just now|seconds ago)`)),
    ).toBeVisible();

    await page.clock.fastForward("10:00");
    await expect(page.getByText(`Posted by ${author.username} 10 minutes ago`)).toBeVisible();
  });
});

test.describe("Lists of forum threads", () => {
  test("show how many replies each thread has, and never future times", async ({ page }) => {
    const future = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    await page.route("**/api/thread/list", (route) =>
      json(route, [
        {
          threadId: "m1",
          title: "Mock single",
          createdBy: mockUser("a"),
          createdAt: future,
          comments: 1,
        },
        {
          threadId: "m2",
          title: "Mock busy",
          createdBy: mockUser("b"),
          createdAt: future,
          comments: 7,
        },
        {
          threadId: "m3",
          title: "Mock quiet",
          createdBy: mockUser("c"),
          createdAt: future,
          comments: 0,
        },
        {
          threadId: "m4",
          title: "Mock older",
          createdBy: mockUser("d"),
          createdAt: future,
          comments: 2,
        },
        {
          threadId: "m5",
          title: "Mock oldest",
          createdBy: mockUser("e"),
          createdAt: future,
          comments: 2,
        },
      ]),
    );
    await signUp(page);

    // Home shows only the four most recent
    const homeList = page.locator("#threadList");
    await expect(homeList.getByRole("listitem")).toHaveCount(4);
    await expect(threadEntry(page, "Mock single")).toContainText("1 reply");
    await expect(threadEntry(page, "Mock busy")).toContainText("7 replies");
    await expect(threadEntry(page, "Mock quiet")).toContainText("0 replies");
    await expect(threadEntry(page, "Mock single")).toContainText("Display a posted just now");
    await expect(page.getByRole("link", { name: "Mock oldest" })).toHaveCount(0);

    // The forum page shows all of them
    await openForum(page);
    await expect(page.getByRole("listitem")).toHaveCount(5);
    await expect(page.getByRole("link", { name: "Mock oldest" })).toBeVisible();
  });

  test("say when there are no threads", async ({ page }) => {
    await page.route("**/api/thread/list", (route) => json(route, []));
    await signUp(page);
    await expect(page.getByText("No threads found...")).toBeVisible();
    await openForum(page);
    await expect(page.getByText("No threads found...")).toBeVisible();
    await expect(page.getByRole("button", { name: "Create New Post" })).toBeVisible();
  });

  test("say when the threads cannot be loaded", async ({ page }) => {
    await page.route("**/api/thread/list", (route) => json(route, {}, 500));
    await signUp(page);
    await expect(page.getByText(/Error: .*status code 500/)).toBeVisible();
    await openForum(page);
    await expect(page.getByText(/Error: .*status code 500/)).toBeVisible();

    await page.unroute("**/api/thread/list");
    await page.route("**/api/thread/list", (route) => json(route, { error: "Forum is down" }));
    await page.getByRole("link", { name: "Home", exact: true }).click();
    await expect(page.getByText("Error: Error: Forum is down")).toBeVisible();
  });

  test("show Loading... until the threads arrive", async ({ page }) => {
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route("**/api/thread/list", async (route) => {
      await gate;
      await route.continue();
    });
    await signUp(page);
    await expect(page.locator("#threadList")).toHaveCount(0);
    await expect(page.getByText("Loading...").last()).toBeVisible();
    release();
    await expect(page.locator("#threadList")).toBeVisible();
  });
});

import { test, expect, type Page } from "@playwright/test";
import { deleteGroup, deleteTournaments } from "./testUtils.ts";
import { navigateInApp, signUp, flushCoverage } from "./covShellHelpers.ts";

test.afterEach(async ({ page }) => {
  await flushCoverage(page);
});

/** Loads a module of the running app (the page's own copy, not a new one) */
const LOAD_APP_MODULE = "new Function('path', 'return import(path)')";

test.describe("The login form", () => {
  test("checks the inputs before contacting the server", async ({ page }) => {
    const userRequests: string[] = [];
    page.on("request", (req) => {
      if (req.url().includes("/api/user/")) userRequests.push(req.url());
    });
    await page.goto("/login");

    await page.getByRole("button", { name: "Log In" }).click();
    await expect(page.getByText("Please enter a username and password")).toBeVisible();

    await page.getByLabel("Username").fill("somebody");
    await page.getByRole("button", { name: "Log In" }).click();
    await expect(page.getByText("Please enter a username and password")).toBeVisible();

    await page.getByRole("button", { name: "Create New Account" }).click();
    await page.getByLabel("Password", { exact: true }).fill("abcdef");
    await page.getByLabel("Confirm Password").fill("abcdeg");
    await page.getByRole("button", { name: "Sign Up" }).click();
    await expect(page.getByText("Passwords don't match")).toBeVisible();
    await expect(page.getByText("Please enter a username and password")).not.toBeVisible();

    expect(userRequests).toEqual([]);
  });

  test("shows and hides the typed passwords", async ({ page }) => {
    await page.goto("/login");
    await page.getByRole("button", { name: "Create New Account" }).click();
    const password = page.getByLabel("Password", { exact: true });
    const confirm = page.getByLabel("Confirm Password");
    await password.fill("secret-one");
    await confirm.fill("secret-one");
    await expect(password).toHaveAttribute("type", "password");
    await expect(confirm).toHaveAttribute("type", "password");

    await page.getByLabel("Show Password").check();
    await expect(password).toHaveAttribute("type", "text");
    await expect(confirm).toHaveAttribute("type", "text");

    await page.getByLabel("Show Password").uncheck();
    await expect(password).toHaveAttribute("type", "password");
    await expect(confirm).toHaveAttribute("type", "password");
  });

  test("reports a server failure or a lost connection, and allows trying again", async ({
    page,
  }) => {
    await page.route("**/api/user/login", (route) =>
      route.fulfill({ status: 500, contentType: "application/json", body: "{}" }),
    );
    await page.goto("/login");
    await page.getByLabel("Username").fill("user2");
    await page.getByLabel("Password", { exact: true }).fill("pwd2222");
    await page.getByRole("button", { name: "Log In" }).click();
    await expect(page.getByText(/Request failed with status code 500/)).toBeVisible();
    await expect(page).toHaveURL(/\/login$/);

    await page.unroute("**/api/user/login");
    await page.route("**/api/user/login", (route) => route.abort("connectionrefused"));
    await page.getByRole("button", { name: "Log In" }).click();
    await expect(page.getByText(/Network Error/)).toBeVisible();

    await page.unroute("**/api/user/login");
    await page.getByRole("button", { name: "Log In" }).click();
    await page.waitForURL("/");
    await expect(page.getByText("signed in as Sénior Dos")).toBeVisible();
  });
});

test.describe("The app shell", () => {
  test("shows who is signed in, links to the profile, and logs out", async ({ page }) => {
    const { username } = await signUp(page);
    await expect(page.getByText(`signed in as ${username}`)).toBeVisible();

    await page.getByRole("button", { name: "View Profile" }).click();
    await page.waitForURL(`/profile/${username}`);

    await page.getByRole("button", { name: "Log Out" }).click();
    await page.waitForURL("/login");
    await expect(page.getByRole("heading", { name: "Log into JamboreeNite" })).toBeVisible();

    // Logged out, even the pages inside the app send the player back to the login page
    await navigateInApp(page, "/forum");
    await page.waitForURL("/login");
    await expect(page.getByRole("button", { name: "Log In" })).toBeVisible();
  });

  test("sends a visitor who is not logged in to the login page from any address", async ({
    page,
  }) => {
    await page.goto("/forum/post/new");
    await page.waitForURL("/login");
    await expect(page.getByRole("button", { name: "Log In" })).toBeVisible();
  });

  test("highlights the current page in the side bar", async ({ page }) => {
    const { username } = await signUp(page);
    const nav = page.locator(".sideBarNav");
    await expect(nav.getByRole("link", { name: "Home" })).toHaveClass(/menu_selected/);

    for (const [name, path] of [
      ["Games", "/games"],
      ["Tournaments", "/tournaments"],
      ["Forum", "/forum"],
      ["Profile", `/profile/${username}`],
      ["Friends", "/friends"],
      ["Chats", "/chats"],
    ]) {
      await nav.getByRole("link", { name, exact: true }).click();
      await page.waitForURL(path);
      await expect(nav.getByRole("link", { name, exact: true })).toHaveClass(/menu_selected/);
      await expect(nav.getByRole("link", { name: "Home" })).not.toHaveClass(/menu_selected/);
    }

    await nav.getByRole("link", { name: "Home" }).click();
    await page.waitForURL("/");
    await expect(nav.getByRole("link", { name: "Home" })).toHaveClass(/menu_selected/);
  });

  test("says when there is no page for an address", async ({ page }) => {
    await signUp(page);
    await navigateInApp(page, "/nowhere/at/all");
    await expect(page.getByText("No page found for route '/nowhere/at/all'")).toBeVisible();
    await expect(page.getByText("signed in as")).toBeVisible();
  });

  test("shows an error page instead of a blank one when a page crashes", async ({ page }) => {
    // A thread with no comments list makes the thread page throw while it renders
    await page.route("**/api/thread/crashing", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          threadId: "crashing",
          title: "Crash test",
          text: "This thread is broken",
          createdAt: new Date().toISOString(),
          createdBy: { username: "x", display: "X", createdAt: new Date().toISOString() },
        }),
      }),
    );
    await signUp(page);
    await navigateInApp(page, "/forum/post/crashing");
    await expect(page.getByText("There was an unexpected error in the application!")).toBeVisible();
    await expect(page.getByText(/Unexpected error TypeError/)).toBeVisible();
    await expect(
      page.getByText("There may be more details if you check the developer console"),
    ).toBeVisible();
  });
});

/** Mocks the player's conversation list with `unread` messages in each of three chats */
async function mockConversations(page: Page, unread: number[]) {
  const day = 24 * 60 * 60 * 1000;
  const sentAt = [new Date(), new Date(Date.now() - day), new Date(Date.now() - 10 * day)];
  const member = (name: string) => ({
    username: name,
    display: name.toUpperCase(),
    createdAt: new Date().toISOString(),
  });
  const conversations = ["alpha", "bravo", "charlie"].map((name, i) => ({
    chatId: `mock-chat-${name}`,
    kind: "direct",
    title: name.toUpperCase(),
    members: [member(name)],
    lastMessage: {
      text: `hello from ${name}`,
      fromMe: false,
      senderName: name,
      createdAt: sentAt[i],
    },
    unread: unread[i],
    isOwner: false,
  }));
  await page.route("**/api/friend/chats", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(conversations),
    }),
  );
}

test.describe("The unread messages badge", () => {
  test("adds up unread messages from every chat", async ({ page }) => {
    await mockConversations(page, [2, 0, 3]);
    await signUp(page);
    const badge = page.getByLabel("5 unread messages");
    await expect(badge).toBeVisible();
    await expect(badge).toHaveText("5");
  });

  test("caps a long count at 99+", async ({ page }) => {
    await mockConversations(page, [60, 50, 40]);
    await signUp(page);
    const badge = page.getByLabel("150 unread messages");
    await expect(badge).toBeVisible();
    await expect(badge).toHaveText("99+");
  });

  test("is left out when everything is read", async ({ page }) => {
    await mockConversations(page, [0, 0, 0]);
    await signUp(page);
    await page.getByRole("link", { name: "Chats", exact: true }).click();
    await page.waitForURL("/chats");
    await expect(page.getByText("hello from alpha")).toBeVisible();
    await expect(page.locator(".unreadBadge")).toHaveCount(0);
  });

  test("goes with last-message times that say today, yesterday or the full date", async ({
    page,
  }) => {
    await mockConversations(page, [1, 1, 1]);
    await signUp(page);
    await page.getByRole("link", { name: /^Chats/ }).click();
    await page.waitForURL("/chats");

    const timeOf = (name: string) =>
      page
        .getByRole("link", { name: new RegExp(`^${name.toUpperCase()}`) })
        .locator(".conversationTime");
    await expect(timeOf("alpha")).toHaveText(/^\d{1,2}:\d{2} (AM|PM)$/);
    await expect(timeOf("bravo")).toHaveText(/^Yesterday, \d{1,2}:\d{2} (AM|PM)$/);
    await expect(timeOf("charlie")).toHaveText(/^\d{2}\/\d{2}\/\d{4} \d{1,2}:\d{2} (AM|PM)$/);
  });
});

test.describe("The socket connection", () => {
  test("logs incoming socket messages when debugging is switched on", async ({
    page,
    browser,
    request,
  }) => {
    await page.route(/\/src\/App\.tsx(\?.*)?$/, async (route) => {
      const response = await route.fetch();
      const body = (await response.text()).replace(/\(DEBUG_SOCKETS\)/g, "(true)");
      expect(body).toContain("if (true) {");
      await route.fulfill({ response, body });
    });
    const logs: string[] = [];
    page.on("console", (msg) => logs.push(msg.text()));
    const me = await signUp(page);
    const context = await browser.newContext();
    const other = await signUp(await context.newPage());

    // The other player befriends this one and starts a group chat with them, which
    // the server announces to this player over the socket
    const requested = await request.post("/api/friend/request", {
      data: { auth: other, payload: { username: me.username } },
    });
    expect(requested.ok()).toBe(true);
    const info = await request.post("/api/friend/info", { data: { auth: me, payload: {} } });
    const { incomingRequests } = (await info.json()) as {
      incomingRequests: { requestID: string }[];
    };
    const accepted = await request.post("/api/friend/accept", {
      data: { auth: me, payload: { requestID: incomingRequests[0].requestID } },
    });
    expect(accepted.ok()).toBe(true);
    const group = await request.post("/api/group/create", {
      data: { auth: other, payload: { name: "Debug squad", usernames: [me.username] } },
    });
    expect(group.ok()).toBe(true);
    const { chatId } = (await group.json()) as { chatId: string };

    await expect
      .poll(() => logs.some((line) => line.startsWith("from socket got conversationUpdated")))
      .toBe(true);
    await deleteGroup(request, chatId, [me, other]);
    await context.close();
  });

  test("shows nothing if there is no window to open a socket from", async ({ page }) => {
    let rewritten = false;
    await page.route(/\/src\/App\.tsx(\?.*)?$/, async (route) => {
      const response = await route.fetch();
      const body = (await response.text()).replace(
        /typeof window !== "undefined"/g,
        'typeof window === "undefined"',
      );
      rewritten = body.includes('typeof window === "undefined"');
      await route.fulfill({ response, body });
    });
    const appLoaded = page.waitForResponse(/\/src\/App\.tsx/);
    await page.goto("/login");
    await appLoaded;
    expect(rewritten).toBe(true);
    await expect(page.locator("#root")).toBeEmpty();
    await expect(page.getByRole("button", { name: "Log In" })).toHaveCount(0);
  });
});

test.describe("Code that only breaks under unusual conditions", () => {
  test("hooks that need a login context refuse to run without one", async ({ page }) => {
    await signUp(page);
    const message = await page.evaluate(async (load) => {
      const importModule = eval(load) as (path: string) => Promise<Record<string, never>>;
      const resources = performance.getEntriesByType("resource").map((entry) => entry.name);
      const reactNamespace = (await importModule(
        resources.find((name) => /deps\/react\.js/.test(name))!,
      )) as unknown as typeof import("react");
      const reactDom = (await importModule(
        resources.find((name) => /deps\/react-dom_client\.js/.test(name))!,
      )) as unknown as { createRoot?: unknown; default: unknown };
      const { createRoot } = (
        reactDom.createRoot ? reactDom : reactDom.default
      ) as typeof import("react-dom/client");
      const reactLib =
        (reactNamespace as unknown as { default?: typeof import("react") }).default ??
        reactNamespace;
      const { default: loginContextHook } = (await importModule(
        "/src/hooks/useLoginContext.ts",
      )) as unknown as { default: () => unknown };

      return new Promise<string>((resolve) => {
        const probe = () => {
          loginContextHook();
          return null;
        };
        createRoot(document.body.appendChild(document.createElement("div")), {
          onUncaughtError: (error) => resolve(String(error)),
        }).render(reactLib.createElement(probe));
      });
    }, LOAD_APP_MODULE);
    expect(message).toContain("Login context is null.");
  });

  test("relative times work for dates, and without a clock to follow", async ({ page }) => {
    await signUp(page);
    const [withDate, withoutClock] = await page.evaluate(async (load) => {
      const importModule = eval(load) as (path: string) => Promise<Record<string, never>>;
      const resources = performance.getEntriesByType("resource").map((entry) => entry.name);
      const reactModule = (await importModule(
        resources.find((name) => /deps\/react\.js/.test(name))!,
      )) as unknown as { default?: typeof import("react") } & typeof import("react");
      const reactLib = reactModule.default ?? reactModule;
      const reactDom = (await importModule(
        resources.find((name) => /deps\/react-dom_client\.js/.test(name))!,
      )) as unknown as { createRoot?: unknown; default: unknown };
      const { createRoot } = (
        reactDom.createRoot ? reactDom : reactDom.default
      ) as typeof import("react-dom/client");
      const { default: timeSinceHook } = (await importModule(
        "/src/hooks/useTimeSince.ts",
      )) as unknown as {
        default: () => (date: string | Date) => string;
      };
      const timeModule = (await importModule("/src/contexts/TimeContext.tsx")) as unknown as Record<
        string,
        import("react").Context<Date | null>
      >;
      const timeContext = timeModule["TimeContext"];

      const anHourAgo = new Date(Date.now() - 60 * 60 * 1000);
      const render = (clock: Date | null | "default") => {
        const probe = () => reactLib.createElement("span", null, timeSinceHook()(anHourAgo));
        const host = document.body.appendChild(document.createElement("div"));
        const element = reactLib.createElement(probe);
        createRoot(host).render(
          clock === "default"
            ? element
            : reactLib.createElement(timeContext, { value: clock }, element),
        );
        return new Promise<string>((resolve) => {
          const timer = setInterval(() => {
            if (host.textContent) {
              clearInterval(timer);
              resolve(host.textContent);
            }
          }, 20);
        });
      };
      return [await render("default"), await render(null)];
    }, LOAD_APP_MODULE);
    expect(withDate).toBe("an hour ago");
    expect(withoutClock).toBe("an hour ago");
  });

  test("a request that fails before it is sent is reported as an error", async ({ page }) => {
    await signUp(page);
    const message = await page.evaluate(async (load) => {
      const importModule = eval(load) as (path: string) => Promise<Record<string, never>>;
      const { api } = (await importModule("/src/services/api.ts")) as unknown as {
        api: import("axios").AxiosInstance;
      };
      const id = api.interceptors.request.use(() => {
        throw new Error("could not prepare the request");
      });
      try {
        await api.get("/api/thread/list");
        return "no error";
      } catch (error) {
        return String(error);
      } finally {
        api.interceptors.request.eject(id);
      }
    }, LOAD_APP_MODULE);
    expect(message).toContain("could not prepare the request");
  });
});

test.describe("Pages that load their data from the server", () => {
  test("report a failed load, and ignore answers that arrive after the player moved on", async ({
    page,
  }) => {
    const gate = (): { wait: Promise<void>; open: () => void } => {
      let open: () => void = () => {};
      const wait = new Promise<void>((resolve) => {
        open = resolve;
      });
      return { wait, open };
    };
    const slowGood = gate();
    const slowBad = gate();
    const slowHold = gate();
    await page.route("**/api/tournament/failing", (route) =>
      route.fulfill({ status: 500, contentType: "application/json", body: "{}" }),
    );
    await page.route("**/api/tournament/slowgood", async (route) => {
      await slowGood.wait;
      await route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
    });
    await page.route("**/api/tournament/slowhold", async (route) => {
      await slowHold.wait;
      await route.fulfill({ status: 500, contentType: "application/json", body: "{}" });
    });
    await page.route("**/api/tournament/slowbad", async (route) => {
      await slowBad.wait;
      await route.fulfill({ status: 500, contentType: "application/json", body: "{}" });
    });
    await signUp(page);

    await navigateInApp(page, "/tournament/failing/edit");
    await expect(page.getByText(/Error: .*status code 500/)).toBeVisible();

    // A good answer that arrives late is ignored
    await navigateInApp(page, "/tournament/slowgood/edit");
    await expect(page.getByText("Loading...")).toBeVisible();
    await navigateInApp(page, "/tournament/failing/edit");
    await expect(page.getByText(/Error: .*status code 500/)).toBeVisible();
    slowGood.open();
    await expect(page.getByText(/Error: .*status code 500/)).toBeVisible();
    await expect(page.getByRole("heading", { name: "Edit Tournament" })).not.toBeVisible();

    // So is a failure that arrives late
    await navigateInApp(page, "/tournament/slowbad/edit");
    await expect(page.getByText("Loading...")).toBeVisible();
    // (Not the page that was answered above: this one has to stay unanswered)
    await navigateInApp(page, "/tournament/slowhold/edit");
    await expect(page.getByText("Loading...")).toBeVisible();
    slowBad.open();
    await expect(page.getByText("Loading...")).toBeVisible();
    await expect(page.getByText(/Error: .*status code 500/)).not.toBeVisible();
  });
});

test.describe("The confirmation dialog", () => {
  const createdTournaments: string[] = [];
  const hostAuth = { username: "", password: "" };

  test.afterEach(async ({ request }) => {
    await deleteTournaments(request, hostAuth, createdTournaments.splice(0));
  });

  test("closes on Escape or Cancel, and deletes only after Delete is chosen", async ({ page }) => {
    const { username, password } = await signUp(page);
    hostAuth.username = username;
    hostAuth.password = password;
    const name = `Shell dialog ${Math.floor(Math.random() * 1_000_000_000)}`;
    const res = await page.request.post("/api/tournament/create", {
      data: {
        auth: hostAuth,
        payload: {
          tournamentName: name,
          description: "Testing the confirmation dialog",
          rules: "Play fair",
          coHost: "user1",
          invited: [],
          roundRobin: true,
          bracket: false,
          bannedWords: [],
          kickOut: false,
          roundCount: 3,
          gameRoundCount: 10,
          capacity: 8,
          date: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
        },
      },
    });
    expect(res.ok()).toBe(true);
    const { tournamentId } = (await res.json()) as { tournamentId: string };
    createdTournaments.push(tournamentId);

    await navigateInApp(page, `/tournament/${tournamentId}/edit`);
    const dialog = page.getByRole("dialog");
    await expect(dialog).not.toBeVisible();

    await page.getByRole("button", { name: "Delete Tournament" }).click();
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText(`Are you sure you want to delete ${name}?`);
    await page.keyboard.press("Escape");
    await expect(dialog).not.toBeVisible();

    await page.getByRole("button", { name: "Delete Tournament" }).click();
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(dialog).not.toBeVisible();
    await expect(page).toHaveURL(new RegExp(`/tournament/${tournamentId}/edit$`));

    await page.getByRole("button", { name: "Delete Tournament" }).click();
    await dialog.getByRole("button", { name: "Delete", exact: true }).click();
    await page.waitForURL("/tournaments");
    const gone = await page.request.get(`/api/tournament/${tournamentId}`);
    expect(gone.status()).toBe(404);
  });
});

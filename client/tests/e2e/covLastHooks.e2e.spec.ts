import { expect, test } from "@playwright/test";
import { flushCoverage } from "./covShellHelpers.ts";
import {
  emitted,
  listenerCount,
  mount,
  mountOnOpenPage,
  settle,
  trigger,
} from "./covLastHelpers.ts";

test.afterEach(async ({ page }) => {
  await flushCoverage(page);
});

const other = { username: "cov-other", display: "Cov Other", createdAt: new Date().toISOString() };

function message(text: string) {
  return {
    messageId: `m-${text}`,
    text,
    createdBy: other,
    createdAt: new Date().toISOString(),
  };
}

test.describe("Things the app's own pages never leave out", () => {
  test("the viewer theme has a harmless default when no provider is around", async ({ page }) => {
    await mount(page, "mountTheme");
    await expect(page.getByLabel("Theme")).toHaveText("default");
    await page.getByRole("button", { name: "Pick neon" }).click();
    await settle(page);
    await expect(page.getByLabel("Theme")).toHaveText("default");
  });

  test("message times fall back to the real clock when the time context is empty", async ({
    page,
  }) => {
    await mount(page, "mountTime", "none");
    await expect(page.getByLabel("Just now")).toHaveText(/^\d{1,2}:\d{2} (AM|PM)$/);
    await expect(page.getByLabel("Two days ago")).toHaveText(
      /^\d{2}\/\d{2}\/\d{4} \d{1,2}:\d{2} (AM|PM)$/,
    );
  });

  test("message times use the time context when it holds a time", async ({ page }) => {
    await mount(page, "mountTime", "fixed");
    await expect(page.getByLabel("Just now")).toHaveText(
      /^\d{2}\/\d{2}\/\d{4} \d{1,2}:\d{2} (AM|PM)$/,
    );
  });

  test("the user lookup returns a player and reports a missing one", async ({ page }) => {
    await page.route("**/api/user/cov-lookup", (route) =>
      route.fulfill({ json: { username: "cov-lookup", display: "Cov Lookup" } }),
    );
    await page.route("**/api/user/cov-missing", (route) =>
      route.fulfill({ json: { error: "No such player" } }),
    );
    await page.goto("/login");
    const results = await page.evaluate(async () => {
      const path = "/src/services/userService.ts";
      const service = (await import(/* @vite-ignore */ path)) as {
        getUserById: (username: string) => Promise<{ username: string }>;
      };
      const found = await service.getUserById("cov-lookup");
      const failure = await service.getUserById("cov-missing").then(
        () => "no error",
        (error: Error) => error.message,
      );
      return { found: found.username, failure };
    });
    expect(results).toEqual({ found: "cov-lookup", failure: "No such player" });
  });
});

test.describe("The award ceremony button", () => {
  test("opens the ceremony when the tournament has finished", async ({ page }) => {
    await mount(page, "mountAwardLink", "finished");
    await page.getByRole("button", { name: "View award ceremony for Cov Cup" }).click();
    await expect(page.getByText("Ceremony page")).toBeVisible();
  });

  test("shows nothing when the tournament has not finished", async ({ page }) => {
    await mount(page, "mountAwardLink", "playing");
    await expect(page.getByText("Tournament page")).toBeVisible();
    await expect(page.getByRole("button", { name: /View award ceremony/ })).toHaveCount(0);
  });
});

test.describe("The chat hook", () => {
  test("shows joins unless told otherwise, and ignores other chats", async ({ page }) => {
    await mount(page, "mountChat", { chatId: "cov-chat" });
    await expect(page.getByLabel("State")).toHaveText("loading");
    expect((await emitted(page)).filter(({ event }) => event === "chatJoin")).toEqual([
      {
        event: "chatJoin",
        payload: { auth: { username: "cov-viewer", password: "cov-pass" }, payload: "cov-chat" },
      },
    ]);

    await trigger(page, "chatJoined", {
      chatId: "somewhere-else",
      messages: [],
      createdAt: new Date(),
    });
    await settle(page);
    await expect(page.getByLabel("State")).toHaveText("loading");

    await trigger(page, "chatJoined", {
      chatId: "cov-chat",
      messages: [message("first")],
      createdAt: new Date(),
    });
    await expect(page.getByLabel("State")).toHaveText("2 items");
    await expect(page.getByRole("listitem")).toHaveText(["first", "cov-viewer entered"]);

    await trigger(page, "chatUserJoined", { chatId: "cov-chat", user: other });
    await expect(page.getByRole("listitem").last()).toHaveText("cov-other entered");
    await trigger(page, "chatNewMessage", { chatId: "cov-chat", message: message("second") });
    await expect(page.getByRole("listitem").last()).toHaveText("second");
    await trigger(page, "chatNewMessage", { chatId: "somewhere-else", message: message("lost") });
    await trigger(page, "chatUserJoined", { chatId: "somewhere-else", user: other });
    // A message that changes, such as one that gets a reaction, is replaced where it is
    await trigger(page, "chatMessageUpdated", {
      chatId: "somewhere-else",
      message: { ...message("second"), text: "from another chat" },
    });
    await settle(page);
    await expect(page.getByRole("listitem").last()).toHaveText("second");
    await trigger(page, "chatMessageUpdated", {
      chatId: "cov-chat",
      message: { ...message("second"), text: "second, reacted to" },
    });
    await expect(page.getByRole("listitem").last()).toHaveText("second, reacted to");
    await expect(page.getByLabel("State")).toHaveText("4 items");
  });

  test("does not announce joins when asked not to", async ({ page }) => {
    await mount(page, "mountChat", { chatId: "cov-chat", showJoins: false });
    await trigger(page, "chatJoined", {
      chatId: "cov-chat",
      messages: [message("first")],
      createdAt: new Date(),
    });
    await expect(page.getByRole("listitem")).toHaveText(["first"]);
    expect(await listenerCount(page, "chatUserJoined")).toBe(0);
    expect(await listenerCount(page, "chatNewMessage")).toBe(1);
    await trigger(page, "chatNewMessage", { chatId: "cov-chat", message: message("second") });
    await expect(page.getByRole("listitem")).toHaveText(["first", "second"]);
  });

  test("keeps an empty chat empty when a message arrives from a listener left behind", async ({
    page,
  }) => {
    const errors: Error[] = [];
    page.on("pageerror", (error) => errors.push(error));
    await mount(page, "mountChat", { chatId: "cov-chat", showJoins: true, leaky: true });
    await trigger(page, "chatJoined", {
      chatId: "cov-chat",
      messages: [message("first")],
      createdAt: new Date(),
    });
    await expect(page.getByLabel("State")).toHaveText("2 items");

    // The chat is joined again without announcements, and the server sends no messages at all
    await page.evaluate(() => window.covLast!.rerender({ chatId: "cov-chat", showJoins: false }));
    await trigger(page, "chatJoined", {
      chatId: "cov-chat",
      messages: null,
      createdAt: new Date(),
    });
    await expect(page.getByLabel("State")).toHaveText("loading");

    await trigger(page, "chatNewMessage", { chatId: "cov-chat", message: message("early") });
    await trigger(page, "chatUserJoined", { chatId: "cov-chat", user: other });
    await trigger(page, "chatMessageUpdated", { chatId: "cov-chat", message: message("early") });
    await settle(page);
    await expect(page.getByLabel("State")).toHaveText("loading");
    expect(errors).toEqual([]);
  });
});

test.describe("The presence hook", () => {
  test("reports activity when the player returns to the tab, and a leave on logout", async ({
    page,
  }) => {
    await mount(page, "mountPresence");
    const count = async (event: string) =>
      (await emitted(page)).filter((entry) => entry.event === event).length;
    expect(await count("presenceActive")).toBe(1);

    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    expect(await count("presenceActive")).toBe(2);

    // A hidden page reports nothing, however the player seems to use it
    await page.evaluate(() => {
      Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
      document.dispatchEvent(new Event("visibilitychange"));
      window.dispatchEvent(new Event("pointerdown"));
    });
    expect(await count("presenceActive")).toBe(2);

    await page.evaluate(() => {
      Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
      window.dispatchEvent(new Event("pointerdown"));
    });
    // Shortly after the last report, activity is not worth another one
    expect(await count("presenceActive")).toBe(2);

    // A minute and a bit later, it is
    await page.evaluate(() => {
      const realNow = Date.now.bind(Date);
      Date.now = () => realNow() + 61 * 1000;
      window.dispatchEvent(new Event("pointermove"));
    });
    expect(await count("presenceActive")).toBe(3);

    await trigger(page, "connect");
    expect(await count("presenceActive")).toBe(4);

    expect(await count("presenceLeave")).toBe(0);
    await page.evaluate(() => window.covLast!.rerender({}));
    await expect.poll(() => count("presenceLeave")).toBe(1);
  });
});

test.describe("The conversation list", () => {
  test("describes a failure that is not an Error with a generic message", async ({ page }) => {
    await page.goto("/login");
    await page.evaluate(async () => {
      const path = "/src/services/api.ts";
      const { api } = (await import(/* @vite-ignore */ path)) as {
        api: { defaults: { adapter: unknown } };
      };
      // A rejection that is not an Error is the point of this test
      // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors
      api.defaults.adapter = () => Promise.reject("the network is gone");
    });
    await mountOnOpenPage(page, "mountConversations");
    await expect(page.getByLabel("Error")).toHaveText("Something went wrong");
    await expect(page.getByLabel("Conversations")).toHaveText("loading");
  });
});

test.describe("The invite picker", () => {
  const group = (chatId: string, username: string) => ({
    chatId,
    kind: "group",
    members: [{ username, display: username, createdAt: new Date().toISOString() }],
  });

  test("invites a group once, however many times it is picked", async ({ page }) => {
    await mount(page, "mountPicker");
    await page.evaluate(
      (g) => window.covLast!.picker!.inviteGroup(g as never),
      group("g1", "cov-g1"),
    );
    await expect(page.getByLabel("Invited groups")).toHaveText("g1");

    await page.evaluate(
      (g) => window.covLast!.picker!.inviteGroup(g as never),
      group("g1", "cov-g1"),
    );
    await settle(page);
    await expect(page.getByLabel("Invited groups")).toHaveText("g1");
    await expect(page.getByLabel("Blocked group")).toHaveText("none");
  });

  test("refuses a group whose members are already invited", async ({ page }) => {
    await mount(page, "mountPicker", ["cov-g2"]);
    await page.evaluate(
      (g) => window.covLast!.picker!.inviteGroup(g as never),
      group("g2", "cov-g2"),
    );
    await expect(page.getByLabel("Blocked group")).toHaveText("g2");
    await expect(page.getByLabel("Invited groups")).toHaveText("");
  });
});

test.describe("The tournament list hook", () => {
  const tournaments = ["Cov One", "Cov Two", "Cov Three"].map((tournamentName, index) => ({
    tournamentId: `t${index}`,
    tournamentName,
  }));

  test("keeps only as many tournaments as asked for", async ({ page }) => {
    await page.route("**/api/tournament/list", (route) => route.fulfill({ json: tournaments }));
    await mount(page, "mountTournaments", 2);
    await expect(page.getByRole("listitem")).toHaveText(["Cov One", "Cov Two"]);
  });

  test("keeps every tournament when no limit is given", async ({ page }) => {
    await page.route("**/api/tournament/list", (route) => route.fulfill({ json: tournaments }));
    await mount(page, "mountTournaments");
    await expect(page.getByRole("listitem")).toHaveText(["Cov One", "Cov Two", "Cov Three"]);
  });
});

test.describe("The new thread form hook", () => {
  test("ignores a change to a field it does not know", async ({ page }) => {
    await mount(page, "mountThreadForm");
    const change = (value: string, field: string) =>
      page.evaluate(
        ([text, name]) =>
          window.covLast!.form!.handleInputChange(
            { target: { value: text } } as never,
            name as "title",
          ),
        [value, field],
      );
    await change("A title", "title");
    await change("Some contents", "contents");
    await expect(page.getByLabel("Title")).toHaveText("A title");
    await expect(page.getByLabel("Contents")).toHaveText("Some contents");

    await change("Ignored", "mystery");
    await settle(page);
    await expect(page.getByLabel("Title")).toHaveText("A title");
    await expect(page.getByLabel("Contents")).toHaveText("Some contents");
  });
});

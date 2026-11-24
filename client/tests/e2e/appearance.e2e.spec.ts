import { test, expect, type Locator, type Page } from "@playwright/test";

/**
 * Create a new user and wait for the post-signup redirect to the home page
 */
async function signUpUser(page: Page, username: string, password: string) {
  await page.goto("/login");
  await page.getByRole("button", { name: "Create New Account" }).click();
  await page.getByLabel("Username").fill(username);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByLabel("Confirm Password").fill(password);
  await page.getByRole("button", { name: "Sign Up" }).click();
  await page.waitForURL("/");
}

/** The profile header on the page (the preview's, on the edit page) */
function headerIn(container: Locator | Page): Locator {
  return container.locator("header.profileHeader");
}

test.describe("The profile appearance controls", () => {
  let username: string;
  let preview: Locator;
  let themes: Locator;
  let banners: Locator;
  let decorations: Locator;

  test.beforeEach(async ({ page }) => {
    // Every test gets a fresh user, so tests can't affect each other
    username = "user" + Math.floor(Math.random() * 2_000_000);
    await signUpUser(page, username, "pwd_for_" + username);
    await page.getByRole("link", { name: "Profile", exact: true }).click();
    await page.waitForURL(`/profile/${username}`);
    await page.getByRole("button", { name: "Edit Profile" }).click();
    await page.waitForURL(`/profile/${username}/edit`);

    preview = page.getByRole("complementary", { name: "Preview" });
    themes = page.getByRole("group", { name: "Profile theme" });
    banners = page.getByRole("group", { name: "Profile banner" });
    decorations = page.getByRole("group", { name: "Decorations" });
  });

  test("should show every theme, banner, and decoration that can be chosen, with descriptions", async () => {
    await expect(themes.getByRole("radio")).toHaveCount(7);
    await expect(banners.getByRole("radio")).toHaveCount(7);
    await expect(decorations.getByRole("checkbox")).toHaveCount(6);

    const themeNames = [
      "Default",
      "Neon",
      "Kawaii",
      "Sketchbook",
      "Arcade",
      "Cottagecore",
      "Dark Academia",
    ];
    for (const name of themeNames) {
      await expect(themes.getByRole("radio", { name })).toBeVisible();
    }
    for (const name of ["No banner", "Star banner", "Waves", "Pines", "Dunes"]) {
      await expect(banners.getByRole("radio", { name })).toBeVisible();
    }
    for (const name of ["Synthwave", "Clouds"]) {
      await expect(banners.getByRole("radio", { name })).toBeVisible();
    }
    for (const name of ["Confetti", "Sparkles", "Snowfall", "Bubbles", "Hearts", "Petals"]) {
      await expect(decorations.getByRole("checkbox", { name })).toBeVisible();
    }

    // Each option says what it looks like
    await expect(banners.getByRole("radio", { name: "Star banner" })).toHaveAccessibleDescription(
      "A night sky full of stars",
    );
    await expect(
      decorations.getByRole("checkbox", { name: "Confetti" }),
    ).toHaveAccessibleDescription("Colorful paper falls over your profile");
  });

  test("should show what each aesthetic looks like on its card, before it is chosen", async () => {
    const sample = (name: string) =>
      themes.getByRole("radio", { name }).locator("..").locator(".themeSwatch");
    // Each card is drawn in its own font, background, and colors
    await expect(sample("Neon")).toHaveCSS("font-family", /monospace|Menlo|Consolas|Courier/);
    await expect(sample("Neon")).toHaveCSS("color", "rgb(244, 236, 255)");
    await expect(sample("Arcade")).toHaveCSS("background-color", "rgb(16, 20, 55)");
    await expect(sample("Kawaii")).toHaveCSS("font-family", /rounded|Chalkboard|Comic/i);
    await expect(sample("Sketchbook")).toHaveCSS("background-color", "rgb(255, 253, 243)");
    await expect(sample("Cottagecore")).toHaveCSS("font-family", /Georgia|serif/);
    await expect(sample("Dark Academia")).toHaveCSS("background-color", "rgb(42, 29, 22)");
    // The default has no theme, so it keeps the app's usual font
    await expect(sample("Default")).toHaveCSS("font-family", /Arial/);
  });

  test("should start with the default look chosen and nothing to save", async ({ page }) => {
    await expect(themes.getByRole("radio", { name: "Default" })).toBeChecked();
    await expect(banners.getByRole("radio", { name: "No banner" })).toBeChecked();
    await expect(decorations.getByRole("checkbox", { checked: true })).toHaveCount(0);
    await expect(decorations).toContainText("0 of 3 selected");
    await expect(headerIn(preview).locator(".profileBanner")).toHaveCount(0);
    await expect(headerIn(preview).locator(".decorationLayer")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Save changes" })).toBeDisabled();
  });

  test("should preview a banner and decorations right away, and list them as unsaved changes", async () => {
    await banners.getByRole("radio", { name: "Star banner" }).check();
    await expect(headerIn(preview).locator("[data-profile-banner='stars']")).toBeVisible();

    await decorations.getByRole("checkbox", { name: "Confetti" }).check();
    await decorations.getByRole("checkbox", { name: "Snowfall" }).check();
    await expect(headerIn(preview).locator(".decoration-confetti")).toHaveCount(1);
    await expect(headerIn(preview).locator(".decoration-snowfall")).toHaveCount(1);
    await expect(headerIn(preview).locator(".decoration-sparkles")).toHaveCount(0);

    await expect(preview.getByRole("listitem")).toHaveText(["Banner", "Decorations"]);
  });

  test("should let a choice be taken back, and remove its entry from the unsaved changes", async () => {
    await banners.getByRole("radio", { name: "Waves" }).check();
    await decorations.getByRole("checkbox", { name: "Bubbles" }).check();
    await expect(preview.getByRole("listitem")).toHaveText(["Banner", "Decorations"]);

    await banners.getByRole("radio", { name: "No banner" }).check();
    await decorations.getByRole("checkbox", { name: "Bubbles" }).uncheck();
    await expect(preview.getByText("No changes yet.")).toBeVisible();
    await expect(headerIn(preview).locator(".profileBanner")).toHaveCount(0);
  });

  test("should discard the appearance choices along with everything else", async ({ page }) => {
    await themes.getByRole("radio", { name: "Kawaii" }).check();
    await banners.getByRole("radio", { name: "Pines" }).check();
    await decorations.getByRole("checkbox", { name: "Sparkles" }).check();

    await page.getByRole("button", { name: "Discard changes" }).click();
    await expect(themes.getByRole("radio", { name: "Default" })).toBeChecked();
    await expect(banners.getByRole("radio", { name: "No banner" })).toBeChecked();
    await expect(decorations.getByRole("checkbox", { name: "Sparkles" })).not.toBeChecked();
  });

  test("should stop at three decorations until one is turned off", async () => {
    for (const name of ["Confetti", "Sparkles", "Snowfall"]) {
      await decorations.getByRole("checkbox", { name }).check();
    }
    await expect(decorations).toContainText("3 of 3 selected");
    await expect(decorations.getByRole("checkbox", { name: "Bubbles" })).toBeDisabled();

    await decorations.getByRole("checkbox", { name: "Sparkles" }).uncheck();
    await expect(decorations.getByRole("checkbox", { name: "Bubbles" })).toBeEnabled();
    await decorations.getByRole("checkbox", { name: "Bubbles" }).check();
    await expect(decorations).toContainText("3 of 3 selected");
  });

  test("should save the appearance and show it on the profile, then start from it next time", async ({
    page,
  }) => {
    await themes.getByRole("radio", { name: "Arcade" }).check();
    await banners.getByRole("radio", { name: "Star banner" }).check();
    await decorations.getByRole("checkbox", { name: "Confetti" }).check();
    await decorations.getByRole("checkbox", { name: "Sparkles" }).check();
    await page.getByRole("button", { name: "Save changes" }).click();
    await page.waitForURL(`/profile/${username}`);

    await expect(page.getByRole("button", { name: "Edit Profile" })).toBeVisible();
    await expect(page.locator("[data-profile-theme]")).toHaveAttribute(
      "data-profile-theme",
      "arcade",
    );
    const header = headerIn(page);
    await expect(header.locator("[data-profile-banner='stars']")).toBeVisible();
    await expect(header.locator(".decoration-confetti")).toHaveCount(1);
    await expect(header.locator(".decoration-sparkles")).toHaveCount(1);
    await expect(header.locator(".decoration-snowfall")).toHaveCount(0);

    // The look is saved on the profile, so the form starts from what was saved
    await page.getByRole("button", { name: "Edit Profile" }).click();
    await expect(
      page
        .getByRole("group", { name: "Profile banner" })
        .getByRole("radio", { name: "Star banner" }),
    ).toBeChecked();
    const chosen = page.getByRole("group", { name: "Decorations" });
    await expect(chosen.getByRole("checkbox", { name: "Confetti" })).toBeChecked();
    await expect(chosen.getByRole("checkbox", { name: "Sparkles" })).toBeChecked();
    await expect(chosen.getByRole("checkbox", { name: "Snowfall" })).not.toBeChecked();
    await expect(page.getByRole("button", { name: "Save changes" })).toBeDisabled();
  });

  test("should remove a saved banner and decorations", async ({ page }) => {
    await banners.getByRole("radio", { name: "Dunes" }).check();
    await decorations.getByRole("checkbox", { name: "Bubbles" }).check();
    await page.getByRole("button", { name: "Save changes" }).click();
    await page.waitForURL(`/profile/${username}`);
    await expect(headerIn(page).locator("[data-profile-banner='dunes']")).toBeVisible();

    await page.getByRole("button", { name: "Edit Profile" }).click();
    await page
      .getByRole("group", { name: "Profile banner" })
      .getByRole("radio", { name: "No banner" })
      .check();
    await page
      .getByRole("group", { name: "Decorations" })
      .getByRole("checkbox", { name: "Bubbles" })
      .uncheck();
    await page.getByRole("button", { name: "Save changes" }).click();
    await page.waitForURL(`/profile/${username}`);

    await expect(page.getByRole("button", { name: "Edit Profile" })).toBeVisible();
    await expect(headerIn(page).locator(".profileBanner")).toHaveCount(0);
    await expect(headerIn(page).locator(".decorationLayer")).toHaveCount(0);
  });

  test("should be usable with the keyboard alone", async ({ page }) => {
    await banners.getByRole("radio", { name: "No banner" }).focus();
    await page.keyboard.press("ArrowDown");
    await expect(banners.getByRole("radio", { name: "Star banner" })).toBeChecked();

    await decorations.getByRole("checkbox", { name: "Confetti" }).focus();
    await page.keyboard.press("Space");
    await expect(decorations.getByRole("checkbox", { name: "Confetti" })).toBeChecked();
  });
});

test.describe("The aesthetic themes", () => {
  let username: string;

  test.beforeEach(async ({ page }) => {
    username = "user" + Math.floor(Math.random() * 2_000_000);
    await signUpUser(page, username, "pwd_for_" + username);
    await page.getByRole("link", { name: "Profile", exact: true }).click();
    await page.waitForURL(`/profile/${username}`);
    await page.getByRole("button", { name: "Edit Profile" }).click();
    await page.waitForURL(`/profile/${username}/edit`);
  });

  /** Chooses a theme, saves, and returns the themed part of the profile page */
  async function saveTheme(page: Page, name: string): Promise<Locator> {
    await page.getByRole("group", { name: "Profile theme" }).getByRole("radio", { name }).check();
    await page.getByRole("button", { name: "Save changes" }).click();
    await page.waitForURL(`/profile/${username}`);
    await expect(page.getByRole("button", { name: "Edit Profile" })).toBeVisible();
    return page.locator("[data-profile-theme]");
  }

  test("should restyle the whole profile page with Neon, but not the site around it", async ({
    page,
  }) => {
    const themed = await saveTheme(page, "Neon");
    await expect(themed).toHaveAttribute("data-profile-theme", "neon");
    await expect(themed).toHaveCSS("background-image", /gradient/);
    await expect(themed).toHaveCSS("color", "rgb(244, 236, 255)");
    await expect(themed).toHaveCSS("font-family", /monospace|Menlo|Consolas|Courier/);
    await expect(themed.getByRole("heading", { name: "Statistics" })).toHaveCSS(
      "text-shadow",
      /rgb\(255, 62, 201\)/,
    );
    await expect(themed.getByRole("button", { name: "Edit Profile" })).toHaveCSS(
      "background-color",
      "rgb(255, 62, 201)",
    );

    // The navigation around the profile keeps its usual look
    await expect(page.getByRole("link", { name: "Games", exact: true })).toHaveCSS(
      "font-family",
      /Arial/,
    );
  });

  test("should give Kawaii round corners, dashed borders, and hearts before its headings", async ({
    page,
  }) => {
    const themed = await saveTheme(page, "Kawaii");
    const tile = themed.locator(".statTile").first();
    await expect(tile).toHaveCSS("border-top-style", "dashed");
    await expect(tile).toHaveCSS("border-top-left-radius", "20px");
    await expect(themed.getByRole("heading", { name: "Statistics" })).toHaveCSS(
      "font-family",
      /rounded|Chalkboard|Comic/i,
    );
    expect(
      await themed
        .getByRole("heading", { name: "Statistics" })
        .evaluate((heading) => getComputedStyle(heading, "::before").content),
    ).toContain("♡");
  });

  test("should make Sketchbook look like notebook paper with highlighted headings", async ({
    page,
  }) => {
    const themed = await saveTheme(page, "Sketchbook");
    await expect(themed).toHaveCSS("background-color", "rgb(255, 253, 243)");
    await expect(themed).toHaveCSS("background-image", /repeating-linear-gradient/);
    await expect(themed.getByRole("heading", { name: "Statistics" })).toHaveCSS(
      "background-image",
      /rgb\(255, 241, 118\)/,
    );
  });

  test("should give Arcade square, heavy borders and capital headings", async ({ page }) => {
    const themed = await saveTheme(page, "Arcade");
    const tile = themed.locator(".statTile").first();
    await expect(tile).toHaveCSS("border-top-width", "3px");
    await expect(tile).toHaveCSS("border-top-left-radius", "0px");
    await expect(themed.getByRole("heading", { name: "Statistics" })).toHaveCSS(
      "text-transform",
      "uppercase",
    );
  });

  test("should give Cottagecore a gingham page, a storybook serif, and double borders", async ({
    page,
  }) => {
    const themed = await saveTheme(page, "Cottagecore");
    await expect(themed).toHaveCSS("background-color", "rgb(247, 240, 221)");
    await expect(themed).toHaveCSS("font-family", /Georgia|serif/);
    await expect(themed.locator(".statTile").first()).toHaveCSS("border-top-style", "double");
    await expect(themed.getByRole("heading", { name: "Statistics" })).toHaveCSS(
      "font-style",
      "italic",
    );
    expect(
      await themed
        .getByRole("heading", { name: "Statistics" })
        .evaluate((heading) => getComputedStyle(heading, "::before").content),
    ).toContain("❦");
  });

  test("should give Dark Academia a candlelit dark page, gold double borders, and a serif in small caps", async ({
    page,
  }) => {
    const themed = await saveTheme(page, "Dark Academia");
    await expect(themed).toHaveCSS("background-color", "rgb(42, 29, 22)");
    await expect(themed).toHaveCSS("color", "rgb(241, 230, 207)");
    await expect(themed).toHaveCSS("font-family", /Garamond|Palatino|serif/);
    await expect(themed.locator(".statTile").first()).toHaveCSS("border-top-style", "double");
    const heading = themed.getByRole("heading", { name: "Statistics" });
    await expect(heading).toHaveCSS("font-variant-caps", "small-caps");
    expect(await heading.evaluate((h) => getComputedStyle(h, "::before").content)).toContain("❧");

    // Buttons are gold with dark brown writing
    const edit = themed.getByRole("button", { name: "Edit Profile" });
    await expect(edit).toHaveCSS("background-color", "rgb(201, 162, 74)");
    await expect(edit).toHaveCSS("color", "rgb(42, 29, 22)");
  });

  test("should make the six themes look different from each other", async ({ page }) => {
    const looks = new Set<string>();
    for (const name of ["Neon", "Kawaii", "Sketchbook", "Arcade", "Cottagecore", "Dark Academia"]) {
      await page.getByRole("group", { name: "Profile theme" }).getByRole("radio", { name }).check();
      const preview = page.getByRole("complementary", { name: "Preview" });
      looks.add(
        await preview.evaluate((element) => {
          const style = getComputedStyle(element);
          return [style.fontFamily, style.backgroundImage, style.backgroundColor, style.color].join(
            " | ",
          );
        }),
      );
    }
    expect(looks.size).toBe(6);
  });

  test("should show an aesthetic's look in the preview before it is saved", async ({ page }) => {
    const preview = page.getByRole("complementary", { name: "Preview" });
    await expect(preview).toHaveCSS("background-image", "none");

    await page
      .getByRole("group", { name: "Profile theme" })
      .getByRole("radio", { name: "Neon" })
      .check();
    await expect(preview).toHaveAttribute("data-profile-theme", "neon");
    await expect(preview).toHaveCSS("background-image", /gradient/);
    await expect(preview).toHaveCSS("color", "rgb(244, 236, 255)");
  });
});

import { test, expect, type Locator, type Page } from "@playwright/test";
import { logInUser } from "./testUtils.ts";

/** Create a new user and wait for the post-signup redirect to the home page */
async function signUpUser(page: Page, username: string, password: string) {
  await page.goto("/login");
  await page.getByRole("button", { name: "Create New Account" }).click();
  await page.getByLabel("Username").fill(username);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByLabel("Confirm Password").fill(password);
  await page.getByRole("button", { name: "Sign Up" }).click();
  await page.waitForURL("/");
}

/**
 * Checks the names of the achievements in a showcase, in the order they are shown. This waits
 * for the list, because the showcase can appear a moment before its achievements do.
 */
async function expectFeatured(showcase: Locator, names: string[]) {
  await expect(showcase.getByRole("listitem").locator("strong")).toHaveText(names);
}

test.describe("The achievement showcase for a new player", () => {
  let username: string;
  let picker: Locator;

  test.beforeEach(async ({ page }) => {
    // Every test gets a fresh user, so tests can't affect each other
    username = "user" + Math.floor(Math.random() * 2_000_000);
    await signUpUser(page, username, "pwd_for_" + username);
    await page.getByRole("link", { name: "Profile", exact: true }).click();
    await page.waitForURL(`/profile/${username}`);
  });

  test("should not show a showcase on a profile that has none", async ({ page }) => {
    await expect(page.getByRole("button", { name: "Edit Profile" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Showcase" })).toHaveCount(0);
  });

  test("should list every achievement but lock them all, saying what each one takes", async ({
    page,
  }) => {
    await page.getByRole("button", { name: "Edit Profile" }).click();
    picker = page.getByRole("group", { name: "Achievement showcase" });
    await expect(picker).toContainText("0 of 3 selected · 0 of 6 unlocked");
    await expect(picker.getByRole("checkbox")).toHaveCount(6);

    const locked = [
      ["First Win", "Locked. Win 1 match. (0/1)"],
      ["Hot Streak", "Locked. Win 3 matches in a row. (0/3)"],
      ["Veteran", "Locked. Complete 25 matches. (0/25)"],
      ["Social Butterfly", "Locked. Add 5 friends. (0/5)"],
      ["Winner", "Locked. Win 1 tournament. (0/1)"],
      ["Customizer", "Locked. Change your profile theme for the first time. (0/1)"],
    ];
    for (const [name, hint] of locked) {
      const box = picker.getByRole("checkbox", { name });
      await expect(box, name).toBeDisabled();
      await expect(box, name).toHaveAccessibleDescription(hint);
    }
    await expect(picker.getByText("Order on your profile")).toHaveCount(0);
  });

  test("should unlock Customizer for the showcase after the first theme is saved", async ({
    page,
  }) => {
    await page.getByRole("button", { name: "Edit Profile" }).click();
    await page
      .getByRole("group", { name: "Profile theme" })
      .getByRole("radio", { name: "Neon" })
      .check();
    await page.getByRole("button", { name: "Save changes" }).click();
    await page.waitForURL(`/profile/${username}`);
    await expect(page.getByRole("button", { name: "Edit Profile" })).toBeVisible();

    await page.getByRole("button", { name: "Edit Profile" }).click();
    picker = page.getByRole("group", { name: "Achievement showcase" });
    await expect(picker).toContainText("0 of 3 selected · 1 of 6 unlocked");
    await picker.getByRole("checkbox", { name: "Customizer" }).check();
    await page.getByRole("button", { name: "Save changes" }).click();
    await page.waitForURL(`/profile/${username}`);

    const showcase = page.getByRole("region", { name: "Showcase" });
    await expect(showcase).toBeVisible();
    await expectFeatured(showcase, ["Customizer"]);
  });
});

// The seeded user0 has unlocked First Win, Hot Streak, and Social Butterfly. The tests never
// change the theme, which would unlock Customizer, so the other three stay locked
test.describe("The achievement showcase for a player who has earned some", () => {
  let preview: Locator;
  let picker: Locator;

  /** Turns off every featured achievement and saves, so each test starts from the default */
  async function clearShowcase(page: Page) {
    const checked = page
      .getByRole("group", { name: "Achievement showcase" })
      .getByRole("checkbox", { checked: true });
    while ((await checked.count()) > 0) await checked.first().uncheck();
    const save = page.getByRole("button", { name: "Save changes" });
    if (await save.isEnabled()) {
      await save.click();
      await page.waitForURL("/profile/user0");
      await page.getByRole("button", { name: "Edit Profile" }).click();
      await page.waitForURL("/profile/user0/edit");
    }
  }

  test.beforeEach(async ({ page }) => {
    await logInUser(page, "user0", "pwd0000");
    await page.getByRole("link", { name: "Profile", exact: true }).click();
    await page.waitForURL("/profile/user0");
    await page.getByRole("button", { name: "Edit Profile" }).click();
    await page.waitForURL("/profile/user0/edit");
    preview = page.getByRole("complementary", { name: "Preview" });
    picker = page.getByRole("group", { name: "Achievement showcase" });
    await clearShowcase(page);
  });

  test.afterEach(async ({ page }) => {
    if (page.url().endsWith("/edit")) await clearShowcase(page);
  });

  test("should let the unlocked achievements be chosen, and keep the rest locked", async () => {
    await expect(picker).toContainText("0 of 3 selected · 3 of 6 unlocked");
    for (const name of ["First Win", "Hot Streak", "Social Butterfly"]) {
      await expect(picker.getByRole("checkbox", { name }), name).toBeEnabled();
    }
    await expect(picker.getByRole("checkbox", { name: "Veteran" })).toBeDisabled();
    // Veteran needs 25 matches, and user0 has played 11 of them
    await expect(picker.getByRole("checkbox", { name: "Veteran" })).toHaveAccessibleDescription(
      "Locked. Complete 25 matches. (11/25)",
    );
    await expect(picker.getByRole("checkbox", { name: "Winner" })).toBeDisabled();
    await expect(picker.getByRole("checkbox", { name: "Customizer" })).toBeDisabled();
  });

  test("should preview the showcase right away, and list it as an unsaved change", async () => {
    await picker.getByRole("checkbox", { name: "Hot Streak" }).check();
    await picker.getByRole("checkbox", { name: "First Win" }).check();

    const showcase = preview.getByRole("region", { name: "Showcase" });
    await expectFeatured(showcase, ["Hot Streak", "First Win"]);
    await expect(preview.getByRole("listitem").filter({ hasText: /^Showcase$/ })).toBeVisible();
  });

  test("should show the order the achievements will have, and let it be changed", async () => {
    await picker.getByRole("checkbox", { name: "First Win" }).check();
    await picker.getByRole("checkbox", { name: "Hot Streak" }).check();
    await picker.getByRole("checkbox", { name: "Social Butterfly" }).check();
    await expect(picker.locator(".showcaseOrder li > span:first-child")).toHaveText([
      "First Win",
      "Hot Streak",
      "Social Butterfly",
    ]);

    // The first can't go up and the last can't go down
    await expect(picker.getByRole("button", { name: "Move First Win up" })).toBeDisabled();
    await expect(picker.getByRole("button", { name: "Move Social Butterfly down" })).toBeDisabled();

    await picker.getByRole("button", { name: "Move Social Butterfly up" }).click();
    await picker.getByRole("button", { name: "Move Social Butterfly up" }).click();
    await expect(picker.locator(".showcaseOrder li > span:first-child")).toHaveText([
      "Social Butterfly",
      "First Win",
      "Hot Streak",
    ]);
    await expectFeatured(preview.getByRole("region", { name: "Showcase" }), [
      "Social Butterfly",
      "First Win",
      "Hot Streak",
    ]);
  });

  test("should count a different order as a change, and an unchanged one as nothing", async ({
    page,
  }) => {
    await picker.getByRole("checkbox", { name: "First Win" }).check();
    await picker.getByRole("checkbox", { name: "Hot Streak" }).check();
    await page.getByRole("button", { name: "Save changes" }).click();
    await page.waitForURL("/profile/user0");
    await page.getByRole("button", { name: "Edit Profile" }).click();

    await expect(page.getByRole("button", { name: "Save changes" })).toBeDisabled();
    await picker.getByRole("button", { name: "Move Hot Streak up" }).click();
    await expect(page.getByRole("button", { name: "Save changes" })).toBeEnabled();
    await picker.getByRole("button", { name: "Move Hot Streak down" }).click();
    await expect(page.getByRole("button", { name: "Save changes" })).toBeDisabled();
  });

  test("should say when the limit is reached, and take an achievement back off", async () => {
    for (const name of ["First Win", "Hot Streak", "Social Butterfly"]) {
      await picker.getByRole("checkbox", { name }).check();
    }
    await expect(picker).toContainText("3 of 3 selected · 3 of 6 unlocked. Turn one off");

    await picker.getByRole("checkbox", { name: "Hot Streak" }).uncheck();
    await expect(picker).toContainText("2 of 3 selected");
    await expect(picker.locator(".showcaseOrder li > span:first-child")).toHaveText([
      "First Win",
      "Social Butterfly",
    ]);
  });

  test("should not let a locked achievement be chosen, even by clicking it anyway", async () => {
    await picker.getByRole("checkbox", { name: "Veteran" }).click({ force: true });
    await expect(picker.getByRole("checkbox", { name: "Veteran" })).not.toBeChecked();
    await expect(picker).toContainText("0 of 3 selected");
    await expect(preview.getByText("No changes yet.")).toBeVisible();
  });

  test("should discard the showcase along with everything else", async ({ page }) => {
    await picker.getByRole("checkbox", { name: "First Win" }).check();
    await page.getByRole("button", { name: "Discard changes" }).click();
    await expect(picker.getByRole("checkbox", { name: "First Win" })).not.toBeChecked();
    await expect(preview.getByRole("region", { name: "Showcase" })).toHaveCount(0);
  });

  test("should save the showcase and show it on the profile in order, then start from it next time", async ({
    page,
  }) => {
    await picker.getByRole("checkbox", { name: "Social Butterfly" }).check();
    await picker.getByRole("checkbox", { name: "First Win" }).check();
    await page.getByRole("button", { name: "Save changes" }).click();
    await page.waitForURL("/profile/user0");

    await expect(page.getByRole("button", { name: "Edit Profile" })).toBeVisible();
    const showcase = page.getByRole("region", { name: "Showcase" });
    await expectFeatured(showcase, ["Social Butterfly", "First Win"]);
    await expect(showcase.getByRole("listitem").first()).toContainText("Add 5 friends.");
    await expect(showcase.getByRole("listitem").first()).toContainText("Unlocked");
    // The full list of achievements is still there, with its progress
    await expect(page.getByRole("region", { name: "Achievements" })).toContainText(
      "3 of 6 unlocked",
    );

    // The form starts from what was saved
    await page.getByRole("button", { name: "Edit Profile" }).click();
    const saved = page.getByRole("group", { name: "Achievement showcase" });
    await expect(saved.getByRole("checkbox", { name: "Social Butterfly" })).toBeChecked();
    await expect(saved.getByRole("checkbox", { name: "First Win" })).toBeChecked();
    await expect(saved.getByRole("checkbox", { name: "Hot Streak" })).not.toBeChecked();
    await expect(saved.locator(".showcaseOrder li > span:first-child")).toHaveText([
      "Social Butterfly",
      "First Win",
    ]);
    await expect(page.getByRole("button", { name: "Save changes" })).toBeDisabled();
  });

  test("should remove the showcase from the profile when it is cleared", async ({ page }) => {
    await picker.getByRole("checkbox", { name: "Hot Streak" }).check();
    await page.getByRole("button", { name: "Save changes" }).click();
    await page.waitForURL("/profile/user0");
    await expect(page.getByRole("region", { name: "Showcase" })).toBeVisible();

    await page.getByRole("button", { name: "Edit Profile" }).click();
    await page
      .getByRole("group", { name: "Achievement showcase" })
      .getByRole("checkbox", { name: "Hot Streak" })
      .uncheck();
    await page.getByRole("button", { name: "Save changes" }).click();
    await page.waitForURL("/profile/user0");

    await expect(page.getByRole("button", { name: "Edit Profile" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Showcase" })).toHaveCount(0);
  });

  test("should be usable with the keyboard alone", async ({ page }) => {
    await picker.getByRole("checkbox", { name: "First Win" }).focus();
    await page.keyboard.press("Space");
    await expect(picker.getByRole("checkbox", { name: "First Win" })).toBeChecked();

    await picker.getByRole("checkbox", { name: "Hot Streak" }).focus();
    await page.keyboard.press("Space");
    await picker.getByRole("button", { name: "Move Hot Streak up" }).focus();
    await page.keyboard.press("Enter");
    await expect(picker.locator(".showcaseOrder li > span:first-child")).toHaveText([
      "Hot Streak",
      "First Win",
    ]);
  });
});

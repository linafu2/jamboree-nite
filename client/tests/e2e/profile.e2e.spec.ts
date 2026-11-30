import { test, expect, type Page } from "@playwright/test";
import { logInUser } from "./testUtils.ts";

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

test.describe("The profile page", () => {
  test("should be reachable from the sidebar and show who the user is", async ({ page }) => {
    await logInUser(page, "user0", "pwd0000");
    await page.getByRole("link", { name: "Profile", exact: true }).click();
    await page.waitForURL("/profile/user0");

    await expect(page.getByRole("heading", { name: "The Knight Of Games" })).toBeVisible();
    await expect(page.getByText("@user0")).toBeVisible();
    await expect(page.getByText("Nim enthusiast and proud knight of games.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Edit Profile" })).toBeVisible();
  });

  test("should be reachable from the header", async ({ page }) => {
    await logInUser(page, "user1", "pwd1111");
    await page.getByRole("button", { name: "View Profile" }).click();
    await page.waitForURL("/profile/user1");
    await expect(page.getByRole("heading", { name: "Yāo" })).toBeVisible();
  });
});

test.describe("The profile overview", () => {
  test.beforeEach(async ({ page }) => {
    await logInUser(page, "user0", "pwd0000");
    await page.getByRole("link", { name: "Profile", exact: true }).click();
    await page.waitForURL("/profile/user0");
  });

  test("should show statistics from the seeded matches", async ({ page }) => {
    const stats = page.getByRole("region", { name: "Statistics" });
    await expect(stats.getByRole("group", { name: "Played" })).toContainText("11");
    await expect(stats.getByRole("group", { name: "Wins" })).toContainText("9");
    await expect(stats.getByRole("group", { name: "Win rate" })).toContainText("82%");
    await expect(stats.getByRole("group", { name: "Best streak" })).toContainText("4");
  });

  test("should show unlocked and locked achievements with progress", async ({ page }) => {
    const achievements = page.getByRole("region", { name: "Achievements" });
    // Only the catalog's achievements, not the tournament badges listed after them
    const catalog = achievements.getByRole("list", { name: "Catalog achievements" });
    await expect(achievements.getByText("3 of 6 unlocked")).toBeVisible();
    await expect(catalog.getByRole("listitem")).toHaveText([
      /First Win/,
      /Hot Streak/,
      /Veteran/,
      /Social Butterfly/,
      /Winner/,
      /Customizer/,
    ]);

    const item = (name: string) => catalog.getByRole("listitem").filter({ hasText: name });
    await expect(item("First Win")).toContainText("Win 1 match.");
    await expect(item("First Win")).toContainText("Unlocked");
    await expect(item("First Win")).toContainText("1/1");
    await expect(item("Hot Streak")).toContainText("Unlocked");
    await expect(item("Hot Streak")).toContainText("3/3");
    await expect(item("Social Butterfly")).toContainText("Unlocked");
    await expect(item("Social Butterfly")).toContainText("5/5");

    await expect(item("Veteran")).not.toContainText("Unlocked");
    await expect(item("Veteran")).toContainText("11/25");
    await expect(
      achievements.getByRole("progressbar", { name: "Veteran progress" }),
    ).toHaveJSProperty("value", 11);
    await expect(item("Winner")).not.toContainText("Unlocked");
    await expect(item("Winner")).toContainText("0/1");
    await expect(item("Customizer")).not.toContainText("Unlocked");
    await expect(item("Customizer")).toContainText("0/1");
  });

  test("should show the five most recent activities, newest first", async ({ page }) => {
    const activity = page.getByRole("region", { name: "Recent activity" });
    const items = activity.getByRole("listitem");
    await expect(items).toHaveCount(5);
    await expect(items.first()).toContainText("Win");
    await expect(items.first()).toContainText("Nim vs Sénior Dos");
    await expect(items.last()).toContainText("Loss");
    await expect(items.nth(2)).toContainText("Number Guesser vs Sénior Dos");
  });

  test("should link opponents to their profiles, without an edit button", async ({ page }) => {
    await page
      .getByRole("region", { name: "Recent activity" })
      .getByRole("link", { name: "Yāo" })
      .first()
      .click();
    await page.waitForURL("/profile/user1");

    await expect(page.getByRole("heading", { name: "Yāo" })).toBeVisible();
    await expect(page.getByText("Always up for a round of Number Guesser.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Edit Profile" })).not.toBeVisible();
    const stats = page.getByRole("region", { name: "Statistics" });
    await expect(stats.getByRole("group", { name: "Losses" })).toContainText("5");
    await expect(page.getByText("1 of 6 unlocked")).toBeVisible();
  });

  test("should link to the full achievement collection", async ({ page }) => {
    const achievements = page.getByRole("region", { name: "Achievements" });
    await expect(achievements.getByRole("link", { name: "View full collection" })).toHaveAttribute(
      "href",
      "/profile/user0/achievements",
    );
  });
});

test.describe("A profile with no activity", () => {
  test("should show empty states", async ({ page }) => {
    await logInUser(page, "user3", "pwd3333");
    await page.getByRole("link", { name: "Profile", exact: true }).click();
    await page.waitForURL("/profile/user3");

    await expect(page.getByRole("heading", { name: "Frau Drei" })).toBeVisible();
    await expect(page.getByText("No bio yet.")).toBeVisible();
    await expect(page.getByText("No games played yet.")).toBeVisible();
    await expect(page.getByText("No activity yet.")).toBeVisible();
    await expect(page.getByText("0 of 6 unlocked")).toBeVisible();
    await expect(
      page.getByRole("region", { name: "Statistics" }).getByRole("group", { name: "Win rate" }),
    ).toContainText("—");
  });
});

test.describe("The edit profile page", () => {
  let username: string;
  let password: string;

  test.beforeEach(async ({ page }) => {
    // Every test gets a fresh user, so tests can't affect each other
    username = "user" + Math.floor(Math.random() * 2_000_000);
    password = "pwd_for_" + username;
    await signUpUser(page, username, password);
    await page.getByRole("link", { name: "Profile", exact: true }).click();
    await page.waitForURL(`/profile/${username}`);
    await page.getByRole("button", { name: "Edit Profile" }).click();
    await page.waitForURL(`/profile/${username}/edit`);
  });

  test("should start with nothing to save", async ({ page }) => {
    await expect(page.getByLabel("Display name")).toHaveValue(username);
    await expect(page.getByLabel("Bio")).toHaveValue("");
    await expect(page.getByLabel("Avatar link")).toHaveValue("");
    await expect(page.getByRole("button", { name: "Save changes" })).toBeDisabled();
    await expect(page.getByRole("button", { name: "Discard changes" })).toBeDisabled();
    await expect(page.getByText("No changes yet.")).toBeVisible();
  });

  test("should preview changes before they are saved, and discard them", async ({ page }) => {
    const preview = page.getByRole("complementary", { name: "Preview" });
    await page.getByLabel("Display name").fill("Previewed Name");
    await page.getByLabel("Bio").fill("Hello from the preview");

    await expect(preview.getByRole("heading", { name: "Previewed Name" })).toBeVisible();
    await expect(preview.getByText("Hello from the preview")).toBeVisible();
    await expect(preview.getByRole("listitem")).toHaveText(["Display name", "Bio"]);
    await expect(page.getByRole("button", { name: "Save changes" })).toBeEnabled();

    await page.getByRole("button", { name: "Discard changes" }).click();
    await expect(page.getByLabel("Display name")).toHaveValue(username);
    await expect(page.getByLabel("Bio")).toHaveValue("");
    await expect(preview.getByRole("heading", { name: username })).toBeVisible();
    await expect(preview.getByText("No bio yet.")).toBeVisible();
    await expect(page.getByText("No changes yet.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Save changes" })).toBeDisabled();
  });

  test("should not save anything if the user goes back without saving", async ({ page }) => {
    await page.getByLabel("Bio").fill("This should never be saved");
    await page.getByRole("button", { name: "Back to profile" }).click();
    await page.waitForURL(`/profile/${username}`);

    await expect(page.getByText("No bio yet.")).toBeVisible();
    await expect(page.getByText("This should never be saved")).not.toBeVisible();
  });

  test("should save a bio and avatar and show them on the profile", async ({ page }) => {
    const avatarUrl = "http://localhost:4530/favicon.ico";
    await page.getByLabel("Bio").fill("Hello, I love Nim");
    await page.getByLabel("Avatar link").fill(avatarUrl);
    await expect(
      page
        .getByRole("complementary", { name: "Preview" })
        .getByRole("img", { name: `${username}'s avatar` }),
    ).toHaveAttribute("src", avatarUrl);

    await page.getByRole("button", { name: "Save changes" }).click();
    await page.waitForURL(`/profile/${username}`);
    // The URL changes before the page does, and the edit form also contains the bio
    await expect(page.getByRole("button", { name: "Edit Profile" })).toBeVisible();
    await expect(page.getByText("Hello, I love Nim")).toBeVisible();
    await expect(page.getByRole("img", { name: `${username}'s avatar` })).toHaveAttribute(
      "src",
      avatarUrl,
    );

    // The saved values are what the form starts from next time
    await page.getByRole("button", { name: "Edit Profile" }).click();
    await expect(page.getByLabel("Bio")).toHaveValue("Hello, I love Nim");
    await expect(page.getByLabel("Avatar link")).toHaveValue(avatarUrl);
    await expect(page.getByRole("button", { name: "Save changes" })).toBeDisabled();
  });

  test("should preview, save, and show a theme, and unlock the Customizer achievement", async ({
    page,
  }) => {
    const preview = page.getByRole("complementary", { name: "Preview" });
    const themes = page.getByRole("group", { name: "Profile theme" });
    await expect(themes.getByRole("radio", { name: "Default" })).toBeChecked();
    await expect(preview).not.toHaveAttribute("data-profile-theme");

    await themes.getByRole("radio", { name: "Neon" }).check();
    await expect(preview).toHaveAttribute("data-profile-theme", "neon");
    await expect(preview.getByRole("listitem")).toHaveText(["Theme"]);

    await page.getByRole("button", { name: "Save changes" }).click();
    await page.waitForURL(`/profile/${username}`);
    // Wait for the profile page itself: the edit page has previews that are themed too
    await expect(page.getByRole("button", { name: "Edit Profile" })).toBeVisible();
    await expect(page.locator("div.content[data-profile-theme]")).toHaveAttribute(
      "data-profile-theme",
      "neon",
    );

    const achievements = page.getByRole("region", { name: "Achievements" });
    await expect(achievements.getByText("1 of 6 unlocked")).toBeVisible();
    const customizer = achievements.getByRole("listitem").filter({ hasText: "Customizer" });
    await expect(customizer).toContainText("Unlocked");
    await expect(customizer).toContainText("1/1");

    // The saved theme is what the form starts from next time
    await page.getByRole("button", { name: "Edit Profile" }).click();
    await expect(
      page.getByRole("group", { name: "Profile theme" }).getByRole("radio", { name: "Neon" }),
    ).toBeChecked();
    await expect(page.getByRole("button", { name: "Save changes" })).toBeDisabled();
  });

  test("should fall back to the user's initial if the avatar fails to load", async ({ page }) => {
    await page.getByLabel("Avatar link").fill("http://localhost:4530/no-such-image.png");
    await expect(
      page
        .getByRole("complementary", { name: "Preview" })
        .getByRole("img", { name: `${username}'s avatar` }),
    ).toHaveText(username[0].toUpperCase());
  });

  test("should reject bad input with a message and keep the draft", async ({ page }) => {
    await page.getByLabel("Avatar link").fill("javascript:alert(1)");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(
      page.getByText("The avatar must be a link starting with http:// or https://"),
    ).toBeVisible();
    await expect(page.getByLabel("Avatar link")).toHaveValue("javascript:alert(1)");

    await page.getByLabel("Avatar link").fill("");
    await page.getByLabel("Display name").fill(" padded ");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("Display names can't begin or end with whitespace")).toBeVisible();

    await page.getByLabel("Display name").fill("");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("Please enter a display name")).toBeVisible();

    await page.getByLabel("Display name").fill(username);
    await page.getByLabel("New password", { exact: true }).fill("abc");
    await page.getByLabel("Confirm new password").fill("xyz");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("Passwords don't match")).toBeVisible();
  });

  test("should log the user out after a display name change, and show the new name on login", async ({
    page,
  }) => {
    await page.getByLabel("Display name").fill("Fancy Name");
    await page.getByRole("button", { name: "Save changes" }).click();
    await page.waitForURL("/login");

    await logInUser(page, username, password);
    await expect(page.getByText("signed in as Fancy Name")).toBeVisible();
    await page.getByRole("link", { name: "Profile", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Fancy Name" })).toBeVisible();
  });
});

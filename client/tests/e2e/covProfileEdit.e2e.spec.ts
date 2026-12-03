import { test, expect } from "@playwright/test";
import type { ProfileInfo } from "@gamenite/shared";
import { logInUser } from "./testUtils.ts";
import {
  changeJson,
  failPostWith,
  flushCoverageAfterEach,
  goTo,
  openAs,
  signUpAndEdit,
} from "./covProfileHelpers.ts";

flushCoverageAfterEach();

// A tiny picture, so avatars load without reaching the internet
const PICTURE =
  '<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"><rect width="4" height="4"/></svg>';

test.describe("Opening a profile that can't be shown", () => {
  test("should say when the player does not exist", async ({ page }) => {
    await openAs(page, "user1", "pwd1111", "/profile/nobody_by_this_name");
    await expect(page.getByText(/^Error: .*User not found/)).toBeVisible();
  });

  test("should say when the profile could not be loaded at all", async ({ page }) => {
    await logInUser(page, "user1", "pwd1111");
    await page.route("**/api/profile/user0", (route) => route.abort());
    await goTo(page, "/profile/user0");
    await expect(page.getByText(/^Error: /)).toBeVisible();
    await expect(page.getByText("Loading...")).toHaveCount(0);
  });

  test("should keep the default look when the theme could not be loaded", async ({ page }) => {
    await page.route("**/api/profile/user1", (route) => route.abort());
    await logInUser(page, "user1", "pwd1111");
    await expect(page.getByRole("button", { name: "View Profile" })).toBeVisible();
    await expect(page.locator("[data-profile-theme]")).toHaveCount(0);
  });

  test("should not edit someone else's profile", async ({ page }) => {
    await openAs(page, "user1", "pwd1111", "/profile/user0/edit");
    await expect(page.getByText("You can only edit your own profile.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Save changes" })).toHaveCount(0);
  });

  test("should show a profile that has no decorations or badges at all", async ({ page }) => {
    await logInUser(page, "user1", "pwd1111");
    await changeJson<ProfileInfo>(page, "**/api/profile/user1", (profile) => {
      const customization = profile.details.customization as Partial<
        typeof profile.details.customization
      >;
      delete customization.decorations;
      delete customization.badges;
    });
    await goTo(page, "/profile/user1");
    await expect(page.getByRole("heading", { name: "Yāo" })).toBeVisible();
    await expect(page.locator("header.profileHeader .profileDecorations")).toHaveCount(0);
  });
});

test.describe("Saving the edit profile page", () => {
  test("should say there is nothing to save when nothing changed", async ({ page }) => {
    await signUpAndEdit(page);
    const save = page.getByRole("button", { name: "Save changes" });
    await expect(save).toBeDisabled();
    // The button is off, but a form can still be submitted by other means
    await save.evaluate((button) => (button as HTMLButtonElement).form?.requestSubmit());
    await expect(page.getByText("No changes to submit")).toBeVisible();
  });

  test("should not save a new password that does not match its confirmation", async ({ page }) => {
    const { username } = await signUpAndEdit(page);
    await page.getByLabel("New password", { exact: true }).fill("one-password");
    await page.getByLabel("Confirm new password").fill("another-password");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("Passwords don't match")).toBeVisible();
    await expect(page).toHaveURL(`/profile/${username}/edit`);
  });

  test("should throw away the draft with Discard changes", async ({ page }) => {
    await signUpAndEdit(page);
    await page.getByLabel("Bio").fill("a bio that will not be kept");
    await page.getByLabel("New password", { exact: true }).fill("short-lived");
    await expect(page.getByRole("complementary", { name: "Preview" })).toContainText("Bio");
    await page.getByRole("button", { name: "Discard changes" }).click();
    await expect(page.getByLabel("Bio")).toHaveValue("");
    await expect(page.getByLabel("New password", { exact: true })).toHaveValue("");
    await expect(page.getByText("No changes yet.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Save changes" })).toBeDisabled();
  });

  test("should show the reason when the profile can't be saved", async ({ page }) => {
    const { username } = await signUpAndEdit(page);
    await failPostWith(page, `**/api/profile/${username}`, "The profile is full of nonsense");
    await page.getByLabel("Bio").fill("this will be refused");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("Error: The profile is full of nonsense")).toBeVisible();
    await expect(page).toHaveURL(`/profile/${username}/edit`);
    // What was typed is still there to try again
    await expect(page.getByLabel("Bio")).toHaveValue("this will be refused");
  });

  test("should show the reason when the display name can't be saved", async ({ page }) => {
    const { username } = await signUpAndEdit(page);
    await failPostWith(page, `**/api/user/${username}`, "That display name is taken");
    await page.getByLabel("Display name").fill("Someone Else");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("Error: That display name is taken")).toBeVisible();
    await expect(page).toHaveURL(`/profile/${username}/edit`);
  });

  test("should save an avatar and a theme, and take them away again", async ({ page }) => {
    await page.route("https://avatars.test/**", (route) =>
      route.fulfill({ contentType: "image/svg+xml", body: PICTURE }),
    );
    const { username } = await signUpAndEdit(page);
    const themes = page.getByRole("group", { name: "Profile theme" });
    await page.getByLabel("Avatar link").fill("https://avatars.test/me.png");
    await themes.getByRole("radio", { name: "Neon" }).check();
    await page.getByRole("button", { name: "Save changes" }).click();
    await page.waitForURL(`/profile/${username}`);
    await expect(page.locator("[data-profile-theme='neon']").first()).toBeVisible();
    await expect(page.getByRole("img", { name: `${username}'s avatar` })).toHaveAttribute(
      "src",
      "https://avatars.test/me.png",
    );

    await page.getByRole("button", { name: "Edit Profile" }).click();
    await page.waitForURL(`/profile/${username}/edit`);
    await expect(page.getByLabel("Avatar link")).toHaveValue("https://avatars.test/me.png");
    await page.getByLabel("Avatar link").fill("");
    await themes.getByRole("radio", { name: "Default" }).check();
    await page.getByRole("button", { name: "Save changes" }).click();
    await page.waitForURL(`/profile/${username}`);
    await expect(page.locator("[data-profile-theme]")).toHaveCount(0);
    await expect(page.locator('img[alt$="\'s avatar"]')).toHaveCount(0);
  });

  test("should fall back to the initial when the avatar can't be shown", async ({ page }) => {
    await page.route("https://avatars.test/**", (route) => route.fulfill({ status: 404 }));
    const { username } = await signUpAndEdit(page);
    await page.getByLabel("Avatar link").fill("https://avatars.test/missing.png");
    await expect(
      page.getByRole("complementary", { name: "Preview" }).getByRole("img", {
        name: `${username}'s avatar`,
      }),
    ).toHaveText("U");
  });
});

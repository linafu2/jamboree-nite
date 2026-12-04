import { test, expect, type Page } from "@playwright/test";
import { logInUser } from "./testUtils.ts";

/** Creates a new user and waits for the redirect to the home page */
async function signUpUser(page: Page, username: string, password: string) {
  await page.goto("/login");
  await page.getByRole("button", { name: "Create New Account" }).click();
  await page.getByLabel("Username").fill(username);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByLabel("Confirm Password").fill(password);
  await page.getByRole("button", { name: "Sign Up" }).click();
  await page.waitForURL("/");
}

test.describe("The account part of the edit profile page", () => {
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

  test("should change the password: log out, reject the old one, and accept the new one", async ({
    page,
  }) => {
    await page.getByLabel("New password", { exact: true }).fill("a-new-password");
    await page.getByLabel("Confirm new password").fill("a-new-password");
    await expect(page.getByRole("complementary", { name: "Preview" })).toContainText("Password");
    await page.getByRole("button", { name: "Save changes" }).click();
    await page.waitForURL("/login");

    await page.getByLabel("Username").fill(username);
    await page.getByLabel("Password", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Log In" }).click();
    await expect(page.getByText("Invalid username or password")).toBeVisible();
    await expect(page).toHaveURL(/\/login/);

    await logInUser(page, username, "a-new-password");
    await expect(page.getByText(`signed in as ${username}`)).toBeVisible();
  });

  test("should not accept a password that starts or ends with a space", async ({ page }) => {
    await page.getByLabel("New password", { exact: true }).fill(" padded ");
    await page.getByLabel("Confirm new password").fill(" padded ");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("Passwords can't begin or end with whitespace")).toBeVisible();
    await expect(page).toHaveURL(`/profile/${username}/edit`);
  });

  test("should reveal and hide the typed password", async ({ page }) => {
    const field = page.getByLabel("New password", { exact: true });
    await field.fill("secret-one");
    await expect(field).toHaveAttribute("type", "password");
    await page.getByRole("button", { name: "Toggle show password" }).click();
    await expect(field).toHaveAttribute("type", "text");
    await expect(page.getByLabel("Confirm new password")).toHaveAttribute("type", "text");
    await page.getByRole("button", { name: "Toggle show password" }).click();
    await expect(field).toHaveAttribute("type", "password");
  });

  test("should count the characters of the bio and stop at the limit", async ({ page }) => {
    const bio = page.getByLabel("Bio");
    await bio.fill("hello");
    await expect(page.getByText("5/300 characters")).toBeVisible();

    await bio.fill("x".repeat(350));
    await expect(page.getByText("300/300 characters")).toBeVisible();
    await expect(bio).toHaveValue("x".repeat(300));
  });

  test("should count an emoji as one character", async ({ page }) => {
    await page.getByLabel("Bio").fill("🎮🎮🎮");
    await expect(page.getByText("3/300 characters")).toBeVisible();
  });

  test("should refuse an avatar link that has a username or password in it", async ({ page }) => {
    await page.getByLabel("Avatar link").fill("https://someone:secret@example.com/me.png");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(
      page.getByText("The avatar link can't contain a username or password"),
    ).toBeVisible();
    await expect(page).toHaveURL(`/profile/${username}/edit`);
  });

  test("should refuse an avatar link that is not a web address", async ({ page }) => {
    await page.getByLabel("Avatar link").fill("javascript:alert(1)");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(
      page.getByText("The avatar must be a link starting with http:// or https://"),
    ).toBeVisible();
    await expect(page).toHaveURL(`/profile/${username}/edit`);
  });

  test("should keep the typed draft after a refused save", async ({ page }) => {
    await page.getByLabel("Bio").fill("my new bio");
    await page.getByLabel("Avatar link").fill("https://someone:secret@example.com/me.png");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByLabel("Bio")).toHaveValue("my new bio");
    await expect(page.getByLabel("Avatar link")).toHaveValue(
      "https://someone:secret@example.com/me.png",
    );
  });
});

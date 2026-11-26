import { test, expect, type Page } from "@playwright/test";
import { logInUser } from "./testUtils.ts";

// user2 has unlocked the Winner title and the trophy badge (from winning a tournament).
// user3 has unlocked no titles or badges.

/** Logs in and opens the player's own edit profile page */
async function openEditProfile(page: Page, username: string, password: string) {
  await logInUser(page, username, password);
  await page.getByRole("button", { name: "View Profile" }).click();
  await page.waitForURL(`/profile/${username}`);
  await page.getByRole("button", { name: "Edit Profile" }).click();
  await page.waitForURL(`/profile/${username}/edit`);
}

const titleGroup = (page: Page) => page.getByRole("group", { name: "Title", exact: true });
const badgeGroup = (page: Page) => page.getByRole("group", { name: "Badges", exact: true });

test.describe("Choosing a title and badges", () => {
  // The server keeps its data between tests, so put user2's profile back afterward
  test.afterEach(async ({ request }) => {
    await request.post("/api/profile/user2", {
      data: {
        auth: { username: "user2", password: "pwd2222" },
        payload: { title: null, badges: [] },
      },
    });
  });

  test("should save an unlocked title and badge, show them, and keep them after logging back in", async ({
    page,
  }) => {
    await openEditProfile(page, "user2", "pwd2222");
    await titleGroup(page).getByRole("radio", { name: "Winner" }).check();
    await badgeGroup(page).getByRole("checkbox", { name: "Winner" }).check();

    // The preview shows them before saving, and lists them as unsaved changes
    const preview = page.getByRole("complementary", { name: "Preview" });
    await expect(preview.locator(".profileTitle")).toHaveText("Winner");
    await expect(preview.getByRole("img", { name: "Winner badge" })).toBeVisible();
    await expect(preview.getByRole("list")).toContainText("Title");
    await expect(preview.getByRole("list")).toContainText("Badges");

    await page.getByRole("button", { name: "Save changes" }).click();
    await page.waitForURL("/profile/user2");
    await expect(page.locator(".profileHeader .profileTitle")).toHaveText("Winner");
    await expect(page.getByRole("img", { name: "Winner badge" })).toBeVisible();

    // Still there in a new session
    await page.getByRole("button", { name: "Log Out" }).click();
    await logInUser(page, "user2", "pwd2222");
    await page.getByRole("button", { name: "View Profile" }).click();
    await page.waitForURL("/profile/user2");
    await expect(page.locator(".profileHeader .profileTitle")).toHaveText("Winner");
    await expect(page.getByRole("img", { name: "Winner badge" })).toBeVisible();
  });

  test("should remove the title and badges", async ({ page }) => {
    await openEditProfile(page, "user2", "pwd2222");
    await titleGroup(page).getByRole("radio", { name: "Winner" }).check();
    await badgeGroup(page).getByRole("checkbox", { name: "Winner" }).check();
    await page.getByRole("button", { name: "Save changes" }).click();
    await page.waitForURL("/profile/user2");

    await page.getByRole("button", { name: "Edit Profile" }).click();
    await page.waitForURL("/profile/user2/edit");
    await titleGroup(page).getByRole("radio", { name: "No title" }).check();
    await badgeGroup(page).getByRole("checkbox", { name: "Winner" }).uncheck();
    await page.getByRole("button", { name: "Save changes" }).click();
    await page.waitForURL("/profile/user2");

    await expect(page.locator(".profileHeader .profileTitle")).toHaveCount(0);
    await expect(page.getByRole("img", { name: "Winner badge" })).toHaveCount(0);
  });

  test("should put the title and badges back when changes are discarded", async ({ page }) => {
    await openEditProfile(page, "user2", "pwd2222");
    await titleGroup(page).getByRole("radio", { name: "Winner" }).check();
    await badgeGroup(page).getByRole("checkbox", { name: "Winner" }).check();

    await page.getByRole("button", { name: "Discard changes" }).click();
    await expect(titleGroup(page).getByRole("radio", { name: "No title" })).toBeChecked();
    await expect(badgeGroup(page).getByRole("checkbox", { name: "Winner" })).not.toBeChecked();
  });
});

test.describe("Locked titles and badges", () => {
  test("should only offer unlocked titles, and lock badges that aren't earned", async ({
    page,
  }) => {
    await openEditProfile(page, "user3", "pwd3333");

    // No titles are unlocked, so "No title" is the only choice, and the rest are listed as locked
    await expect(titleGroup(page).getByRole("radio")).toHaveCount(1);
    await expect(titleGroup(page).getByRole("radio", { name: "No title" })).toBeChecked();
    await expect(page.getByText(/Still locked:.*Veteran.*Winner/)).toBeVisible();

    await expect(badgeGroup(page)).toContainText("0 of 3 selected · 0 of 3 unlocked");
    for (const name of ["Hot Streak", "Social Butterfly", "Winner"]) {
      await expect(badgeGroup(page).getByRole("checkbox", { name })).toBeDisabled();
    }
    await expect(badgeGroup(page)).toContainText(
      "Locked. Unlock it with Hot Streak: Win 3 matches in a row.",
    );
  });
});

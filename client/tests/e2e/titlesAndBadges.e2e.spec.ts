import { test, expect, type Locator, type Page } from "@playwright/test";
import { logInUser } from "./testUtils.ts";

/** The profile header on the page (the preview's, on the edit page) */
function headerIn(container: Locator | Page): Locator {
  return container.locator("header.profileHeader");
}

/** Logs in, opens the player's own profile by clicking, and then their edit page */
async function openEditPage(page: Page, username: string, password: string) {
  await logInUser(page, username, password);
  await page.getByRole("link", { name: "Profile", exact: true }).click();
  await page.waitForURL(`/profile/${username}`);
  await page.getByRole("button", { name: "Edit Profile" }).click();
  await page.waitForURL(`/profile/${username}/edit`);
}

/** Turns off every badge and the title, and saves if that changed anything */
async function clearTitleAndBadges(page: Page, username: string) {
  const badges = page.getByRole("group", { name: "Badges", exact: true });
  const checked = badges.getByRole("checkbox", { checked: true });
  while ((await checked.count()) > 0) await checked.first().uncheck();
  await page
    .getByRole("group", { name: "Title", exact: true })
    .getByRole("radio", { name: "No title" })
    .check();
  const save = page.getByRole("button", { name: "Save changes" });
  if (await save.isEnabled()) {
    await save.click();
    await page.waitForURL(`/profile/${username}`);
    await page.getByRole("button", { name: "Edit Profile" }).click();
    await page.waitForURL(`/profile/${username}/edit`);
  }
}

// The seeded user0 has a win streak and five friends, so the Hot Streak (flame) and Social
// Butterfly badges are unlocked, but no title: Veteran and Winner are not earned yet
test.describe("Choosing badges as a player who has earned some", () => {
  const username = "user0";
  let preview: Locator;
  let badges: Locator;

  test.beforeEach(async ({ page }) => {
    await openEditPage(page, username, "pwd0000");
    preview = page.getByRole("complementary", { name: "Preview" });
    badges = page.getByRole("group", { name: "Badges", exact: true });
    await clearTitleAndBadges(page, username);
  });

  test.afterEach(async ({ page }) => {
    if (page.url().endsWith("/edit")) await clearTitleAndBadges(page, username);
  });

  test("should unlock exactly the badges that the player's achievements reward", async () => {
    await expect(badges).toContainText("0 of 3 selected · 2 of 3 unlocked");
    for (const name of ["Hot Streak", "Social Butterfly"]) {
      await expect(badges.getByRole("checkbox", { name }), name).toBeEnabled();
    }
    const winner = badges.getByRole("checkbox", { name: "Winner" });
    await expect(winner).toBeDisabled();
    await expect(winner).toHaveAccessibleDescription(
      "Locked. Unlock it with Winner: Win 1 tournament.",
    );
    await expect(badges.locator(".lockIcon")).toHaveCount(1);
    await expect(badges.getByRole("checkbox", { name: "Hot Streak" })).toHaveAccessibleDescription(
      "Shown next to your name",
    );
  });

  test("should not let a locked badge be chosen, even by clicking it anyway", async () => {
    await badges.getByRole("checkbox", { name: "Winner" }).click({ force: true });
    await expect(badges.getByRole("checkbox", { name: "Winner" })).not.toBeChecked();
    await expect(badges).toContainText("0 of 3 selected");
    await expect(preview.getByText("No changes yet.")).toBeVisible();
  });

  test("should preview a badge next to the name, and list it as an unsaved change", async () => {
    await badges.getByRole("checkbox", { name: "Hot Streak" }).check();
    await expect(headerIn(preview).getByRole("img", { name: "Hot Streak badge" })).toBeVisible();
    await expect(preview.getByRole("listitem")).toHaveText(["Badges"]);
    await expect(badges).toContainText("1 of 3 selected");

    await badges.getByRole("checkbox", { name: "Hot Streak" }).uncheck();
    await expect(headerIn(preview).getByRole("img", { name: "Hot Streak badge" })).toHaveCount(0);
    await expect(preview.getByText("No changes yet.")).toBeVisible();
  });

  test("should discard a chosen badge along with everything else", async ({ page }) => {
    await badges.getByRole("checkbox", { name: "Social Butterfly" }).check();
    await page.getByRole("button", { name: "Discard changes" }).click();
    await expect(badges.getByRole("checkbox", { name: "Social Butterfly" })).not.toBeChecked();
    await expect(headerIn(preview).getByRole("img", { name: /badge/ })).toHaveCount(0);
  });

  test("should save badges and show them on the profile, then start from them next time", async ({
    page,
  }) => {
    await badges.getByRole("checkbox", { name: "Hot Streak" }).check();
    await badges.getByRole("checkbox", { name: "Social Butterfly" }).check();
    await page.getByRole("button", { name: "Save changes" }).click();
    await page.waitForURL(`/profile/${username}`);

    await expect(page.getByRole("button", { name: "Edit Profile" })).toBeVisible();
    await expect(headerIn(page).getByRole("img", { name: "Hot Streak badge" })).toBeVisible();
    await expect(headerIn(page).getByRole("img", { name: "Social Butterfly badge" })).toBeVisible();
    await expect(headerIn(page).getByRole("img", { name: "Winner badge" })).toHaveCount(0);

    await page.getByRole("button", { name: "Edit Profile" }).click();
    const saved = page.getByRole("group", { name: "Badges", exact: true });
    await expect(saved.getByRole("checkbox", { name: "Hot Streak" })).toBeChecked();
    await expect(saved.getByRole("checkbox", { name: "Social Butterfly" })).toBeChecked();
    await expect(page.getByRole("button", { name: "Save changes" })).toBeDisabled();
  });

  test("should remove a saved badge", async ({ page }) => {
    await badges.getByRole("checkbox", { name: "Hot Streak" }).check();
    await page.getByRole("button", { name: "Save changes" }).click();
    await page.waitForURL(`/profile/${username}`);
    await expect(headerIn(page).getByRole("img", { name: "Hot Streak badge" })).toBeVisible();

    await page.getByRole("button", { name: "Edit Profile" }).click();
    await page
      .getByRole("group", { name: "Badges", exact: true })
      .getByRole("checkbox", { name: "Hot Streak" })
      .uncheck();
    await page.getByRole("button", { name: "Save changes" }).click();
    await page.waitForURL(`/profile/${username}`);
    await expect(page.getByRole("button", { name: "Edit Profile" })).toBeVisible();
    await expect(headerIn(page).getByRole("img", { name: /badge/ })).toHaveCount(0);
  });
});

test.describe("Choosing a title", () => {
  test("should offer only the default title, and list the locked ones, to a player with none", async ({
    page,
  }) => {
    await openEditPage(page, "user0", "pwd0000");
    const titles = page.getByRole("group", { name: "Title", exact: true });
    await expect(titles.getByRole("radio")).toHaveCount(1);
    await expect(titles.getByRole("radio", { name: "No title" })).toBeChecked();
    await expect(
      page.getByText(
        "Still locked: Veteran (Veteran: Complete 25 matches.), Winner (Winner: Win 1 tournament.)",
      ),
    ).toBeVisible();
  });

  test("should list every title as locked for a new player", async ({ page }) => {
    await openEditPage(page, "user3", "pwd3333");
    await expect(
      page.getByRole("group", { name: "Title", exact: true }).getByRole("radio"),
    ).toHaveCount(1);
    await expect(page.getByText(/Still locked: Veteran .*, Winner/)).toBeVisible();
    await expect(page.getByRole("group", { name: "Badges", exact: true })).toContainText(
      "0 of 3 selected · 0 of 3 unlocked",
    );
  });

  // The seeded user2 has won a tournament, which earns the Winner title and the trophy badge
  test.describe("as a player who has earned one", () => {
    const username = "user2";

    test.beforeEach(async ({ page }) => {
      await openEditPage(page, username, "pwd2222");
      await clearTitleAndBadges(page, username);
    });

    test.afterEach(async ({ page }) => {
      if (page.url().endsWith("/edit")) await clearTitleAndBadges(page, username);
    });

    test("should offer the earned title, and say which achievement it came from", async ({
      page,
    }) => {
      const titles = page.getByRole("group", { name: "Title", exact: true });
      await expect(titles.getByRole("radio")).toHaveCount(2);
      await expect(titles.getByRole("radio", { name: "Winner" })).toHaveAccessibleDescription(
        "From Winner",
      );
      // Veteran is still locked, but Winner no longer is
      await expect(
        page.getByText("Still locked: Veteran (Veteran: Complete 25 matches.)", { exact: true }),
      ).toBeVisible();
      await expect(
        page
          .getByRole("group", { name: "Badges", exact: true })
          .getByRole("checkbox", { name: "Winner" }),
      ).toBeEnabled();
    });

    test("should preview the title next to the name, as an unsaved change", async ({ page }) => {
      const preview = page.getByRole("complementary", { name: "Preview" });
      await page
        .getByRole("group", { name: "Title", exact: true })
        .getByRole("radio", { name: "Winner" })
        .check();
      await expect(headerIn(preview).locator(".profileTitle")).toHaveText("Winner");
      await expect(preview.getByRole("listitem")).toHaveText(["Title"]);
    });

    test("should save a title and a badge together, show them, and take them away again", async ({
      page,
    }) => {
      await page
        .getByRole("group", { name: "Title", exact: true })
        .getByRole("radio", { name: "Winner" })
        .check();
      await page
        .getByRole("group", { name: "Badges", exact: true })
        .getByRole("checkbox", { name: "Winner" })
        .check();
      await page.getByRole("button", { name: "Save changes" }).click();
      await page.waitForURL(`/profile/${username}`);

      await expect(page.getByRole("button", { name: "Edit Profile" })).toBeVisible();
      await expect(headerIn(page).locator(".profileTitle")).toHaveText("Winner");
      await expect(headerIn(page).getByRole("img", { name: "Winner badge" })).toBeVisible();

      // They are saved, so the form starts from them
      await page.getByRole("button", { name: "Edit Profile" }).click();
      await expect(
        page
          .getByRole("group", { name: "Title", exact: true })
          .getByRole("radio", { name: "Winner" }),
      ).toBeChecked();
      await expect(page.getByRole("button", { name: "Save changes" })).toBeDisabled();

      // Choosing "No title" removes the title but keeps the badge
      await page
        .getByRole("group", { name: "Title", exact: true })
        .getByRole("radio", { name: "No title" })
        .check();
      await page.getByRole("button", { name: "Save changes" }).click();
      await page.waitForURL(`/profile/${username}`);
      await expect(page.getByRole("button", { name: "Edit Profile" })).toBeVisible();
      await expect(headerIn(page).locator(".profileTitle")).toHaveCount(0);
      await expect(headerIn(page).getByRole("img", { name: "Winner badge" })).toBeVisible();
    });
  });
});

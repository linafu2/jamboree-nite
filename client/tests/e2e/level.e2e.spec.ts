import { test, expect, type Locator, type Page } from "@playwright/test";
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

/**
 * The level section of the profile page that is showing. Some themes put a decoration in front
 * of a heading, such as a heart, which becomes part of its name, so the name only has to end
 * with "Level".
 */
function levelSection(page: Page): Locator {
  return page.getByRole("region", { name: /Level$/ });
}

/** Opens the profile of a logged-in user by clicking, since a full page load drops the login */
async function openOwnProfile(page: Page, username: string) {
  await page.getByRole("link", { name: "Profile", exact: true }).click();
  await page.waitForURL(`/profile/${username}`);
}

test.describe("The level and XP on a profile", () => {
  test("should show the level, total XP, and progress of a player with XP", async ({ page }) => {
    // user0's seeded games and achievements are worth 740 XP: level 5, with 190 of 200 XP done
    await logInUser(page, "user0", "pwd0000");
    await openOwnProfile(page, "user0");

    const level = levelSection(page);
    await expect(level.getByRole("group", { name: "Level" })).toContainText("5");
    await expect(level.getByRole("group", { name: "Total XP" })).toContainText("740");
    await expect(level.getByText("190 / 200 XP · 10 XP to level 6")).toBeVisible();
    await expect(level.getByText("No XP yet")).not.toBeVisible();

    const bar = level.getByRole("progressbar", { name: "Progress to level 6" });
    await expect(bar).toHaveJSProperty("value", 190);
    await expect(bar).toHaveJSProperty("max", 200);
    await expect(bar).toHaveAttribute("aria-valuetext", "190 of 200 XP");
  });

  test("should show the level of another player, who has less", async ({ page }) => {
    await logInUser(page, "user0", "pwd0000");
    await openOwnProfile(page, "user0");
    await page
      .getByRole("region", { name: "Recent activity" })
      .getByRole("link", { name: "Yāo" })
      .first()
      .click();
    await page.waitForURL("/profile/user1");

    // user1: 1 win, 1 draw, 5 losses, and First Win, is 230 XP: level 3, with 5 of 150 done
    const level = levelSection(page);
    await expect(level.getByRole("group", { name: "Level" })).toContainText("3");
    await expect(level.getByRole("group", { name: "Total XP" })).toContainText("230");
    await expect(level.getByRole("progressbar", { name: "Progress to level 4" })).toHaveJSProperty(
      "value",
      5,
    );
  });

  test("should show an empty state for a player with no XP", async ({ page }) => {
    // A new player, since the example players earn XP in other tests' tournaments
    const username = "user" + Math.floor(Math.random() * 2_000_000);
    await signUpUser(page, username, `pwd_for_${username}`);
    await openOwnProfile(page, username);

    const level = levelSection(page);
    await expect(level.getByRole("group", { name: "Level" })).toContainText("1");
    await expect(level.getByRole("group", { name: "Total XP" })).toContainText("0");
    await expect(level.getByText("No XP yet. Finish a game to earn your first XP.")).toBeVisible();
    await expect(level.getByText("0 / 100 XP · 100 XP to level 2")).toBeVisible();
    const bar = level.getByRole("progressbar", { name: "Progress to level 2" });
    await expect(bar).toHaveJSProperty("value", 0);
    await expect(bar).toHaveJSProperty("max", 100);
  });
});

test.describe("The level section in every profile theme", () => {
  const themes = ["Neon", "Kawaii", "Sketchbook", "Arcade", "Cottagecore", "Dark Academia"];

  for (const theme of themes) {
    test(`should stay readable and use the ${theme} theme's colors`, async ({ page }) => {
      // A new player, so the example players' themes and XP stay as the other tests expect.
      // Choosing a theme for the first time unlocks Customizer, which is worth 50 XP.
      const username = "user" + Math.floor(Math.random() * 2_000_000);
      await signUpUser(page, username, "pwd_for_" + username);
      await openOwnProfile(page, username);
      await page.getByRole("button", { name: "Edit Profile" }).click();
      await page.waitForURL(`/profile/${username}/edit`);
      await page
        .getByRole("group", { name: "Profile theme" })
        .getByRole("radio", { name: theme })
        .check();
      await page.getByRole("button", { name: "Save changes" }).click();
      await page.waitForURL(`/profile/${username}`);

      const level = levelSection(page);
      await expect(page.locator("div.content[data-profile-theme]")).toBeVisible();
      await expect(level.getByRole("heading", { name: /Level$/ })).toBeVisible();
      await expect(level.getByRole("group", { name: "Total XP" })).toContainText("50");

      // The bar is drawn, and its text uses the theme's own text colors, which the style test
      // checks for contrast, rather than any color of its own
      const bar = level.getByRole("progressbar", { name: "Progress to level 2" });
      await expect(bar).toBeVisible();
      await expect(bar).toHaveJSProperty("value", 50);
      expect((await bar.boundingBox())!.height).toBeGreaterThan(4);
      const colors = await level.evaluate((section) => {
        const resolve = (variable: string) => {
          const probe = document.createElement("span");
          probe.style.color = `var(${variable})`;
          section.appendChild(probe);
          const color = getComputedStyle(probe).color;
          probe.remove();
          return color;
        };
        const note = section.querySelector(".smallAndGray")!;
        return {
          note: getComputedStyle(note).color,
          muted: resolve("--profile-muted"),
          value: getComputedStyle(section.querySelector(".statValue")!).color,
          text: resolve("--profile-text"),
        };
      });
      expect(colors.note).toBe(colors.muted);
      expect(colors.value).toBe(colors.text);
    });
  }
});

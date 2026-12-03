import { test, expect, type BrowserContext, type Page } from "@playwright/test";
import { createAndLoadGame } from "./testUtils.ts";
import { settle } from "./covGamesUtils.ts";

let userContext1: BrowserContext;
let userContext2: BrowserContext;
let page1: Page;
let page2: Page;

test.beforeEach(async ({ browser }) => {
  userContext1 = await browser.newContext();
  userContext2 = await browser.newContext();
  page1 = await userContext1.newPage();
  page2 = await userContext2.newPage();
});

test.afterEach(async () => {
  await settle(page1);
  await settle(page2);
  await userContext1.close();
  await userContext2.close();
});

test.describe("A played Number Guesser game", () => {
  test("lets each player pick a number and crowns only the closest guess", async () => {
    const username1 = await createAndLoadGame(page1, page2, "guess", false, false);

    await expect(page1.getByText("Ready to guess 16?")).toBeVisible();
    await page1.locator('input[type="range"]').fill("1");
    await expect(page1.getByText("Ready to guess 1?")).toBeVisible();
    await page2.locator('input[type="range"]').fill("100");
    await expect(page2.getByText("Ready to guess 100?")).toBeVisible();

    await page1.getByRole("button", { name: "Submit Guess", exact: true }).click();
    await expect(page1.getByText("You guessed 1", { exact: true })).toBeVisible();
    await expect(page1.getByText("Waiting for other players...")).toBeVisible();
    await expect(page2.getByText(`${username1} has guessed`)).toBeVisible();
    await expect(page2.getByText("You haven't guessed yet")).toBeVisible();

    await page2.getByRole("button", { name: "Submit Guess", exact: true }).click();
    await expect(page1.getByText(/Game over! The secret was \d+/)).toBeVisible();
    await expect(page2.getByText(/Game over! The secret was \d+/)).toBeVisible();
    await expect(page1.getByText(/^You guessed 1( 👑)?$/)).toBeVisible();
    await expect(page1.getByText(/^Sénior Dos guessed 100/)).toBeVisible();
    // 1 and 100 are never equally far from a whole-number secret, so exactly one player wins
    await expect(page1.getByText("👑")).toHaveCount(1);
    await expect(page2.getByText("👑")).toHaveCount(1);
  });
});

import { expect, type Page, test } from "@playwright/test";

/** Collects what the page reports as broken, to check at the end of a test. */
function pageErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  return errors;
}

test("a visitor becomes a holder, sells to the vault and finishes the redemption alone", async ({ page }) => {
  const errors = pageErrors(page);
  await page.goto("#/exit?fund=deon");

  await page.getByRole("button", { name: "Start with a demo account" }).click();
  await page.getByRole("button", { name: /^Get 10,000 dEON/ }).click();
  await expect(page.getByLabel("You sell")).toHaveValue("1000");

  await page.getByRole("button", { name: "Sell to Spillway" }).click();
  await expect(page.getByText(/^You received [\d,.]+ ctEUR/)).toBeVisible();
  const sale = page.getByRole("row", { name: /^Sell 1,000/ });
  await expect(sale.getByRole("link")).toHaveAttribute("href", /\/explorer\/testnet\/tx\/[0-9a-f]{64}$/);

  // The keeper or another visitor may make some of these calls first: what counts is that the vault ends with cash only.
  await page.getByRole("link", { name: /Finish that redemption yourself/ }).click();
  const finish = page.getByRole("button", { name: /^Finish the redemption/ });
  await expect(async () => {
    if (await finish.isEnabled({ timeout: 1_000 }).catch(() => false)) await finish.click();
    await expect(page.getByText("Nothing to redeem: the vault holds only cash.")).toBeVisible({ timeout: 5_000 });
  }).toPass({ timeout: 4 * 60_000 });
  expect(errors).toEqual([]);
});

test("a company without XLM pays an invoice out of its fund shares, once", async ({ page }) => {
  const errors = pageErrors(page);
  await page.goto("#/pay");

  await page.getByRole("button", { name: /^Create the demo company/ }).click();
  await page.getByLabel("Your supplier receives exactly").fill("123.45");
  await page.getByRole("button", { name: "Pay 123.45 ctEUR" }).click();
  const receipt = page.getByRole("status").filter({ hasText: "Invoice paid" });
  await expect(receipt).toContainText("123.45 ctEUR");
  await expect(receipt.getByRole("link")).toHaveAttribute("href", /\/explorer\/testnet\/tx\/[0-9a-f]{64}$/);

  // Read back from the network: the exact amount arrived, and the company still has no XLM.
  await expect(page.locator(".party").filter({ hasText: "Supplier" })).toContainText("123.45 ctEUR");
  await expect(page.locator(".party").filter({ hasText: "Your company" })).toContainText(/9,\d{3}\.\d{2} dEON\s*0 XLM/);

  await receipt.getByRole("button", { name: "Try to pay the same invoice again" }).click();
  await expect(receipt).toContainText("this invoice is already paid");
  expect(errors).toEqual([]);
});

test("each fund has its own vault, and the choice stays in the address and in the browser", async ({ page }) => {
  const errors = pageErrors(page);
  const funds = page.getByRole("navigation", { name: "Fund" });
  const chosen = funds.locator("[aria-current=true]");

  await page.goto("");
  await expect(chosen).toContainText("dEON");
  await expect(page.getByText("not affiliated with Spiko")).toBeVisible();

  await funds.getByRole("link", { name: /dOVN/ }).click();
  await expect(page).toHaveURL(/fund=dovn/);
  await page.getByRole("link", { name: "Vault", exact: true }).click();
  await expect(page).toHaveURL(/#\/vault\?fund=dovn/);
  // Figures read from the network, not dashes.
  await expect(page.getByText(/[\d,]+\.\d{2} tUSD/).first()).toBeVisible();

  await page.goto("about:blank");
  await page.goto("");
  await expect(chosen).toContainText("dOVN");
  expect(errors).toEqual([]);
});

test("the account menu closes when the visitor changes page", async ({ page }) => {
  await page.goto("#/exit?fund=deon");
  await page.getByRole("button", { name: "Demo account", exact: true }).click();
  const account = page.getByRole("button", { name: /^Demo G/ });
  await account.click();
  await expect(account).toHaveAttribute("aria-expanded", "true");

  await page.getByRole("link", { name: "Provide liquidity" }).click();
  await expect(page).toHaveURL(/#\/lp/);
  await expect(account).toHaveAttribute("aria-expanded", "false");
  await page.goBack();
  await expect(page).toHaveURL(/#\/exit/);
  await expect(account).toHaveAttribute("aria-expanded", "false");
});

for (const screen of ["home", "exit", "pay", "lp", "vault"]) {
  test(`the ${screen} screen fits a phone`, async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto(`#/${screen === "home" ? "" : screen}?fund=deon`);
    await expect(page.getByRole("navigation", { name: "Fund" })).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
}

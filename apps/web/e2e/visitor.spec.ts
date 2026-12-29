import { expect, type Page, test } from "@playwright/test";

/** Collects what the page reports as broken, to check at the end of a test. */
function pageErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  return errors;
}

test("a visitor becomes a holder, sells to the vault and finishes the redemption alone", async ({ page }) => {
  const errors = pageErrors(page);
  await page.goto("#/exit");

  await page.getByRole("button", { name: "Start with a demo account" }).click();
  await page.getByRole("button", { name: /^Get 10,000 dSOFR/ }).click();
  await expect(page.getByLabel("You sell")).toHaveValue("1000");

  await page.getByRole("button", { name: "Sell to Spillway" }).click();
  await expect(page.getByText(/^You received [\d,.]+ ctUSD/)).toBeVisible();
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
  // The whole page is green once the network confirmed, never before.
  const green = "rgb(61, 220, 151)";
  await expect(page.locator("body")).not.toHaveCSS("background-color", green);
  await page.getByRole("button", { name: "Pay 123.45 ctUSD" }).click();
  await expect(page.locator(".stage")).toHaveAttribute("data-phase", "sending");
  await expect(page.locator("body")).not.toHaveCSS("background-color", green);
  const receipt = page.getByRole("status").filter({ hasText: "Invoice paid" });
  await expect(receipt).toContainText("123.45 ctUSD");
  await expect(page.locator("body")).toHaveCSS("background-color", green);
  await expect(receipt.getByRole("link")).toHaveAttribute("href", /\/explorer\/testnet\/tx\/[0-9a-f]{64}$/);

  // Read back from the network: the exact amount arrived, and the company still has no XLM.
  await expect(page.locator(".party").filter({ hasText: "Supplier" })).toContainText("123.45 ctUSD");
  await expect(page.locator(".party").filter({ hasText: "Your company" })).toContainText(/9,\d{3}\.\d{2} dSOFR\s*0 XLM/);

  await receipt.getByRole("button", { name: "Try to pay the same invoice again" }).click();
  await expect(receipt).toContainText("This invoice is already paid");
  expect(errors).toEqual([]);
});

test("the demo company survives a network failure", async ({ page }) => {
  await page.goto("#/pay");
  await page.getByRole("button", { name: /^Create the demo company/ }).click();
  const company = page.locator(".party").filter({ hasText: "Your company" });
  await expect(company).toContainText("10,000.00 dSOFR");
  const saved = () => page.evaluate(() => localStorage.getItem("spillway:testnet:demo-company:dsofr"));
  const before = await saved();
  expect(before).not.toBeNull();

  const rpc = "https://soroban-testnet.stellar.org/**";
  let cut = 0;
  await page.route(rpc, (route) => {
    if (route.request().postData()?.includes("getLedgerEntries")) cut++;
    return route.abort();
  });
  await page.reload();
  await expect.poll(() => cut).toBeGreaterThanOrEqual(2);
  await page.waitForTimeout(2_000);
  expect(await saved()).toBe(before);

  // The network is back: the same company, with its shares.
  await page.unroute(rpc);
  await expect(company).toContainText("10,000.00 dSOFR");
  expect(await saved()).toBe(before);
});

test("two suppliers with the same invoice number are both paid, each of them once", async ({ page }) => {
  const errors = pageErrors(page);
  const supplier = page.getByLabel("Supplier's Stellar address");
  const createCompany = async (): Promise<string> => {
    await page.getByRole("button", { name: /^Create the demo company/ }).click();
    await expect(supplier).toHaveValue(/^G[A-Z2-7]{55}$/);
    return supplier.inputValue();
  };
  /** Pays "2026-001" to `to`, then tries again: the network takes the first payment and refuses the second. */
  const payOnce = async (to: string, amount: string): Promise<string> => {
    await supplier.fill(to);
    await page.getByLabel("Invoice number").fill("2026-001");
    await page.getByLabel("Your supplier receives exactly").fill(amount);
    await page.getByRole("button", { name: `Pay ${amount} ctUSD` }).click();
    const receipt = page.getByRole("status").filter({ hasText: "Invoice paid" });
    await expect(receipt).toContainText(`${amount} ctUSD`);
    await expect(receipt).not.toContainText("already paid");
    await receipt.getByRole("button", { name: "Try to pay the same invoice again" }).click();
    await expect(receipt).toContainText("This invoice is already paid");
    return (await receipt.getByRole("link").getAttribute("href")) ?? "";
  };

  // The supplier of a first demo company is a second supplier for the next one.
  await page.goto("#/pay");
  const first = await createCompany();
  await page.getByRole("button", { name: "Start again with a new company" }).click();
  const second = await createCompany();
  expect(second).not.toBe(first);

  const paid = await payOnce(second, "10.00");
  await page.getByRole("button", { name: "New invoice" }).click();
  expect(await payOnce(first, "20.00")).not.toBe(paid);
  expect(errors).toEqual([]);
});

test("the payment page pays from a fund that has payments, whatever fund the address names", async ({ page }) => {
  await page.goto("#/pay?fund=dovn");
  await expect(page).toHaveURL(/#\/pay\?fund=dsofr$/);
  const funds = page.getByRole("navigation", { name: "Fund" });
  await expect(funds.getByRole("link")).toHaveCount(2);

  // Each fund has its own demo company and its own currency.
  await funds.getByRole("link", { name: /dEON/ }).click();
  await expect(page).toHaveURL(/#\/pay\?fund=deon$/);
  await page.getByRole("button", { name: /^Create the demo company/ }).click();
  await page.getByLabel("Your supplier receives exactly").fill("12.34");
  await page.getByRole("button", { name: "Pay 12.34 ctEUR" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Invoice paid" })).toContainText("12.34 ctEUR");
  await funds.getByRole("link", { name: /dSOFR/ }).click();
  await expect(page.getByRole("button", { name: /^Create the demo company/ })).toBeVisible();
});

test("four ways to cheat the vault are all refused by the network", async ({ page }) => {
  const errors = pageErrors(page);
  await page.goto("#/cheat");
  await page.getByLabel("Your false price").fill("1.25");
  await page.getByRole("button", { name: "Send this price" }).click();
  // The true price passes with the same proof: only the lie is refused.
  const verdicts = page.locator(".stage").getByRole("status");
  await expect(verdicts).toContainText(/1\.\d{6}: accepted\. Chainlink wrote it for SAFO .* \d{3} of 512 validators/);
  await expect(verdicts).toContainText("1.250000: refused.");
  await expect(verdicts).toContainText("NotInState");

  for (const [button, refusal] of [
    ["Sell from a new account", "NotEligible"],
    ["Pay it again", "InvoiceAlreadyPaid"],
    ["Divert the payment", "txBadAuth"],
  ] as const) {
    await page.getByRole("button", { name: button }).click();
    await expect(page.locator(".trial").filter({ hasText: button })).toContainText(refusal);
  }
  await expect(page.locator(".error-box")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("a notification covers neither the menu nor the main button", async ({ page }) => {
  await page.goto("#/exit?fund=deon");
  await page.getByRole("button", { name: "Start with a demo account" }).click();
  await expect(page.locator(".toast")).toContainText("Demo account ready");
  for (const [width, height] of [
    [1920, 1080],
    [1200, 800],
    [1024, 768],
    [375, 812],
  ] as const) {
    await page.setViewportSize({ width, height });
    const covered = await page.evaluate(() => {
      const toast = document.querySelector(".toast")?.getBoundingClientRect();
      if (!toast) return ["no notification"];
      return [...document.querySelectorAll("header.top a, header.top button, .btn")]
        .filter((element) => {
          const box = element.getBoundingClientRect();
          return box.left < toast.right && box.right > toast.left && box.top < toast.bottom && box.bottom > toast.top;
        })
        .map((element) => element.textContent);
    });
    expect(covered, `at ${width} × ${height}`).toEqual([]);
  }
});

test("each fund has its own vault, and the choice stays in the address and in the browser", async ({ page }) => {
  const errors = pageErrors(page);
  const funds = page.getByRole("navigation", { name: "Fund" });
  const chosen = funds.locator("[aria-current=true]");

  await page.goto("");
  await expect(chosen).toContainText("dSOFR");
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

  await page.getByRole("link", { name: "Earn", exact: true }).click();
  await expect(page).toHaveURL(/#\/lp/);
  await expect(account).toHaveAttribute("aria-expanded", "false");
  await page.goBack();
  await expect(page).toHaveURL(/#\/exit/);
  await expect(account).toHaveAttribute("aria-expanded", "false");
});

test("the theme button changes the whole page at once, the liquid at rest included", async ({ page }) => {
  const errors = pageErrors(page);
  /** How bright the page is on screen, from 0 to 255, in the empty right side of the picture. */
  const brightness = async (): Promise<number> => {
    const png = (await page.screenshot({ clip: { x: 1100, y: 330, width: 20, height: 20 } })).toString("base64");
    return page.evaluate(async (data) => {
      const picture = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
      const canvas = document.createElement("canvas").getContext("2d");
      canvas?.drawImage(picture, 0, 0);
      return canvas?.getImageData(10, 10, 1, 1).data[1] ?? -1;
    }, png);
  };
  const button = page.getByRole("button", { name: "Toggle dark mode" });

  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("#/exit?fund=deon");
  await expect(button).toHaveAttribute("aria-pressed", "false");
  // Long enough for the liquid to come to rest: nothing draws it any more.
  await page.waitForTimeout(6_000);
  expect(await brightness()).toBeGreaterThan(240);
  await button.click();
  expect(await brightness()).toBeLessThan(30);
  await button.click();
  expect(await brightness()).toBeGreaterThan(240);

  // The first visit follows the computer, then the visitor's choice wins.
  await page.evaluate(() => localStorage.removeItem("spillway:theme"));
  await page.emulateMedia({ colorScheme: "dark" });
  await page.reload();
  await expect(button).toHaveAttribute("aria-pressed", "true");
  await button.click();
  await page.reload();
  await expect(button).toHaveAttribute("aria-pressed", "false");
  expect(errors).toEqual([]);
});

for (const screen of ["home", "exit", "pay", "lp", "vault", "cheat"]) {
  test(`the ${screen} screen fits a phone`, async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto(`#/${screen === "home" ? "" : screen}?fund=dsofr`);
    await expect(page.getByText("Testnet demo. Real vault, simulated fund")).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
}

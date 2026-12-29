/**
 * Renders the screens to HTML with a fixed app state (no browser, no
 * network): what a visitor reads in each situation.
 */
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Header } from "../components/Header.tsx";
import { DEON, DOVN, DSOFR, type Fund } from "../funds.ts";
import type { AppState } from "../state/app.tsx";
import type { CompanyDemo } from "../state/useCompany.ts";
import type { Activity } from "../stellar/activity.ts";
import type { AccountState, VaultState } from "../stellar/reads.ts";
import { CheatScreen } from "./CheatScreen.tsx";
import { ExitScreen } from "./ExitScreen.tsx";
import { HolderSetup } from "./HolderSetup.tsx";
import { HomeScreen } from "./HomeScreen.tsx";
import { LiquidityScreen } from "./LiquidityScreen.tsx";
import { PayScreen } from "./PayScreen.tsx";
import { Redemptions } from "./Redemptions.tsx";
import { RecentActivity, VaultScreen } from "./VaultScreen.tsx";

const ONE = 10_000_000n;
const ADDRESS = "GASCIPQMDLKQG33LNC5V476NLENS3NBSPCXCM5CWYT2VN4UYGWUUALR5";
const NOW = 1_800_000_000;

const VAULT: VaultState = {
  now: NOW,
  totalAssets: 20_007n * ONE,
  freeLiquidity: 16_304n * ONE,
  fundExposure: 3_700n * ONE,
  exposureValue: 3_702n * ONE,
  queueDebt: 0n,
  totalSupply: 20_000n * 10_000_000_000n,
  cash: 16_304n * ONE,
  fundShares: 3_700n * ONE,
  params: {
    fee_bps: 20,
    max_nav_age: 604_800n,
    max_nav_jump_bps: 50,
    max_nav_divergence_bps: 10,
    max_exit_per_tx: 50_000n * ONE,
    max_exit_per_holder_per_day: 100_000n * ONE,
    max_exit_per_day: 250_000n * ONE,
  },
  paused: false,
  nav: { price: 10_007_646n, timestamp: NOW - 600 },
  previousNav: { price: 10_007_595n, timestamp: NOW - 4_000 },
  referenceFeed: "CAGL3BMDCXKZZR44PFN2CNRSKY55FBURVFEN2YNCTY63EMEKOEVXME63",
  referenceNav: { price: 10_007_241n, timestamp: NOW - 600 },
  openRedemptions: [],
  gateRemaining: 3_897n * ONE,
};

const HOLDER: AccountState = {
  exists: true,
  approved: true,
  cash: 0n,
  fundShares: 9_992n * ONE,
  lpShares: 0n,
  lpValue: 0n,
  exitCapacity: 16_304n * ONE,
  maxWithdraw: 0n,
  withdrawals: [],
};

/** The same situations for the fund on Spiko's bytecode: 5 decimals, NAV 1.020167. */
const SHARE = 100_000n;
const DEON_VAULT: VaultState = {
  ...VAULT,
  totalAssets: 250_005n * ONE,
  freeLiquidity: 244_904n * ONE,
  cash: 244_904n * ONE,
  fundExposure: 5_000n * SHARE,
  exposureValue: 5_100n * ONE,
  fundShares: 5_000n * SHARE,
  nav: { price: 10_201_670n, timestamp: NOW - 6 * 3_600 },
  previousNav: undefined,
  referenceNav: { price: 10_201_670n, timestamp: NOW - 6 * 3_600 },
};
const DEON_HOLDER: AccountState = { ...HOLDER, fundShares: 10_000n * SHARE };

/** The dollar fund: one price, proven from Ethereum, and a vault without an admin. */
const DSOFR_NAV = { price: 10_336_110n, timestamp: NOW - 5 * 3_600 };
const DSOFR_VAULT: VaultState = {
  ...DEON_VAULT,
  params: VAULT.params && { ...VAULT.params, fee_bps: 5 },
  nav: DSOFR_NAV,
  referenceFeed: null,
  referenceNav: undefined,
  admin: null,
  proof: { price: DSOFR_NAV.price, timestamp: BigInt(DSOFR_NAV.timestamp), proven_at: BigInt(NOW - 3_600), signers: 506, slot: 15_000_000n },
};
const VAULTS = { dsofr: DSOFR_VAULT, deon: DEON_VAULT, dovn: VAULT };

let state: AppState;

vi.mock("../state/app.tsx", () => ({ useApp: () => state }));

/** The demo company of the payment screen, and the quote for its invoice of 500 ctEUR. */
let company: CompanyDemo;
const PAYMENT_QUOTE = {
  amount: 500n * ONE,
  shares: 49_109_804n,
  nav: 10_201_670n,
  nav_timestamp: BigInt(NOW),
  fee: 10_020_041n,
  change: 100n,
};

vi.mock("../state/useCompany.ts", () => ({ useCompany: () => company }));
vi.mock("../state/useQuote.ts", async (original) => ({
  ...(await original<typeof import("../state/useQuote.ts")>()),
  usePaymentQuote: () => ({ quote: PAYMENT_QUOTE, loading: false }),
}));

/** Sets the app state: a connected account when `account` is given. */
function show(account?: AccountState, fund: Fund = DOVN): void {
  const done = () => Promise.resolve();
  state = {
    fund,
    signer: account ? ({ kind: "demo", address: ADDRESS } as AppState["signer"]) : undefined,
    connecting: false,
    connectDemo: done,
    connectWallet: done,
    disconnect: done,
    vault: { data: VAULTS[fund.key], loading: false },
    account: { data: account, loading: false },
    refresh: () => undefined,
    refreshKey: 0,
    txs: [],
    sending: false,
    send: () => Promise.resolve(undefined),
    toasts: [],
    dismissToast: () => undefined,
    showError: () => undefined,
  };
}

/** The visible text of an element, with entities decoded and spaces collapsed. */
function text(html: string): string {
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");
}

/** A page without its fund switch, which names every fund. */
const withoutSwitch = (html: string): string => html.replace(/<nav class="funds".*?<\/nav>/, "");

/** The marks (✓ or …) of the check list, in order. */
const marks = (html: string): string[] => [...html.matchAll(/<span class="dot[^"]*">(.)<\/span>/g)].map((m) => m[1] ?? "");

beforeEach(() => {
  show();
});

describe("HomeScreen", () => {
  it("shows live vault figures and says what is simulated", () => {
    const page = text(renderToStaticMarkup(<HomeScreen />));
    expect(page).toContain("20,007");
    expect(page).toContain("1.000764");
    expect(page).toMatch(/redemption desk Simulated by our contracts/);
  });
  it("names eurSAFO's NAV and what is simulated around it", () => {
    show(undefined, DEON);
    const page = text(renderToStaticMarkup(<HomeScreen />));
    expect(page).toContain("eurSAFO's official NAV, our last copy 1.020167 copied to testnet 6.0 h ago");
    expect(page).not.toMatch(/NAV[^.]{0,20}\(live/);
    expect(page).toMatch(/Issuer: approvals, burns and payments Simulated by our contract/);
    expect(page).not.toContain("tUSD");
  });
  it("says that the dollar fund's NAV is proven, and by whom", () => {
    show(undefined, DSOFR);
    const html = renderToStaticMarkup(<HomeScreen />);
    expect(text(html)).toContain("SAFO's official NAV, proven from Ethereum 1.033611 signed by 506 of 512 validators");
    expect(html).toContain("https://beaconcha.in/slot/15000000");
    expect(text(html)).toMatch(/for a 0\.05% fee/);
    expect(text(html)).toMatch(/Bytecode SAFO runs on mainnet; our own fund, no assets/);
    expect(text(html)).toMatch(/Issuer: approvals, burns and payments Simulated by our contract/);
    expect(html).toContain('href="#/cheat?fund=dsofr"');
    expect(text(html)).not.toMatch(/ctEUR|eurSAFO's official/);
  });
  it("opens on the payment for dEON, on the sale for the fund without it", () => {
    show(undefined, DEON);
    const deon = renderToStaticMarkup(<HomeScreen />);
    expect(text(deon)).toContain("Pay from your fund. Even on a Sunday.");
    expect(text(deon)).toMatch(/for a 0\.20% fee, and your supplier receives the exact amount/);
    expect(deon).toMatch(/<a class="btn" href="#\/pay\?fund=deon">/);
    show();
    const dovn = renderToStaticMarkup(<HomeScreen />);
    expect(text(dovn)).toContain("Sell your fund shares. Even on a Sunday.");
    expect(text(dovn)).toContain("Most tokenized fund shares on Stellar have no market");
    expect(dovn).not.toContain("#/pay");
  });
  it("shows dashes, not zeros, while the vault is loading", () => {
    state.vault = { loading: true };
    expect(text(renderToStaticMarkup(<HomeScreen />))).toMatch(/Vault total assets \(live\) – tUSD/);
  });
});

describe("ExitScreen", () => {
  it("offers a demo account to a visitor without a wallet", () => {
    const page = text(renderToStaticMarkup(<ExitScreen />));
    expect(page).toContain("Start with a demo account");
    expect(page).not.toContain("Sell to Spillway");
  });
  it("tells an account whose approval is gone why it cannot sell its shares", () => {
    show({ ...HOLDER, approved: false });
    const html = renderToStaticMarkup(<ExitScreen />);
    expect(text(html)).toContain("has not approved this account as a holder");
    expect(html).toContain('<span class="dot b">✕</span>');
    expect(text(html)).toContain("Verify me (testnet only)");
    expect(html).toMatch(/<button class="btn full" disabled="">Sell to Spillway/);
  });
  it("shows a new visitor the next step, not an error", () => {
    for (const fund of [DEON, DOVN]) {
      show({ ...HOLDER, approved: false, fundShares: 0n }, fund);
      const html = renderToStaticMarkup(<ExitScreen />);
      expect(text(html)).toContain("No fund shares yet?");
      expect(html).not.toContain("error-box");
      expect(html).not.toContain("✕");
      // One button at a time: there is no way to sell before having shares.
      expect(html).toMatch(/<button class="btn full">Get (about )?10,000 d/);
      expect(html).not.toMatch(/<button[^>]*>Sell/);
    }
  });
  it("shows a holder the guards and what the vault can take", () => {
    show(HOLDER);
    const page = text(renderToStaticMarkup(<ExitScreen />));
    expect(page).toContain("Balance 9,992.00");
    expect(page).toContain("You can exit up to 16,304.00 tUSD right now");
    expect(page).toContain("Second NAV source agrees: 0.004% apart");
  });
});

describe("ExitScreen for the fund on Spiko's bytecode", () => {
  it("names the permission manager and the two official NAV sources", () => {
    show(DEON_HOLDER, DEON);
    const page = text(withoutSwitch(renderToStaticMarkup(<ExitScreen />)));
    expect(page).toContain("Balance 10,000.00");
    expect(page).toContain("Approved in the fund's permission manager (role WLISTED)");
    expect(page).toMatch(/Spiko's own NAV, from its feed on Arbitrum One: copied to testnet .* ago \( ?limit 7\.0 days, weekends not counted\)/);
    expect(page).toContain("Chainlink's NAV on Ethereum agrees: 0.000% apart (limit 0.10%)");
    expect(page).not.toMatch(/dOVN|tUSD/);
  });
  it("offers a newcomer the shares in one transaction", () => {
    show({ ...DEON_HOLDER, approved: false, fundShares: 0n }, DEON);
    const page = text(renderToStaticMarkup(<ExitScreen />));
    expect(page).toContain("Not approved yet in the fund's permission manager");
    expect(page).toContain("Get 10,000 dEON (1 transaction)");
    expect(page).not.toContain("Verify me");
  });
});

describe("ExitScreen for the dollar fund", () => {
  it("shows the proof of the only price, and that nobody can pause the vault", () => {
    show(DEON_HOLDER, DSOFR);
    const html = renderToStaticMarkup(<ExitScreen />);
    const page = text(withoutSwitch(html));
    expect(page).toContain("SAFO's official NAV, written on Ethereum by Chainlink");
    expect(page).toContain("Proven: 506 of Ethereum's 512 validators signed the block it is in");
    expect(page).toContain("Nobody can pause the vault or change its rules");
    expect(page).not.toMatch(/Arbitrum|copied|Second NAV|No second/);
  });
  it("does not call a price proven before it has read the proof", () => {
    show(DEON_HOLDER, DSOFR);
    state.vault = { data: { ...DSOFR_VAULT, proof: undefined }, loading: false };
    const page = text(renderToStaticMarkup(<ExitScreen />));
    expect(page).toContain("Reading how that NAV was proven");
    expect(page).not.toContain("Proven:");
  });
});

describe("CheatScreen", () => {
  it("offers the four attacks, and claims no result before they ran", () => {
    show(undefined, DSOFR);
    const html = renderToStaticMarkup(<CheatScreen />);
    for (const button of ["Send this price", "Sell from a new account", "Pay it again", "Divert the payment"]) expect(html).toContain(button);
    expect(text(html)).not.toMatch(/refused\.|accepted\./);
    expect(text(html)).toContain("What it does not prove: that the price is right.");
  });
  it("shows nothing for a fund whose price is copied", () => {
    show(undefined, DEON);
    expect(renderToStaticMarkup(<CheatScreen />)).toBe("");
  });
  it("is in the menu of the dollar fund only", () => {
    vi.stubGlobal("document", { documentElement: { classList: { contains: () => false } } });
    for (const fund of [DSOFR, DEON, DOVN]) {
      show(undefined, fund);
      expect(renderToStaticMarkup(<Header route="home" />).includes("#/cheat")).toBe(fund === DSOFR);
    }
    vi.unstubAllGlobals();
  });
});

describe("PayScreen", () => {
  const SUPPLIER = "GCFLHZBTSMNZ753AN7YEVQPWSXCVDC553SKKDTMQRT34KGANUUMYR2XP";
  const done = () => Promise.resolve();
  const nobody: CompanyDemo = { create: done, pay: done, next: () => undefined, forget: () => undefined };
  const ready: CompanyDemo = {
    ...nobody,
    accounts: { company: ADDRESS, platform: ADDRESS, supplier: SUPPLIER },
    state: { shares: 10_000n * SHARE, companyXlm: 0n, platformXlm: 9_997n * ONE, supplierCash: 0n, capacity: 50_000n * ONE },
  };
  const receipt = { to: SUPPLIER, amount: 500n * ONE, maxShares: 49_109_804n, number: "INV-1", hash: "c".repeat(64), shares: 49_109_804n, fee: 312_000n };
  const render = (demo: CompanyDemo): string => {
    show(undefined, DEON);
    company = demo;
    return renderToStaticMarkup(<PayScreen />);
  };

  it("prices the invoice and offers a demo company to a first visitor", () => {
    const html = render(nobody);
    expect(text(html)).toContain("Shares sold 491.09804 dEON at NAV 1.0201670");
    expect(text(html)).toContain("Vault fee (0.20%) 1.00 ctEUR");
    expect(text(html)).toContain("Create the demo company (2 transactions)");
    // One button at a time: there is no way to pay before having a company.
    expect(html).not.toMatch(/<button[^>]*>Pay/);
  });
  it("lets a company without XLM pay", () => {
    const html = render(ready);
    expect(text(html)).toContain("Your fund shares are worth 10,201.67 ctEUR");
    expect(text(html)).toContain("10,000.00 dEON 0 XLM");
    expect(html).toContain(`value="${SUPPLIER}"`);
    expect(html).toMatch(/<button class="btn full">Pay 500\.00 ctEUR/);
    expect(text(html)).not.toContain("Create the demo company");
  });
  it("does not show the visitor's own account as the payer", () => {
    show(DEON_HOLDER, DEON);
    // The header reads the theme from the document.
    vi.stubGlobal("document", { documentElement: { classList: { contains: () => false } } });
    const short = "GASC…ALR5";
    expect(text(renderToStaticMarkup(<Header route="exit" />))).toContain(short);
    expect(text(renderToStaticMarkup(<Header route="pay" />))).not.toMatch(/GASC|Demo account|Connect wallet/);
    vi.unstubAllGlobals();
    expect(text(render(nobody))).toContain("This page pays from its own demo company");
  });
  it("offers the two funds that have payments, not dOVN", () => {
    const funds = /<nav class="funds".*?<\/nav>/.exec(render(ready))?.[0] ?? "";
    expect(funds).toContain("#/pay?fund=dsofr");
    expect(funds).toContain("#/pay?fund=deon");
    expect(render(ready)).not.toContain("dOVN");
  });
  it("says where the price comes from, and when the fund itself would pay", () => {
    expect(text(render(ready))).toContain("the official one, our copy, 6.0 h old");
    show(undefined, DSOFR);
    company = ready;
    vi.useFakeTimers({ now: new Date("2026-12-31T14:30:00Z") });
    const page = text(renderToStaticMarkup(<PayScreen />));
    vi.useRealTimers();
    expect(page).toContain("SAFO's, 5.0 h old, signed by 506 Ethereum validators");
    expect(page).toContain("Asking the fund instead Tuesday 5 January at the earliest");
  });
  it("says what the contract takes for the same invoice", () => {
    expect(text(render(nobody))).toContain("An invoice can be paid only once to the same supplier address.");
  });
  it("says why a payment is not possible before it is sent", () => {
    const html = render({ ...ready, state: { shares: 100n * SHARE, companyXlm: 0n, platformXlm: ONE, supplierCash: 0n, capacity: ONE } });
    expect(text(html)).toContain("You hold only 100.00 dEON.");
    expect(html).toMatch(/<button class="btn full" disabled="">Pay/);
  });
  it("shows the exact amount received, who paid the network fee and the transaction", () => {
    const html = render({ ...ready, receipt });
    expect(text(html)).toMatch(/The supplier received exactly 500\.00 ctEUR/);
    expect(text(html)).toContain("Network fee, paid by the platform 0.0312 XLM");
    expect(html).toContain(`/tx/${receipt.hash}`);
  });
  it("opens the gate with the receipt, not with the click", () => {
    const phase = (html: string): string | undefined => /data-phase="(\w+)"/.exec(html)?.[1];
    expect(phase(render(nobody))).toBe("idle");
    expect(phase(render({ ...nobody, busy: "creating" }))).toBe("creating");
    expect(phase(render(ready))).toBe("ready");
    const sending = render({ ...ready, busy: "paying" });
    expect(phase(sending)).toBe("sending");
    expect(text(sending)).toContain("Waiting for the network");
    expect(text(sending)).not.toMatch(/Paid|Invoice paid|received/);
    // The order of a payment on its way cannot be changed.
    expect(sending.match(/readOnly=""/g)).toHaveLength(3);
    expect(phase(render({ ...ready, problem: "refused" }))).toBe("ready");
    expect(phase(render({ ...ready, receipt }))).toBe("done");
  });
  it("shows a refused second payment once, next to the receipt", () => {
    const html = render({ ...ready, receipt, problem: "already paid" });
    expect(html.match(/error-box/g)).toHaveLength(1);
    expect(html.indexOf("error-box")).toBeGreaterThan(html.indexOf("Invoice paid"));
  });
});

describe("HolderSetup", () => {
  it("ticks each step once it is done", () => {
    show({ ...HOLDER, approved: false, fundShares: 0n });
    expect(marks(renderToStaticMarkup(<HolderSetup />))).toEqual(["…", "…", "…"]);
    show({ ...HOLDER, fundShares: 0n, cash: 10_000n * ONE });
    expect(marks(renderToStaticMarkup(<HolderSetup />))).toEqual(["✓", "✓", "…"]);
  });
  it("keeps the faucet step ticked after the subscription spent the tUSD", () => {
    show(HOLDER);
    expect(marks(renderToStaticMarkup(<HolderSetup />))).toEqual(["✓", "✓", "✓"]);
  });
});

describe("LiquidityScreen", () => {
  it("shows an LP its position and its queued withdrawals", () => {
    show({
      ...HOLDER,
      lpShares: 5_000n * 10_000_000_000n,
      lpValue: 5_001n * ONE,
      withdrawals: [
        { id: 1n, assets: 200n * ONE, claimable: true },
        { id: 2n, assets: 300n * ONE, claimable: false },
      ],
    });
    const page = text(renderToStaticMarkup(<LiquidityScreen />));
    expect(page).toContain("Value 5,001.00 tUSD");
    expect(page).toContain("Your pool share 25.00%");
    expect(page).toMatch(/#1: 200\.00 tUSD Claim/);
    expect(page).toMatch(/#2: 300\.00 tUSD waiting for the issuer's redemption/);
  });
});

describe("VaultScreen", () => {
  it("shows the guards' live values and limits", () => {
    const page = text(renderToStaticMarkup(<VaultScreen />));
    expect(page).toContain("NAV freshness 10 min (max 7.0 days)");
    expect(page).toContain("Gap between the two NAVs 0.004% (max 0.10%)");
  });
  it("says which vault runs an earlier build", () => {
    const older = /This vault runs an earlier build of Spillway/;
    expect(text(renderToStaticMarkup(<VaultScreen />))).toMatch(older);
    show(undefined, DEON);
    expect(text(renderToStaticMarkup(<VaultScreen />))).toMatch(older);
    show(undefined, DSOFR);
    expect(text(renderToStaticMarkup(<VaultScreen />))).not.toMatch(older);
  });
  it("says who can change the vault: nobody for the dollar one", () => {
    show(undefined, DSOFR);
    expect(text(renderToStaticMarkup(<VaultScreen />))).toMatch(/Admin None\. Nobody can pause the vault or change its rules/);
    state.vault = { data: { ...DSOFR_VAULT, admin: ADDRESS }, loading: false };
    expect(text(renderToStaticMarkup(<VaultScreen />))).toContain("Admin GASC…ALR5");
  });
  it("offers the keeper calls that are possible", () => {
    show(HOLDER);
    expect(text(renderToStaticMarkup(<Redemptions v={VAULT} />))).toContain("Run the redemption calls (1 transaction)");
  });
  it("explains a used-up daily gate instead of showing a dead button", () => {
    show(HOLDER);
    const page = text(renderToStaticMarkup(<Redemptions v={{ ...VAULT, gateRemaining: 0n }} />));
    expect(page).toContain("reopens at 00:00 UTC");
    expect(page).not.toContain("Run the redemption");
  });
  it("lets a visitor finish the redemption of the fund on Spiko's bytecode, step by step", () => {
    show(DEON_HOLDER, DEON);
    const at = (v: Partial<VaultState>) => {
      const html = renderToStaticMarkup(<Redemptions v={{ ...DEON_VAULT, ...v }} />);
      return { page: text(html), step: /aria-current="step"><b>(\d)/.exec(html)?.[1] };
    };
    const sent = { id: 7n, shares: 5_000n * SHARE, requestedAt: NOW - 18, readyAt: NOW + 42, paid: false };
    const toSend = at({});
    expect(toSend.step).toBe("1");
    expect(toSend.page).toContain("Finish the redemption (3 transactions)");
    const maturing = at({ fundShares: 0n, openRedemptions: [sent] });
    expect(maturing.step).toBe("2");
    expect(maturing.page).toContain("Request #7: 5,000.00 dEON due in 42 s");
    expect(maturing.page).toContain("Finish the redemption (2 transactions)");
    const paid = at({ fundShares: 0n, openRedemptions: [{ ...sent, readyAt: NOW - 1, paid: true }] });
    expect(paid.step).toBe("3");
    expect(paid.page).toContain("Finish the redemption (1 transaction)");
    const done = at({ fundShares: 0n });
    expect(done.step).toBeUndefined();
    expect(done.page).toContain("the vault holds only cash");
  });
  it("does not promise a visitor what only the keeper's NAV can unlock", () => {
    show(HOLDER);
    const open = [{ id: 3n, shares: 100n * ONE, requestedAt: NOW - 18, readyAt: NOW + 42 }];
    const page = text(renderToStaticMarkup(<Redemptions v={{ ...VAULT, fundShares: 0n, openRedemptions: open }} />));
    expect(page).toContain("in 42 s, at the next NAV the keeper publishes");
    expect(page).not.toContain("Run the redemption calls");
  });
  it("names the visitor for calls they made, and says that the others were open to anyone", () => {
    show(HOLDER);
    const mine = "a".repeat(64);
    const settled = (id: string, txHash: string): Activity => ({ label: `Redemption collected (#${id})`, role: "anyone", detail: "–", id, txHash, at: NOW * 1_000 });
    state.txs = [{ label: "Collect the money", hash: mine, at: NOW * 1_000 }];
    const items = [settled("1", mine), settled("2", "b".repeat(64))];
    const page = text(renderToStaticMarkup(<RecentActivity activity={{ data: { items }, loading: false }} />));
    expect(page).toMatch(/collected \(#1\) you /);
    expect(page).toMatch(/collected \(#2\) anyone may call it/);
  });
  it("shows the last redemption the issuer paid", () => {
    const last: Activity = {
      label: "Redemption settled (#2)",
      role: "anyone",
      detail: "3,700.00 dOVN → 3,702.82 tUSD",
      id: "1",
      txHash: "2ad86263a31674790a45bf24dcf5c516949c98460bcbcc87b74bee1b120c942a",
      at: NOW * 1_000,
    };
    const html = renderToStaticMarkup(<Redemptions v={VAULT} last={last} />);
    expect(text(html)).toContain("Last redemption paid 3,700.00 dOVN → 3,702.82 tUSD");
    expect(html).toContain(`/tx/${last.txHash}`);
  });
});

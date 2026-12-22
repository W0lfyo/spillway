/**
 * Renders the screens to HTML with a fixed app state (no browser, no
 * network): what a visitor reads in each situation.
 */
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AppState } from "../state/app.tsx";
import type { Activity } from "../stellar/activity.ts";
import type { AccountState, VaultState } from "../stellar/reads.ts";
import { ExitScreen } from "./ExitScreen.tsx";
import { HolderSetup } from "./HolderSetup.tsx";
import { HomeScreen } from "./HomeScreen.tsx";
import { LiquidityScreen } from "./LiquidityScreen.tsx";
import { Redemptions, VaultScreen } from "./VaultScreen.tsx";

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
  deskReserve: 1_000_000n * ONE,
};

const HOLDER: AccountState = {
  exists: true,
  verified: true,
  usd: 0n,
  fundShares: 9_992n * ONE,
  lpShares: 0n,
  lpValue: 0n,
  exitCapacity: 16_304n * ONE,
  maxWithdraw: 0n,
  withdrawals: [],
};

let state: AppState;

vi.mock("../state/app.tsx", () => ({ useApp: () => state }));

/** Sets the app state: a connected account when `account` is given. */
function show(account?: AccountState): void {
  const done = () => Promise.resolve();
  state = {
    signer: account ? ({ kind: "demo", address: ADDRESS } as AppState["signer"]) : undefined,
    connecting: false,
    connectDemo: done,
    connectWallet: done,
    disconnect: done,
    vault: { data: VAULT, loading: false },
    account: { data: account, loading: false },
    refresh: () => undefined,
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

/** The marks (✓ or …) of the check list, in order. */
const marks = (html: string): string[] => [...html.matchAll(/<span class="dot[^"]*">(.)<\/span>/g)].map((m) => m[1] ?? "");

beforeEach(() => {
  show();
});

describe("HomeScreen", () => {
  it("shows live vault figures and says what is simulated", () => {
    const page = text(renderToStaticMarkup(<HomeScreen />));
    expect(page).toContain("20,007");
    expect(page).toContain("1.0007");
    expect(page).toMatch(/redemption desk Simulated by our contracts/);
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
  it("tells an account without KYC why it cannot sell", () => {
    show({ ...HOLDER, verified: false, fundShares: 0n });
    const html = renderToStaticMarkup(<ExitScreen />);
    expect(text(html)).toContain("has not passed the fund's KYC");
    expect(text(html)).toContain("Verify me (testnet only)");
    expect(html).toMatch(/<button class="btn full" disabled="">Sell to Spillway/);
  });
  it("shows a holder the guards and what the vault can take", () => {
    show(HOLDER);
    const page = text(renderToStaticMarkup(<ExitScreen />));
    expect(page).toContain("Balance 9,992.00");
    expect(page).toContain("You can exit up to 16,304.00 tUSD right now");
    expect(page).toContain("Second NAV source agrees: 0.004% apart");
  });
});

describe("HolderSetup", () => {
  it("ticks each step once it is done", () => {
    show({ ...HOLDER, verified: false, fundShares: 0n });
    expect(marks(renderToStaticMarkup(<HolderSetup />))).toEqual(["…", "…", "…"]);
    show({ ...HOLDER, fundShares: 0n, usd: 10_000n * ONE });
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
  it("offers the keeper calls that are possible", () => {
    show(HOLDER);
    expect(text(renderToStaticMarkup(<Redemptions v={VAULT} />))).toContain("Run keeper (1 call)");
  });
  it("explains a used-up daily gate instead of showing a dead button", () => {
    show(HOLDER);
    const page = text(renderToStaticMarkup(<Redemptions v={{ ...VAULT, gateRemaining: 0n }} />));
    expect(page).toContain("reopens at 00:00 UTC");
    expect(page).not.toContain("Run keeper");
  });
  it("shows the last redemption the issuer paid", () => {
    const last: Activity = {
      label: "Redemption settled (#2)",
      role: "keeper",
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

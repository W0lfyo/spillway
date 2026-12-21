import { useEffect, useState } from "react";
import { AmountField, ConnectCard, RecentTxs, Sim } from "../components/ui.tsx";
import { FUND_APY_BPS, SPLP_DECIMALS } from "../config.ts";
import { explainError } from "../lib/errors.ts";
import { formatAmount, formatBps, parseAmount, ratioBps } from "../lib/format.ts";
import { rememberWithdrawal } from "../lib/storage.ts";
import { useApp } from "../state/app.tsx";
import { reader } from "../stellar/clients.ts";
import type { VaultState } from "../stellar/reads.ts";
import { read } from "../stellar/tx.ts";

const ONE = 10_000_000n;
const FAUCET_AMOUNT = 10_000n * ONE;

/** tUSD per spLP, with 7 decimals: spLP has 10 decimals, tUSD 7. */
function sharePrice(vault?: VaultState): bigint | undefined {
  if (vault?.totalAssets === undefined || !vault.totalSupply) return undefined;
  return (vault.totalAssets * 10n ** BigInt(SPLP_DECIMALS)) / vault.totalSupply;
}

/** A vault view that turns `amount` into another amount, refreshed 400 ms after it stops changing. */
function usePreview(amount: bigint | undefined, preview: (amount: bigint) => Promise<bigint>, key: unknown) {
  const [state, setState] = useState<{ amount?: bigint; value?: bigint; error?: unknown }>({});
  useEffect(() => {
    if (amount === undefined || amount <= 0n) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      preview(amount).then(
        (value) => !cancelled && setState({ amount, value }),
        (error: unknown) => !cancelled && setState({ amount, error }),
      );
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [amount, key, preview]);
  // A result for another amount is never shown.
  return amount !== undefined && amount > 0n && state.amount === amount ? { value: state.value, error: state.error } : {};
}

const previewDeposit = (assets: bigint) => read(reader.vault.preview_deposit({ assets }));
const previewWithdraw = (assets: bigint) => read(reader.vault.preview_withdraw({ assets }));

export function LiquidityScreen() {
  const { signer, vault } = useApp();
  if (!signer) {
    return (
      <div className="two">
        <ConnectCard purpose="provide liquidity" />
        <YieldCard vault={vault.data} />
      </div>
    );
  }
  return (
    <div className="two">
      <div>
        <LiquidityForm />
        <RecentTxs />
      </div>
      <div>
        <YieldCard vault={vault.data} />
        <PositionCard />
      </div>
    </div>
  );
}

function LiquidityForm() {
  const { signer, account, vault, send, sending } = useApp();
  const [tab, setTab] = useState<"deposit" | "withdraw">("deposit");
  const [text, setText] = useState("");
  const amount = parseAmount(text);
  const me = account.data;
  const price = sharePrice(vault.data);
  const deposit = usePreview(tab === "deposit" ? amount : undefined, previewDeposit, vault.data?.totalAssets);
  const withdraw = usePreview(tab === "withdraw" ? amount : undefined, previewWithdraw, vault.data?.totalAssets);
  if (!signer) return null;

  const instantMax = me?.maxWithdraw;
  const lpValue = me?.lpValue;
  const lpShares = me?.lpShares ?? 0n;
  const withdrawAll = tab === "withdraw" && amount !== undefined && lpValue !== undefined && amount === lpValue;
  const queued = tab === "withdraw" && amount !== undefined && instantMax !== undefined && amount > instantMax;

  const onDeposit = async (): Promise<void> => {
    if (amount === undefined || amount <= 0n) return;
    const sent = await send(`Deposit ${formatAmount(amount)} tUSD`, (c) =>
      c.vault.deposit({ assets: amount, receiver: signer.address, from: signer.address, operator: signer.address }),
    );
    if (sent) setText("");
  };

  const onWithdraw = async (): Promise<void> => {
    if (amount === undefined || amount <= 0n) return;
    if (queued) {
      // Shares for `amount` at today's price, never more than the account holds.
      const shares = withdraw.value === undefined || withdraw.value > lpShares ? lpShares : withdraw.value;
      const sent = await send(`Queue a withdrawal of ${formatAmount(amount)} tUSD`, (c) =>
        c.vault.request_withdraw({ owner: signer.address, receiver: signer.address, shares }),
      );
      if (sent) {
        rememberWithdrawal(signer.address, sent.result);
        setText("");
      }
      return;
    }
    const sent = withdrawAll
      ? await send(`Withdraw everything (${formatAmount(amount)} tUSD)`, (c) =>
          c.vault.redeem({ shares: lpShares, receiver: signer.address, owner: signer.address, operator: signer.address }),
        )
      : await send(`Withdraw ${formatAmount(amount)} tUSD`, (c) =>
          c.vault.withdraw({ assets: amount, receiver: signer.address, owner: signer.address, operator: signer.address }),
        );
    if (sent) setText("");
  };

  const preview = tab === "deposit" ? deposit : withdraw;
  const tooMuch =
    amount !== undefined && (tab === "deposit" ? me?.usd !== undefined && amount > me.usd : lpValue !== undefined && amount > lpValue);
  const ready = !sending && amount !== undefined && amount > 0n && !tooMuch && preview.value !== undefined;

  return (
    <div className="card">
      <h2>Provide liquidity</h2>
      <div className="seg" role="tablist">
        {(["deposit", "withdraw"] as const).map((name) => (
          <button
            key={name}
            role="tab"
            aria-selected={tab === name}
            className={tab === name ? "on" : undefined}
            onClick={() => {
              setTab(name);
              setText("");
            }}
          >
            {name === "deposit" ? "Deposit" : "Withdraw"}
          </button>
        ))}
      </div>
      {tab === "deposit" ? (
        <>
          <AmountField
            label="You deposit"
            token="tUSD"
            text={text}
            onText={setText}
            balance={me?.usd}
            max={me?.usd}
            extra={
              <>
                {" · "}
                <button
                  type="button"
                  className="linkish"
                  disabled={sending}
                  onClick={() => void send("Get 10,000 test tUSD (faucet)", (c) => c.usd.faucet({ to: signer.address, amount: FAUCET_AMOUNT }))}
                >
                  Get 10,000 test tUSD
                </button>{" "}
                <Sim>faucet</Sim>
              </>
            }
          />
          <div className="field">
            <label>You receive</label>
            <div className="big">
              <span>{deposit.value !== undefined ? formatAmount(deposit.value, SPLP_DECIMALS) : "0.00"}</span>
              <span className="tok">spLP</span>
            </div>
          </div>
        </>
      ) : (
        <>
          <AmountField label="You withdraw" token="tUSD" text={text} onText={setText} balance={lpValue} balanceLabel="Your position" max={lpValue} />
          <div className="row">
            <span className="mut">spLP burned</span>
            <span>{withdrawAll ? formatAmount(lpShares, SPLP_DECIMALS) : withdraw.value !== undefined ? formatAmount(withdraw.value, SPLP_DECIMALS) : "–"}</span>
          </div>
          <div className="row">
            <span className="mut">Paid</span>
            <span>{queued ? "after the issuer redeems (queue, first in first out)" : "instantly"}</span>
          </div>
        </>
      )}
      {preview.error !== undefined && <div className="error-box">{explainError(preview.error)}</div>}
      {tooMuch && <div className="error-box">That is more than you have.</div>}
      <div className="row">
        <span className="mut">Share price</span>
        <span>{price !== undefined ? `${formatAmount(price, 7, 7)} tUSD per spLP` : "1 tUSD per spLP (empty vault)"}</span>
      </div>
      <p>
        <button className="btn full" disabled={!ready} onClick={() => void (tab === "deposit" ? onDeposit() : onWithdraw())}>
          {tab === "deposit" ? "Deposit" : queued ? "Join the withdrawal queue" : "Withdraw"}
        </button>
      </p>
      <div className="mut small">
        <b>Withdraw:</b> instant up to the vault's free cash ({instantMax !== undefined ? formatAmount(instantMax) : "–"} tUSD for you
        now). Beyond that you join the queue: the amount is fixed now and paid once the issuer redeems the vault's fund shares.
      </div>
    </div>
  );
}

function YieldCard({ vault }: { vault?: VaultState }) {
  const fee = vault?.params?.fee_bps;
  return (
    <div className="card">
      <h2>Where the yield comes from</h2>
      <div className="row">
        <span>
          <span className="good">■</span> Exit fees
        </span>
        <span>{fee !== undefined ? formatBps(fee) : "–"} of every instant exit</span>
      </div>
      <div className="row">
        <span>
          <span style={{ color: "var(--accent2)" }}>■</span> Fund yield on shares held
        </span>
        <span>
          {formatBps(FUND_APY_BPS, 1)} a year <Sim />
        </span>
      </div>
      <div className="mut small" style={{ marginTop: 6 }}>
        The vault buys shares below NAV and redeems them at a later, higher NAV. LPs earn the fee plus the fund's yield while the
        shares wait at the issuer. No APY is shown: this testnet vault has no track record yet.
      </div>
    </div>
  );
}

function PositionCard() {
  const { account, vault, send, sending } = useApp();
  const me = account.data;
  const share = me?.lpShares !== undefined && vault.data?.totalSupply ? ratioBps(me.lpShares, vault.data.totalSupply) : undefined;
  return (
    <div className="card">
      <h2>Your position</h2>
      <div className="row">
        <span className="mut">Value</span>
        <span>{me?.lpValue !== undefined ? `${formatAmount(me.lpValue)} tUSD` : "–"}</span>
      </div>
      <div className="row">
        <span className="mut">Vault shares</span>
        <span>{me?.lpShares !== undefined ? `${formatAmount(me.lpShares, SPLP_DECIMALS)} spLP` : "–"}</span>
      </div>
      <div className="row">
        <span className="mut">Your pool share</span>
        <span>{share !== undefined ? formatBps(share) : "–"}</span>
      </div>
      <div className="row">
        <span className="mut">Queued withdrawals</span>
        <span>{me && me.withdrawals.length === 0 ? "none" : ""}</span>
      </div>
      {me?.withdrawals.map((request) => (
        <div className="row" key={request.id.toString()}>
          <span>
            #{request.id.toString()}: {formatAmount(request.assets)} tUSD
          </span>
          <span>
            {request.claimable ? (
              <button
                className="btn small"
                disabled={sending}
                onClick={() => void send(`Claim withdrawal #${request.id}`, (c) => c.vault.claim({ id: request.id }))}
              >
                Claim
              </button>
            ) : (
              <span className="mut small">waiting for the issuer's redemption</span>
            )}
          </span>
        </div>
      ))}
    </div>
  );
}

import { useEffect, useMemo, useState } from "react";
import { Head } from "../components/Stage.tsx";
import { AmountBlank, AmountNote, Balance, Connect, Part, RecentTxs, Sim } from "../components/ui.tsx";
import { SPLP_DECIMALS } from "../config.ts";
import { cashText, type Fund } from "../funds.ts";
import { explainError } from "../lib/errors.ts";
import { formatAmount, formatBps, parseAmount, ratioBps } from "../lib/format.ts";
import { rememberWithdrawal } from "../lib/storage.ts";
import { useApp } from "../state/app.tsx";
import { reader } from "../stellar/clients.ts";
import type { VaultState } from "../stellar/reads.ts";
import { read } from "../stellar/tx.ts";

const ONE = 10_000_000n;
const FAUCET_AMOUNT = 10_000n * ONE;

/** Stablecoin per spLP, with 7 decimals: spLP has 10 decimals, the stablecoin 7. */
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

/** The previews of `fund`'s vault, the same functions on every render. */
function usePreviews(fund: Fund) {
  return useMemo(() => {
    const { vault } = reader(fund);
    return {
      deposit: (assets: bigint) => read(vault.preview_deposit({ assets })),
      withdraw: (assets: bigint) => read(vault.preview_withdraw({ assets })),
    };
  }, [fund]);
}

export function LiquidityScreen() {
  const { signer, vault } = useApp();
  return (
    <>
      <LiquidityForm />
      {signer && <PositionCard />}
      <YieldCard vault={vault.data} />
      <RecentTxs />
    </>
  );
}

function LiquidityForm() {
  const { fund, signer, account, vault, send, sending } = useApp();
  const previews = usePreviews(fund);
  const [tab, setTab] = useState<"deposit" | "withdraw">("deposit");
  const [text, setText] = useState("1000");
  const amount = parseAmount(text);
  const me = signer ? account.data : undefined;
  const price = sharePrice(vault.data);
  const deposit = usePreview(tab === "deposit" ? amount : undefined, previews.deposit, vault.data?.totalAssets);
  const withdraw = usePreview(tab === "withdraw" ? amount : undefined, previews.withdraw, vault.data?.totalAssets);

  const instantMax = me?.maxWithdraw;
  const lpValue = me?.lpValue;
  const lpShares = me?.lpShares ?? 0n;
  const withdrawAll = tab === "withdraw" && amount !== undefined && lpValue !== undefined && amount === lpValue;
  const queued = tab === "withdraw" && amount !== undefined && instantMax !== undefined && amount > instantMax;

  const onDeposit = async (): Promise<void> => {
    if (!signer || amount === undefined || amount <= 0n) return;
    const sent = await send(`Deposit ${cashText(fund, amount)}`, (c) =>
      c.vault.deposit({ assets: amount, receiver: signer.address, from: signer.address, operator: signer.address }),
    );
    if (sent) setText("");
  };

  const onWithdraw = async (): Promise<void> => {
    if (!signer || amount === undefined || amount <= 0n) return;
    if (queued) {
      // Shares for `amount` at today's price, never more than the account holds.
      const shares = withdraw.value === undefined || withdraw.value > lpShares ? lpShares : withdraw.value;
      const sent = await send(`Queue a withdrawal of ${cashText(fund, amount)}`, (c) =>
        c.vault.request_withdraw({ owner: signer.address, receiver: signer.address, shares }),
      );
      if (sent) {
        rememberWithdrawal(signer.address, fund.key, sent.result);
        setText("");
      }
      return;
    }
    const sent = withdrawAll
      ? await send(`Withdraw everything (${cashText(fund, amount)})`, (c) =>
          c.vault.redeem({ shares: lpShares, receiver: signer.address, owner: signer.address, operator: signer.address }),
        )
      : await send(`Withdraw ${cashText(fund, amount)}`, (c) =>
          c.vault.withdraw({ assets: amount, receiver: signer.address, owner: signer.address, operator: signer.address }),
        );
    if (sent) setText("");
  };

  const getCash = async (): Promise<void> => {
    if (signer) await send(`Get 10,000 test ${fund.cash} (faucet)`, (c) => c.faucet(signer.address, FAUCET_AMOUNT));
  };

  const preview = tab === "deposit" ? deposit : withdraw;
  // Without any cash there is nothing to deposit yet: getting some comes first.
  const newcomer = tab === "deposit" && me?.cash === 0n;
  const tooMuch =
    amount !== undefined && (tab === "deposit" ? me?.cash !== undefined && amount > me.cash : lpValue !== undefined && amount > lpValue);
  const ready = me !== undefined && !sending && amount !== undefined && amount > 0n && !tooMuch && preview.value !== undefined;
  const action = tab === "deposit" ? "Deposit" : queued ? "Join the withdrawal queue" : "Withdraw";
  const spLP = withdrawAll ? lpShares : preview.value;

  return (
    <Head
      route="lp"
      captions={[
        { label: "Your position", value: cashText(fund, lpValue) },
        { label: "Yours to withdraw now", value: cashText(fund, instantMax) },
        { label: "Price of one spLP", value: price !== undefined ? `${formatAmount(price, 7, 6)} ${fund.cash}` : `1 ${fund.cash}` },
      ]}
    >
      <div>
        <h1 className="unseen">Earn as a liquidity provider</h1>
        <div className="seg" role="tablist" aria-label="Deposit or withdraw">
          {(["deposit", "withdraw"] as const).map((name) => (
            <button
              key={name}
              role="tab"
              aria-selected={tab === name}
              onClick={() => {
                setTab(name);
                setText(name === "deposit" ? "1000" : "");
              }}
            >
              {name === "deposit" ? "Deposit" : "Withdraw"}
            </button>
          ))}
        </div>
        <div className="sentence">
          <div>
            {tab === "deposit" ? "Put in" : "Take out"}{" "}
            <AmountBlank label={tab === "deposit" ? "You deposit" : "You withdraw"} text={text} onText={setText} readOnly={sending} /> {fund.cash}
          </div>
          <div>
            {tab === "deposit" ? "for" : "with"}{" "}
            <output aria-label={tab === "deposit" ? "You receive" : "spLP burned"}>{spLP !== undefined ? formatAmount(spLP, SPLP_DECIMALS) : "0.00"}</output>{" "}
            spLP
          </div>
        </div>
        <AmountNote text={text} token={fund.cash}>
          {tab === "deposit" ? <Balance value={me?.cash} onMax={setText} /> : <Balance label="Your position" value={lpValue} onMax={setText} />}
        </AmountNote>
      </div>
      <div className="next">
        {signer ? (
          <>
            {newcomer ? (
              <button className="btn full" disabled={sending} aria-busy={sending || undefined} onClick={() => void getCash()}>
                {sending ? "Waiting for the network" : `Get 10,000 test ${fund.cash}`}
              </button>
            ) : (
              <button className="btn full" disabled={!ready} aria-busy={sending || undefined} onClick={() => void (tab === "deposit" ? onDeposit() : onWithdraw())}>
                {sending ? "Waiting for the network" : action}
              </button>
            )}
            {preview.error !== undefined && <div className="error-box">{explainError(preview.error)}</div>}
            {tooMuch && !newcomer && <div className="error-box">That is more than you have.</div>}
            {tab === "deposit" ? (
              <p className="note">
                spLP is your share of the vault.{" "}
                {!newcomer && (
                  <button type="button" className="linkish" disabled={sending} onClick={() => void getCash()}>
                    Get 10,000 test {fund.cash}
                  </button>
                )}{" "}
                <Sim>faucet</Sim>
              </p>
            ) : (
              <p className="note">
                {queued
                  ? "Above the vault's free cash: the amount is fixed now and paid after the issuer redeems, first in first out."
                  : "Paid instantly, up to the vault's free cash. Beyond that you join a queue: the amount is fixed when you join."}
              </p>
            )}
          </>
        ) : (
          <Connect />
        )}
      </div>
    </Head>
  );
}

function YieldCard({ vault }: { vault?: VaultState }) {
  const { fund } = useApp();
  const fee = vault?.params?.fee_bps;
  return (
    <Part
      title="Where the yield comes from"
      note="No APY is shown: this testnet vault has no track record yet."
    >
      <div className="row">
        <span>Exit fees</span>
        <span>{fee !== undefined ? formatBps(fee) : "–"} of every instant exit</span>
      </div>
      <div className="row">
        <span>Fund yield on the shares held</span>
        <span>
          {fund.kind === "spiko" ? (
            <>
              what {fund.model}'s official NAV gains{" "}
              {fund.nav === "proven" ? <span className="good small">proven from Ethereum</span> : <Sim>copied to testnet</Sim>}
            </>
          ) : (
            <>
              {formatBps(fund.apyBps, 1)} a year <Sim />
            </>
          )}
        </span>
      </div>
      <p className="note">
        The vault buys shares below NAV and redeems them at a later, higher NAV. Liquidity providers earn the fee, plus the fund's yield
        while the shares wait at the issuer.
      </p>
    </Part>
  );
}

function PositionCard() {
  const { fund, account, vault, send, sending } = useApp();
  const me = account.data;
  const share = me?.lpShares !== undefined && vault.data?.totalSupply ? ratioBps(me.lpShares, vault.data.totalSupply) : undefined;
  return (
    <Part title="Your position">
      <div className="row">
        <span className="mut">Value</span>
        <span>{cashText(fund, me?.lpValue)}</span>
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
            #{request.id.toString()}: {cashText(fund, request.assets)}
          </span>
          <span>
            {request.claimable ? (
              <button
                className="pill"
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
    </Part>
  );
}

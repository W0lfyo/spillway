import { type ReactNode, useEffect, useRef, useState } from "react";
import { Stage } from "../components/Stage.tsx";
import { Amount, AmountBlank, AmountNote, Blank, Part, TxLink } from "../components/ui.tsx";
import { explorer } from "../config.ts";
import { cashText, type Fund, sharesText, type SpikoFund, valueAtNav } from "../funds.ts";
import { dayInWords, issuerPaysOn } from "../lib/calendar.ts";
import { explainError } from "../lib/errors.ts";
import { formatAmount, formatBps, formatDuration, parseAmount, shortAddress, toInputValue } from "../lib/format.ts";
import { demoInvoiceNumber, isPayable, paymentProblem } from "../lib/invoice.ts";
import type { Phase } from "../liquid/scene.ts";
import { useApp } from "../state/app.tsx";
import { type CompanyDemo, type Receipt, useCompany } from "../state/useCompany.ts";
import { usePaymentQuote } from "../state/useQuote.ts";
import type { VaultState } from "../stellar/reads.ts";
import { WhenNot } from "./WhenNot.tsx";

/** A payment costs a fraction of an XLM, unless testnet stores more than its target size: storage is then hundreds of times dearer. */
const HIGH_FEE = 10_000_000n;

/** An amount with every decimal it has, two at least: what the supplier receives is never rounded on screen. */
function exactCash(fund: Fund, amount: bigint): string {
  const decimals = toInputValue(amount).split(".")[1]?.length ?? 0;
  return cashText(fund, amount, Math.max(2, decimals));
}

function phaseOf({ accounts, busy, receipt }: CompanyDemo): Phase {
  if (receipt) return "done";
  if (accounts) return busy === "paying" ? "sending" : "ready";
  return busy === "creating" ? "creating" : "idle";
}

/** Pays a supplier an exact amount out of fund shares, as a company whose payment platform pays the network fees. */
export function PayScreen() {
  const { fund } = useApp();
  // The address of this page always names a fund that has payments.
  return fund.kind === "spiko" ? <PayFrom fund={fund} /> : null;
}

function PayFrom({ fund }: { fund: SpikoFund }) {
  const { refresh, vault } = useApp();
  // A payment changes the vault too.
  const demo = useCompany(fund, refresh);
  const [invoiceNumber, setInvoiceNumber] = useState(() => demoInvoiceNumber(new Date()));
  const [text, setText] = useState("500.00");
  // Undefined until the visitor types one: the demo supplier is then paid.
  const [typedSupplier, setTypedSupplier] = useState<string>();
  const { accounts, state, receipt } = demo;
  const supplier = typedSupplier ?? accounts?.supplier ?? "";
  const nav = vault.data?.nav;
  const phase = phaseOf(demo);
  const written = phase === "sending" || phase === "done";
  const verb = { idle: "Pay", creating: "Pay", ready: "Pay", sending: "Paying", done: "Paid" }[phase];

  const startAgain = (): void => {
    demo.next();
    setInvoiceNumber(demoInvoiceNumber(new Date()));
  };

  return (
    <>
      <Stage
        route="pay"
        phase={phase}
        captions={[
          { label: "Your company", value: sharesText(fund, state?.shares) },
          { label: "Vault, ready to pay out", value: cashText(fund, vault.data?.freeLiquidity) },
          { label: "Supplier", value: cashText(fund, state?.supplierCash) },
        ]}
      >
        <div>
          <h1 className="unseen">Pay an invoice from your fund</h1>
          <div className="sentence">
            <div>
              {verb} <AmountBlank label="Your supplier receives exactly" text={text} onText={setText} readOnly={written} /> {fund.cash}
            </div>
            <div>
              to{" "}
              <Blank
                label="Supplier's Stellar address"
                placeholder="your supplier"
                value={supplier}
                onChange={setTypedSupplier}
                invalid={supplier !== "" && !isPayable(supplier.trim())}
                readOnly={written}
                short
              />
            </div>
            <div>
              for <Blank label="Invoice number" value={invoiceNumber} onChange={setInvoiceNumber} readOnly={written} />
            </div>
          </div>
          <AmountNote text={text} token={fund.cash}>
            {supplier !== "" && !isPayable(supplier.trim()) && <span className="bad">Not a Stellar address. </span>}
            {state && nav && !written && `Your fund shares are worth ${cashText(fund, valueAtNav(fund, state.shares, nav.price))}`}
          </AmountNote>
        </div>
        {receipt ? (
          <PaidInvoice fund={fund} demo={demo} receipt={receipt} onNew={startAgain} />
        ) : (
          <Order fund={fund} demo={demo} amount={parseAmount(text)} supplier={supplier.trim()} invoiceNumber={invoiceNumber} />
        )}
      </Stage>
      <Parties fund={fund} demo={demo} />
      <Part title="How a payment works">
        <div className="points">
          <p>
            <b>The yield runs until you pay.</b> One transaction sells just enough {fund.share} to the vault and sends your supplier the
            exact amount. Both go through together, or nothing happens.
          </p>
          <p>
            <b>The supplier needs no approval from the fund,</b> only a trustline for {fund.cash}: the setting that lets a Stellar account
            hold a token.
          </p>
          <p>
            <b>An invoice can be paid only once</b> to the same supplier address. The chain gets a fingerprint (SHA-256) of that address and
            the invoice number. The same invoice sent with another address counts as a new one, so check the address.
          </p>
        </div>
      </Part>
      <WhenNot />
    </>
  );
}

interface OrderProps {
  fund: SpikoFund;
  demo: CompanyDemo;
  amount?: bigint;
  supplier: string;
  invoiceNumber: string;
}

/** The one button of the page before the payment, and what the payment costs. */
function Order({ fund, demo, amount, supplier, invoiceNumber }: OrderProps) {
  const { vault } = useApp();
  const { accounts, state, busy } = demo;
  const nav = vault.data?.nav;
  const feeBps = vault.data?.params?.fee_bps;
  const { quote, error: quoteError, loading } = usePaymentQuote(fund, amount, nav?.timestamp);
  const problem = paymentProblem(fund, { quote, balance: state?.shares, capacity: state?.capacity });
  const canPay =
    state !== undefined &&
    busy === undefined &&
    quote !== undefined &&
    !loading &&
    problem === undefined &&
    isPayable(supplier) &&
    invoiceNumber.trim() !== "";

  const pay = async (): Promise<void> => {
    if (canPay) await demo.pay({ to: supplier, amount: quote.amount, maxShares: quote.shares, number: invoiceNumber });
  };

  return (
    <div className="next">
      {accounts ? (
        <button className="btn full" disabled={!canPay} aria-busy={busy === "paying" || undefined} onClick={() => void pay()}>
          {busy === "paying" ? "Waiting for the network" : `Pay ${amount === undefined ? "" : exactCash(fund, amount)}`}
        </button>
      ) : (
        <button
          className="btn full"
          disabled={busy !== undefined}
          aria-busy={busy === "creating" || undefined}
          onClick={() => void demo.create()}
        >
          {busy === "creating" ? "Creating the accounts" : "Create the demo company (2 transactions)"}
        </button>
      )}
      {quoteError !== undefined && <div className="error-box">{explainError(quoteError)}</div>}
      {problem !== undefined && <div className="error-box">{problem}</div>}
      {demo.problem !== undefined && <div className="error-box">{demo.problem}</div>}
      <p className="note">
        {accounts ? (
          busy === "paying" ? (
            "The gate stays shut until the network confirms."
          ) : (
            "You sign once."
          )
        ) : (
          <>
            Three throwaway testnet accounts in this browser: a company with 10,000 {fund.share} and 0 XLM, its payment platform, and a
            supplier. No wallet needed.
          </>
        )}
      </p>
      <div className="quote">
        <div className="row">
          <span className="mut">Shares sold</span>
          <span>{quote ? `${sharesText(fund, quote.shares, 5)} at NAV ${formatAmount(quote.nav, 7, 7)}` : loading ? "…" : "–"}</span>
        </div>
        <div className="row">
          <span className="mut">That NAV</span>
          <span>{nav && vault.data ? <NavSource fund={fund} vault={vault.data} age={vault.data.now - nav.timestamp} /> : "–"}</span>
        </div>
        <div className="row">
          <span className="mut">Vault fee ({feeBps === undefined ? "–" : formatBps(feeBps)})</span>
          <span>{quote ? cashText(fund, quote.fee) : "–"}</span>
        </div>
        <div className="row">
          <span className="mut">Network fee</span>
          <span>0 XLM for you, paid by your platform</span>
        </div>
        <div className="row">
          <span className="mut">Asking the fund instead</span>
          <span>{dayInWords(issuerPaysOn(new Date()))} at the earliest</span>
        </div>
      </div>
    </div>
  );
}

/** Where the price on screen comes from, in a few words. */
function NavSource({ fund, vault: { proof }, age }: { fund: SpikoFund; vault: VaultState; age: number }) {
  if (fund.nav === "copied") return <>the official one, our copy, {formatDuration(age)} old</>;
  return (
    <>
      {fund.model}'s, {formatDuration(age)} old,{" "}
      {proof ? (
        <a href={explorer.slot(proof.slot)} target="_blank" rel="noreferrer">
          signed by {proof.signers} Ethereum validators ↗
        </a>
      ) : (
        "proven from Ethereum"
      )}
    </>
  );
}

function PaidInvoice({ fund, demo, receipt, onNew }: { fund: SpikoFund; demo: CompanyDemo; receipt: Receipt; onNew: () => void }) {
  const card = useRef<HTMLDivElement>(null);
  // The button the visitor pressed is gone: the result takes its place on screen and in the keyboard's path.
  useEffect(() => {
    card.current?.focus({ preventScroll: true });
    card.current?.scrollIntoView({ block: "nearest" });
  }, [receipt.hash]);
  return (
    <div className="next receipt" role="status" ref={card} tabIndex={-1}>
      <h2>Invoice paid</h2>
      <p>
        The supplier received exactly <b>{exactCash(fund, receipt.amount)}</b>.
      </p>
      <div className="quote">
        <div className="row">
          <span className="mut">Shares sold by the company</span>
          <span>{sharesText(fund, receipt.shares, 5)}</span>
        </div>
        <div className="row">
          <span className="mut">Network fee, paid by the platform</span>
          <span>{formatAmount(receipt.fee, 7, 4)} XLM</span>
        </div>
        <div className="row">
          <span className="mut">All in one transaction</span>
          <TxLink hash={receipt.hash} />
        </div>
      </div>
      {receipt.fee > HIGH_FEE && (
        <p className="note">
          Almost all of that network fee is storage rent: testnet holds more data than its target size at the moment, which multiplies that
          price.
        </p>
      )}
      {demo.problem !== undefined && <div className="error-box">{demo.problem}</div>}
      <div className="actions">
        <button className="btn" disabled={demo.busy !== undefined} onClick={onNew}>
          New invoice
        </button>
        <button className="linkish" disabled={demo.busy !== undefined} onClick={() => void demo.pay(receipt)}>
          Try to pay the same invoice again
        </button>
      </div>
    </div>
  );
}

function Parties({ fund, demo }: { fund: SpikoFund; demo: CompanyDemo }) {
  const { vault } = useApp();
  const { accounts, state } = demo;
  return (
    <Part
      title="Who does what"
      note={
        <>
          This page pays from its own demo company, not from the account you may use on the other pages.
          {accounts && (
            <>
              <br />
              <button className="linkish small" disabled={demo.busy !== undefined} onClick={demo.forget}>
                Start again with a new company
              </button>
            </>
          )}
        </>
      }
    >
      <Party name="Your company" address={accounts?.company} role="Holds the fund, signs once">
        {sharesText(fund, state?.shares)}
        <br />
        <span className="mut">{state ? `${formatAmount(state.companyXlm, 7, 0)} XLM` : "–"}</span>
      </Party>
      <Party name="Spillway vault" role="Buys the shares, checks approval, NAV and caps">
        {cashText(fund, vault.data?.freeLiquidity)}
        <br />
        <span className="mut">free for exits</span>
      </Party>
      <Party name="Payment platform" address={accounts?.platform} role="Pays the network fees for its clients">
        <Amount value={state?.platformXlm} digits={0} /> XLM
      </Party>
      <Party name="Supplier" address={accounts?.supplier} role="Receives the exact amount">
        <span className={state && state.supplierCash > 0n ? "good" : undefined}>{cashText(fund, state?.supplierCash)}</span>
      </Party>
    </Part>
  );
}

interface PartyProps {
  name: string;
  /** Links the name's account on the explorer, once it exists. */
  address?: string;
  role: string;
  children: ReactNode;
}

function Party({ name, address, role, children }: PartyProps) {
  return (
    <div className="party">
      <div>
        <b>{name}</b>
        <span className="mut small">
          {role}
          {address && (
            <>
              {" · "}
              <a className="nowrap" href={explorer.account(address)} target="_blank" rel="noreferrer">
                {shortAddress(address)} ↗
              </a>
            </>
          )}
        </span>
      </div>
      <div>{children}</div>
    </div>
  );
}

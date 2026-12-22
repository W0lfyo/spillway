import { type ReactNode, useEffect, useRef, useState } from "react";
import { Amount, AmountField, Sim, TxLink } from "../components/ui.tsx";
import { explorer } from "../config.ts";
import { cashText, DEON, sharesText, valueAtNav } from "../funds.ts";
import { explainError } from "../lib/errors.ts";
import { formatAmount, formatBps, parseAmount, shortAddress, toInputValue } from "../lib/format.ts";
import { demoInvoiceNumber, isPayable, paymentProblem } from "../lib/invoice.ts";
import { useApp } from "../state/app.tsx";
import { type CompanyDemo, type Receipt, useCompany } from "../state/useCompany.ts";
import { usePaymentQuote } from "../state/useQuote.ts";

/** Pays a supplier an exact amount out of fund shares, as a company whose payment platform pays the network fees. */
export function PayScreen() {
  const { refresh } = useApp();
  // A payment changes the vault too.
  const demo = useCompany(DEON, refresh);
  const [invoiceNumber, setInvoiceNumber] = useState(() => demoInvoiceNumber(new Date()));
  const startAgain = (): void => {
    demo.next();
    setInvoiceNumber(demoInvoiceNumber(new Date()));
  };
  return (
    <div className="two pay">
      {/* First on a phone, beside the form on a wide screen. */}
      {!demo.accounts && <CreateCompany demo={demo} />}
      <PaymentForm demo={demo} invoiceNumber={invoiceNumber} onInvoiceNumber={setInvoiceNumber} />
      <div className="aside">
        {demo.receipt && <PaidInvoice demo={demo} receipt={demo.receipt} onNew={startAgain} />}
        <Parties demo={demo} />
        <WhenNot />
      </div>
    </div>
  );
}

/** A payment costs a fraction of an XLM, unless testnet stores more than its target size: storage is then hundreds of times dearer. */
const HIGH_FEE = 10_000_000n;

/** An amount with every decimal it has, two at least: what the supplier receives is never rounded on screen. */
function exactCash(amount: bigint): string {
  const decimals = toInputValue(amount).split(".")[1]?.length ?? 0;
  return cashText(DEON, amount, Math.max(2, decimals));
}

interface FormProps {
  demo: CompanyDemo;
  invoiceNumber: string;
  onInvoiceNumber: (number: string) => void;
}

function PaymentForm({ demo, invoiceNumber, onInvoiceNumber }: FormProps) {
  const { vault } = useApp();
  const { accounts, state, busy } = demo;
  const [text, setText] = useState("500.00");
  // Undefined until the visitor types one: the demo supplier is then paid.
  const [typedSupplier, setTypedSupplier] = useState<string>();
  const supplier = (typedSupplier ?? accounts?.supplier ?? "").trim();
  const amount = parseAmount(text);
  const nav = vault.data?.nav;
  const feeBps = vault.data?.params?.fee_bps;
  const { quote, error: quoteError, loading } = usePaymentQuote(DEON, amount, nav?.timestamp);
  const problem = paymentProblem(DEON, { quote, balance: state?.shares, capacity: state?.capacity });
  const badSupplier = supplier !== "" && !isPayable(supplier);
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
    <div className="card form">
      <h2>Pay from the fund</h2>
      <div className="mut" style={{ marginBottom: 10 }}>
        Your cash earns the fund's yield until the moment you pay. One transaction sells just enough {DEON.share} to the vault and
        sends your supplier the exact amount, on a Sunday if needed.
      </div>
      <AmountField
        label="Your supplier receives exactly"
        token={DEON.cash}
        text={text}
        onText={setText}
        extra={
          state && nav ? `Your fund shares are worth ${cashText(DEON, valueAtNav(DEON, state.shares, nav.price))}` : undefined
        }
      />
      <div className="field compact">
        <label htmlFor="supplier">Supplier's Stellar address</label>
        <div className="big">
          <input
            id="supplier"
            placeholder="created with the demo company"
            spellCheck={false}
            value={typedSupplier ?? accounts?.supplier ?? ""}
            onChange={(event) => setTypedSupplier(event.target.value)}
          />
        </div>
        {badSupplier ? (
          <div className="bad small">Not a Stellar address.</div>
        ) : (
          <div className="mut small">It needs no approval from the fund, only a trustline for {DEON.cash}.</div>
        )}
      </div>
      <div className="field compact">
        <label htmlFor="invoice">Invoice number</label>
        <div className="big">
          <input id="invoice" value={invoiceNumber} onChange={(event) => onInvoiceNumber(event.target.value)} />
        </div>
        <div className="mut small">
          An invoice can be paid only once. The chain gets its fingerprint (SHA-256), not the number itself.
        </div>
      </div>
      <div className="row">
        <span className="mut">Shares sold</span>
        <span>{quote ? `${sharesText(DEON, quote.shares, 5)} at NAV ${formatAmount(quote.nav, 7, 7)}` : loading ? "…" : "–"}</span>
      </div>
      <div className="row">
        <span className="mut">Vault fee ({feeBps === undefined ? "–" : formatBps(feeBps)})</span>
        <span>{quote ? cashText(DEON, quote.fee) : "–"}</span>
      </div>
      <div className="row">
        <span className="mut">Network fee</span>
        <span>
          <b className="good">0 XLM for you</b> <span className="mut small">paid by your platform</span>
        </span>
      </div>
      <div className="row">
        <span className="mut">Redeeming with the issuer first instead</span>
        <span>no vault fee, T+1 business day</span>
      </div>
      {quoteError !== undefined && <div className="error-box">{explainError(quoteError)}</div>}
      {problem !== undefined && <div className="error-box">{problem}</div>}
      {accounts && !demo.receipt && demo.problem !== undefined && <div className="error-box">{demo.problem}</div>}
      <p>
        <button className="btn full" disabled={!canPay} onClick={() => void pay()}>
          {busy === "paying" ? "Paying…" : `Pay ${amount === undefined ? "" : exactCash(amount)}`}
        </button>
      </p>
      <div className="mut small">You sign once. The sale and the payment go through together, or nothing happens.</div>
    </div>
  );
}

function CreateCompany({ demo }: { demo: CompanyDemo }) {
  return (
    <div className="card start">
      <h2>
        Start with a demo company <Sim />
      </h2>
      <p className="mut" style={{ margin: "6px 0 10px" }}>
        Creates three throwaway testnet accounts in this browser: a company with 10,000 {DEON.share} and <b>0 XLM</b>, its payment
        platform, and a supplier. No wallet needed.
      </p>
      {demo.problem !== undefined && <div className="error-box">{demo.problem}</div>}
      <button className="btn full" disabled={demo.busy !== undefined} onClick={() => void demo.create()}>
        {demo.busy === "creating" ? "Creating the accounts…" : "Create the demo company (2 transactions)"}
      </button>
    </div>
  );
}

function PaidInvoice({ demo, receipt, onNew }: { demo: CompanyDemo; receipt: Receipt; onNew: () => void }) {
  const card = useRef<HTMLDivElement>(null);
  // The visitor pressed the button at the bottom of the form: bring the result on screen.
  useEffect(() => {
    card.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [receipt.hash]);
  return (
    <div className="card receipt" role="status" ref={card}>
      <h2>Invoice paid ✓</h2>
      <div className="mut small">The supplier received exactly</div>
      <div className="exact">{exactCash(receipt.amount)}</div>
      <div className="row">
        <span className="mut">Invoice</span>
        <span>{receipt.number}</span>
      </div>
      <div className="row">
        <span className="mut">Shares sold by the company</span>
        <span>{sharesText(DEON, receipt.shares, 5)}</span>
      </div>
      <div className="row">
        <span className="mut">Network fee, paid by the platform</span>
        <span>{formatAmount(receipt.fee, 7, 4)} XLM</span>
      </div>
      {receipt.fee > HIGH_FEE && (
        <div className="note">
          Almost all of it is storage rent: testnet holds more data than its target size at the moment, which multiplies that price.
        </div>
      )}
      <div className="row">
        <span className="mut">All in one transaction</span>
        <TxLink hash={receipt.hash} />
      </div>
      {demo.problem !== undefined && <div className="error-box">{demo.problem}</div>}
      <div className="actions" style={{ margin: "12px 0 0" }}>
        <button className="btn ghost small" disabled={demo.busy !== undefined} onClick={() => void demo.pay(receipt)}>
          Try to pay the same invoice again
        </button>
        <button className="btn ghost small" disabled={demo.busy !== undefined} onClick={onNew}>
          New invoice
        </button>
      </div>
    </div>
  );
}

function Parties({ demo }: { demo: CompanyDemo }) {
  const { vault } = useApp();
  const { accounts, state } = demo;
  return (
    <div className="card">
      <h2>Who does what</h2>
      <div className="mut small">
        This page pays from its own demo company, not from the account you may use on the other pages.
      </div>
      <Party initial="C" name="Your company" address={accounts?.company} role="Holds the fund, signs once">
        {sharesText(DEON, state?.shares)}
        <br />
        <span className="mut">{state ? `${formatAmount(state.companyXlm, 7, 0)} XLM` : "–"}</span>
      </Party>
      <Party initial="V" name="Spillway vault" role="Buys the shares, checks approval, NAV and caps">
        {cashText(DEON, vault.data?.freeLiquidity)}
        <br />
        <span className="mut">free for exits</span>
      </Party>
      <Party initial="P" name="Payment platform" address={accounts?.platform} role="Pays the network fees for its clients">
        <Amount value={state?.platformXlm} digits={0} /> XLM
      </Party>
      <Party initial="S" name="Supplier" address={accounts?.supplier} role="Receives the exact amount">
        <b className={state && state.supplierCash > 0n ? "good" : undefined}>{cashText(DEON, state?.supplierCash)}</b>
      </Party>
      {accounts && (
        <button className="linkish small" disabled={demo.busy !== undefined} onClick={demo.forget}>
          Start again with a new company
        </button>
      )}
    </div>
  );
}

interface PartyProps {
  initial: string;
  name: string;
  /** Links the name's account on the explorer, once it exists. */
  address?: string;
  role: string;
  children: ReactNode;
}

function Party({ initial, name, address, role, children }: PartyProps) {
  return (
    <div className="party">
      <span className="ic" aria-hidden="true">
        {initial}
      </span>
      <span>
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
      </span>
      <span className="r small">{children}</span>
    </div>
  );
}

function WhenNot() {
  return (
    <div className="card">
      <h2>When not to use it</h2>
      <div className="mut small">
        The 0.20% fee is about 26 days of this fund's yield. If the supplier can wait one business day, redeem with the issuer and
        pay from your bank: it costs less. This is for payments that cannot wait, and for suppliers paid in stablecoin.
      </div>
    </div>
  );
}

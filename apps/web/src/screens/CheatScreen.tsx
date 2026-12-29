import { type ReactNode, useState } from "react";
import { Stage } from "../components/Stage.tsx";
import { AmountBlank, Check, Part, TxLink } from "../components/ui.tsx";
import { explorer, source } from "../config.ts";
import { sharesText, type SpikoFund } from "../funds.ts";
import { explainCode } from "../lib/errors.ts";
import { formatAmount, parseAmount } from "../lib/format.ts";
import { useApp } from "../state/app.tsx";
import { type Attack, useAttack } from "../state/useAttack.ts";
import type { Outcome } from "../stellar/attacks.ts";
import { createCompany, loadCompany } from "../stellar/company.ts";
import { PAID_INVOICE } from "../stellar/paidInvoice.ts";

/** Loaded with the first attack: it brings the code that reads Ethereum. */
const attacks = () => import("../stellar/attacks.ts");

/** The price a visitor finds written, 10% above the truth or so. */
const FIRST_LIE = "1.10";
/** Chainlink writes this price with 6 decimals. */
const FEED_DECIMALS = 6;
/** A million dollars a share is enough of a lie. */
const MAX_LIE = 10n ** 12n;

/** What the contract said of the true price and of the visitor's, both as Chainlink writes them. */
interface Lie {
  truth: bigint;
  lie: bigint;
  /** Unix seconds. */
  written: number;
  slot: number;
  signers: number;
  onTruth: Outcome;
  onLie: Outcome;
}

/** Four ways to take money from the vault, tried for real against the live contracts. */
export function CheatScreen() {
  const { fund } = useApp();
  // The address of this page always names a fund with a proven price.
  return fund.kind === "spiko" && fund.nav === "proven" ? <Cheat fund={fund} /> : null;
}

function Cheat({ fund }: { fund: SpikoFund }) {
  const { vault } = useApp();
  const [text, setText] = useState(FIRST_LIE);
  const attack = useAttack<Lie>();
  const { running, result, problem } = attack;
  const price = parseAmount(text, FEED_DECIMALS);
  const nav = vault.data?.nav?.price;

  const lie = (value: bigint): Promise<void> =>
    attack.run(async () => {
      const [{ fetchProof, checkProof }, { withPrice }] = await Promise.all([attacks(), import("@spillway/contracts/tampering")]);
      const proof = await fetchProof(fund);
      const [onTruth, onLie] = await Promise.all([checkProof(fund, proof), checkProof(fund, withPrice(proof, value))]);
      const { answer, timestamp, slot, signers } = proof;
      return { truth: answer, lie: value, written: timestamp, slot, signers, onTruth, onLie };
    });

  return (
    <>
      <Stage
        route="cheat"
        phase={running ? "sending" : "ready"}
        captions={[
          { label: "You say", value: price === undefined ? "–" : `${formatAmount(price, FEED_DECIMALS, 6)} a share` },
          { label: "The gate", value: running ? "Checking" : "Shut" },
          { label: "The vault's price", value: nav === undefined ? "–" : `${formatAmount(nav, 7, 6)} a share` },
        ]}
      >
        <div>
          <h1 className="unseen">Try to cheat the vault</h1>
          <div className="sentence">
            <div>Lie to the vault:</div>
            <div>one share is worth</div>
            <div>
              <AmountBlank label="Your false price" text={text} onText={setText} readOnly={running} /> dollars
            </div>
          </div>
          <p className="note">A higher price would make the vault overpay every seller.</p>
        </div>
        <div className="next">
          <button
            className="btn full"
            disabled={running || price === undefined || price === 0n || price > MAX_LIE}
            aria-busy={running || undefined}
            onClick={() => price !== undefined && void lie(price)}
          >
            {running ? "Reading the proof on Ethereum" : "Send this price"}
          </button>
          {problem !== undefined && <div className="error-box">{problem}</div>}
          {result ? (
            <LieResult result={result} fund={fund} />
          ) : (
            <p className="note">
              Your browser takes the latest real proof from public Ethereum servers and writes your price in it. The contract then judges both,
              the true one and yours, on testnet. No account, no fee.
            </p>
          )}
        </div>
      </Stage>
      <Part title="What the price contract checks" note="In this order. Anyone may bring a price, so it trusts nobody who does.">
        <div className="points">
          <p>
            <b>Ethereum's validators signed.</b> At least 342 of the 512 validators on duty, with one BLS signature. The contract knows who
            they are: each group names the next one, about every 27 hours.
          </p>
          <p>
            <b>They signed this state.</b> Their block leads, hash by hash, to a single number that stands for everything stored on
            Ethereum.
          </p>
          <p>
            <b>This price is in it.</b> More hashes lead from that number to the storage of Chainlink's {fund.model} feed. Change one digit
            of the price and they no longer meet.
          </p>
          <p>
            <b>What it does not prove:</b> that the price is right. That is still Spiko's and Chainlink's word.{" "}
            <a className="linkish" href={source("docs/decisions/0013-proven-nav.md")} target="_blank" rel="noreferrer">
              How it works, and its limits ↗
            </a>
          </p>
        </div>
      </Part>
      <NoApproval fund={fund} />
      <TwiceTheSame fund={fund} />
      <OtherSupplier fund={fund} />
    </>
  );
}

function LieResult({ result, fund }: { result: Lie; fund: SpikoFund }) {
  const { truth, lie, written, slot, signers, onTruth, onLie } = result;
  const at = new Date(written * 1_000).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });
  return (
    <div className="setup" role="status">
      <Check state={onTruth === undefined ? "ok" : "warn"}>
        <b>
          {formatAmount(truth, FEED_DECIMALS, 6)}: {onTruth === undefined ? "accepted." : "not accepted."}
        </b>{" "}
        {onTruth !== undefined && `${explainCode(onTruth)} `}
        Chainlink wrote it for {fund.model} on {at} UTC, and {signers} of 512 validators{" "}
        <a className="linkish" href={explorer.slot(slot)} target="_blank" rel="noreferrer">
          signed the block ↗
        </a>
      </Check>
      <Verdict outcome={onLie} what={formatAmount(lie, FEED_DECIMALS, 6)} accepted={lie === truth ? "That is the true price." : undefined} />
    </div>
  );
}

/** How an attack ended. `accepted` explains why one that went through is not a theft. */
function Verdict({ outcome, what, accepted }: { outcome: Outcome; what: string; accepted?: string }) {
  if (outcome === undefined) {
    return (
      <Check state={accepted === undefined ? "bad" : "ok"}>
        <b>{what}: accepted.</b> {accepted ?? "This should not happen: please tell us on GitHub."}
      </Check>
    );
  }
  return (
    <Check state="bad">
      <b>{what}: refused.</b> {outcome === "txBadAuth" ? "The signature does not match this payment." : explainCode(outcome)}{" "}
      <span className="mono mut">{outcome}</span>
    </Check>
  );
}

interface TrialProps {
  title: string;
  /** The attack, in a sentence or two. */
  children: ReactNode;
  /** What stops it. */
  why: ReactNode;
  button: string;
  what: string;
  attack: Attack<{ outcome: Outcome }>;
  run: () => Promise<{ outcome: Outcome }>;
}

/** One more attack: what it is, its button, and how it ended. */
function Trial({ title, children, why, button, what, attack, run }: TrialProps) {
  const { running, result, problem } = attack;
  return (
    <Part title={title} note={why}>
      <p className="text">{children}</p>
      <div className="trial">
        <button className="btn" disabled={running} aria-busy={running || undefined} onClick={() => void attack.run(run)}>
          {running ? "Trying" : button}
        </button>
        <div role="status">
          {problem !== undefined && <div className="error-box">{problem}</div>}
          {result && <Verdict outcome={result.outcome} what={what} />}
        </div>
      </div>
    </Part>
  );
}

const SHARES = 100_000_000n;

function NoApproval({ fund }: { fund: SpikoFund }) {
  const attack = useAttack<{ outcome: Outcome }>();
  return (
    <Trial
      title="Sell without the fund's approval"
      why="The vault asks the fund's own permission manager, at every sale."
      button="Sell from a new account"
      what="The sale"
      attack={attack}
      run={async () => ({ outcome: await (await attacks()).sellWithoutApproval(fund, SHARES) })}
    >
      Only wallets the issuer approved may hold the fund. An account created a second ago tries to sell {sharesText(fund, SHARES, 0)}.
    </Trial>
  );
}

function TwiceTheSame({ fund }: { fund: SpikoFund }) {
  const attack = useAttack<{ outcome: Outcome }>();
  return (
    <Trial
      title="Collect the same invoice twice"
      why="The payment contract keeps one record per payer, supplier and invoice number."
      button="Pay it again"
      what="The second payment"
      attack={attack}
      run={async () => ({ outcome: await (await attacks()).payTwice(fund) })}
    >
      This invoice was paid on testnet: <TxLink hash={PAID_INVOICE.hash} />. Its supplier sends it a second time, and the company's software
      does not notice.
    </Trial>
  );
}

const STOLEN = 5_000_000_000n;

function OtherSupplier({ fund }: { fund: SpikoFund }) {
  const attack = useAttack<{ outcome: Outcome }>();
  return (
    <Trial
      title="Change the supplier after the signature"
      why="One signature covers the sale, the amount and the supplier. The platform that sends the payment cannot touch it."
      button="Divert the payment"
      what="The diverted payment"
      attack={attack}
      run={async () => {
        const { stealPayment } = await attacks();
        return { outcome: await stealPayment(fund, loadCompany(fund) ?? (await createCompany(fund)), STOLEN) };
      }}
    >
      A company signs a payment of 500.00 {fund.cash} to its supplier. The payment platform puts its own address in the supplier's place,
      and sends it. This one goes to the network for real, from the demo company of the Pay page (created now if there is none: about 15
      seconds).
    </Trial>
  );
}

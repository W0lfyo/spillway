import { Stage } from "../components/Stage.tsx";
import { Amount, Part, Stat } from "../components/ui.tsx";
import { type Fund, type SpikoFund } from "../funds.ts";
import { explorer } from "../config.ts";
import { formatAmount, formatBps, formatDuration } from "../lib/format.ts";
import { useApp } from "../state/app.tsx";
import { hasRoute, href } from "../state/route.ts";
import { WhenNot } from "./WhenNot.tsx";

const REDSTONE_URL = "https://www.redstone.finance/research/next-phase-rwa-stellar-2026/";

/** One line of "What is real, what is simulated". */
interface Piece {
  part: string;
  status: string;
  real?: boolean;
}

const VAULT_PIECE: Piece = {
  part: "Spillway vault: instant exit, guards, LP shares, withdrawal queue, keeper calls",
  status: "Real contract on testnet",
  real: true,
};

const spikoPieces = ({ model, nav, cash }: SpikoFund): Piece[] => [
  VAULT_PIECE,
  { part: "Adapter between the vault and Spiko's contracts", status: "Real contract on testnet", real: true },
  { part: "Pay from the fund: sale and payment in one signature", status: "Real contract on testnet", real: true },
  nav === "proven"
    ? { part: `NAV: ${model}'s official one, proven from Ethereum's signatures`, status: "Real contract on testnet, real data", real: true }
    : { part: "NAV", status: `${model}'s official one, copied to testnet by our keeper, sometimes many hours late` },
  {
    part: "Fund token, permission manager, redemption contract",
    status: `Bytecode ${model} runs on mainnet; our own fund, no assets`,
  },
  { part: "Issuer: approvals, burns and payments", status: "Simulated by our contract; T+1 compressed to 60 s" },
  { part: `Stablecoin (${cash})`, status: "Faucet token" },
];

const SEP57_PIECES: Piece[] = [
  VAULT_PIECE,
  { part: "Fund token (dOVN), KYC registry, both NAV feeds, redemption desk", status: "Simulated by our contracts" },
  { part: "Stablecoin (tUSD)", status: "Faucet token" },
  { part: "NAV updates and redemption settlement", status: "Scheduled keeper job (best effort); T+1 compressed to 60 s" },
];

interface Step {
  when: string;
  what: string;
  how: string;
}

/** The whole path of the money, from the visitor's action to who earns the fee. */
function stepsOf(fund: Fund, fee: string | undefined): Step[] {
  const spiko = fund.kind === "spiko";
  return [
    {
      when: "Now",
      what: spiko ? "The vault buys just enough shares." : "The vault buys your shares.",
      how: "It first checks that the fund approved the holder, that the price is fresh, and its own limits.",
    },
    {
      when: "Same transaction",
      what: spiko ? "Your supplier is paid, exactly." : `You are paid in ${fund.cash}.`,
      how: "One signature. The sale and the payment go through together, or nothing happens.",
    },
    {
      when: "Next business day",
      what: "The issuer pays the vault back.",
      how: `Liquidity providers earn the ${fee ? `${fee} ` : ""}fee, plus the fund's yield while the shares wait at the issuer.`,
    },
  ];
}

/** The opening for the fund that has "Pay from the fund": an invoice is what a company needs the cash for. */
function PayFirst({ fund, fee }: { fund: SpikoFund; fee?: string }) {
  return (
    <>
      <h1>
        Pay from your fund. <br />
        Even on a Sunday.
      </h1>
      <div className="say">
        <p>
          Spillway buys just enough of your fund shares, for a {fee ? `${fee} ` : "small "}fee, and your supplier receives the exact amount
          in the same transaction.
        </p>
        <div className="actions">
          <a className="btn" href={href("pay", fund.key)}>
            Pay an invoice
          </a>
          {hasRoute("cheat", fund) ? (
            <a className="linkish" href={href("cheat", fund.key)}>
              Or try to cheat the vault
            </a>
          ) : (
            <a className="linkish" href={href("exit", fund.key)}>
              Or sell shares for cash
            </a>
          )}
        </div>
      </div>
    </>
  );
}

function SellFirst({ fund, fee }: { fund: Fund; fee?: string }) {
  return (
    <>
      <h1>
        Sell your fund shares. <br />
        Even on a Sunday.
      </h1>
      <div className="say">
        <p>
          Most tokenized fund shares on Stellar have no market: the way out is the issuer, one business day later. Spillway pays you in
          seconds, for a {fee ? `${fee} ` : "small "}fee.
        </p>
        <div className="actions">
          <a className="btn" href={href("exit", fund.key)}>
            Sell fund shares
          </a>
          <a className="linkish" href={href("lp", fund.key)}>
            Or earn as a liquidity provider
          </a>
        </div>
      </div>
    </>
  );
}

function navLabel(fund: Fund): string {
  if (fund.kind === "sep57") return "Fund NAV (simulated)";
  return fund.nav === "proven" ? `${fund.model}'s official NAV, proven from Ethereum` : `${fund.model}'s official NAV, our last copy`;
}

export function HomeScreen() {
  const { fund, vault } = useApp();
  const v = vault.data;
  const fee = v?.params ? formatBps(v.params.fee_bps) : undefined;
  const navAge = v?.nav ? v.now - v.nav.timestamp : undefined;
  const gate = (
    <>
      Gate<span className="by-mouse">, pull it up</span>
      <span className="by-touch">, tap it</span>
    </>
  );
  return (
    <>
      <Stage
        route="home"
        phase="idle"
        captions={[
          { label: "In", value: "Your fund shares" },
          { label: gate, value: "The vault" },
          { label: "Out", value: `${fund.currency}, at once` },
        ]}
      >
        {fund.kind === "spiko" ? <PayFirst fund={fund} fee={fee} /> : <SellFirst fund={fund} fee={fee} />}
      </Stage>

      <ol className="steps">
        {stepsOf(fund, fee).map(({ when, what, how }) => (
          <li key={when}>
            <span>{when}</span>
            <div>
              <b>{what}</b>
              <p>{how}</p>
            </div>
          </li>
        ))}
      </ol>

      <div className="stats">
        <Stat
          label="of the value of tokenized real-world assets on Stellar has no on-chain market"
          value="83%"
          share={83}
          sub={
            <a href={REDSTONE_URL} target="_blank" rel="noreferrer">
              RedStone, Oct 2026 ↗
            </a>
          }
        />
        <Stat label="Vault total assets (live)" value={<Amount value={v?.totalAssets} digits={0} />} sub={fund.cash} />
        <Stat label="Free liquidity for exits (live)" value={<Amount value={v?.freeLiquidity} digits={0} />} sub={fund.cash} />
        <Stat
          label={navLabel(fund)}
          value={v?.nav ? formatAmount(v.nav.price, 7, 6) : "–"}
          sub={
            v?.proof ? (
              <a href={explorer.slot(v.proof.slot)} target="_blank" rel="noreferrer">
                signed by {v.proof.signers} of 512 validators ↗
              </a>
            ) : navAge !== undefined ? (
              `${fund.kind === "spiko" ? "copied to testnet" : "published"} ${formatDuration(navAge)} ago`
            ) : (
              `${fund.cash} per ${fund.share}`
            )
          }
        />
      </div>

      <WhenNot />
      <Part title="What is real, what is simulated" note="No tokenized money-market fund exists on testnet, so parts of this one are ours.">
        {(fund.kind === "spiko" ? spikoPieces(fund) : SEP57_PIECES).map(({ part, status, real }) => (
          <div className="row" key={status + part}>
            <span>{part}</span>
            <span className={real ? "good" : "mut"}>{status}</span>
          </div>
        ))}
      </Part>
    </>
  );
}

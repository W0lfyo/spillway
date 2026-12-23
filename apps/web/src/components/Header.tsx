import { useState } from "react";
import { explorer, SPLP_DECIMALS } from "../config.ts";
import type { FundKey } from "../funds.ts";
import { shortAddress } from "../lib/format.ts";
import { useApp } from "../state/app.tsx";
import { href, type Route } from "../state/route.ts";
import { Amount, Sim } from "./ui.tsx";

const TABS: { route: Route; label: string; only?: FundKey }[] = [
  { route: "pay", label: "Pay", only: "deon" },
  { route: "exit", label: "Sell" },
  { route: "lp", label: "Earn" },
  { route: "vault", label: "Vault" },
];

export function Header({ route }: { route: Route }) {
  const { fund, signer, connecting, connectDemo, connectWallet } = useApp();
  const [open, setOpen] = useState(false);
  // The header stays when the page changes: the menu opened on one page must not cover the next.
  const [page, setPage] = useState(route);
  if (page !== route) {
    setPage(route);
    setOpen(false);
  }

  return (
    <header className="top">
      <a className="logo" href={href("home", fund.key)} aria-label="Spillway, home">
        <span aria-hidden="true">
          Spi<i>ll</i>way
        </span>
      </a>
      <nav className="tabs" aria-label="Pages">
        {TABS.filter(({ only }) => only === undefined || only === fund.key).map((tab) => (
          <a key={tab.route} href={href(tab.route, fund.key)} aria-current={route === tab.route ? "page" : undefined}>
            {tab.label}
          </a>
        ))}
      </nav>
      {/* The payment page pays from its own demo company: the visitor's account would look like the payer. */}
      {route !== "pay" && (signer || route !== "home") && (
        <div className="account">
          {signer ? (
            <button className="pill" onClick={() => setOpen(!open)} aria-expanded={open}>
              {signer.kind === "demo" ? "Demo " : ""}
              {shortAddress(signer.address)}
            </button>
          ) : (
            <>
              <button className="pill" disabled={connecting} onClick={() => void connectDemo()}>
                Demo account
              </button>
              <button className="pill" disabled={connecting} onClick={() => void connectWallet()}>
                Connect wallet
              </button>
            </>
          )}
          {open && signer && <AccountMenu onClose={() => setOpen(false)} />}
        </div>
      )}
      <span className="net">Testnet</span>
      <ThemeButton />
    </header>
  );
}

function ThemeButton() {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains("dark"));
  const toggle = (): void => {
    const next = !dark;
    const root = document.documentElement;
    // Every colour changes at once: a text that fades is unreadable on a background that does not.
    root.classList.add("switching");
    root.classList.toggle("dark", next);
    root.getBoundingClientRect();
    root.classList.remove("switching");
    localStorage.setItem("spillway:theme", next ? "dark" : "light");
    setDark(next);
  };
  return (
    <button className="theme" onClick={toggle} aria-label="Toggle dark mode" aria-pressed={dark}>
      <svg viewBox="0 0 20 20" aria-hidden="true">
        <circle cx="10" cy="10" r="7.25" fill="none" stroke="currentColor" strokeWidth="1.5" />
        <path d="M10 2.75a7.25 7.25 0 0 1 0 14.5z" fill="currentColor" />
      </svg>
    </button>
  );
}

function AccountMenu({ onClose }: { onClose: () => void }) {
  const { fund, signer, account, disconnect } = useApp();
  if (!signer) return null;
  return (
    <div
      className="menu"
      onMouseLeave={onClose}
      onKeyDown={(event) => {
        if (event.key === "Escape") onClose();
      }}
    >
      <div className="small mut">
        {signer.kind === "demo" ? (
          <>
            Demo account <Sim>testnet key in this browser</Sim>
          </>
        ) : (
          "Wallet"
        )}
      </div>
      <a className="mono address" href={explorer.account(signer.address)} target="_blank" rel="noreferrer">
        {signer.address} ↗
      </a>
      <div className="row">
        <span className="mut">{fund.cash}</span>
        <Amount value={account.data?.cash} />
      </div>
      <div className="row">
        <span className="mut">{fund.share} (fund shares)</span>
        <Amount value={account.data?.fundShares} decimals={fund.shareDecimals} />
      </div>
      <div className="row">
        <span className="mut">spLP (vault shares)</span>
        <Amount value={account.data?.lpShares} decimals={SPLP_DECIMALS} />
      </div>
      <button
        className="linkish small"
        onClick={() => {
          onClose();
          void disconnect();
        }}
      >
        {signer.kind === "demo" ? "Forget demo account" : "Disconnect"}
      </button>
    </div>
  );
}

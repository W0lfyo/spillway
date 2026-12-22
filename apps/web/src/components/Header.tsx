import { useState } from "react";
import { explorer, SPLP_DECIMALS } from "../config.ts";
import type { FundKey } from "../funds.ts";
import { shortAddress } from "../lib/format.ts";
import { useApp } from "../state/app.tsx";
import { href, type Route } from "../state/route.ts";
import { Amount, Logo, Sim } from "./ui.tsx";

const TABS: { route: Route; label: string; only?: FundKey }[] = [
  { route: "home", label: "Home" },
  { route: "pay", label: "Pay from the fund", only: "deon" },
  { route: "exit", label: "Instant exit" },
  { route: "lp", label: "Provide liquidity" },
  { route: "vault", label: "Vault" },
];

export function Header({ route }: { route: Route }) {
  const { fund, signer, account, connecting, connectDemo, connectWallet, disconnect } = useApp();
  const [open, setOpen] = useState(false);
  // The header stays when the page changes: the menu opened on one page must not cover the next.
  const [page, setPage] = useState(route);
  if (page !== route) {
    setPage(route);
    setOpen(false);
  }
  const [dark, setDark] = useState(() => document.documentElement.classList.contains("dark"));

  const toggleTheme = (): void => {
    const next = !dark;
    document.documentElement.classList.toggle("dark", next);
    localStorage.setItem("spillway:theme", next ? "dark" : "light");
    setDark(next);
  };

  return (
    <header className="top">
      <a className="logo" href={href("home", fund.key)}>
        <Logo />
        Spillway
      </a>
      <nav className="tabs-main">
        {TABS.filter(({ only }) => only === undefined || only === fund.key).map((tab) => (
          <a key={tab.route} href={href(tab.route, fund.key)} className={route === tab.route ? "on" : undefined}>
            {tab.label}
          </a>
        ))}
      </nav>
      <div className="tools">
        <span className="pill net">● Testnet</span>
        {/* The payment page pays from its own demo company: the visitor's account would look like the payer. */}
        {route === "pay" ? null : signer ? (
          <button className="pill" onClick={() => setOpen(!open)} aria-expanded={open}>
            {signer.kind === "demo" ? "Demo " : ""}
            {shortAddress(signer.address)} ▾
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
        <button className="pill" onClick={toggleTheme} aria-label="Toggle dark mode">
          {dark ? "☀" : "☾"}
        </button>
        {open && signer && route !== "pay" && (
          <div className="menu" onMouseLeave={() => setOpen(false)}>
            <div className="small mut">
              {signer.kind === "demo" ? (
                <>
                  Demo account <Sim>testnet key in this browser</Sim>
                </>
              ) : (
                "Wallet"
              )}
            </div>
            <div className="mono" style={{ wordBreak: "break-all", margin: "6px 0 8px" }}>
              <a href={explorer.account(signer.address)} target="_blank" rel="noreferrer">
                {signer.address} ↗
              </a>
            </div>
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
            <div className="actions" style={{ margin: "10px 0 0" }}>
              <button
                className="btn ghost small"
                onClick={() => {
                  setOpen(false);
                  void disconnect();
                }}
              >
                {signer.kind === "demo" ? "Forget demo account" : "Disconnect"}
              </button>
            </div>
          </div>
        )}
      </div>
    </header>
  );
}

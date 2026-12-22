# 0006: Web app and keeper for the long-lived deployment

- **Status:** accepted (2026-12-21), extended to two funds on 2026-12-22 (see [Update](#update-two-funds-2026-12-22))

## Context

The one-command demo (decision 0005) proves the flow from a terminal. Judges and users also need to try it in a browser, on stable contract IDs, without installing anything. The long-lived deployment only stays usable if someone publishes the simulated NAV (exits refuse a NAV older than 26 hours) and moves fund shares through the simulated issuer's desk.

## Decisions

1. **Static web app on GitHub Pages** (`apps/web`, Vite + React + TypeScript). No backend: every read is an RPC simulation of a view function or an RPC `getEvents` call, and every write is a transaction the visitor signs. The app imports the same generated clients as the scripts (`@spillway/contracts`) and reads its contract IDs from `deployments/testnet.json` at build time.
2. **Two ways to sign.** A demo account (a throwaway testnet key kept in `localStorage` and funded by Friendbot, labelled as such in the UI) so a visitor needs no wallet; or a wallet through Stellar Wallets Kit, loaded only when asked for. The app refuses a wallet set to another network.
3. **Onboarding as an investor would do it.** "Become a holder" runs the simulated KYC (`self_verify`, testnet only), the tUSD faucet and a subscription at the simulated desk, so a visitor ends up holding dOVN through the issuer's own path, never through a transfer from us.
4. **A dedicated keeper key with one role.** `scripts/keeper.ts` uses the `spillway-keeper` identity, which holds the oracle's `publisher` role and nothing else (granted by `npm run deploy`). It publishes the NAV when it is older than 20 minutes (accrued at 4% a year), settles matured desk redemptions and submits the vault's dOVN within the desk's daily gate. GitHub Actions runs it every 30 minutes with the key as the `SPILLWAY_KEEPER_SECRET` repository secret. A leaked keeper key can publish a wrong NAV for the simulated fund; the vault's jump guard (0.5% between two NAVs) bounds what one wrong NAV can do, and the deployer can revoke the role.
5. **Keeper calls stay permissionless.** `submit_redemptions` and `settle` need no role, so the dashboard's "Run keeper" button lets any visitor do them.
6. **Recent activity from contract events.** The dashboard reads the vault's events with `getEvents` and decodes them with the generated client's `parseEvent`. The public RPC keeps about 7 days of ledgers and scans at most 10,000 ledgers per request, so the first read pages through the window (about 13 requests) and later reads continue from the returned cursor.
7. **No APY figure.** The vault has no track record yet; the app shows the fee and the fund's yield as sources of return, not a projected rate.

## Consequences

- If the keeper stops, exits stop 26 hours after the last NAV (7 days since [decision 0008](0008-live-nav-age.md)), and LP deposits and withdrawals pause while the vault holds fund shares at a stale NAV (claims still work). The demo is not affected.
- The desk's gate (10% of the fund supply per day, as reported for Spiko's SAFO funds) throttles the long-lived vault's redemptions while the simulated fund is small. This is realistic and shown on the dashboard.
- Queued LP withdrawal ids are remembered in the browser that made them; another browser does not list them (the contract still pays them on `claim`).
- Activity older than the RPC's retention window is not shown; an indexer would be needed for full history.

## Update: two funds (2026-12-22)

1. **A fund switch on every page**, with dEON first: its token runs eurSAFO's contract code at eurSAFO's official NAV, so it is the vault that shows most. The choice is part of the address (`#/exit?fund=deon`) and remembered in the browser. The dGOV vault stays out of the app.
2. **One description per fund** (`apps/web/src/funds.ts`): addresses, decimals, stablecoin, onboarding, guards. The screens read it, so a third fund would need no new screen.
3. **A visitor can finish a dEON redemption alone**, with no keeper key: `submit_redemptions`, `mock-operator`'s `pay` (the simulated issuer burns the shares and pays) and `settle`, in one click and three transactions, with the fund's one-minute delay in between. The dOVN desk pays only at a NAV published after the request, which needs the publisher's key, so there the app sends the redemption and the keeper finishes it.
4. **The NAV's age on the dEON page is the age of our copy on testnet**, and the page says so: Spiko and Chainlink publish theirs on other chains.

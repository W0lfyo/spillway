# 0008: NAV age limit of the long-lived testnet deployment

- **Status:** accepted (2026-12-21)

## Context

The long-lived deployment, the one the web app uses, gets its two simulated NAVs from `npm run keeper`, which [`.github/workflows/keeper.yml`](../../.github/workflows/keeper.yml) schedules every 30 minutes. GitHub runs scheduled workflows on a best-effort basis: a run can be delayed when GitHub Actions is under load, and some are dropped. On 2026-12-21 the schedule ran once between 00:28 and 15:51 UTC.

With the default `max_nav_age` of 26 hours, a day without a keeper run stops instant exits, and also LP deposits and withdrawals while the vault holds fund shares ([decision 0006](0006-web-app-and-keeper.md)). Judges and visitors may open the live app at any time, including after the hackathon deadline.

## Decisions

1. **The long-lived deployment accepts a NAV up to 7 days old** (604,800 s, the contract's upper bound for `max_nav_age`). `npm run deploy` sets it with the admin's `set_params` (`LIVE_VAULT_PARAMS` in [`scripts/deploy.ts`](../../scripts/deploy.ts)). The other parameters are unchanged.
2. **Same vault.** The vault is still constructed with the default parameters, which are part of its address salt, so its contract ID did not change.
3. **The default stays 26 hours.** The Rust tests, the property tests, the fuzzer and `npm run demo` keep it; `npm run demo` deploys its own stack and publishes its own NAVs, so it does not depend on the keeper.
4. **The keeper schedule is unchanged** (every 30 minutes; every 10 minutes since 2026-12-22, because GitHub skipped most runs). It keeps the NAV fresh when GitHub runs it; the 7-day limit only covers the gaps.
5. **No runner is kept busy to avoid the gaps.** A job that sleeps for hours and starts itself again would run on time, but GitHub's [terms for Actions](https://docs.github.com/en/site-policy/github-terms/github-terms-for-additional-products-and-features#actions) exclude activities that burden its servers out of proportion to their benefit, and allow it to suspend the account. The app shows the age of its NAV copy instead (since 2026-12-22).

## Why the looser limit is acceptable here

- The simulated fund accrues 4% a year, about 0.011% a day. A NAV 7 days old is about 0.08% below the accrued value, less than the 0.20% exit fee.
- The gap favours the vault: the holder is paid at the older, lower NAV, shown in the quote and bounded by the holder's `min_out`, while the desk redeems the shares at a NAV published after the request (forward pricing). LPs do not lose by it.
- The jump guard (0.5% between two NAVs) and the divergence check against the reference feed (0.10%) still apply to every exit.

## Consequences

- On the live deployment the NAV age guard is looser than the default. A production deployment would set `max_nav_age` from the issuer's NAV calendar: for example, a fund that publishes its NAV on business days only needs about 4 days to stay open over a long weekend.
- If the keeper does not run for 7 days, exits stop as before, until `npm run keeper` (or a manual run of the Keeper workflow) publishes a new NAV.
- Evidence: the `set_params` transaction is listed in [`docs/DEPLOYMENTS.md`](../DEPLOYMENTS.md).

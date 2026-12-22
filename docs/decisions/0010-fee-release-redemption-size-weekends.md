# 0010: Fees released over time, minimum redemption size, weekends

- **Status:** accepted (2026-12-22). In the current build, used by the tests, the demo and the live dEON vault. The live dOVN and dGOV vaults keep their earlier builds and do not have it.

## Context

A review of the vault found three weaknesses. Each was first reproduced with a test.

1. **A last-second LP could take the fee of others.** The fee of an exit raised the share price at once. Someone who saw a large exit coming could deposit just before it and redeem right after: with 900,000 against 100,000 of existing liquidity, they took 90 of the 100 tUSD of fee and carried none of the shares.
2. **Dust could hold back redemptions.** The vault tracks at most 16 open redemptions. Sixteen exits of a fraction of a cent, each followed by `submit_redemptions` (open to anyone), used all 16 until the next settlement, and the real shares had to wait.
3. **Weekends closed the vault.** Funds publish no NAV on Saturday and Sunday. With the default limit of 26 hours, a NAV published on Friday evening expired on Saturday evening: no exits and no LP withdrawals until Monday, exactly when the issuer's own desk is closed.

## Decisions

1. **An exit fee is released to the LPs evenly over the desk's settlement delay** (read from the desk, at most 7 days). Until then it is in the vault's cash but not in `total_assets`; `locked_fees()` shows what is left. An exit no longer moves the share price, so there is nothing to capture around it, and the fee goes to the LPs who are there while the shares wait. When another exit comes before the release ends, the two amounts are merged and the time left is their average, weighted by amount: a dust exit cannot hold back the fees of a large one.
2. **While a redemption is open, a new one must be worth at least 1/16 of what the vault holds, or take all that is left of the desk's daily gate** (`RedemptionTooSmall`, #26, otherwise). Slots can then only run out when nearly everything is already at the desk, or when the gate is used in full day after day. With no redemption open, any size is accepted, so the vault can always empty itself. A smaller amount waits for the open redemptions to settle at most, and earns the fund's yield meanwhile.
3. **Saturdays and Sundays (UTC) do not count in the age of a NAV**, for both feeds. A NAV published on Friday at 18:00 is valid until Monday 20:00 with the 26-hour limit. Bank holidays are not known on chain: the admin raises `max_nav_age` before one (7 days at most).

None of these adds a parameter, and the constructor and the existing functions keep their signatures.

## Consequences

- An LP who leaves within one settlement delay of an exit gives up the part of its fee not released yet.
- On a weekend the vault buys at Friday's NAV. The fund's yield of the weekend goes to the LPs, who carry the shares until Monday. Bad news on a weekend is not in the NAV: the caps bound the loss, and the guardian can pause.
- The live vaults were not replaced, so that their addresses and history stay. They still have the three weaknesses, described in [`SECURITY.md`](../SECURITY.md#known-limits), on testnet tokens with no value. Any new deployment uses the current build.
- Tests: `a_last_second_lp_earns_no_fee`, `a_tiny_exit_does_not_hold_back_earlier_fees`, `dust_exits_cannot_hold_back_a_real_redemption`, `a_small_redemption_waits_for_the_open_ones_at_most`, `weekends_do_not_age_the_nav`, `a_nav_published_on_a_weekend_ages_from_monday`. The property tests and the fuzzer now also place an exit between a new LP's deposit and withdrawal, and check that the LP never gains.

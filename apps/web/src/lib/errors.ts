/** Turns contract, wallet and network errors into sentences for the UI. */

/** A contract call refused with a named contract error, for example `NotEligible`. */
export class ContractError extends Error {
  constructor(readonly code: string) {
    super(code);
    this.name = "ContractError";
  }
}

/** What each contract error means for the visitor. */
const CONTRACT_MESSAGES: Record<string, string> = {
  // Spillway vault
  InvalidAmount: "Enter an amount above zero.",
  NotEligible: "The fund's issuer has not approved this account as a holder, so the vault cannot buy its shares.",
  NoNav: "The fund has no NAV yet.",
  NavStale: "The fund's NAV is too old. Exits pause until the issuer publishes a new one (on testnet, the scheduled keeper does it).",
  NavJump: "The NAV moved more than the vault allows since the previous one, so exits are paused.",
  NavDivergence: "The fund's NAV and the second NAV source disagree by more than the vault allows, so exits pause until they agree.",
  ReferenceNavStale:
    "The second NAV source has not published recently, so exits pause until it does (on testnet, the scheduled keeper refreshes it).",
  SlippageExceeded: "The payout would be below your minimum. Refresh the quote and try again.",
  TxCapExceeded: "This is above the vault's per-transaction cap.",
  HolderCapExceeded: "This is above your daily exit cap.",
  DailyCapExceeded: "This is above the vault's daily exit cap.",
  InsufficientLiquidity: "The vault does not have enough free liquidity for this right now.",
  InsufficientShares: "You do not hold that many shares.",
  ZeroShares: "That amount is too small to buy one share unit.",
  ZeroAssets: "Those shares are worth nothing at the current price.",
  NothingToSubmit: "There are no fund shares to send to the issuer, or its daily gate is used up.",
  TooManyOpenRedemptions: "Too many redemptions are open at the issuer. Collect some first.",
  RedemptionTooSmall: "Too few fund shares to send while another redemption is open. They go with the next one.",
  VaultShort: "The vault owes more than it holds after a fall of the NAV, so it takes no deposits until that is repaired.",
  VaultNotAuthorized: "The fund's issuer has not approved the vault, or has frozen it, so it cannot buy or redeem shares.",
  InvalidParameter: "A parameter is out of the allowed range.",
  MathOverflow: "That amount is too large.",
  Unauthorized: "Only the vault's admin or guardian can do that.",
  UnknownRedemption: "The vault is not waiting for that redemption.",
  RequestNotFound: "That withdrawal request does not exist.",
  AlreadyClaimed: "That withdrawal was already paid.",
  NotClaimable: "That withdrawal cannot be paid yet: earlier requests come first and the vault needs the cash.",
  // OpenZeppelin vault
  VaultExceededMaxDeposit: "This is above what the vault accepts right now.",
  VaultExceededMaxWithdraw: "This is above what you can withdraw instantly. Use the queue instead.",
  VaultExceededMaxRedeem: "This is above what you can withdraw instantly. Use the queue instead.",
  // Simulated issuers: the SEP-57 fund's desk, and the operator of the fund on Spiko's bytecode
  GateExceeded: "The fund's daily redemption gate is used up.",
  NotReady: "The redemption is not mature yet.",
  NavNotUpdated: "The redemption waits for the next NAV.",
  InsufficientReserve: "The simulated fund cannot pay this redemption yet.",
  AmountTooSmall: "That amount is too small to buy one fund share unit.",
  AlreadyPaid: "The issuer already paid this redemption: it only has to be collected.",
  // Pay from the fund
  InvalidSupplier: "The supplier cannot be the company itself or one of Spillway's contracts.",
  InvoiceAlreadyPaid: "Refused by the contract: this invoice is already paid. Nothing was sold, nothing was sent.",
  TooManyShares: "The NAV changed since the quote, so this takes more shares than shown. Check the new amount and pay again.",
  SupplierCannotReceive: "This supplier cannot receive the stablecoin: its account does not exist or has no trustline for it.",
  SaleFailed: "The fund's token refused the sale, so nothing was sent. The company may not hold enough shares.",
  // Faucet and tokens
  InsufficientBalance: "Your balance is too low.",
};

const WALLET_REJECTED = /reject|declin|denied|cancel|closed the modal/i;

/** A short sentence explaining `error`. */
export function explainError(error: unknown): string {
  if (error instanceof ContractError) {
    return CONTRACT_MESSAGES[error.code] ?? `The contract refused the call (${error.code}).`;
  }
  const message = messageOf(error);
  const code = /Error\(Contract, #(\d+)\)/.exec(message)?.[1];
  if (code) return `The contract refused the call (error #${code}).`;
  if (WALLET_REJECTED.test(message)) return "You rejected the request in your wallet.";
  if (/txInsufficientBalance|insufficient balance/i.test(message)) return "Not enough XLM to pay the network fee.";
  if (/Account not found|does not exist/i.test(message)) return "This account does not exist on testnet yet. Fund it with Friendbot first.";
  if (/Failed to fetch|NetworkError|ECONN|timeout/i.test(message)) {
    return "Cannot reach Stellar testnet right now. Try again in a moment.";
  }
  return message.split("\n")[0] || "Something went wrong.";
}

function messageOf(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  if (error && typeof error === "object" && "message" in error && typeof error.message === "string") {
    return error.message;
  }
  return String(error);
}

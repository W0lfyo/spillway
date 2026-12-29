import { hex, type ProvenPrice, toHex } from "@spillway/contracts/ethereum";
import { BAD_SIGNATURE, signatureRefusal, withOtherAccount, withPrice } from "@spillway/contracts/tampering";
import { Account, Asset, FeeBumpTransaction, Keypair, Networks, Operation, type Transaction, TransactionBuilder } from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";
import { sponsored } from "./sponsor.ts";

describe("withPrice", () => {
  const TRUTH = 1_033_611n;
  const inFeed = (price: bigint): string => price.toString(16).padStart(48, "0");
  const before = "f90211a0".repeat(20);
  const after = "a1b2c3d4".repeat(4);
  const price = {
    answer: TRUTH,
    block: { attested_header: hex("01") },
    proof: { nodes: hex(before + inFeed(TRUTH) + after), state_branch: [hex("02")], state_root: hex("03") },
  } as unknown as ProvenPrice;

  it("changes the price and not one other byte of the proof", () => {
    const { block, proof } = withPrice(price, 1_100_000n);
    expect(toHex(proof.nodes)).toBe(before + inFeed(1_100_000n) + after);
    expect(block).toBe(price.block);
    expect(proof.state_root).toBe(price.proof.state_root);
    expect(proof.state_branch).toBe(price.proof.state_branch);
  });
  it("leaves the true proof as it was, and rebuilds it from the true price", () => {
    expect(toHex(price.proof.nodes)).toBe(before + inFeed(TRUTH) + after);
    expect(withPrice(price, TRUTH).proof).toEqual(price.proof);
  });
  it("refuses a proof that does not hold the price", () => {
    expect(() => withPrice({ ...price, answer: 7n }, 1n)).toThrow("not where it should be");
  });
});

describe("withOtherAccount", () => {
  const [company, platform, supplier, thief] = Array.from({ length: 4 }, () => Keypair.random()) as [Keypair, Keypair, Keypair, Keypair];
  const signed = (): Transaction => {
    const tx = new TransactionBuilder(new Account(company.publicKey(), "7"), { fee: "100", networkPassphrase: Networks.TESTNET })
      .addOperation(Operation.payment({ destination: supplier.publicKey(), asset: Asset.native(), amount: "5" }))
      .setTimeout(60)
      .build();
    tx.sign(company);
    return tx;
  };
  /** Whether the only signature of `tx` is a good one of `signer`. */
  const signedBy = (signer: Keypair, tx: Transaction | FeeBumpTransaction): boolean => {
    const [first, ...others] = tx.signatures;
    return first !== undefined && others.length === 0 && signer.verify(tx.hash(), first.signature);
  };

  it("pays the thief instead, with the company's signature still attached, and now worthless", () => {
    const tx = signed();
    const stolen = withOtherAccount(tx, supplier.publicKey(), thief.publicKey());
    expect(stolen.operations[0]).toMatchObject({ destination: thief.publicKey(), amount: "5.0000000" });
    expect(stolen.source).toBe(company.publicKey());
    expect(stolen.signatures).toEqual(tx.signatures);
    expect([signedBy(company, tx), signedBy(company, stolen)]).toEqual([true, false]);
  });
  it("changes nothing else: with the same supplier the signature stays good", () => {
    const tx = signed();
    const same = withOtherAccount(tx, supplier.publicKey(), supplier.publicKey());
    expect(toHex(same.hash())).toBe(toHex(tx.hash()));
    expect(signedBy(company, same)).toBe(true);
  });
  it("is sent in a transaction the platform really signed: only the company's signature is wrong", () => {
    const bump = sponsored(withOtherAccount(signed(), supplier.publicKey(), thief.publicKey()), platform);
    expect(bump).toBeInstanceOf(FeeBumpTransaction);
    expect(signedBy(platform, bump)).toBe(true);
  });
});

describe("what the network says of a signature", () => {
  type Answer = Parameters<typeof signatureRefusal>[0];
  const answer = (status: string, type?: string) => ({ status, errorResult: type && { result: { type } } }) as unknown as Answer;
  /** The platform's envelope is good, the transaction inside is not. */
  const inside = (type: string) =>
    ({ status: "ERROR", errorResult: { result: { type: "txFeeBumpInnerFailed", value: { result: { result: { type } } } } } }) as unknown as Answer;

  it("is a refusal, or nothing when it takes the transaction", () => {
    expect(signatureRefusal(inside(BAD_SIGNATURE))).toBe(BAD_SIGNATURE);
    expect(signatureRefusal(answer("ERROR", BAD_SIGNATURE))).toBe(BAD_SIGNATURE);
    expect(signatureRefusal(answer("PENDING"))).toBeUndefined();
  });
  it("is unknown when it stops the transaction for another reason", () => {
    expect(() => signatureRefusal(inside("txBadSeq"))).toThrow(/before it looked at the signature \(txBadSeq\)/);
    expect(() => signatureRefusal(answer("ERROR", "txInsufficientBalance"))).toThrow(/txInsufficientBalance/);
    expect(() => signatureRefusal(answer("TRY_AGAIN_LATER"))).toThrow(/TRY_AGAIN_LATER/);
  });
});

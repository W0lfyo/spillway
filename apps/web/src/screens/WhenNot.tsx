import { Part } from "../components/ui.tsx";
import { formatBps } from "../lib/format.ts";
import { useApp } from "../state/app.tsx";

/** Says plainly when the issuer is the better way out. */
export function WhenNot() {
  const { fund, vault } = useApp();
  const fee = vault.data?.params?.fee_bps;
  return (
    <Part title="When not to use it">
      <p className="text">
        {fund.kind === "spiko" ? (
          <>
            The {fee === undefined ? "" : `${formatBps(fee)} `}fee is about {fund.feeDays} days of this fund's yield. If the supplier can wait
            until the next business day, redeem with the issuer and pay from your bank: it costs less. So may an overdraft, for a company
            that has one. This is for payments that cannot wait, and for suppliers paid in stablecoin.
          </>
        ) : (
          <>If you can wait one business day, redeem with the issuer: there is no vault fee. Spillway is for cash that cannot wait.</>
        )}
      </p>
    </Part>
  );
}

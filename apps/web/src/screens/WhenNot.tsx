import { Part } from "../components/ui.tsx";
import { useApp } from "../state/app.tsx";

/** Says plainly when the issuer is the better way out. */
export function WhenNot() {
  const { fund } = useApp();
  return (
    <Part title="When not to use it">
      <p className="text">
        {fund.kind === "spiko" ? (
          <>
            The 0.20% fee is about 26 days of this fund's yield. If the supplier can wait one business day, redeem with the issuer and
            pay from your bank: it costs less. This is for payments that cannot wait, and for suppliers paid in stablecoin.
          </>
        ) : (
          <>If you can wait one business day, redeem with the issuer: there is no vault fee. Spillway is for cash that cannot wait.</>
        )}
      </p>
    </Part>
  );
}

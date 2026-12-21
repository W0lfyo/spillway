import { Header } from "./components/Header.tsx";
import { Toasts } from "./components/ui.tsx";
import { REPO_URL } from "./config.ts";
import { ExitScreen } from "./screens/ExitScreen.tsx";
import { HomeScreen } from "./screens/HomeScreen.tsx";
import { LiquidityScreen } from "./screens/LiquidityScreen.tsx";
import { VaultScreen } from "./screens/VaultScreen.tsx";
import { AppProvider } from "./state/app.tsx";
import { useRoute } from "./state/route.ts";

export function App() {
  const route = useRoute();
  return (
    <AppProvider>
      <Header route={route} />
      <main>
        <div className="banner">
          Testnet demo. The Spillway vault is the product and runs for real on Stellar testnet. The fund (dOVN), its KYC
          registry, its NAV feeds, its redemption desk and the tUSD stablecoin are simulated by our own contracts, because no
          tokenized money-market fund exists on testnet.
        </div>
        {route === "home" && <HomeScreen />}
        {route === "exit" && <ExitScreen />}
        {route === "lp" && <LiquidityScreen />}
        {route === "vault" && <VaultScreen />}
        <footer className="bottom">
          Spillway · built for Stellar Hacks: Full Orbit ·{" "}
          <a href={REPO_URL} target="_blank" rel="noreferrer">
            source on GitHub
          </a>{" "}
          · MIT
        </footer>
      </main>
      <Toasts />
    </AppProvider>
  );
}

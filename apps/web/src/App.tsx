import { Fragment } from "react";
import { FundSwitch } from "./components/FundSwitch.tsx";
import { Header } from "./components/Header.tsx";
import { Toasts } from "./components/ui.tsx";
import { REPO_URL } from "./config.ts";
import { ExitScreen } from "./screens/ExitScreen.tsx";
import { HomeScreen } from "./screens/HomeScreen.tsx";
import { LiquidityScreen } from "./screens/LiquidityScreen.tsx";
import { PayScreen } from "./screens/PayScreen.tsx";
import { VaultScreen } from "./screens/VaultScreen.tsx";
import { AppProvider } from "./state/app.tsx";
import { useLocation } from "./state/route.ts";

export function App() {
  const { route, fund } = useLocation();
  return (
    <AppProvider fund={fund}>
      <Header route={route} />
      <main>
        {/* The home page says what Spillway is before it offers a choice of fund. */}
        {route !== "home" && <FundSwitch route={route} />}
        {/* A new fund starts every screen afresh: no amount or quote is carried over. */}
        <Fragment key={fund.key}>
          {route === "home" && <HomeScreen />}
          {route === "exit" && <ExitScreen />}
          {route === "pay" && <PayScreen />}
          {route === "lp" && <LiquidityScreen />}
          {route === "vault" && <VaultScreen />}
        </Fragment>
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

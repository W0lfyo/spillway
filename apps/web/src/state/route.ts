import { useEffect, useState } from "react";

export type Route = "home" | "exit" | "lp" | "vault";

const ROUTES: readonly Route[] = ["home", "exit", "lp", "vault"];

function current(): Route {
  const name = window.location.hash.replace(/^#\/?/, "");
  return (ROUTES as readonly string[]).includes(name) ? (name as Route) : "home";
}

/** The screen named by the URL hash (`#/exit`, `#/lp`, `#/vault`), so links work on static hosting. */
export function useRoute(): Route {
  const [route, setRoute] = useState<Route>(current);
  useEffect(() => {
    const onChange = (): void => {
      setRoute(current());
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  return route;
}

export const href = (route: Route): string => (route === "home" ? "#/" : `#/${route}`);

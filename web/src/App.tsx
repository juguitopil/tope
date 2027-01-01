import { useEffect, useMemo, useState } from "react";
import { type ActionLink, decodeLink } from "./core/link";
import { CreatePage } from "./ui/CreatePage";
import { HomePage } from "./ui/HomePage";
import { OpenPage } from "./ui/OpenPage";
import { messageOf, shorten } from "./ui/parts";
import { hasDemoWallet, openDemoWallet, openVarialWallet, type Wallet } from "./wallet/wallets";

type Route =
  | { page: "home" }
  | { page: "create" }
  | { page: "open"; link: ActionLink }
  | { page: "broken"; message: string };

function routeOf(hash: string): Route {
  try {
    const link = decodeLink(hash);
    if (link) return { page: "open", link };
  } catch (error) {
    return { page: "broken", message: messageOf(error) };
  }
  return { page: hash === "#create" ? "create" : "home" };
}

export function App() {
  const [hash, setHash] = useState(location.hash);
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [walletError, setWalletError] = useState("");
  const route = useMemo(() => routeOf(hash), [hash]);

  async function connect(kind: Wallet["kind"]) {
    setConnecting(true);
    setWalletError("");
    try {
      setWallet(await (kind === "demo" ? openDemoWallet() : openVarialWallet()));
    } catch (error) {
      setWalletError(messageOf(error));
    } finally {
      setConnecting(false);
    }
  }

  useEffect(() => {
    const follow = () => {
      setHash(location.hash);
      scrollTo(0, 0);
    };
    addEventListener("hashchange", follow);
    if (hasDemoWallet()) void connect("demo");
    return () => removeEventListener("hashchange", follow);
  }, []);

  useEffect(() => {
    const titles = { home: "Tope", create: "Make a link · Tope", broken: "Broken link · Tope" };
    document.title = route.page === "open" ? `${route.link.title} · Tope` : titles[route.page];
  }, [route]);

  return (
    <>
      <nav>
        <a href="#" className="brand" aria-label="Tope, home">
          <img src="./mark.svg" alt="" width="30" height="30" />
          Tope
        </a>
        <span className="nav-end">
          {wallet && (
            <span className="wallet" title={wallet.address}>
              {wallet.kind === "demo" ? "Demo wallet" : "Varial"} {shorten(wallet.address)}
            </span>
          )}
          {route.page !== "create" && <a href="#create">Make a link</a>}
        </span>
      </nav>
      {walletError && (
        <p className="notice bad wallet-error" role="alert">
          {walletError}
        </p>
      )}
      {route.page === "home" && <HomePage />}
      {route.page === "create" && <CreatePage />}
      {route.page === "open" && (
        <OpenPage key={hash} link={route.link} wallet={wallet} onConnect={connect} connecting={connecting} />
      )}
      {route.page === "broken" && (
        <main className="create">
          <h1>{route.message}</h1>
          <p>Ask for it again, and copy the whole address this time.</p>
          <a className="button" href="#">
            Go home
          </a>
        </main>
      )}
    </>
  );
}

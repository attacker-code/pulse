import "./polyfills";
import React from "react";
import ReactDOM from "react-dom/client";
import { ConnectionProvider, WalletProvider } from "@solana/wallet-adapter-react";
import { WalletModalProvider } from "@solana/wallet-adapter-react-ui";
import { PhantomWalletAdapter } from "@solana/wallet-adapter-phantom";
import { SolflareWalletAdapter } from "@solana/wallet-adapter-solflare";
import { UnsafeBurnerWalletAdapter } from "@solana/wallet-adapter-unsafe-burner";
import "@solana/wallet-adapter-react-ui/styles.css";
import "./styles.css";
import App from "./App";

const RAW_RPC = (import.meta as any).env?.VITE_RPC_URL || "https://api.devnet.solana.com";
// A relative endpoint means "go through our server's JSON-RPC proxy", which
// keeps the Helius API key out of the browser bundle.
const RPC = RAW_RPC.startsWith("/") ? `${window.location.origin}${RAW_RPC}` : RAW_RPC;

const wallets = [new PhantomWalletAdapter(), new SolflareWalletAdapter()];

// Dev/demo burner wallet: `?burner=1` enables a local keypair so anyone (and
// automated tests) can try the full flow without installing an extension.
const params = new URLSearchParams(window.location.search);
if (params.has("burner") || (import.meta as any).env?.VITE_ENABLE_BURNER === "1") {
  wallets.push(new UnsafeBurnerWalletAdapter() as any);
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <ConnectionProvider endpoint={RPC}>
      <WalletProvider wallets={wallets} autoConnect>
        <WalletModalProvider>
          <App rpcUrl={RPC} />
        </WalletModalProvider>
      </WalletProvider>
    </ConnectionProvider>
  </React.StrictMode>,
);

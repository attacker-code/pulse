import React, { useCallback, useEffect, useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { WalletMultiButton } from "@solana/wallet-adapter-react-ui";
import { api, type AppConfig } from "../lib/api";
import { detectTokenProgram, readUsdcBalance } from "../lib/client";
import { Pill } from "./ui";

export function WalletBar({
  config,
  onToast,
  refreshKey,
}: {
  config: AppConfig | null;
  onToast: (m: string, tone?: "default" | "error") => void;
  refreshKey: number;
}) {
  const { connection } = useConnection();
  const { publicKey, connected, wallet } = useWallet();
  const [balance, setBalance] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!publicKey || !config) return setBalance(null);
    try {
      const program = await detectTokenProgram(connection, config.collateralMint);
      setBalance(await readUsdcBalance(connection, publicKey, config.collateralMint, program));
    } catch {
      setBalance(null);
    }
  }, [publicKey, config, connection]);

  useEffect(() => {
    void load();
    const t = setInterval(() => void load(), 12_000);
    return () => clearInterval(t);
  }, [load, refreshKey]);

  useEffect(() => {
    if (connected && publicKey) {
      onToast(`Wallet connected · ${publicKey.toBase58().slice(0, 4)}…${publicKey.toBase58().slice(-4)} · devnet`);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connected, publicKey?.toBase58()]);

  async function faucet() {
    if (!publicKey || !config) return;
    setBusy(true);
    try {
      const r = await api.faucet(publicKey.toBase58());
      onToast(`+${r.amountUsdc} mUSDC recibidos · ${r.signature.slice(0, 8)}…`);
      setTimeout(() => void load(), 1500);
    } catch (e) {
      onToast((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex items-center gap-2">
      {connected && (
        <div className="flex items-center gap-2 rounded-full border border-line bg-panel px-3 py-1.5">
          <span className="num text-xs text-white">
            {balance === null ? "—" : balance.toLocaleString(undefined, { maximumFractionDigits: 2 })}
          </span>
          <span className="text-[10px] uppercase tracking-wider text-dim">mUSDC</span>
          <button
            onClick={faucet}
            disabled={busy}
            title="Get 25 test USDC"
            className="ml-1 rounded-full bg-lime px-2.5 py-0.5 text-[10px] font-bold text-ink hover:bg-lime/90 disabled:opacity-50"
          >
            {busy ? "…" : "+25"}
          </button>
        </div>
      )}
      {config && (
        <Pill tone={config.cluster === "mainnet" ? "no" : "lime"} className="hidden sm:inline-flex">
          {config.cluster}
        </Pill>
      )}
      <WalletMultiButton />
    </div>
  );
}

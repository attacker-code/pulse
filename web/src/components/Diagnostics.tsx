import React, { useEffect, useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";

/**
 * Tiny, always-available diagnostics strip. It answers the three questions
 * that matter when "the wallet does nothing": is the RPC reachable from this
 * browser, is the adapter actually connected, and which address is it using.
 */
export function Diagnostics({ cluster }: { cluster?: string }) {
  const { connection } = useConnection();
  const { publicKey, connected, wallet } = useWallet();
  const [slot, setSlot] = useState<number | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    const ping = async () => {
      try {
        const s = await connection.getSlot("confirmed");
        if (alive) {
          setSlot(s);
          setErr(null);
        }
      } catch (e) {
        if (alive) setErr((e as Error).message.slice(0, 90));
      }
    };
    void ping();
    const t = setInterval(ping, 20_000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [connection]);

  return (
    <details className="mt-4 text-[10px] text-dim">
      <summary className="cursor-pointer select-none hover:text-mute">diagnostics</summary>
      <div className="mt-2 grid gap-1 sm:grid-cols-2">
        <div>
          rpc:{" "}
          {err ? (
            <span className="text-no">error — {err}</span>
          ) : slot ? (
            <span className="text-yes">ok · slot {slot}</span>
          ) : (
            <span>checking…</span>
          )}
        </div>
        <div>cluster: <span className="text-mute">{cluster || "?"}</span></div>
        <div>wallet: <span className="text-mute">{wallet?.adapter.name || "none"}</span></div>
        <div>connected: <span className={connected ? "text-yes" : "text-mute"}>{String(connected)}</span></div>
        <div className="sm:col-span-2">
          address: <span className="num text-mute">{publicKey?.toBase58() || "—"}</span>
        </div>
      </div>
    </details>
  );
}

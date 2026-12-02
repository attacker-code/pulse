import React, { useEffect, useMemo, useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { PublicKey } from "@solana/web3.js";
import type { RoundView, Side, PositionView } from "@shared/types";
import { usd } from "@shared/format";
import { api, type AppConfig } from "../lib/api";import {
  friendlyError,
  makePmClient,
  quote,
  readUsdcBalance,
  detectTokenProgram,
  simulateSwapOut,
  buyOutcome,
  sellOutcome,
  claimWinnings,
} from "../lib/client";
import { ProbBar } from "./ui";

export function TradePanel({
  round,
  config,
  position,
  onDone,
  onToast,
}: {
  round: RoundView;
  config: AppConfig;
  position?: PositionView;
  onDone: () => void;
  onToast: (m: string, tone?: "default" | "error") => void;
}) {
  const { connection } = useConnection();
  const wallet = useWallet();
  const { setVisible } = useWalletModal();
  const [amount, setAmount] = useState("1");
  const [side, setSide] = useState<Side>("yes");
  const [busy, setBusy] = useState<null | "buy" | "claim" | "sell">(null);
  const [simOut, setSimOut] = useState<number | null>(null);
  const [simBusy, setSimBusy] = useState(false);
  const [faucetBusy, setFaucetBusy] = useState(false);

  const amt = Math.max(0, Number(amount) || 0);
  const q = useMemo(
    () => quote(round.reserveYes, round.reserveNo, round.lEff, amt, side),
    [round.reserveYes, round.reserveNo, round.lEff, amt, side],
  );
  const price = side === "yes" ? round.priceYes : 1 - round.priceYes;
  const out = simOut ?? q.out * 0.92;
  const avgCents = out > 0 ? Math.round((amt / out) * 100) : Math.round(price * 100);
  const open = round.status === "open";

  // Exact quote: simulate the real instruction against current chain state.
  useEffect(() => {
    if (!open || amt <= 0 || !wallet.publicKey || round.lEff <= 0) {
      setSimOut(null);
      return;
    }
    let alive = true;
    setSimBusy(true);
    const t = setTimeout(async () => {
      try {
        const client = makePmClient(connection, wallet as any, config.programId, config.collateralMint);
        const outMint = new PublicKey(side === "yes" ? round.yesMint : round.noMint);
        const v = await simulateSwapOut(
          connection,
          client,
          new PublicKey(round.marketPda),
          side === "yes" ? "usdcToYes" : "usdcToNo",
          Math.round(amt * 1e6),
          wallet.publicKey!,
          round.yesMint,
          round.noMint,
          outMint,
        );
        if (alive) setSimOut(v);
      } finally {
        if (alive) setSimBusy(false);
      }
    }, 400);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [amt, side, open, round.marketPda, round.lEff, round.yesMint, round.noMint, wallet.publicKey, connection, config]);

  async function getFunds() {
    if (!wallet.publicKey) {
      setVisible(true);
      return;
    }
    setFaucetBusy(true);
    try {
      const r = await api.faucet(wallet.publicKey.toBase58());
      onToast(`+${r.amountUsdc} mUSDC${(r as any).sol ? " + 0.05 SOL" : ""} · ${r.signature.slice(0, 8)}…`);
      onDone();
    } catch (e) {
      onToast((e as Error).message, "error");
    } finally {
      setFaucetBusy(false);
    }
  }

  async function buy() {
    if (!wallet.publicKey) {
      setVisible(true);
      return;
    }
    if (!wallet.signTransaction) return onToast("This wallet cannot sign transactions", "error");
    if (amt <= 0) return onToast("Enter an amount", "error");
    if (round.lEff <= 0) return onToast("Round is initializing — try in a few seconds", "error");
    const secondsLeft = round.endTs - Math.floor(Date.now() / 1000);
    if (secondsLeft < 45) return onToast("This round is closing — try the next one", "error");
    if (q.impact > 0.25) return onToast("Size too large for this pool — reduce the amount", "error");
    setBusy("buy");
    try {
      const program = await detectTokenProgram(connection, config.collateralMint);
      const bal = await readUsdcBalance(connection, wallet.publicKey, config.collateralMint, program);
      if (bal < amt) {
        onToast("Not enough mUSDC — tap + to get test funds", "error");
        setBusy(null);
        return;
      }
      const client = makePmClient(connection, wallet as any, config.programId, config.collateralMint);
      // Market order: the pm-AMM's liquidity decays with sqrt(T-t), so a fixed
      // minOut is systematically too tight. The UI caps impact at 25% instead.
      const sig = await buyOutcome(connection, wallet as any, client, round, side, amt, 0);
      onToast(`Filled ${side.toUpperCase()} · ${sig.slice(0, 8)}…`);
      onDone();
    } catch (e) {
      const err = e as any;
      console.error("[pulse] buy failed:", err?.message, "\nLOGS:\n", (err?.logs || []).join("\n"));
      onToast(friendlyError(e), "error");
    } finally {
      setBusy(null);
    }
  }

  async function claim() {
    if (!wallet.publicKey) return;
    setBusy("claim");
    try {
      const client = makePmClient(connection, wallet as any, config.programId, config.collateralMint);
      const sig = await claimWinnings(connection, wallet as any, client, round.marketPda);
      onToast(`Claimed · ${sig.slice(0, 8)}…`);
      onDone();
    } catch (e) {
      onToast(friendlyError(e), "error");
    } finally {
      setBusy(null);
    }
  }

  async function sell(s: Side) {
    if (!wallet.publicKey) return;
    const held = s === "yes" ? position?.yes || 0 : position?.no || 0;
    if (held <= 0) return;
    setBusy("sell");
    try {
      const client = makePmClient(connection, wallet as any, config.programId, config.collateralMint);
      const raw = Math.floor(held * 1e6);
      const floor = Math.floor(held * (s === "yes" ? round.priceYes : 1 - round.priceYes) * 1e6 * 0.95);
      const sig = await sellOutcome(connection, wallet as any, client, round, s, held, floor);
      onToast(`Sold ${s.toUpperCase()} · ${sig.slice(0, 8)}…`);
      onDone();
    } catch (e) {
      onToast(friendlyError(e), "error");
    } finally {
      setBusy(null);
    }
  }

  if (!open) {
    const won =
      round.resolution &&
      position &&
      ((round.resolution.side === "yes" && position.yes > 0) || (round.resolution.side === "no" && position.no > 0));
    return (
      <div className="rounded-xl border border-line bg-panel2/60 p-4">
        <div className="flex items-center justify-between">
          <span className="text-xs uppercase tracking-widest text-dim">
            {round.status === "resolved" ? "Settled" : "Settling…"}
          </span>
          {round.resolution && (
            <span className={`num text-sm font-semibold ${round.resolution.side === "yes" ? "text-yes" : "text-no"}`}>
              {round.resolution.side.toUpperCase()} · {usd(round.resolution.price)}
            </span>
          )}
        </div>
        {position && (position.yes > 0 || position.no > 0) && (
          <div className="mt-3 flex items-center justify-between rounded-lg bg-ink/60 px-3 py-2">
            <div className="num text-xs text-mute">
              You hold {position.yes > 0 ? `${position.yes.toFixed(2)} YES` : ""}
              {position.yes > 0 && position.no > 0 ? " · " : ""}
              {position.no > 0 ? `${position.no.toFixed(2)} NO` : ""}
            </div>
            {won && (
              <button
                onClick={claim}
                disabled={busy === "claim"}
                className="rounded-full bg-lime px-3 py-1 text-[11px] font-bold text-ink hover:bg-lime/90 disabled:opacity-50"
              >
                {busy === "claim" ? "Claiming…" : `Claim ${position.winningsUsdc.toFixed(2)}`}
              </button>
            )}
          </div>
        )}
        <p className="mt-3 text-[11px] leading-relaxed text-dim">
          Winning tokens redeem for 1 mUSDC each. Losing tokens expire worthless.
          {round.resolution ? " This round is final." : " Settlement is in progress."}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2">
        <button
          onClick={() => setSide("yes")}
          className={`rounded-xl border px-3 py-2.5 text-left transition ${
            side === "yes" ? "border-yes/60 bg-yes/10" : "border-line bg-panel2/50 hover:border-line2"
          }`}
        >
          <div className="text-[10px] uppercase tracking-widest text-mute">Yes</div>
          <div className="num text-xl font-semibold text-yes">{Math.round(round.priceYes * 100)}¢</div>
        </button>
        <button
          onClick={() => setSide("no")}
          className={`rounded-xl border px-3 py-2.5 text-left transition ${
            side === "no" ? "border-no/60 bg-no/10" : "border-line bg-panel2/50 hover:border-line2"
          }`}
        >
          <div className="text-[10px] uppercase tracking-widest text-mute">No</div>
          <div className="num text-xl font-semibold text-no">{100 - Math.round(round.priceYes * 100)}¢</div>
        </button>
      </div>

      <div className="rounded-xl border border-line bg-panel2/40 p-3">
        <div className="flex items-center justify-between">
          <span className="text-[10px] uppercase tracking-widest text-dim">Amount</span>
          <span className="text-[10px] text-dim">mUSDC</span>
        </div>
        <div className="mt-1 flex items-baseline gap-2">
          <input
            value={amount}
            onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))}
            inputMode="decimal"
            className="num w-full bg-transparent text-2xl font-semibold text-white outline-none placeholder:text-dim"
            placeholder="5"
          />
          <span className="text-sm text-dim">USDC</span>
        </div>
        <div className="mt-2 flex gap-1.5">
          {[0.5, 1, 2, 5].map((v) => (
            <button
              key={v}
              onClick={() => setAmount(String(v))}
              className="rounded-md border border-line px-2 py-1 text-[11px] text-mute hover:border-line2 hover:text-white"
            >
              ${v}
            </button>
          ))}
          <button
            onClick={() => setAmount(amount)}
            className="ml-auto rounded-md px-2 py-1 text-[11px] text-dim"
          >
            fee 2%
          </button>
        </div>
      </div>

      <div className="flex items-center justify-between gap-3 px-1 text-[11px]">
        <span className="shrink-0 text-dim">Quote</span>
        <span className="num text-right text-mute">
          {simBusy
            ? "quoting…"
            : simOut != null
              ? `≈ ${out.toFixed(2)} ${side.toUpperCase()} @ ${avgCents}¢`
              : wallet.publicKey
                ? `${Math.round(price * 100)}¢ · quoting…`
                : `${Math.round(price * 100)}¢ · connect for quote`}
          {!simBusy && q.impact > 0.002 ? ` · ${(q.impact * 100).toFixed(1)}% impact` : ""}
        </span>
      </div>

      <div className="text-center text-[10px] text-dim">
        market order · fills at the AMM price · 2% fee
      </div>

      <button
        onClick={getFunds}
        disabled={faucetBusy}
        className="w-full text-center text-[11px] text-lime/90 underline decoration-lime/30 underline-offset-2 hover:text-lime disabled:opacity-50"
      >
        {faucetBusy ? "sending test funds…" : "Need test funds? Get 25 mUSDC (+ SOL for fees)"}
      </button>

      <button
        onClick={buy}
        disabled={busy !== null || amt <= 0}
        className={`w-full rounded-xl py-3 text-sm font-bold transition disabled:opacity-40 ${
          side === "yes" ? "bg-yes text-ink hover:bg-yes/90" : "bg-no text-ink hover:bg-no/90"
        }`}
      >
        {busy === "buy"
          ? "Confirming…"
          : !wallet.publicKey
            ? "Connect wallet to trade"
            : `Buy ${side.toUpperCase()} · ${usd(amt)}`}
      </button>

      {position && (position.yes > 0 || position.no > 0) && (
        <div className="flex items-center justify-between rounded-xl border border-line bg-panel2/40 px-3 py-2">
          <div className="num text-[11px] text-mute">
            {position.yes > 0 && <span className="text-yes">{position.yes.toFixed(2)} YES</span>}
            {position.yes > 0 && position.no > 0 && <span className="text-dim"> · </span>}
            {position.no > 0 && <span className="text-no">{position.no.toFixed(2)} NO</span>}
          </div>
          <div className="flex gap-1.5">
            {position.yes > 0 && (
              <button
                onClick={() => sell("yes")}
                disabled={busy !== null}
                className="rounded-md border border-line2 px-2 py-1 text-[10px] text-mute hover:text-white"
              >
                Sell YES
              </button>
            )}
            {position.no > 0 && (
              <button
                onClick={() => sell("no")}
                disabled={busy !== null}
                className="rounded-md border border-line2 px-2 py-1 text-[10px] text-mute hover:text-white"
              >
                Sell NO
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

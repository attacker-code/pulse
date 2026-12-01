import React from "react";
import type { RoundView, PositionView } from "@shared/types";
import { usd, cents } from "@shared/format";
import { utcLabel } from "@shared/rounds";
import { countdown } from "@shared/rounds";
import type { AppConfig } from "../lib/api";
import { ProbBar, Pill, Sparkline } from "./ui";
import { TradePanel } from "./TradePanel";

function StatusPill({ r }: { r: RoundView }) {
  if (r.status === "open")
    return (
      <Pill tone="lime">
        <span className="h-1.5 w-1.5 rounded-full bg-lime live-dot" /> live
      </Pill>
    );
  if (r.status === "resolved") return <Pill tone={r.resolution?.side === "yes" ? "yes" : "no"}>settled</Pill>;
  if (r.status === "closed") return <Pill>Settling</Pill>;
  return <Pill tone="dim">Scheduled</Pill>;
}

export function LiveRound({
  round,
  config,
  position,
  now,
  onDone,
  onToast,
}: {
  round: RoundView;
  config: AppConfig;
  position?: PositionView;
  now: number;
  onDone: () => void;
  onToast: (m: string, tone?: "default" | "error") => void;
}) {
  const left = round.endTs - now;
  const { yes, no } = cents(round.priceYes);
  const hist = round.priceHistory || [];

  return (
    <section className="panel relative overflow-hidden p-5 sm:p-6">
      <div className="pointer-events-none absolute -right-24 -top-24 h-56 w-56 rounded-full bg-lime/10 blur-3xl" />
      <div className="relative flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <StatusPill r={round} />
          <span className="num text-[11px] text-dim">#{round.roundId}</span>
        </div>
        <div className="flex items-baseline gap-2">
          <span className="text-[10px] uppercase tracking-[0.16em] text-dim">{left > 0 ? "closes in" : "closed"}</span>
          <span className={`num text-lg font-semibold ${left < 60 && left > 0 ? "text-no" : "text-white"}`}>
            {left > 0 ? countdown(left) : "00:00"}
          </span>
        </div>
      </div>

      <h2 className="relative mt-4 text-[26px] font-semibold leading-tight tracking-tight sm:text-[32px]">
        SOL &gt; ${round.strikeUsd.toFixed(0)}{" "}
        <span className="text-mute">at {utcLabel(round.endTs)}</span>
      </h2>

      <div className="relative mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-dim">
        <span>
          spot <span className="num text-mute">{round.spotUsd ? usd(round.spotUsd) : "—"}</span>
        </span>
        <span>·</span>
        {round.resolution ? (
          <span>
            settled <span className="num text-white">{usd(round.resolution.price)}</span>
          </span>
        ) : (
          <span>
            pool <span className="num text-mute">{usd(round.poolUsdc)}</span>
          </span>
        )}
        <span>·</span>
        <span>
          seed <span className="num text-mute">{usd(round.seedUsdc)}</span>
        </span>
        <span>·</span>
        <span className="text-mute">settled from a 1-minute candle close</span>
      </div>

      <div className="relative mt-5 grid gap-5 sm:grid-cols-[1.05fr_1fr]">
        <div>
          <div className="flex items-end justify-between">
            <div>
              <div className="text-[10px] uppercase tracking-[0.18em] text-dim">YES probability</div>
              <div className="num mt-1 text-[56px] font-semibold leading-none tracking-tighter">{yes}%</div>
            </div>
            <div className="text-right">
              <div className="num text-sm text-yes">{yes}¢</div>
              <div className="num text-sm text-no">{no}¢</div>
            </div>
          </div>
          <div className="mt-4">
            <ProbBar p={round.priceYes} />
          </div>
          <div className="mt-3 h-[52px]">
            <Sparkline points={hist} height={52} color={round.priceYes >= 0.5 ? "#4ade80" : "#ff6b6b"} />
          </div>
          <div className="mt-1 flex justify-between text-[10px] text-dim">
            <span>opened {utcLabel(round.startTs)}</span>
            <span>{hist.length > 1 ? `${hist.length} samples` : "live"}</span>
          </div>
        </div>

        <TradePanel round={round} config={config} position={position} onDone={onDone} onToast={onToast} />
      </div>

      {round.resolution && (
        <div className="relative mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-line bg-ink/50 px-3 py-2 text-[11px] text-dim">
          <span className="uppercase tracking-widest text-dim">settlement</span>
          <span className="num text-white">{usd(round.resolution.price)}</span>
          <span>
            candle {utcLabel(round.resolution.candleOpen)}–{utcLabel(round.resolution.candleOpen + 60)}
          </span>
          <span className="text-mute">{round.resolution.source}</span>
          <a
            className="underline decoration-line2 underline-offset-2 hover:text-white"
            href={`https://api.exchange.coinbase.com/products/SOL-USD/candles?granularity=60&start=${new Date(
              round.resolution.candleOpen * 1000,
            ).toISOString()}&end=${new Date((round.resolution.candleOpen + 60) * 1000).toISOString()}`}
            target="_blank"
            rel="noreferrer"
          >
            verify candle ↗
          </a>
          <a
            className="underline decoration-line2 underline-offset-2 hover:text-white"
            href={`https://solscan.io/tx/${round.resolution.txSig}?cluster=devnet`}
            target="_blank"
            rel="noreferrer"
          >
            resolve tx ↗
          </a>
        </div>
      )}
    </section>
  );
}

export function RoundCard({ r, onOpen }: { r: RoundView; onOpen: () => void }) {
  const { yes } = cents(r.priceYes);
  const tone = r.resolution?.side === "yes" ? "text-yes" : r.resolution?.side === "no" ? "text-no" : "text-mute";
  return (
    <button
      onClick={onOpen}
      className="group w-full rounded-xl border border-line bg-panel p-3.5 text-left transition hover:border-line2 hover:bg-panel2/60"
    >
      <div className="flex items-center justify-between">
        <span className="num text-[11px] text-dim">{utcLabel(r.endTs)}</span>
        {r.resolution ? (
          <span className={`num text-[11px] font-semibold ${tone}`}>{r.resolution.side.toUpperCase()}</span>
        ) : (
          <span className="text-[10px] uppercase tracking-widest text-dim">{r.status}</span>
        )}
      </div>
      <div className="mt-2 flex items-baseline justify-between">
        <span className="text-sm text-white">SOL &gt; ${r.strikeUsd}</span>
        <span className="num text-sm text-mute">{yes}%</span>
      </div>
      <div className="mt-2.5">
        <ProbBar p={r.priceYes} />
      </div>
      <div className="mt-2 flex items-center justify-between text-[10px] text-dim">
        {r.resolution ? (
          <span className="num">settled {usd(r.resolution.price)}</span>
        ) : (
          <span className="num">pool {usd(r.poolUsdc)}</span>
        )}
        {r.resolution ? (
          <span className="text-dim">{utcLabel(r.endTs)}</span>
        ) : (
          <span>{r.secondsLeft > 0 ? countdown(r.secondsLeft) : "closed"}</span>
        )}
      </div>
    </button>
  );
}

import React from "react";
import type { PositionView, RoundView, Stats, TraderStats } from "@shared/types";
import { shortAddr, usd, usdCompact, timeAgo } from "@shared/format";
import { utcLabel } from "@shared/rounds";
import { Panel } from "./Panel";
import { Pill, Stat } from "./ui";
import { Diagnostics } from "./Diagnostics";

export function StatsBar({ stats, nextRoundAt, now }: { stats: Stats | null; nextRoundAt: number | null; now: number }) {
  const nextIn = nextRoundAt ? Math.max(0, nextRoundAt - now) : null;
  return (
    <div className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4">
      <Stat label="Rounds opened" value={stats ? stats.rounds.toString() : "—"} />
      <Stat label="Volume" value={stats ? usdCompact(stats.volumeUsdc) : "—"} hint="indexed from chain" />
      <Stat label="Traders" value={stats ? stats.traders.toString() : "—"} />
      <Stat
        label="Next round"
        value={nextIn === null ? "—" : `${Math.floor(nextIn / 60)}:${String(nextIn % 60).padStart(2, "0")}`}
        hint="new strike every 15m"
      />
    </div>
  );
}

export function PositionsPanel({
  positions,
  rounds,
  onOpen,
}: {
  positions: PositionView[];
  rounds: RoundView[];
  onOpen: (id: number) => void;
}) {
  const byId = new Map(rounds.map((r) => [r.roundId, r]));
  const rows = positions.filter((p) => byId.has(p.roundId));
  return (
    <Panel
      title="Your positions"
      right={<span className="text-[11px] text-dim">{rows.length} open</span>}
    >
      {rows.length === 0 ? (
        <p className="py-6 text-center text-xs text-dim">No positions yet. Buy YES or NO on a live round.</p>
      ) : (
        <div className="divide-y divide-line">
          {rows.map((p) => {
            const r = byId.get(p.roundId)!;
            return (
              <button
                key={p.roundId}
                onClick={() => onOpen(p.roundId)}
                className="flex w-full items-center justify-between py-2.5 text-left hover:opacity-80"
              >
                <div>
                  <div className="text-xs text-white">
                    SOL &gt; ${r.strikeUsd} <span className="text-dim">· {utcLabel(r.endTs)}</span>
                  </div>
                  <div className="num mt-0.5 text-[11px]">
                    {p.yes > 0 && <span className="text-yes">{p.yes.toFixed(2)} YES</span>}
                    {p.yes > 0 && p.no > 0 && <span className="text-dim"> · </span>}
                    {p.no > 0 && <span className="text-no">{p.no.toFixed(2)} NO</span>}
                  </div>
                </div>
                <div className="text-right">
                  {p.claimable ? (
                    <Pill tone={p.winningsUsdc > 0 ? "lime" : "default"}>
                      {p.winningsUsdc > 0 ? `claim ${p.winningsUsdc.toFixed(2)}` : "lost"}
                    </Pill>
                  ) : (
                    <span className="text-[10px] uppercase tracking-widest text-dim">open</span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </Panel>
  );
}

export function Leaderboard({ traders }: { traders: TraderStats[] }) {
  return (
    <Panel title="Leaderboard" right={<span className="text-[11px] text-dim">by volume</span>}>
      {traders.length === 0 ? (
        <p className="py-6 text-center text-xs text-dim">Be the first trader on Pulse.</p>
      ) : (
        <div className="space-y-0.5">
          <div className="grid grid-cols-[24px_1fr_70px_60px] gap-2 pb-2 text-[10px] uppercase tracking-widest text-dim">
            <span>#</span>
            <span>wallet</span>
            <span className="text-right">vol</span>
            <span className="text-right">trades</span>
          </div>
          {traders.map((t, i) => (
            <div
              key={t.wallet}
              className="grid grid-cols-[24px_1fr_70px_60px] items-center gap-2 rounded-md py-1.5 text-xs hover:bg-panel2/60"
            >
              <span className={`num ${i < 3 ? "text-lime" : "text-dim"}`}>{i + 1}</span>
              <span className="num text-mute">{shortAddr(t.wallet, 5)}</span>
              <span className="num text-right text-white">{usd(t.volumeUsdc)}</span>
              <span className="num text-right text-dim">{t.trades}</span>
            </div>
          ))}
        </div>
      )}
    </Panel>
  );
}

export function HowItWorks() {
  const steps = [
    {
      n: "01",
      t: "A new strike every 15 minutes",
      d: "At :00, :15, :30 and :45 UTC a fresh market opens: will SOL be above the strike when the round closes?",
    },
    {
      n: "02",
      t: "Trade YES or NO, instantly",
      d: "Prices come from the pm-AMM, a prediction-market AMM whose liquidity losses stay uniform in price and time. No order book, no market maker to wait for.",
    },
    {
      n: "03",
      t: "Settled by a candle, not a committee",
      d: "At expiry the winning side is the close of the 1-minute SOL-USD candle. The candle, its timestamp and the resolve transaction are published with every round.",
    },
  ];
  return (
    <Panel title="How Pulse works">
      <div className="grid gap-5 sm:grid-cols-3">
        {steps.map((s) => (
          <div key={s.n} className="rounded-xl border border-line bg-panel2/40 p-4">
            <div className="num text-[11px] text-lime">{s.n}</div>
            <div className="mt-2 text-sm font-semibold text-white">{s.t}</div>
            <p className="mt-1.5 text-[12px] leading-relaxed text-mute">{s.d}</p>
          </div>
        ))}
      </div>

      <div className="mt-5 rounded-xl border border-line bg-ink/40 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <Pill tone="lime">pm-AMM</Pill>
          <span className="text-sm font-semibold">Why short-dated markets need it</span>
        </div>
        <p className="mt-2 max-w-3xl text-[12.5px] leading-relaxed text-mute">
          Outcome tokens are worth $1 or $0, so their volatility collapses toward expiry. On a constant-product AMM, LPs
          lose more and more to arbitrage as the clock runs out. The pm-AMM replaces that with a Gaussian invariant whose
          liquidity decays as <span className="num text-white">L(t) = L₀·√(T−t)</span>, keeping expected losses uniform
          whether the market is at 5% or 95% and whether 14 minutes or 14 seconds remain. Pulse runs a new market every
          15 minutes — the exact regime where that property matters most.
        </p>
        <div className="mt-3 flex flex-wrap gap-3 text-[11px] text-dim">
          <a className="underline decoration-line2 underline-offset-2 hover:text-white" href="https://predict-pm-amm.dev" target="_blank" rel="noreferrer">
            pm-AMM docs ↗
          </a>
          <a className="underline decoration-line2 underline-offset-2 hover:text-white" href="https://www.paradigm.xyz/2024/11/pm-amm" target="_blank" rel="noreferrer">
            Paradigm paper ↗
          </a>
          <span>·</span>
          <span>2% swap fee, 50% to the market creator</span>
        </div>
      </div>
    </Panel>
  );
}

export function Footer({ stats, cluster }: { stats: Stats | null; cluster?: string }) {
  return (
    <footer className="mt-10 border-t border-line py-6 text-[11px] text-dim">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2">
          <span className="num">PULSE</span>
          <span>· 15-minute markets on SOL</span>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <span className="num">{stats ? `${stats.resolvedRounds} settled` : ""}</span>
          <a className="hover:text-white" href="https://predict-pm-amm.dev" target="_blank" rel="noreferrer">
            built on pm-AMM
          </a>
          <span>devnet only · test funds have no value</span>
        </div>
      </div>
      <Diagnostics cluster={cluster} />
    </footer>
  );
}

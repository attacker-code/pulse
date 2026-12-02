import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import type { PositionView, RoundView, Stats, TraderStats } from "@shared/types";
import { usd } from "@shared/format";
import { countdown, utcLabel } from "@shared/rounds";
import { api, type AppConfig } from "./lib/api";
import { WalletBar } from "./components/WalletBar";
import { LiveRound, RoundCard } from "./components/Round";
import { Footer, HowItWorks, Leaderboard, PositionsPanel, StatsBar } from "./components/Panels";
import { Logo, Pill, Toast, Skeleton } from "./components/ui";

export default function App({ rpcUrl }: { rpcUrl: string }) {
  const wallet = useWallet();
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [rounds, setRounds] = useState<RoundView[]>([]);
  const [spot, setSpot] = useState<number | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  const [traders, setTraders] = useState<TraderStats[]>([]);
  const [positions, setPositions] = useState<PositionView[]>([]);
  const [now, setNow] = useState(Math.floor(Date.now() / 1000));
  const [toast, setToast] = useState<{ msg: string; tone: "default" | "error" } | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [loading, setLoading] = useState(true);

  const notify = useCallback((msg: string, tone: "default" | "error" = "default") => {
    setToast({ msg, tone });
    setTimeout(() => setToast(null), 4200);
  }, []);

  const refresh = useCallback(() => setRefreshKey((k) => k + 1), []);

  useEffect(() => {
    api.config().then(setConfig).catch((e) => notify(e.message, "error"));
  }, [notify]);

  useEffect(() => {
    let alive = true;
    async function load() {
      try {
        const r = await api.rounds(16);
        if (!alive) return;
        setRounds(r.rounds);
        setSpot(r.spotUsd);
        setLoading(false);
      } catch {
        if (alive) setLoading(false);
      }
    }
    void load();
    const t = setInterval(load, 8000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [refreshKey]);

  useEffect(() => {
    let alive = true;
    const load = () =>
      api
        .stats()
        .then((s) => alive && setStats(s))
        .catch(() => {});
    void load();
    const t = setInterval(load, 15000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [refreshKey]);

  useEffect(() => {
    let alive = true;
    const load = () =>
      api
        .leaderboard(12)
        .then((r) => alive && setTraders(r.traders))
        .catch(() => {});
    void load();
    const t = setInterval(load, 20000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [refreshKey]);

  useEffect(() => {
    if (!wallet.publicKey) return setPositions([]);
    let alive = true;
    const load = () =>
      api
        .positions(wallet.publicKey!.toBase58())
        .then((r) => alive && setPositions(r.positions))
        .catch(() => {});
    void load();
    const t = setInterval(load, 12000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [wallet.publicKey, refreshKey]);

  useEffect(() => {
    const t = setInterval(() => setNow(Math.floor(Date.now() / 1000)), 1000);
    return () => clearInterval(t);
  }, []);

  const live = useMemo(() => {
    const open = rounds.find((r) => r.status === "open" && r.endTs > now);
    if (open) return open;
    const closed = rounds.find((r) => r.status === "closed");
    return closed || rounds[0] || null;
  }, [rounds, now]);

  const history = useMemo(() => rounds.filter((r) => r.roundId !== live?.roundId).slice(0, 8), [rounds, live]);
  const posFor = (id: number) => positions.find((p) => p.roundId === id);
  const selectedRound = rounds.find((r) => r.roundId === selected) || null;

  const nextRoundAt = live ? live.endTs : null;

  return (
    <div className="min-h-screen">
      <div className="pointer-events-none fixed inset-x-0 top-0 h-[520px] grid-bg opacity-70" />

      <header className="sticky top-0 z-40 border-b border-line bg-ink/80 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4">
          <div className="flex items-center gap-6">
            <a href="#top" className="flex items-center gap-2">
              <Logo />
            </a>
            <nav className="hidden items-center gap-5 text-[12px] text-mute sm:flex">
              <a href="#markets" className="hover:text-white">
                Markets
              </a>
              <a href="#positions" className="hover:text-white">
                Positions
              </a>
              <a href="#why" className="hover:text-white">
                Why pm-AMM
              </a>
            </nav>
          </div>
          <WalletBar config={config} onToast={notify} refreshKey={refreshKey} />
        </div>
      </header>

      <main id="top" className="relative mx-auto max-w-6xl px-4 pb-14">
        <section className="grid gap-8 pb-8 pt-10 sm:pt-14 lg:grid-cols-[1.02fr_1.18fr] lg:items-center">
          <div className="rise">
            <div className="flex flex-wrap items-center gap-2">
              <Pill tone="lime">
                <span className="h-1.5 w-1.5 rounded-full bg-lime live-dot" /> live on devnet
              </Pill>
              <Pill>15-minute rounds</Pill>
              <Pill>pm-AMM</Pill>
            </div>
            <h1 className="mt-4 text-[40px] font-semibold leading-[1.02] tracking-[-0.03em] sm:text-[56px]">
              The market closes
              <br />
              <span className="text-lime">every 15 minutes.</span>
            </h1>
            <p className="mt-4 max-w-md text-[14px] leading-relaxed text-mute">
              Trade YES or NO on where SOL lands at the next quarter hour. A new strike every round, liquidity from the
              pm-AMM, and settlement from a 1-minute candle close — not a committee.
            </p>

            <div className="mt-6 flex flex-wrap items-center gap-3">
              <a
                href="#markets"
                className="rounded-full bg-lime px-5 py-2.5 text-[13px] font-bold text-ink transition hover:bg-lime/90"
              >
                Trade the live round
              </a>
              <a
                href="#why"
                className="rounded-full border border-line2 px-5 py-2.5 text-[13px] font-medium text-mute transition hover:text-white"
              >
                Why pm-AMM
              </a>
            </div>

            <div className="mt-8 max-w-md">
              <StatsBar stats={stats} nextRoundAt={nextRoundAt} now={now} />
            </div>

            <div className="mt-6 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-dim">
              <span>non-custodial</span>
              <span className="text-line2">·</span>
              <span>2% swap fee</span>
              <span className="text-line2">·</span>
              <span>no order book</span>
              <span className="text-line2">·</span>
              <span>settles on-chain</span>
            </div>
          </div>

          <div className="rise">
            {live && config ? (
              <LiveRound
                round={live}
                config={config}
                position={posFor(live.roundId)}
                now={now}
                onDone={refresh}
                onToast={notify}
              />
            ) : (
              <div className="panel p-6">
                <div className="flex items-center justify-between">
                  <Skeleton className="h-5 w-20" />
                  <Skeleton className="h-5 w-16" />
                </div>
                <Skeleton className="mt-5 h-9 w-3/4" />
                <Skeleton className="mt-2 h-4 w-1/2" />
                <div className="mt-6 grid gap-5 sm:grid-cols-2">
                  <div>
                    <Skeleton className="h-16 w-32" />
                    <Skeleton className="mt-4 h-2 w-full" />
                    <Skeleton className="mt-4 h-12 w-full" />
                  </div>
                  <Skeleton className="h-48 w-full" />
                </div>
                {!loading && (
                  <p className="mt-4 text-center text-[11px] text-dim">
                    Waiting for the engine to open the next round…
                  </p>
                )}
              </div>
            )}
          </div>
        </section>

        <div className="flex items-center justify-between border-y border-line py-3 text-[11px] text-dim">
          <div className="flex items-center gap-4 overflow-hidden">
            <span className="text-mute">SOL/USD</span>
            <span className="num text-white">{spot ? usd(spot) : "—"}</span>
            <span className="text-line2">|</span>
            <span>next strike in {nextRoundAt ? countdown(Math.max(0, nextRoundAt - now)) : "—"}</span>
          </div>
          <div className="hidden items-center gap-4 sm:flex">
            <span>{stats ? `${stats.trades} ${stats.trades === 1 ? "trade" : "trades"}` : ""}</span>
            <span>{stats ? `${stats.traders} ${stats.traders === 1 ? "trader" : "traders"}` : ""}</span>
            <span className="text-mute">settlement: coinbase 1m close</span>
          </div>
        </div>

        <section id="markets" className="pt-8">
          <div className="mb-3 flex items-end justify-between">
            <div>
              <h2 className="text-sm font-semibold text-white">Recent rounds</h2>
              <p className="mt-0.5 text-[11px] text-dim">Every round is a standalone pm-AMM market. Click to trade or claim.</p>
            </div>
            <span className="text-[10px] uppercase tracking-widest text-dim">
              {history.length} {history.length === 1 ? "market" : "markets"}
            </span>
          </div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            {history.map((r) => (
              <RoundCard key={r.roundId} r={r} onOpen={() => setSelected(r.roundId)} />
            ))}
            {history.length === 0 &&
              (loading ? (
                Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-[104px] w-full" />)
              ) : (
                <div className="col-span-full rounded-xl border border-dashed border-line px-4 py-8 text-center text-xs text-dim">
                  The first rounds are opening now. Settled markets appear here every 15 minutes.
                </div>
              ))}
          </div>
        </section>

        <section id="positions" className="mt-8 grid gap-4 lg:grid-cols-2">
          <PositionsPanel positions={positions} rounds={rounds} onOpen={(id) => setSelected(id)} />
          <Leaderboard traders={traders} />
        </section>

        <section id="why" className="mt-8">
          <HowItWorks />
        </section>

        <Footer stats={stats} cluster={config?.cluster} />
      </main>

      {selectedRound && config && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/70 p-4 backdrop-blur-sm sm:items-center">
          <div className="w-full max-w-2xl">
            <div className="mb-2 flex justify-end">
              <button
                onClick={() => setSelected(null)}
                className="rounded-full border border-line2 bg-panel px-3 py-1 text-xs text-mute hover:text-white"
              >
                close ✕
              </button>
            </div>
            <LiveRound
              round={selectedRound}
              config={config}
              position={posFor(selectedRound.roundId)}
              now={now}
              onDone={refresh}
              onToast={notify}
            />
          </div>
        </div>
      )}

      {toast && <Toast msg={toast.msg} tone={toast.tone} />}
    </div>
  );
}

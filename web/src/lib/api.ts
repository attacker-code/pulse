import type { RoundView, Stats, TraderStats, PositionView } from "@shared/types";

export interface AppConfig {
  app: string;
  cluster: "devnet" | "mainnet";
  rpcUrl: string;
  programId: string;
  collateralMint: string;
  usdcDecimals: number;
  roundSeconds: number;
  seedUsdc: number;
  faucet: { enabled: boolean; amountUsdc: number; cooldownSeconds: number };
}

const base = "/api";

async function jget<T>(path: string): Promise<T> {
  const res = await fetch(`${base}${path}`, { headers: { accept: "application/json" } });
  if (!res.ok) throw new Error(`${res.status} ${await res.text().catch(() => "")}`);
  return (await res.json()) as T;
}

export const api = {
  config: () => jget<AppConfig>("/config"),
  rounds: (limit = 16) =>
    jget<{ now: number; spotUsd: number | null; currentRoundId: number; nextRoundAt: number; rounds: RoundView[] }>(
      `/rounds?limit=${limit}`,
    ),
  round: (id: number) => jget<{ round: RoundView; now: number; spotUsd: number | null }>(`/round/${id}`),
  stats: () => jget<Stats>("/stats"),
  leaderboard: (limit = 25) => jget<{ traders: TraderStats[] }>(`/leaderboard?limit=${limit}`),
  positions: (wallet: string) =>
    jget<{ wallet: string; positions: PositionView[]; now: number }>(`/positions?wallet=${wallet}`),
  health: () => jget<any>("/health"),
  async faucet(wallet: string) {
    const res = await fetch(`${base}/faucet`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ wallet }),
    });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error || "faucet failed");
    return body as { ok: true; signature: string; amountUsdc: number };
  },
};

export function timeLeft(r: RoundView, serverNow: number, clientFetchedAt: number): number {
  const drift = Math.floor((Date.now() - clientFetchedAt) / 1000);
  return r.endTs - (serverNow + drift);
}

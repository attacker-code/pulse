import fs from "node:fs";
import path from "node:path";
import type { RoundRecord, TraderStats } from "../shared/types";
import { env } from "./env";

export interface Store {
  version: 1;
  rounds: Record<string, RoundRecord>;
  traders: Record<string, TraderStats>;
  faucet: Record<string, number>;
  faucetSol?: Record<string, number>;
  faucetTotalUsdc: number;
  seenSignatures: string[];
}

const EMPTY: Store = {
  version: 1,
  rounds: {},
  traders: {},
  faucet: {},
  faucetSol: {},
  faucetTotalUsdc: 0,
  seenSignatures: [],
};

let store: Store | null = null;
let writing = false;
let pending = false;

function ensureDir(file: string) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
}

export function loadStore(): Store {
  if (store) return store;
  try {
    ensureDir(env.dataFile);
    if (fs.existsSync(env.dataFile)) {
      const parsed = JSON.parse(fs.readFileSync(env.dataFile, "utf8")) as Store;
      store = { ...EMPTY, ...parsed, rounds: parsed.rounds || {}, traders: parsed.traders || {} };
    } else {
      store = { ...EMPTY, rounds: {}, traders: {}, faucet: {} };
      persistNow();
    }
  } catch (e) {
    console.error("[store] load failed, starting empty:", e);
    store = { ...EMPTY, rounds: {}, traders: {}, faucet: {} };
  }
  return store;
}

function persistNow() {
  if (!store) return;
  writing = true;
  try {
    const tmp = `${env.dataFile}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(store, null, 2));
    fs.renameSync(tmp, env.dataFile);
  } catch (e) {
    console.error("[store] write failed:", e);
  } finally {
    writing = false;
    if (pending) {
      pending = false;
      setTimeout(persistNow, 250);
    }
  }
}

export function persist() {
  if (writing) {
    pending = true;
    return;
  }
  persistNow();
}

export function getRound(roundId: number): RoundRecord | undefined {
  return loadStore().rounds[String(roundId)];
}

export function putRound(r: RoundRecord) {
  const s = loadStore();
  s.rounds[String(r.roundId)] = r;
  persist();
}

export function allRounds(): RoundRecord[] {
  return Object.values(loadStore().rounds).sort((a, b) => b.roundId - a.roundId);
}

export function recentRounds(limit: number): RoundRecord[] {
  return allRounds().slice(0, limit);
}

export function bumpTrader(
  wallet: string,
  fields: { volumeUsdc: number; netUsdc: number; roundId: number; at: number },
) {
  const s = loadStore();
  const t = (s.traders[wallet] ||= {
    wallet,
    trades: 0,
    volumeUsdc: 0,
    rounds: 0,
    netUsdc: 0,
    lastTradeAt: 0,
  });
  t.trades += 1;
  t.volumeUsdc += fields.volumeUsdc;
  t.netUsdc += fields.netUsdc;
  t.lastTradeAt = fields.at;
  // count distinct rounds cheaply with a side set stored in a loose field
  const anyT = t as TraderStats & { _rounds?: Record<string, 1> };
  anyT._rounds ||= {};
  if (!anyT._rounds[String(fields.roundId)]) {
    anyT._rounds[String(fields.roundId)] = 1;
    t.rounds += 1;
  }
  persist();
}

export function hasSeenSignature(sig: string): boolean {
  const s = loadStore();
  return s.seenSignatures.includes(sig);
}

export function markSignature(sig: string) {
  const s = loadStore();
  s.seenSignatures.push(sig);
  if (s.seenSignatures.length > 4000) s.seenSignatures = s.seenSignatures.slice(-2000);
}

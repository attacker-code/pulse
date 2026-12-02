/**
 * Browser polyfills for the pm-AMM SDK / Anchor.
 * Imported first in main.tsx, before any Solana module is evaluated.
 */
import { Buffer } from "buffer";

const g = globalThis as any;
if (!g.Buffer) g.Buffer = Buffer;
if (!g.global) g.global = globalThis;
if (!g.process) g.process = { env: {}, browser: true, version: "", nextTick: (fn: any) => setTimeout(fn, 0) };

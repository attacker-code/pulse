/**
 * The pm-AMM SDK ships a CJS build that pairs with @anchor-lang/core's CJS
 * entrypoint. Loading it through createRequire avoids Node's ESM named-export
 * interop problem (`does not provide an export named 'BN'`).
 */
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

const sdk = require("@pm-amm/sdk") as typeof import("@pm-amm/sdk");
const math = require("@pm-amm/sdk/math") as typeof import("@pm-amm/sdk/math");

export const PmAmmClient = sdk.PmAmmClient;
export const deriveMarketPda = sdk.deriveMarketPda;
export const deriveYesMint = sdk.deriveYesMint;
export const deriveNoMint = sdk.deriveNoMint;
export type PmAmmClientT = InstanceType<typeof sdk.PmAmmClient>;
export type { MarketAccount } from "@pm-amm/sdk";

export const priceFromReserves = math.priceFromReserves;
export const poolValue = math.poolValue;
export const i80f48ToNumber = math.i80f48ToNumber;
export const estimateSwapOutput = math.estimateSwapOutput;
export const toRaw = math.toRaw;

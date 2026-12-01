import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const anchor = require("@anchor-lang/core") as typeof import("@anchor-lang/core");
export const AnchorProvider = anchor.AnchorProvider;
export const Wallet = anchor.Wallet;

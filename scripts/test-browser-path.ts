import fs from "node:fs";
import { Connection, Keypair } from "@solana/web3.js";
import { Wallet } from "@anchor-lang/core";
import { makePmClient, buyOutcome } from "../web/src/lib/client";

const c = new Connection(process.env.RPC_URL || "https://api.devnet.solana.com", "confirmed");
const kp = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync("/tmp/opencode/user.json", "utf8"))));
const wallet = new Wallet(kp);
const api = process.env.API || "http://127.0.0.1:8787";
const { rounds } = await (await fetch(`${api}/api/rounds`)).json();
const live = rounds.find((r: any) => r.status === "open");
if (!live) { console.log("no live round"); process.exit(0); }
console.log("round", live.roundId, live.title, "price", live.priceYes.toFixed(3));
const client = makePmClient(c, wallet as any, "GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y", "3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ");
const sig = await buyOutcome(c, wallet as any, client, live, "yes", 1, 0);
console.log("confirmed via blockheight polling:", sig);

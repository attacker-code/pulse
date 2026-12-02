// Reproduces the browser buy path server-side with full logs.
const fs = require("fs");
const { execFileSync } = require("child_process");
const API_BASE = "https://pulse-markets.fly.dev";
const apiGet = (path) => JSON.parse(execFileSync("curl", ["-s", API_BASE + path]).toString());
const apiPost = (path, body) => JSON.parse(execFileSync("curl", ["-s", "-X", "POST", "-H", "content-type: application/json", "-d", JSON.stringify(body), API_BASE + path]).toString());
const { Connection, Keypair, PublicKey, Transaction, ComputeBudgetProgram } = require("@solana/web3.js");
const { getAssociatedTokenAddressSync, createAssociatedTokenAccountIdempotentInstruction } = require("@solana/spl-token");
const { PmAmmClient } = require("@pm-amm/sdk");
const RPC = "https://devnet.helius-rpc.com/?api-key=ca77d35d-fab5-4853-a40b-4d7714dbc32f";
const API = "https://pulse-markets.fly.dev";
const PROGRAM = new PublicKey("GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y");
const USDC = new PublicKey("3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ");
(async () => {
  const c = new Connection(RPC, "confirmed");
  const kp = Keypair.generate();
  console.log("faucet", JSON.stringify(apiPost("/api/faucet", { wallet: kp.publicKey.toBase58() })));
  await new Promise((r) => setTimeout(r, 2000));
  const { rounds } = apiGet("/api/rounds");
  const live = rounds.find((r) => r.status === "open");
  console.log("round", live.roundId, live.strikeUsd, "left", live.secondsLeft);
  const client = PmAmmClient.readOnly(c, PROGRAM, USDC);
  const market = new PublicKey(live.marketPda);
  const yes = new PublicKey(live.yesMint), no = new PublicKey(live.noMint);
  const ataYes = getAssociatedTokenAddressSync(yes, kp.publicKey);
  const ataNo = getAssociatedTokenAddressSync(no, kp.publicKey);
  const ix = await client.ix.swap({ signer: kp.publicKey, market, direction: "usdcToYes", amountIn: 1_000_000, minOutput: 0 });
  const tx = new Transaction().add(
    ComputeBudgetProgram.setComputeUnitLimit({ units: 1_400_000 }),
    createAssociatedTokenAccountIdempotentInstruction(kp.publicKey, ataYes, kp.publicKey, yes),
    createAssociatedTokenAccountIdempotentInstruction(kp.publicKey, ataNo, kp.publicKey, no),
    ix,
  );
  tx.feePayer = kp.publicKey;
  tx.recentBlockhash = (await c.getLatestBlockhash("confirmed")).blockhash;
  tx.sign(kp);
  try {
    const sim = await c.simulateTransaction(tx);
    console.log("sim err", sim.value.err);
    if (sim.value.err) console.log(sim.value.logs?.slice(-10).join("\n"));
    const sig = await c.sendRawTransaction(tx.serialize(), { skipPreflight: false });
    console.log("sent", sig);
  } catch (e) {
    console.log("SEND ERROR", e.message?.slice(0, 300));
    if (e.logs) console.log(e.logs.slice(-12).join("\n"));
  }
})();

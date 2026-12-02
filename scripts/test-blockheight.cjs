// Proves the browser send path: build ix -> idempotent ATA -> sign -> send ->
// confirm via blockheight polling (no websocket).
const fs = require("fs");
const { Connection, Keypair, PublicKey, Transaction } = require("@solana/web3.js");
const { AnchorProvider, Wallet } = require("@anchor-lang/core");
const { getAssociatedTokenAddressSync, createAssociatedTokenAccountIdempotentInstruction } = require("@solana/spl-token");
const { PmAmmClient } = require("@pm-amm/sdk");
const PROGRAM = new PublicKey("GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y");
const USDC = new PublicKey("3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ");
(async () => {
  const c = new Connection("https://api.devnet.solana.com", "confirmed");
  const kp = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync("/tmp/opencode/user.json", "utf8"))));
  const wallet = new Wallet(kp);
  const provider = new AnchorProvider(c, wallet, { commitment: "confirmed" });
  const client = PmAmmClient.fromProvider(provider, PROGRAM, USDC);
  const { rounds } = await (await fetch("http://127.0.0.1:8787/api/rounds")).json();
  const live = rounds.find((r) => r.status === "open");
  if (!live) { console.log("no live round"); return; }
  console.log("round", live.roundId, live.title);
  const market = new PublicKey(live.marketPda);
  const yesMint = new PublicKey(live.yesMint), noMint = new PublicKey(live.noMint);
  const ix = await client.ix.swap({ signer: kp.publicKey, market, direction: "usdcToYes", amountIn: 1_000_000, minOutput: 0 });
  const tx = new Transaction().add(
    createAssociatedTokenAccountIdempotentInstruction(kp.publicKey, getAssociatedTokenAddressSync(yesMint, kp.publicKey), kp.publicKey, yesMint),
    createAssociatedTokenAccountIdempotentInstruction(kp.publicKey, getAssociatedTokenAddressSync(noMint, kp.publicKey), kp.publicKey, noMint),
    ix,
  );
  tx.feePayer = kp.publicKey;
  const { blockhash, lastValidBlockHeight } = await c.getLatestBlockhash("confirmed");
  tx.recentBlockhash = blockhash;
  const signed = await wallet.signTransaction(tx);
  const sig = await c.sendRawTransaction(signed.serialize(), { skipPreflight: false, maxRetries: 3 });
  const conf = await c.confirmTransaction({ signature: sig, blockhash, lastValidBlockHeight }, "confirmed");
  console.log("confirmed", sig, "err", conf.value.err);
  if (conf.value.err) {
    const tx = await c.getTransaction(sig, { commitment: "confirmed", maxSupportedTransactionVersion: 0 });
    console.log((tx?.meta?.logMessages || []).slice(-8).join("\n"));
  }
})().catch(async (e) => {
  console.log("SEND ERROR", e.message?.slice(0, 200));
  if (e.logs) console.log(e.logs.slice(-10).join("\n"));
});

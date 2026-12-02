// Dev helper: send a little devnet SOL from the worker to the throwaway trader.
const fs = require("fs");
const { Connection, Keypair, PublicKey, SystemProgram, Transaction, LAMPORTS_PER_SOL } = require("@solana/web3.js");
const c = new Connection(process.env.RPC_URL || "https://api.devnet.solana.com", "confirmed");
const worker = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync("./devnet-wallet.json", "utf8"))));
const user = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync("/tmp/opencode/user.json", "utf8"))));
(async () => {
  const bal = await c.getBalance(user.publicKey);
  console.log("user", user.publicKey.toBase58(), "balance", bal / LAMPORTS_PER_SOL);
  if (bal >= 0.1 * LAMPORTS_PER_SOL) return;
  const tx = new Transaction().add(SystemProgram.transfer({ fromPubkey: worker.publicKey, toPubkey: user.publicKey, lamports: 0.2 * LAMPORTS_PER_SOL }));
  const sig = await c.sendTransaction(tx, [worker]);
  await c.confirmTransaction(sig, "confirmed");
  console.log("funded", sig);
})();

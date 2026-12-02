// Dev helper: create a throwaway trader, fund it, and buy YES on the live round.
const fs = require("fs");
const { Connection, Keypair, PublicKey, LAMPORTS_PER_SOL } = require("@solana/web3.js");
const { AnchorProvider, Wallet } = require("@anchor-lang/core");
const { getAssociatedTokenAddressSync } = require("@solana/spl-token");
const { PmAmmClient } = require("@pm-amm/sdk");
const { estimateSwapOutput, i80f48ToNumber } = require("@pm-amm/sdk/math");

const RPC = process.env.RPC_URL || "http://127.0.0.1:8899";
const API = process.env.API || "http://127.0.0.1:8787";
const PROGRAM = new PublicKey("GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y");
const USDC = new PublicKey("3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ");
const FILE = "/tmp/opencode/user.json";

function kp() {
  if (fs.existsSync(FILE)) return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(FILE, "utf8"))));
  const k = Keypair.generate();
  fs.writeFileSync(FILE, JSON.stringify(Array.from(k.secretKey)));
  return k;
}
const usdcBal = async (c, owner) => {
  try { return Number((await c.getTokenAccountBalance(getAssociatedTokenAddressSync(USDC, owner))).value.uiAmountString); } catch { return 0; }
};
(async () => {
  const c = new Connection(RPC, "confirmed");
  const user = kp();
  console.log("user", user.publicKey.toBase58());

  if ((await c.getBalance(user.publicKey)) < 0.05 * LAMPORTS_PER_SOL) {
    try {
      const sig = await c.requestAirdrop(user.publicKey, 1 * LAMPORTS_PER_SOL);
      await c.confirmTransaction(sig, "confirmed");
    } catch (e) {
      console.log("airdrop unavailable, fund the wallet manually");
    }
  }
  if ((await usdcBal(c, user.publicKey)) < 20) {
    const r = await fetch(`${API}/api/faucet`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ wallet: user.publicKey.toBase58() }) });
    console.log("faucet", await r.text());
  }
  console.log("balances", (await c.getBalance(user.publicKey)) / 1e9, "SOL", await usdcBal(c, user.publicKey), "mUSDC");

  const rounds = await (await fetch(`${API}/api/rounds`)).json();
  const live = rounds.rounds.find((r) => r.status === "open");
  if (!live) { console.log("no live round"); return; }
  console.log("live", live.title, "pool", live.poolUsdc.toFixed(2));

  const m = await new PmAmmClient({ connection: c, programId: PROGRAM, collateralMint: USDC }).fetchMarket(new PublicKey(live.marketPda));
  const now = Math.floor(Date.now() / 1000);
  const lEff = i80f48ToNumber(m.lZero) * Math.sqrt(Math.max(Number(m.endTs.toString()) - now, 1));
  const x = i80f48ToNumber(m.reserveYes), y = i80f48ToNumber(m.reserveNo);
  const amountIn = 5_000_000;
  const q = estimateSwapOutput(x, y, lEff, amountIn * 0.98, "yes");
  const minOut = 0;

  const provider = new AnchorProvider(c, new Wallet(user), { commitment: "confirmed" });
  const client = PmAmmClient.fromProvider(provider, PROGRAM, USDC);
  const sig = await client.send.swap(new PublicKey(live.marketPda), "usdcToYes", amountIn, minOut);
  console.log("swap", sig);
  await new Promise((r) => setTimeout(r, 2500));
  console.log("YES balance", await usdcBal(c, user.publicKey).then(() => {
    try { return c.getTokenAccountBalance(getAssociatedTokenAddressSync(client.yesMint(new PublicKey(live.marketPda)), user.publicKey)).then(b => b.value.uiAmountString); } catch { return "?"; }
  }));
  console.log("after", JSON.stringify((await (await fetch(`${API}/api/rounds`)).json()).rounds.find(r => r.roundId === live.roundId)));
})().catch((e) => { console.error(e); process.exit(1); });

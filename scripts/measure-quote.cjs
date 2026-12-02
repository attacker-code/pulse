const { execFileSync } = require("child_process");
const { Connection, Keypair, PublicKey, Transaction, ComputeBudgetProgram } = require("@solana/web3.js");
const { getAssociatedTokenAddressSync, createAssociatedTokenAccountIdempotentInstruction } = require("@solana/spl-token");
const { PmAmmClient } = require("@pm-amm/sdk");
const { estimateSwapOutput, i80f48ToNumber } = require("@pm-amm/sdk/math");
const API_BASE = "https://pulse-markets.fly.dev";
const apiGet = (p) => JSON.parse(execFileSync("curl", ["-s", API_BASE + p]).toString());
const apiPost = (p, b) => JSON.parse(execFileSync("curl", ["-s","-X","POST","-H","content-type: application/json","-d",JSON.stringify(b),API_BASE+p]).toString());
const RPC = "https://devnet.helius-rpc.com/?api-key=ca77d35d-fab5-4853-a40b-4d7714dbc32f";
const PROGRAM = new PublicKey("GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y");
const USDC = new PublicKey("3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ");
(async () => {
  const c = new Connection(RPC, "confirmed");
  const kp = Keypair.generate();
  console.log("faucet", JSON.stringify(apiPost("/api/faucet", { wallet: kp.publicKey.toBase58() })));
  await new Promise(r=>setTimeout(r,2500));
  const { rounds } = apiGet("/api/rounds");
  const live = rounds.find(r=>r.status==="open");
  console.log("round", live.roundId, "price", live.priceYes.toFixed(3), "left", live.secondsLeft);
  const client = PmAmmClient.readOnly(c, PROGRAM, USDC);
  const market = new PublicKey(live.marketPda);
  const yes = new PublicKey(live.yesMint), no = new PublicKey(live.noMint);
  const ata = (m)=>getAssociatedTokenAddressSync(m, kp.publicKey);
  const build = async (minOut) => {
    const ix = await client.ix.swap({ signer: kp.publicKey, market, direction:"usdcToYes", amountIn: 1_000_000, minOutput: minOut });
    const tx = new Transaction().add(ComputeBudgetProgram.setComputeUnitLimit({units:1_400_000}),
      createAssociatedTokenAccountIdempotentInstruction(kp.publicKey, ata(yes), kp.publicKey, yes),
      createAssociatedTokenAccountIdempotentInstruction(kp.publicKey, ata(no), kp.publicKey, no), ix);
    tx.feePayer=kp.publicKey; tx.recentBlockhash=(await c.getLatestBlockhash("confirmed")).blockhash; tx.sign(kp);
    return tx;
  };
  const tx = await build(0);
  const sim = await c.simulateTransaction(tx);
  const post = sim.value.postTokenBalances||[], pre=sim.value.preTokenBalances||[];
  const after = post.find(b=>b.mint===yes.toBase58() && b.owner===kp.publicKey.toBase58());
  const before = pre.find(b=>b.accountIndex===after?.accountIndex);
  const simOut = Number(after?.uiTokenAmount.uiAmountString||0) - Number(before?.uiTokenAmount.uiAmountString||0);
  console.log("sim err", sim.value.err, "simOut", simOut);
  const m = await client.fetchMarket(market);
  const now=Math.floor(Date.now()/1000), lEff=i80f48ToNumber(m.lZero)*Math.sqrt(Math.max(Number(m.endTs.toString())-now,1));
  const est = estimateSwapOutput(i80f48ToNumber(m.reserveYes), i80f48ToNumber(m.reserveNo), lEff, 980000, "yes");
  console.log("estimate", est.output/1e6);
  const sig = await c.sendRawTransaction((await build(0)).serialize(), {skipPreflight:false});
  console.log("sent", sig);
  await new Promise(r=>setTimeout(r,2500));
  const t = await c.getTransaction(sig,{commitment:"confirmed",maxSupportedTransactionVersion:0});
  const p2=t.meta.postTokenBalances.find(b=>b.mint===yes.toBase58()&&b.owner===kp.publicKey.toBase58());
  console.log("actual YES", p2?.uiTokenAmount.uiAmountString);
})();

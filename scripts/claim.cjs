// Dev helper: claim winnings for the throwaway trader on a resolved round.
const fs = require("fs");
const { Connection, Keypair, PublicKey } = require("@solana/web3.js");
const { AnchorProvider, Wallet } = require("@anchor-lang/core");
const { getAssociatedTokenAddressSync } = require("@solana/spl-token");
const { PmAmmClient } = require("@pm-amm/sdk");
const RPC = process.env.RPC_URL || "http://127.0.0.1:8899";
const API = process.env.API || "http://127.0.0.1:8787";
const PROGRAM = new PublicKey("GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y");
const USDC = new PublicKey("3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ");
const user = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync("/tmp/opencode/user.json","utf8"))));
(async()=>{
  const c=new Connection(RPC,"confirmed");
  const rounds=(await (await fetch(`${API}/api/rounds?limit=8`)).json()).rounds;
  const r=rounds.find(x=>x.status==="resolved");
  if(!r){console.log("no resolved round");return}
  const bal=async()=>{try{return (await c.getTokenAccountBalance(getAssociatedTokenAddressSync(USDC,user.publicKey))).value.uiAmountString}catch{return "0"}};
  console.log("before", await bal(), "mUSDC · round", r.roundId, r.resolution.side);
  const provider=new AnchorProvider(c,new Wallet(user),{commitment:"confirmed"});
  const client=PmAmmClient.fromProvider(provider,PROGRAM,USDC);
  try { const sig=await client.send.claimWinnings(new PublicKey(r.marketPda)); console.log("claim", sig); }
  catch(e){ console.log("claim error", e.message.slice(0,200)); }
  await new Promise(x=>setTimeout(x,2500));
  console.log("after", await bal(), "mUSDC");
})();

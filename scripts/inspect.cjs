const { Connection } = require("@solana/web3.js");
const bs58 = require("bs58").default || require("bs58");
const crypto = require("node:crypto");
(async()=>{
  const c=new Connection("http://127.0.0.1:8899","confirmed");
  const sig="2Vjf7PiXcbGQfQ4a33hdpSEGUZvigcNdtnVW7RBnzy5WRwUmkNsrZCdAGQZpHEJoTs6rEeH8cTU7bnRX1LLpzAQR";
  const tx=await c.getParsedTransaction(sig,{maxSupportedTransactionVersion:0,commitment:"confirmed"});
  const disc=crypto.createHash("sha256").update("global:swap").digest().subarray(0,8);
  console.log("want",disc.toString("hex"), "keys", tx.transaction.message.accountKeys.length);
  for(const ix of tx.transaction.message.instructions){
    if(!ix.programId) continue;
    if(ix.programId.toBase58()!=="GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y") continue;
    const raw=bs58.decode(ix.data);
    console.log("prefix",raw.subarray(0,8).toString("hex"),"len",raw.length);
  }
})();

import express from "express";
import cors from "cors";
import path from "node:path";
import fs from "node:fs";
import { PublicKey } from "@solana/web3.js";
import { env } from "./env";
import { api } from "./api";
import { startEngine, stopEngine, workerPubkey } from "./engine";
import { startIndexer, stopIndexer } from "./indexer";
import { connection } from "./solana";

const app = express();
app.disable("x-powered-by");
app.set("trust proxy", true);
app.use(cors());
app.use(express.json({ limit: "256kb" }));

app.use("/api", api);

const dist = path.resolve(process.cwd(), "dist");
if (fs.existsSync(dist)) {
  app.use(express.static(dist, { maxAge: "1h", index: false }));
  app.use((req, res, next) => {
    if (req.method !== "GET" || req.path.startsWith("/api")) return next();
    res.sendFile(path.join(dist, "index.html"));
  });
} else {
  app.get("/", (_req, res) =>
    res
      .status(200)
      .send("Pulse API is running. Start the Vite dev server on :5173 (npm run dev) or build the web app (npm run build)."),
  );
}

app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error("[http]", err);
  res.status(500).json({ error: err.message });
});

const server = app.listen(env.port, () => {
  const worker = workerPubkey();
  console.log(`\n  ◉ Pulse — ${env.cluster}`);
  console.log(`  api      http://localhost:${env.port}/api/health`);
  console.log(`  rpc      ${env.rpcUrl.replace(/([?&]api-key=)[^&]+/, "$1***")}`);
  console.log(`  program  ${env.programId}`);
  console.log(`  worker   ${worker || "(no keypair)"}`);
  if (worker) {
    void connection
      .getBalance(new PublicKey(worker))
      .then((b) => console.log(`  balance  ${(b / 1e9).toFixed(4)} SOL\n`))
      .catch(() => console.log(""));
  }
  if (env.workerEnabled) startEngine();
  if (env.indexerEnabled) startIndexer();
});

function shutdown() {
  stopEngine();
  stopIndexer();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 3000).unref();
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

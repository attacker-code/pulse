/**
 * Standalone worker: `npm run worker`
 * Runs the round engine without the web server (useful for a separate cron box).
 */
import { startEngine, tick } from "./engine";
import { startIndexer } from "./indexer";
import { env } from "./env";

console.log(`Pulse worker · ${env.cluster} · seed $${env.seedUsdc}`);
void tick();
startEngine();
startIndexer();

process.on("SIGINT", () => process.exit(0));
process.on("SIGTERM", () => process.exit(0));

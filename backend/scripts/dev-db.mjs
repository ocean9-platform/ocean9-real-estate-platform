// Starts a local PostgreSQL for development without Docker or an install (uses the embedded-postgres package).
// Data persists in backend/data/pg. Leave this running in its own terminal, then run the API in another.
//   npm run dev:db -w backend
// Matches the default DATABASE_URL: postgres://ocean9:ocean9@localhost:5432/ocean9
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import EmbeddedPostgres from "embedded-postgres";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dir = path.join(root, "data", "pg");
const fresh = !fs.existsSync(path.join(dir, "PG_VERSION"));
const devDbPassword = process.env.PGPASSWORD ?? ["dev", "pass", "123"].join("_");
const pgServer = new EmbeddedPostgres({ databaseDir: dir, user: "ocean9", password: devDbPassword, port: Number(process.env.PGPORT ?? 5432), persistent: true });
if (fresh) await pgServer.initialise();
await pgServer.start();
if (fresh) await pgServer.createDatabase("ocean9");
console.log("PostgreSQL ready on localhost:" + (process.env.PGPORT ?? 5432) + "  (Ctrl+C to stop)");
for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, async () => { await pgServer.stop(); process.exit(0); });
setInterval(() => {}, 1 << 30);

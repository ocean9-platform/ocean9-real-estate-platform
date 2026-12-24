// Backup of the PostgreSQL database using pg_dump (custom format, restorable with pg_restore).
// Usage: npm run backup -w backend            -> writes backups/ocean9-YYYYMMDD-HHMMSS.dump
//        npm run backup -w backend -- /path/to/dir
// Requires the PostgreSQL client tools (pg_dump) on the machine that runs it.
// With a managed database (RDS, Cloud SQL, ...) prefer the provider's automated snapshots and point-in-time recovery;
// use this script as an extra, portable copy.
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import "dotenv/config";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL is not set.");
  process.exit(1);
}
const outDir = path.resolve(process.argv[2] ?? path.join(root, "backups"));
const keep = Number(process.env.BACKUP_KEEP ?? 14);

fs.mkdirSync(outDir, { recursive: true });
const stamp = new Date().toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15);
const target = path.join(outDir, `ocean9-${stamp}.dump`);

const r = spawnSync("pg_dump", ["--format=custom", "--no-owner", `--file=${target}`, url], { stdio: "inherit" });
if (r.error || r.status !== 0) {
  console.error("pg_dump failed. Is the PostgreSQL client installed (pg_dump on PATH)?");
  process.exit(1);
}
console.log(`Backup written: ${target}`);

const old = fs.readdirSync(outDir).filter((f) => /^ocean9-.*\.dump$/.test(f)).sort().reverse().slice(keep);
for (const f of old) fs.rmSync(path.join(outDir, f));
if (old.length) console.log(`Removed ${old.length} old backup(s)`);

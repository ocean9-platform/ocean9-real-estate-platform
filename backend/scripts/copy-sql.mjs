// tsc only compiles .ts files. The SQL migrations must sit next to the compiled migrate.js.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const from = path.join(root, "src", "db", "migrations");
const to = path.join(root, "dist", "db", "migrations");
fs.mkdirSync(to, { recursive: true });
for (const f of fs.readdirSync(from).filter((n) => n.endsWith(".sql"))) {
  fs.copyFileSync(path.join(from, f), path.join(to, f));
}
console.log(`Copied SQL migrations to ${path.relative(root, to)}`);

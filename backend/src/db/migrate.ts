import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { all, closeDb, execScript, run, tx } from "./connection.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const dir = path.join(here, "migrations");

/** Applies every NNN_name.sql file that has not been applied yet, in order. */
export async function migrate(): Promise<string[]> {
  await execScript(`CREATE TABLE IF NOT EXISTS schema_migrations (
    name TEXT PRIMARY KEY,
    applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`);
  const applied = new Set((await all<{ name: string }>("SELECT name FROM schema_migrations")).map((r) => r.name));
  const files = fs.readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
  const ran: string[] = [];
  for (const file of files) {
    if (applied.has(file)) continue;
    const sql = fs.readFileSync(path.join(dir, file), "utf8");
    await tx(async () => {
      await execScript(sql);
      await run("INSERT INTO schema_migrations (name) VALUES (?)", file);
    });
    ran.push(file);
  }
  return ran;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  migrate()
    .then(async (ran) => {
      console.log(ran.length ? `Applied migrations: ${ran.join(", ")}` : "Database already up to date");
      await closeDb();
    })
    .catch((e) => {
      console.error(e);
      process.exit(1);
    });
}

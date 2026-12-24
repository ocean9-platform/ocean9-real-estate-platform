import { env } from "../config/env.js";
import { closeDb, execScript } from "./connection.js";
import { migrate } from "./migrate.js";
import { seed } from "./seed.js";

/** Development helper: drops every table, re-creates the schema and loads demo data. */
if (env.isProd) {
  console.error("Refusing to reset the database when NODE_ENV=production.");
  process.exit(1);
}
await execScript("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
await migrate();
await seed();
await closeDb();
console.log("Database reset and seeded.");

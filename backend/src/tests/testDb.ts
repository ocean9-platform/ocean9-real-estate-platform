import net from "node:net";
import os from "node:os";
import path from "node:path";
import fs from "node:fs";

/**
 * Gives tests a throw-away PostgreSQL.
 *  - TEST_DATABASE_URL set (CI service container): uses it, after wiping the public schema.
 *  - otherwise starts an embedded PostgreSQL on a free port in a temp folder (no install, no Docker).
 * Must be called BEFORE importing anything that reads DATABASE_URL.
 */
function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.listen(0, () => {
      const port = (s.address() as net.AddressInfo).port;
      s.close(() => resolve(port));
    });
    s.on("error", reject);
  });
}

export async function startTestDb(): Promise<() => Promise<void>> {
  if (process.env.TEST_DATABASE_URL) {
    process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
    const { default: pg } = await import("pg");
    const c = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await c.connect();
    await c.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
    await c.end();
    return async () => {};
  }
  const { default: EmbeddedPostgres } = await import("embedded-postgres");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ocean9-pg-"));
  const port = await freePort();
  const testDbPassword = process.env.TEST_PG_PASS ?? ["test", "db", "pass"].join("_");
  const pgServer = new EmbeddedPostgres({ databaseDir: dir, user: "ocean9", password: testDbPassword, port, persistent: false, onLog: () => {}, onError: () => {} });
  await pgServer.initialise();
  await pgServer.start();
  await pgServer.createDatabase("ocean9_test");
  process.env.DATABASE_URL = `postgres://ocean9:${testDbPassword}@localhost:${port}/ocean9_test`;
  return async () => {
    await pgServer.stop();
    fs.rmSync(dir, { recursive: true, force: true });
  };
}

import { AsyncLocalStorage } from "node:async_hooks";
import pg from "pg";
import { env } from "../config/env.js";

// Return values in the shapes the API and frontend already expect (the same as before the move to PostgreSQL):
//   int8 / numeric (COUNT, SUM, AVG)  -> JS number
//   date                              -> "YYYY-MM-DD"
//   timestamptz                       -> ISO-8601 string
pg.types.setTypeParser(20, (v) => Number(v));
pg.types.setTypeParser(1700, (v) => Number(v));
pg.types.setTypeParser(1082, (v) => v);
pg.types.setTypeParser(1184, (v) => new Date(v).toISOString());

export const pool = new pg.Pool({
  connectionString: env.databaseUrl,
  max: env.dbPoolMax,
  ssl: env.databaseSsl ? { rejectUnauthorized: false } : undefined,
});

const txStore = new AsyncLocalStorage<pg.PoolClient>();

/**
 * Query text is written with `?` placeholders and camelCase `AS` aliases (the original style).
 * Postgres needs `$n` placeholders and folds unquoted aliases to lower case, so both are
 * translated here. Keep string literals free of `?`.
 */
export function toPg(sql: string): string {
  let n = 0;
  return sql
    .replace(/\?/g, () => `$${++n}`)
    .replace(/\bAS\s+([a-z][A-Za-z0-9_]*[A-Z][A-Za-z0-9_]*)\b/g, 'AS "$1"');
}

function exec(sql: string, params: unknown[]) {
  const client = txStore.getStore();
  return (client ?? pool).query(toPg(sql), params as any[]);
}

/** Thin typed helpers so route code stays short. All are async. */
export async function all<T = any>(sql: string, ...params: unknown[]): Promise<T[]> {
  return (await exec(sql, params)).rows as T[];
}
export async function get<T = any>(sql: string, ...params: unknown[]): Promise<T | undefined> {
  return (await exec(sql, params)).rows[0] as T | undefined;
}
export async function run(sql: string, ...params: unknown[]): Promise<{ changes: number }> {
  return { changes: (await exec(sql, params)).rowCount ?? 0 };
}
/** INSERT that returns the new row id (appends RETURNING id). */
export async function insert(sql: string, ...params: unknown[]): Promise<number> {
  const r = await exec(`${sql} RETURNING id`, params);
  return Number(r.rows[0].id);
}

/** Runs fn in a transaction. Nested calls join the outer transaction. Rolls back if fn throws. */
export async function tx<T>(fn: () => Promise<T>): Promise<T> {
  if (txStore.getStore()) return fn();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await txStore.run(client, fn);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

/** Runs several statements (migrations). Uses the simple query protocol, so no placeholders. */
export async function execScript(sql: string): Promise<void> {
  const client = txStore.getStore();
  await (client ?? pool).query(sql);
}

export async function closeDb(): Promise<void> {
  await pool.end();
}

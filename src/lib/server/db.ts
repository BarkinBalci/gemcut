import "server-only";

import { createDatabaseConnector } from "@aws-amplifygen3/db-js";
import pg from "pg";

// Logs in as amplify_admin, the tables' owner, which row level security doesn't filter: server only.
// Built on first use, not at import: `next build` imports routes, and the connector throws there.

type PoolHolder = { promise?: Promise<pg.Pool> };

// On globalThis so dev-server reloads reuse one pool.
const holder = ((globalThis as { __gemcutPool?: PoolHolder }).__gemcutPool ??= {});

async function createPool(): Promise<pg.Pool> {
  const connector = createDatabaseConnector();
  const pool = new pg.Pool({
    ...(await connector.pgConfig()),
    // Fail a stuck statement well inside the 60 s request limit.
    statement_timeout: 20_000,
    idle_in_transaction_session_timeout: 20_000,
  });
  pool.on("error", (error) => {
    // An idle client lost its connection; the pool replaces it on the next checkout.
    console.error("Postgres pool error", error);
  });
  return pool;
}

export function getPool(): Promise<pg.Pool> {
  if (!holder.promise) {
    holder.promise = createPool().catch((error) => {
      holder.promise = undefined;
      throw error;
    });
  }
  return holder.promise;
}

export async function query<Row extends pg.QueryResultRow>(
  text: string,
  values: unknown[] = [],
): Promise<pg.QueryResult<Row>> {
  const pool = await getPool();
  return pool.query<Row>(text, values);
}

/** Call no other services inside `work`: the transaction holds a connection and its locks. */
export async function transaction<T>(work: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const pool = await getPool();
  const client = await pool.connect();
  try {
    await client.query("begin");
    const result = await work(client);
    await client.query("commit");
    return result;
  } catch (error) {
    await client.query("rollback").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

export function toVectorLiteral(values: readonly number[]): string {
  return `[${values.join(",")}]`;
}

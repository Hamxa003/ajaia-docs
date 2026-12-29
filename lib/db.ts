import { mkdirSync } from "node:fs";
import path from "node:path";
import { BACKFILL_VERSIONS_SQL, SCHEMA_SQL, seed, setDemoPasswords } from "./schema";

export type Row = Record<string, unknown>;
export type Query = <T = Row>(sql: string, params?: unknown[]) => Promise<T[]>;
export type Db = {
  query: Query;
  transaction: <T>(fn: (query: Query) => Promise<T>) => Promise<T>;
};

async function connectPostgres(connectionString: string): Promise<Db> {
  const { Pool } = await import("pg");
  // Keep the pool small: each serverless instance opens its own.
  const pool = new Pool({ connectionString, max: 3 });
  pool.on("error", (error) => console.error("Idle Postgres client failed", error));
  return {
    query: async (sql, params) => (await pool.query(sql, params)).rows,
    transaction: async (fn) => {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const result = await fn(async (sql, params) => (await client.query(sql, params)).rows);
        await client.query("COMMIT");
        return result;
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally {
        client.release();
      }
    },
  };
}

/** Embedded Postgres. Pass no directory for an in-memory database (used by tests). */
export async function connectEmbedded(directory?: string): Promise<Db> {
  const { PGlite } = await import("@electric-sql/pglite");
  if (directory) mkdirSync(directory, { recursive: true });
  const lite = await PGlite.create(directory);
  return {
    query: async <T>(sql: string, params?: unknown[]) => (await lite.query<T>(sql, params)).rows,
    transaction: (fn) =>
      lite.transaction((tx) =>
        fn(async <T>(sql: string, params?: unknown[]) => (await tx.query<T>(sql, params)).rows),
      ),
  };
}

export async function migrate(db: Db) {
  await db.transaction(async (query) => {
    // Several serverless instances can start at once; let one set up at a time.
    await query("SELECT pg_advisory_xact_lock(727274)");
    for (const statement of SCHEMA_SQL) await query(statement);
    await seed(query);
    await setDemoPasswords(query);
    await query(BACKFILL_VERSIONS_SQL);
  });
}

async function connect(): Promise<Db> {
  const url = process.env.DATABASE_URL;
  if (!url && process.env.VERCEL) {
    throw new Error("DATABASE_URL must be set: this host has no durable disk.");
  }
  const db = url
    ? await connectPostgres(url)
    : await connectEmbedded(path.join(process.cwd(), ".data", "pg"));
  await migrate(db);
  return db;
}

// Kept on globalThis so hot reload does not open the embedded database twice.
const store = globalThis as unknown as { ajaiaDb?: Promise<Db> };

export function getDb(): Promise<Db> {
  store.ajaiaDb ??= connect().catch((error) => {
    store.ajaiaDb = undefined; // allow the next request to retry
    throw error;
  });
  return store.ajaiaDb;
}

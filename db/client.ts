import { drizzle } from "drizzle-orm/node-postgres";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { Pool } from "pg";
import * as schema from "./schema";

// Satisfied by both node-postgres (production) and PGlite (unit tests).
export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

let cached: Db | undefined;

/**
 * Lazily creates the production database; DATABASE_URL is read on first call only. In
 * production it must be Neon's pooled (`-pooler`) connection string (README §3).
 */
export function getDb(): Db {
  if (!cached) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set");
    // Small per-instance pool: many serverless instances share Neon's pooler.
    const pool = new Pool({ connectionString: url, max: 5 });
    // An idle client dropped by the server (e.g. Neon scaling to zero) emits 'error' on the
    // pool; without a listener that would crash the whole process.
    pool.on("error", (e) => console.error("pg pool error", e.message));
    cached = drizzle(pool, { schema });
  }
  return cached;
}

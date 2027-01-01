import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

// node-postgres over TCP, not Neon's HTTP driver: booking needs an interactive transaction
// (SELECT ... FOR UPDATE, then INSERT), which a one-shot HTTP query cannot hold open.
const globalForDb = globalThis as unknown as { shuttleflowPool?: Pool };

// One pool per process; kept on globalThis so `next dev` hot reloads do not leak connections.
const pool = globalForDb.shuttleflowPool ??= new Pool({
  connectionString: process.env.DATABASE_URL ?? "postgresql://localhost:5432/shuttleflow",
  max: Number(process.env.DB_POOL_SIZE ?? 5),
  // Fail a request instead of hanging it forever when every connection is busy.
  connectionTimeoutMillis: 10_000,
});
// The database closing an idle connection must not crash the process: pg emits it as an "error" event.
if (pool.listenerCount("error") === 0) {
  pool.on("error", (error) => console.error("Idle database connection error:", error.name));
}

export const db = drizzle(pool, { schema });

/** The pool-backed db or an open transaction: repositories accept either. */
export type Executor = Pick<typeof db, "select" | "selectDistinctOn" | "insert" | "update" | "delete" | "execute" | "$count">;

export const closePool = () => pool.end();

/** PostgreSQL error code of a failed query (drizzle wraps the driver error as `cause`). */
export function pgCode(error: unknown): string | undefined {
  const e = error as { code?: unknown; cause?: unknown } | null;
  if (typeof e?.code === "string") return e.code;
  return e?.cause ? pgCode(e.cause) : undefined;
}

export const isUniqueViolation = (error: unknown) => pgCode(error) === "23505";
export const isExclusionViolation = (error: unknown) => pgCode(error) === "23P01";

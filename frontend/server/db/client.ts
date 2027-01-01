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

// Slot times are the gyms' wall-clock times (Pacific), and "now" comes from the database clock, so
// every session must run in that zone. Hosted PostgreSQL defaults to GMT, which would make slots
// count as started 7-8 hours early. Set per connection: a database-level default does not reach
// sessions opened through a connection pooler.
if (pool.listenerCount("connect") === 0) {
  pool.on("connect", (client) => {
    client.query("SELECT set_config('TimeZone', $1, false)", [process.env.DB_TIMEZONE ?? "America/Los_Angeles"])
      .catch((error: Error) => console.error("Could not set the session time zone:", error.name));
  });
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

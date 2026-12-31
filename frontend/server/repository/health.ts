import { sql } from "drizzle-orm";
import type { Executor } from "../db/client";

/** Round-trips to the database; throws when it is unreachable. */
export async function ping(db: Executor) {
  await db.execute(sql`SELECT 1`);
}

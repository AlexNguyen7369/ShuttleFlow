import { sql } from "drizzle-orm";
import type { Executor } from "../db/client";
import { metricsCounters } from "../db/schema";

/** Adds one to a counter, creating it on first use, and returns the new value. One statement, so concurrent requests never lose a count. */
export async function increment(db: Executor, name: string): Promise<number> {
  const [row] = await db.insert(metricsCounters).values({ name, value: 1 })
    .onConflictDoUpdate({ target: metricsCounters.name, set: { value: sql`${metricsCounters.value} + 1` } })
    .returning({ value: metricsCounters.value });
  return row.value;
}

export async function findAll(db: Executor): Promise<Record<string, number>> {
  const rows = await db.select().from(metricsCounters);
  return Object.fromEntries(rows.map((row) => [row.name, row.value]));
}

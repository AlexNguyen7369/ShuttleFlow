import { sql } from "drizzle-orm";
import { db, pgCode } from "../db/client";

/** "Process is running" is not "app can serve": the check asks the database every time. */
export async function check() {
  try {
    await db.execute(sql`SELECT 1`);
    return { status: "UP", database: "UP" };
  } catch (error) {
    console.error("Health check: database unreachable:", pgCode(error) ?? (error as Error).name);
    return { status: "DOWN", database: "DOWN" };
  }
}

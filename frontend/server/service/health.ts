import { db, pgCode } from "../db/client";
import { ping } from "../repository/health";

/** "Process is running" is not "app can serve": the check asks the database every time. */
export async function check() {
  try {
    await ping(db);
    return { status: "UP", database: "UP" };
  } catch (error) {
    console.error("Health check: database unreachable:", pgCode(error) ?? (error as Error).name);
    return { status: "DOWN", database: "DOWN" };
  }
}

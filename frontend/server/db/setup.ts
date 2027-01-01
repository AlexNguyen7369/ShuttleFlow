import { readFileSync } from "node:fs";
import path from "node:path";
import { sql } from "drizzle-orm";
import { migrate as runMigrations } from "drizzle-orm/node-postgres/migrator";
import { db } from "./client";

const folder = path.join(process.cwd(), "drizzle");

/** Applies every migration in drizzle/ that this database has not run yet. */
export const migrate = () => runMigrations(db, { migrationsFolder: folder });

/** Loads the demo data, but only into an empty database, so real data is never overwritten. */
export async function seedIfEmpty(): Promise<boolean> {
  const { rows } = await db.execute(sql`SELECT 1 FROM users LIMIT 1`);
  if (rows.length > 0) return false;
  // SEED_FILE lets the tests load their own small fixture instead of the demo data.
  const file = process.env.SEED_FILE ?? path.join(folder, "seed.sql");
  await db.execute(sql.raw(readFileSync(file, "utf8")));
  return true;
}

/** Drops everything and rebuilds from migrations + seed. Local and test databases only. */
export async function reset() {
  await db.execute(sql.raw("DROP SCHEMA IF EXISTS drizzle CASCADE; DROP SCHEMA public CASCADE; CREATE SCHEMA public"));
  await migrate();
  await seedIfEmpty();
}

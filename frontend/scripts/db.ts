// npm run db:migrate | db:seed | db:reset
import { existsSync } from "node:fs";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const command = process.argv[2];
const url = process.env.DATABASE_URL ?? "postgresql://localhost:5432/shuttleflow";

async function main() {
  // Imported after the env file is loaded: the client reads DATABASE_URL when it is first imported.
  const { migrate, seedIfEmpty, reset } = await import("../server/db/setup");
  const { closePool } = await import("../server/db/client");
  try {
    if (command === "migrate") {
      await migrate();
      console.log("Migrations applied.");
    } else if (command === "seed") {
      console.log((await seedIfEmpty()) ? "Seed data loaded." : "Database already has data; seed skipped.");
    } else if (command === "reset") {
      // reset drops every table, so it refuses anything that is not a local database.
      const host = new URL(url).hostname;
      if (!["localhost", "127.0.0.1", ""].includes(host)) {
        throw new Error(`db:reset only runs against a local database, not ${host}.`);
      }
      await reset();
      console.log("Database reset: migrations applied and seed data loaded.");
    } else {
      throw new Error("Usage: tsx scripts/db.ts migrate|seed|reset");
    }
  } finally {
    await closePool();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});

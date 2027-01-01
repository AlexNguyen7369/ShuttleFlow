import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": import.meta.dirname } },
  test: {
    include: ["tests/**/*.test.ts"],
    setupFiles: ["tests/setup.ts"],
    // Every test file rebuilds the same real PostgreSQL database, so files run one at a time.
    fileParallelism: false,
    env: {
      DATABASE_URL: process.env.TEST_DATABASE_URL ?? "postgresql://localhost:5432/shuttleflow_ts_test",
      DB_POOL_SIZE: "12",
      NOTIFICATION_BACKOFF_MS: "1",
      JWT_SECRET: "test-only-secret-that-is-at-least-32-bytes-long",
      SEED_FILE: "tests/fixture.sql",
    },
  },
});

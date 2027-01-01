import { sql } from "drizzle-orm";
import { expect, it } from "vitest";
import { db } from "@/server/db/client";
import { reset } from "@/server/db/setup";

// The other suites load tests/fixture.sql; this one proves the real demo seed still loads.
it("the demo seed loads: four gyms, each with hours, classes, coaches, courts and bookable slots", async () => {
  const fixture = process.env.SEED_FILE;
  delete process.env.SEED_FILE;
  try {
    await reset();
  } finally {
    process.env.SEED_FILE = fixture;
  }
  const { rows } = await db.execute(sql`
    SELECT g.name,
      (SELECT COUNT(*)::int FROM gym_hours h WHERE h.gym_id = g.gym_id) AS hours,
      (SELECT COUNT(*)::int FROM gym_classes c WHERE c.gym_id = g.gym_id) AS classes,
      (SELECT COUNT(*)::int FROM gym_coaches c WHERE c.gym_id = g.gym_id) AS coaches,
      (SELECT COUNT(*)::int FROM providers p WHERE p.gym_id = g.gym_id AND p.user_id = g.manager_user_id) AS courts,
      (SELECT COUNT(*)::int FROM availability_slots s JOIN providers p USING (provider_id)
        WHERE p.gym_id = g.gym_id AND s.status = 'OPEN' AND s.start_time > CURRENT_TIMESTAMP) AS open_slots
    FROM gyms g ORDER BY g.gym_id`);
  expect(rows.map((r) => [r.name, r.courts])).toEqual([
    ["Bintang Badminton Fremont", 4], ["Bintang Badminton Santa Clara", 4],
    ["Bintang Badminton Burlingame", 4], ["Bay Badminton Center Milpitas", 5],
  ]);
  for (const row of rows) {
    expect(row.hours).toBeGreaterThan(0);
    expect(row.classes).toBeGreaterThan(0);
    expect(row.coaches).toBeGreaterThan(0);
    expect(row.open_slots).toBeGreaterThan(100);
  }
  const booked = await db.execute(sql`SELECT COUNT(*)::int AS n FROM appointments WHERE status = 'BOOKED'`);
  expect(booked.rows[0].n).toBe(1);
});

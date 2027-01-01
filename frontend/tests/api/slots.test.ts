import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { GET as missing } from "@/app/api/[...path]/route";
import { GET as health, POST as healthPost } from "@/app/api/health/route";
import { GET as home } from "@/app/api/route";
import { GET as slots } from "@/app/api/slots/route";
import { db } from "@/server/db/client";
import { availabilitySlots } from "@/server/db/schema";
import { reset } from "@/server/db/setup";
import { addDays, dbNow } from "@/server/time";
import { call } from "../helpers";

let today: string;
beforeAll(async () => {
  await reset();
  today = (await dbNow(db)).slice(0, 10);
});

const get = (query = "") => call(slots, "GET", `/api/slots${query}`);

it("every database session runs in the gyms' time zone, whatever the server default is", async () => {
  await db.execute(sql`ALTER DATABASE ${sql.raw('"' + (await db.execute(sql`SELECT current_database() AS name`)).rows[0].name + '"')} SET timezone = 'UTC'`);
  try {
    const { Pool } = await import("pg");
    const fresh = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
    expect((await fresh.query("SHOW timezone")).rows[0].TimeZone).toBe("UTC"); // a plain session gets the server default
    await fresh.end();
    // The app's pool: force brand-new connections, which the connect hook must move to Pacific.
    const zones = await Promise.all(Array.from({ length: 12 }, () => db.execute(sql`SELECT current_setting('TimeZone') AS tz, pg_sleep(0.05)`)));
    expect(new Set(zones.map((z) => z.rows[0].tz))).toEqual(new Set(["America/Los_Angeles"]));
  } finally {
    await db.execute(sql`ALTER DATABASE ${sql.raw('"' + (await db.execute(sql`SELECT current_database() AS name`)).rows[0].name + '"')} RESET timezone`);
  }
});

describe("GET /api/slots", () => {
  it("lists only open, future slots, earliest first, in the DTO shape", async () => {
    const { status, json } = await get();
    expect(status).toBe(200);
    expect(json).toHaveLength(7); // the seed's eighth slot is BOOKED
    expect(json.map((s: { startTime: string }) => s.startTime)).toEqual([...json.map((s: { startTime: string }) => s.startTime)].sort());
    expect(json[0]).toEqual({
      slotId: 1, gymName: "ShuttleFlow Arena", providerName: "Court 3", serviceName: "Singles Court Rental",
      startTime: `${addDays(today, 1)}T09:00:00`, endTime: `${addDays(today, 1)}T10:00:00`, price: 20,
    });
  });

  it("hides past and cancelled slots", async () => {
    await db.insert(availabilitySlots).values([
      { providerId: 1, serviceId: 1, startTime: sql`LOCALTIMESTAMP - INTERVAL '2 hours'`, endTime: sql`LOCALTIMESTAMP - INTERVAL '1 hour'` },
      { providerId: 2, serviceId: 3, startTime: `${addDays(today, 9)} 09:00:00`, endTime: `${addDays(today, 9)} 10:00:00`, status: "CANCELLED" },
    ]);
    expect((await get()).json).toHaveLength(7);
  });

  it("filters by session type, provider, service and date", async () => {
    expect((await get("?sessionType=COACHING")).json.map((s: { slotId: number }) => s.slotId)).toEqual([5, 6, 7]);
    expect((await get("?sessionType=OPEN_PLAY")).json).toHaveLength(4);
    expect((await get("?providerId=2")).json).toHaveLength(3);
    expect((await get("?gymId=1")).json).toHaveLength(7);
    expect((await get("?gymId=1&sessionType=COACHING")).json).toHaveLength(3);
    expect((await get("?gymId=2")).json).toEqual([]);
    expect((await get("?serviceId=2")).json.map((s: { slotId: number }) => s.slotId)).toEqual([2, 3]);
    expect((await get(`?date=${addDays(today, 1)}`)).json.map((s: { slotId: number }) => s.slotId)).toEqual([1, 5, 2]);
    expect((await get(`?date=${addDays(today, 4)}`)).json).toEqual([]);
  });

  it("pages 10 at a time with LIMIT/OFFSET", async () => {
    const extra = Array.from({ length: 8 }, (_, i) => ({
      providerId: 1, serviceId: 1, startTime: `${addDays(today, 20 + i)} 09:00:00`, endTime: `${addDays(today, 20 + i)} 10:00:00`,
    }));
    await db.insert(availabilitySlots).values(extra);
    expect((await get()).json).toHaveLength(10);
    expect((await get("?page=2")).json).toHaveLength(5);
    expect((await get("?page=3")).json).toEqual([]);
  });

  it("400 for invalid parameters", async () => {
    const cases: [string, string][] = [
      ["?page=0", "page must be 1 or greater."],
      ["?page=abc", "Invalid value for 'page'."],
      ["?providerId=0", "providerId must be a positive number."],
      ["?gymId=0", "gymId must be a positive number."],
      ["?gymId=x", "Invalid value for 'gymId'."],
      ["?serviceId=-1", "serviceId must be a positive number."],
      ["?sessionType=YOGA", "sessionType must be OPEN_PLAY or COACHING."],
      ["?date=2026-13-45", "Invalid value for 'date'."],
      [`?date=${addDays(today, -1)}`, "date must be today or later."],
    ];
    for (const [query, error] of cases) {
      const response = await get(query);
      expect([query, response.status, response.json]).toEqual([query, 400, { error }]);
    }
  });

  it("treats a filter value as data, not SQL", async () => {
    const response = await get("?sessionType=COACH'%20OR%20'1'='1");
    expect(response.status).toBe(400);
  });
});

describe("GET /api and /api/health", () => {
  it("reports the app name and the number of bookable slots", async () => {
    const { json } = await call(home, "GET", "/api");
    expect(json).toEqual({ appName: "ShuttleFlow", openSlotCount: 15, gymCount: 1, courtCount: 1 });
  });

  it("is UP when the database answers", async () => {
    const response = await call(health, "GET", "/api/health");
    expect([response.status, response.json]).toEqual([200, { status: "UP", database: "UP" }]);
  });
});

describe("unknown /api path", () => {
  it("404 as JSON, not an HTML page", async () => {
    const { status, json } = await call(missing, "GET", "/api/nope", { params: { path: ["nope"] } as never });
    expect([status, json]).toEqual([404, { error: "Not Found" }]);
  });

  it("405 as JSON for a method a route does not serve", async () => {
    const { status, json } = await call(healthPost, "POST", "/api/health");
    expect([status, json]).toEqual([405, { error: "Method Not Allowed" }]);
  });
});

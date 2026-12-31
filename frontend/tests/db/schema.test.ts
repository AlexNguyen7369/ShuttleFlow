import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { db, isUniqueViolation, pgCode } from "@/server/db/client";
import { appointments, availabilitySlots, users } from "@/server/db/schema";
import { migrate, reset, seedIfEmpty } from "@/server/db/setup";

beforeAll(reset);

describe("migrations and seed", () => {
  it("loads the demo data", async () => {
    expect(await db.$count(users)).toBe(4);
    expect(await db.$count(availabilitySlots)).toBe(8);
    expect(await db.$count(appointments)).toBe(1);
  });

  it("is safe to run again: migrations are skipped and existing data is kept", async () => {
    await migrate();
    expect(await seedIfEmpty()).toBe(false);
    expect(await db.$count(users)).toBe(4);
  });

  it("returns timestamps as wall-clock strings, not Date objects", async () => {
    const [slot] = await db.select().from(availabilitySlots).limit(1);
    expect(slot.startTime).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/);
  });
});

describe("constraints the booking rules depend on", () => {
  it("rejects a second active booking for one slot", async () => {
    // Slot 8 is already booked by the seed data.
    const second = db.insert(appointments).values({ slotId: 8, userId: 4, status: "BOOKED", activeSlotId: 8 });
    await expect(second).rejects.toSatisfy(isUniqueViolation);
  });

  it("allows any number of cancelled bookings for one slot", async () => {
    const cancelled = { slotId: 8, userId: 4, status: "CANCELLED", activeSlotId: null };
    await db.insert(appointments).values([cancelled, cancelled]);
    expect(await db.$count(appointments, sql`slot_id = 8 AND status = 'CANCELLED'`)).toBe(2);
  });

  it("rejects a BOOKED row whose active_slot_id does not mirror slot_id", async () => {
    const broken = db.insert(appointments).values({ slotId: 1, userId: 3, status: "BOOKED", activeSlotId: 2 });
    await expect(broken).rejects.toSatisfy((e) => pgCode(e) === "23514");
  });

  it("rejects a BOOKED row with no active_slot_id, which would bypass the UNIQUE key", async () => {
    const hidden = db.insert(appointments).values({ slotId: 8, userId: 4, status: "BOOKED", activeSlotId: null });
    await expect(hidden).rejects.toSatisfy((e) => pgCode(e) === "23514");
  });

  it("rejects an unknown role and a slot that ends before it starts", async () => {
    const badRole = db.insert(users).values({ email: "x@y.z", passwordHash: "h", fullName: "X", role: "ADMIN" });
    await expect(badRole).rejects.toSatisfy((e) => pgCode(e) === "23514");
    const badSlot = db.insert(availabilitySlots).values({
      providerId: 1, serviceId: 1, startTime: "2099-01-01 10:00:00", endTime: "2099-01-01 09:00:00",
    });
    await expect(badSlot).rejects.toSatisfy((e) => pgCode(e) === "23514");
  });
});

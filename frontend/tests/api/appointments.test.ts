import { eq, sql } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { DELETE as cancelRoute } from "@/app/api/appointments/[appointmentId]/route";
import { GET as listRoute, POST as bookRoute } from "@/app/api/appointments/route";
import { db } from "@/server/db/client";
import { appointments, availabilitySlots, notifications } from "@/server/db/schema";
import { reset } from "@/server/db/setup";
import { book } from "@/server/service/appointments";
import { ALEX, call, COURT, JAMIE, statusOf } from "../helpers";

beforeEach(reset);

const post = (body: unknown, as: typeof ALEX | null = ALEX) => call(bookRoute, "POST", "/api/appointments", { body, as });
const cancel = (id: string, as: typeof ALEX | null = ALEX) =>
  call(cancelRoute, "DELETE", `/api/appointments/${id}`, { as, params: { appointmentId: id } });
const slotStatus = async (slotId: number) =>
  (await db.select().from(availabilitySlots).where(eq(availabilitySlots.slotId, slotId)))[0].status;
const pastSlot = async (status: string) => {
  const [slot] = await db.insert(availabilitySlots).values({
    providerId: 1, serviceId: 1, status,
    startTime: sql`LOCALTIMESTAMP - INTERVAL '2 hours'`, endTime: sql`LOCALTIMESTAMP - INTERVAL '1 hour'`,
  }).returning();
  return slot.slotId;
};

describe("POST /api/appointments", () => {
  it("books an open slot: 201, slot becomes BOOKED, one outbox row in the same transaction", async () => {
    const response = await post({ slotId: 1 });
    expect(response.status).toBe(201);
    expect(response.json).toMatchObject({
      appointmentId: 2, slotId: 1, gymName: "ShuttleFlow Arena", providerName: "Court 3", serviceName: "Singles Court Rental", status: "BOOKED",
    });
    expect(response.json.startTime).toMatch(/^\d{4}-\d{2}-\d{2}T09:00:00$/);
    expect(await slotStatus(1)).toBe("BOOKED");
    const [row] = await db.select().from(notifications);
    expect(row).toMatchObject({
      appointmentId: 2, idempotencyKey: "BOOKED:2", type: "BOOKING_CONFIRMED", recipient: ALEX.email,
    });
    expect(row.message).toMatch(/^Your Singles Court Rental at Court 3 \(ShuttleFlow Arena\) on \w{3} \w{3} \d{1,2}, 9:00 AM is booked\.$/);
  });

  it("409 'Court is already booked.' for a slot someone else holds, and nothing is written", async () => {
    await post({ slotId: 1 });
    const second = await post({ slotId: 1 }, JAMIE);
    expect([second.status, second.json]).toEqual([409, { error: "Court is already booked." }]);
    expect(await db.$count(appointments, eq(appointments.slotId, 1))).toBe(1);
    expect(await db.$count(notifications)).toBe(1);
  });

  it("401 without login, 403 for a provider", async () => {
    expect((await post({ slotId: 1 }, null)).status).toBe(401);
    expect((await post({ slotId: 1 }, COURT)).status).toBe(403);
    expect(await slotStatus(1)).toBe("OPEN");
  });

  it("validates the request", async () => {
    const cases: [unknown, number, string][] = [
      [{}, 400, "slotId must be a positive number."],
      [{ slotId: 0 }, 400, "slotId must be a positive number."],
      [{ slotId: "abc" }, 400, "Malformed request."],
      [{ slotId: 1, serviceId: 0 }, 400, "serviceId must be a positive number."],
      [{ slotId: 1, serviceId: 2 }, 400, "serviceId does not match the selected slot."],
      [{ slotId: 999 }, 404, "Slot not found."],
    ];
    for (const [body, status, error] of cases) {
      const response = await post(body);
      expect([body, response.status, response.json]).toEqual([body, status, { error }]);
    }
    expect((await post({ slotId: 1, serviceId: 1 })).status).toBe(201);
  });

  it("409 for a slot that has already started", async () => {
    const response = await post({ slotId: await pastSlot("OPEN") });
    expect([response.status, response.json]).toEqual([409, { error: "This slot has already started." }]);
  });

  it("rolls the whole booking back when a later step fails", async () => {
    // Force the outbox insert to fail: the appointment and slot change must not survive it.
    await db.execute(sql`ALTER TABLE notifications ADD CONSTRAINT test_block CHECK (type <> 'BOOKING_CONFIRMED')`);
    expect((await post({ slotId: 1 })).status).toBe(500);
    expect(await slotStatus(1)).toBe("OPEN");
    expect(await db.$count(appointments, eq(appointments.slotId, 1))).toBe(0);
  });
});

describe("concurrent booking", () => {
  it("lets exactly one of 12 simultaneous requests for one slot win", async () => {
    const attempts = Array.from({ length: 12 }, (_, i) => statusOf(book({ slotId: 1 }, i % 2 ? ALEX : JAMIE)));
    const results = await Promise.all(attempts);
    expect(results.filter((r) => r === "no error")).toHaveLength(1);
    expect(results.filter((r) => r !== "no error")).toEqual(Array(11).fill([409, "Court is already booked."]));
    expect(await db.$count(appointments, eq(appointments.activeSlotId, 1))).toBe(1);
    expect(await db.$count(notifications)).toBe(1);
  });

  it("the UNIQUE key stops a booking that skips the lock and the status check", async () => {
    await post({ slotId: 1 });
    // Simulate a path that forgot to mark the slot BOOKED: the service's checks pass, the key does not.
    await db.update(availabilitySlots).set({ status: "OPEN" }).where(eq(availabilitySlots.slotId, 1));
    expect(await statusOf(book({ slotId: 1 }, JAMIE))).toEqual([409, "Court is already booked."]);
    expect(await db.$count(appointments, eq(appointments.slotId, 1))).toBe(1);
  });
});

describe("GET /api/appointments", () => {
  it("shows upcoming bookings by default and the rest under history", async () => {
    await post({ slotId: 3 });
    await post({ slotId: 1 });
    await cancel("3");
    const past = await pastSlot("BOOKED");
    await db.insert(appointments).values({ slotId: past, userId: 3, activeSlotId: past });

    const upcoming = await call(listRoute, "GET", "/api/appointments", { as: ALEX });
    expect(upcoming.json.map((a: { slotId: number }) => a.slotId)).toEqual([8, 3]); // earliest first
    const history = await call(listRoute, "GET", "/api/appointments?view=history", { as: ALEX });
    expect(history.json.map((a: { status: string }) => a.status)).toEqual(["CANCELLED", "COMPLETED"]);
    expect((await call(listRoute, "GET", "/api/appointments", { as: JAMIE })).json).toEqual([]);
  });

  it("400 for an unknown view, 401 without login", async () => {
    const bad = await call(listRoute, "GET", "/api/appointments?view=all", { as: ALEX });
    expect([bad.status, bad.json]).toEqual([400, { error: "view must be upcoming or history." }]);
    expect((await call(listRoute, "GET", "/api/appointments")).status).toBe(401);
  });
});

describe("DELETE /api/appointments/{id}", () => {
  it("cancels, reopens the slot, keeps the history row and queues a notification", async () => {
    await post({ slotId: 1 });
    expect((await cancel("2")).status).toBe(204);
    expect(await slotStatus(1)).toBe("OPEN");
    const [row] = await db.select().from(appointments).where(eq(appointments.appointmentId, 2));
    expect(row).toMatchObject({ status: "CANCELLED", activeSlotId: null });
    const outbox = await db.select().from(notifications).orderBy(notifications.notificationId);
    expect(outbox.map((n) => n.idempotencyKey)).toEqual(["BOOKED:2", "CANCELLED:2"]);
    expect(outbox[1].message).toMatch(/was cancelled\.$/);
  });

  it("lets the slot be booked again after a cancellation", async () => {
    await post({ slotId: 1 });
    await cancel("2");
    const again = await post({ slotId: 1 }, JAMIE);
    expect([again.status, again.json.appointmentId]).toEqual([201, 3]);
  });

  it("rejects someone else's, a repeated, a past, an unknown and a malformed cancellation", async () => {
    await post({ slotId: 1 });
    expect((await cancel("2", JAMIE)).status).toBe(403);
    expect((await cancel("2", null)).status).toBe(401);
    await cancel("2");
    const twice = await cancel("2");
    expect([twice.status, twice.json]).toEqual([409, { error: "Appointment is already cancelled." }]);
    const past = await pastSlot("BOOKED");
    const [old] = await db.insert(appointments).values({ slotId: past, userId: 3, activeSlotId: past }).returning();
    const late = await cancel(String(old.appointmentId));
    expect([late.status, late.json]).toEqual([409, { error: "Past appointments cannot be cancelled." }]);
    expect((await cancel("999")).status).toBe(404);
    expect((await cancel("0")).json).toEqual({ error: "appointmentId must be a positive number." });
    expect((await cancel("abc")).json).toEqual({ error: "Invalid value for 'appointmentId'." });
  });
});

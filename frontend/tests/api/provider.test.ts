import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { GET as appointmentsRoute } from "@/app/api/provider/appointments/route";
import { GET as servicesRoute } from "@/app/api/provider/services/route";
import { DELETE as removeRoute } from "@/app/api/provider/slots/[slotId]/route";
import { POST as providerLogin } from "@/app/api/auth/provider/login/route";
import { GET as mySlotsRoute, POST as createRoute } from "@/app/api/provider/slots/route";
import { GET as slotsRoute } from "@/app/api/slots/route";
import { db } from "@/server/db/client";
import { availabilitySlots, providers, services } from "@/server/db/schema";
import { reset } from "@/server/db/setup";
import { book, cancel } from "@/server/service/appointments";
import { addDays, dbNow } from "@/server/time";
import { ALEX, call, COACH, COURT } from "../helpers";

let day: string;
beforeEach(async () => {
  await reset();
  day = addDays((await dbNow(db)).slice(0, 10), 10);
});

const create = (body: unknown, as: typeof COURT | null = COURT) => call(createRoute, "POST", "/api/provider/slots", { body, as });
const remove = (id: string, as: typeof COURT | null = COURT) =>
  call(removeRoute, "DELETE", `/api/provider/slots/${id}`, { as, params: { slotId: id } });
const slot = async (slotId: number) => (await db.select().from(availabilitySlots).where(eq(availabilitySlots.slotId, slotId)))[0];

describe("POST /api/provider/slots", () => {
  it("publishes an open slot that customers can then see", async () => {
    const response = await create({ serviceId: 2, startTime: `${day}T14:00`, endTime: `${day}T15:00:00` });
    expect(response.status).toBe(201);
    expect(response.json).toEqual({
      slotId: 9, gymName: "ShuttleFlow Arena", providerName: "Court 3", serviceName: "Doubles Court Rental",
      startTime: `${day}T14:00:00`, endTime: `${day}T15:00:00`, price: 20,
    });
    const listed = await call(slotsRoute, "GET", `/api/slots?date=${day}`);
    expect(listed.json.map((s: { slotId: number }) => s.slotId)).toEqual([9]);
  });

  it("409 for a second slot at the same start time (UNIQUE provider_id, start_time)", async () => {
    const body = { serviceId: 1, startTime: `${day}T14:00:00`, endTime: `${day}T15:00:00` };
    await create(body);
    const again = await create({ ...body, serviceId: 2 });
    expect([again.status, again.json]).toEqual([409, { error: "A slot already exists for this provider and start time." }]);
  });

  it("409 for a slot that overlaps another of the provider's slots; back-to-back and other providers are fine", async () => {
    await create({ serviceId: 1, startTime: `${day}T14:00:00`, endTime: `${day}T15:00:00` });
    const overlap = await create({ serviceId: 2, startTime: `${day}T14:30:00`, endTime: `${day}T15:30:00` });
    expect([overlap.status, overlap.json]).toEqual([409, { error: "This slot overlaps another of your slots." }]);
    const inside = await create({ serviceId: 1, startTime: `${day}T13:00:00`, endTime: `${day}T16:00:00` });
    expect(inside.status).toBe(409);
    expect((await create({ serviceId: 1, startTime: `${day}T15:00:00`, endTime: `${day}T16:00:00` })).status).toBe(201);
    expect((await create({ serviceId: 3, startTime: `${day}T14:30:00`, endTime: `${day}T15:30:00` }, COACH)).status).toBe(201);
  });

  it("a removed (CANCELLED) slot does not block a new overlapping one", async () => {
    const first = await create({ serviceId: 1, startTime: `${day}T14:00:00`, endTime: `${day}T15:00:00` });
    const booked = await book({ slotId: first.json.slotId }, ALEX);
    await cancel(booked.appointmentId, ALEX);
    expect((await remove(String(first.json.slotId))).status).toBe(204);
    expect((await slot(first.json.slotId)).status).toBe("CANCELLED");
    expect((await create({ serviceId: 1, startTime: `${day}T14:30:00`, endTime: `${day}T15:30:00` })).status).toBe(201);
  });

  it("rejects another provider's service, an unknown service, customers and anonymous callers", async () => {
    const body = { serviceId: 3, startTime: `${day}T14:00:00`, endTime: `${day}T15:00:00` };
    expect((await create(body)).status).toBe(403); // service 3 is Coach Kim's
    expect((await create(body, COACH)).status).toBe(201);
    expect((await create({ ...body, serviceId: 99 })).json).toEqual({ error: "Service not found." });
    expect((await call(createRoute, "POST", "/api/provider/slots", { body, as: ALEX })).status).toBe(403);
    expect((await create(body, null)).status).toBe(401);
  });

  it("validates the request", async () => {
    const ok = { serviceId: 1, startTime: `${day}T14:00:00`, endTime: `${day}T15:00:00` };
    const cases: [unknown, string][] = [
      [{ ...ok, serviceId: 0 }, "serviceId must be a positive number."],
      [{ serviceId: 1, startTime: ok.startTime }, "startTime and endTime are required."],
      [{ ...ok, endTime: ok.startTime }, "endTime must be after startTime."],
      [{ ...ok, startTime: "2020-01-01T09:00:00", endTime: "2020-01-01T10:00:00" }, "startTime must be in the future."],
      [{ ...ok, startTime: "next tuesday" }, "Malformed request."],
      [{ ...ok, startTime: "2027-02-30T09:00:00" }, "Malformed request."],
    ];
    for (const [body, error] of cases) {
      const response = await create(body);
      expect([body, response.status, response.json]).toEqual([body, 400, { error }]);
    }
  });
});

describe("DELETE /api/provider/slots/{id}", () => {
  it("deletes an open slot that was never booked", async () => {
    expect((await remove("1")).status).toBe(204);
    expect(await slot(1)).toBeUndefined();
  });

  it("keeps a slot with cancelled history as CANCELLED", async () => {
    const booked = await book({ slotId: 1 }, ALEX);
    await cancel(booked.appointmentId, ALEX);
    expect((await remove("1")).status).toBe(204);
    expect((await slot(1)).status).toBe("CANCELLED");
  });

  it("refuses a booked slot, another provider's slot, an unknown slot and bad ids", async () => {
    await book({ slotId: 1 }, ALEX);
    const booked = await remove("1");
    expect([booked.status, booked.json]).toEqual([409, { error: "Only open slots can be removed." }]);
    expect((await remove("5")).status).toBe(403); // slot 5 is Coach Kim's
    expect((await remove("999")).status).toBe(404);
    expect((await remove("0")).json).toEqual({ error: "slotId must be a positive number." });
    expect((await remove("x")).json).toEqual({ error: "Invalid value for 'slotId'." });
    expect((await remove("2", null)).status).toBe(401);
  });
});

describe("a gym manager who owns several courts", () => {
  // Court 4 is a second court owned by the court manager's account (user 1).
  const addCourt4 = async () => {
    const [court] = await db.insert(providers).values({ userId: 1, name: "Court 4", type: "COURT", gymId: 1 }).returning();
    const [service] = await db.insert(services).values({ providerId: court.providerId, name: "Court 4 Rental", durationMin: 60, maxPlayers: 6, price: "35" }).returning();
    return { providerId: court.providerId, serviceId: service.serviceId };
  };

  it("sees and manages every court, while other providers cannot touch them", async () => {
    const court4 = await addCourt4();
    const listed = await call(servicesRoute, "GET", "/api/provider/services", { as: COURT });
    expect(listed.json.map((s: { providerName: string }) => s.providerName)).toEqual(["Court 3", "Court 3", "Court 4"]);

    const body = { serviceId: court4.serviceId, startTime: `${day}T14:00:00`, endTime: `${day}T15:00:00` };
    expect((await create(body, COACH)).status).toBe(403);
    const created = await create(body);
    expect([created.status, created.json.providerName]).toEqual([201, "Court 4"]);
    expect((await slot(created.json.slotId)).providerId).toBe(court4.providerId);
    // Same hour on a different court of the same manager is not an overlap.
    expect((await create({ ...body, serviceId: 1 })).status).toBe(201);

    const mine = await call(mySlotsRoute, "GET", "/api/provider/slots", { as: COURT });
    expect(mine.status).toBe(200);
    expect(new Set(mine.json.map((s: { providerName: string }) => s.providerName))).toEqual(new Set(["Court 3", "Court 4"]));
    expect(mine.json.every((s: { providerName: string }) => s.providerName !== "Coach Kim")).toBe(true);
    expect((await call(mySlotsRoute, "GET", "/api/provider/slots", { as: ALEX })).status).toBe(403);
    expect((await call(mySlotsRoute, "GET", "/api/provider/slots?page=0", { as: COURT })).status).toBe(400);

    await book({ slotId: created.json.slotId }, ALEX);
    const appointments = await call(appointmentsRoute, "GET", "/api/provider/appointments", { as: COURT });
    expect(appointments.json.map((a: { providerName: string }) => a.providerName)).toEqual(["Court 3", "Court 4"]);

    expect((await remove(String(created.json.slotId), COACH)).status).toBe(403);
  });

  it("can still sign in as a provider", async () => {
    await addCourt4();
    const response = await call(providerLogin, "POST", "/api/auth/provider/login", {
      body: { email: COURT.email, password: "court-manager-test" },
    });
    expect([response.status, response.json.providerId]).toEqual([200, 1]);
  });
});

describe("provider lists", () => {
  it("lists only the caller's services", async () => {
    const response = await call(servicesRoute, "GET", "/api/provider/services", { as: COURT });
    expect(response.json).toEqual([
      { serviceId: 1, providerId: 1, providerName: "Court 3", name: "Singles Court Rental", durationMin: 60, maxPlayers: 2, price: 20 },
      { serviceId: 2, providerId: 1, providerName: "Court 3", name: "Doubles Court Rental", durationMin: 60, maxPlayers: 4, price: 20 },
    ]);
    expect((await call(servicesRoute, "GET", "/api/provider/services", { as: ALEX })).status).toBe(403);
  });

  it("lists the caller's booked appointments with the customer's contact", async () => {
    const booked = await book({ slotId: 5 }, ALEX);
    await book({ slotId: 2 }, ALEX);
    const coach = await call(appointmentsRoute, "GET", "/api/provider/appointments", { as: COACH });
    expect(coach.json).toEqual([{
      appointmentId: booked.appointmentId, slotId: 5, providerName: "Coach Kim", serviceName: "Private Coaching Session",
      startTime: booked.startTime, endTime: booked.endTime, customerName: "Alex Nguyen", customerEmail: ALEX.email,
    }]);
    const court = await call(appointmentsRoute, "GET", "/api/provider/appointments", { as: COURT });
    expect(court.json.map((a: { slotId: number }) => a.slotId)).toEqual([8, 2]);
    await cancel(booked.appointmentId, ALEX);
    expect((await call(appointmentsRoute, "GET", "/api/provider/appointments", { as: COACH })).json).toEqual([]);
  });
});

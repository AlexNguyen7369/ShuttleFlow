import { sql } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST as runRoute } from "@/app/api/ai/reminders/run/route";
import { GET as cronRoute } from "@/app/api/cron/reminders/route";
import { passesSelfCheck, run } from "@/server/ai/reminder-agent";
import { db } from "@/server/db/client";
import { appointments, availabilitySlots, notifications } from "@/server/db/schema";
import { reset } from "@/server/db/setup";
import { settled } from "@/server/service/notifications";
import { ALEX, call, COURT } from "../helpers";
import { prompts, script } from "./mock-models";

vi.mock("@/server/ai/models", () => import("./mock-models"));

beforeEach(async () => {
  await reset();
  script.length = 0;
  prompts.length = 0;
});

// The seed has one appointment due: slot 8, booked by Alex, starting 6 hours from now.
const startOfSeeded = async () => (await db.select().from(availabilitySlots).where(sql`slot_id = 8`))[0].startTime;
const clock = (dbTime: string) => {
  const hour = Number(dbTime.slice(11, 13));
  return `${hour % 12 === 0 ? 12 : hour % 12}:${dbTime.slice(14, 16)} ${hour < 12 ? "AM" : "PM"}`;
};
const reminders = () => db.select().from(notifications).where(sql`type = 'APPOINTMENT_REMINDER'`);

describe("self-check", () => {
  const at = (time: string) => ({ providerName: "Court 3", startTime: `2026-11-17T${time}:00` });

  it("accepts the common ways to write the start time", () => {
    for (const text of ["Hi Alex, Court 3 at 9:00 AM!", "court 3 at 9am", "Court 3, 09:00", "See you at Court 3 at 9 a.m."]) {
      expect([text, passesSelfCheck(text, at("09:00"))]).toEqual([text, true]);
    }
    expect(passesSelfCheck("Court 3 at 9:30 PM", at("21:30"))).toBe(true);
    expect(passesSelfCheck("Court 3 at 12:00 AM", at("00:00"))).toBe(true);
  });

  it("rejects a wrong time, a wrong provider, placeholders, links and blanks", () => {
    expect(passesSelfCheck("Court 3 at 10:00 AM", at("09:00"))).toBe(false);
    expect(passesSelfCheck("Court 3 at 9:00 PM", at("09:00"))).toBe(false);
    expect(passesSelfCheck("Court 3 at 11:00 PM", at("13:00"))).toBe(false); // "1:00pm" inside "11:00pm"
    expect(passesSelfCheck("Court 3 at 9:30 AM", at("09:00"))).toBe(false);
    expect(passesSelfCheck("Court 5 at 9:00 AM", at("09:00"))).toBe(false);
    expect(passesSelfCheck("Hi [name], Court 3 at 9:00 AM", at("09:00"))).toBe(false);
    expect(passesSelfCheck("Court 3 at 9:00 AM, see https://x.y", at("09:00"))).toBe(false);
    expect(passesSelfCheck("   ", at("09:00"))).toBe(false);
  });
});

describe("reminder run", () => {
  it("queues the model's reminder through the outbox and sends it", async () => {
    const text = `Hi Alex! Your session at Court 3 starts at ${clock(await startOfSeeded())}. See you there!`;
    script.push(text);
    expect(await run()).toEqual({ scanned: 1, queued: 1, fallbacks: 0 });
    await settled();
    const [row] = await reminders();
    expect(row).toMatchObject({ appointmentId: 1, idempotencyKey: "REMINDER:1", recipient: ALEX.email, message: text, status: "SENT" });
    const sent = JSON.stringify(prompts[0]);
    expect(sent).toContain("Customer first name: Alex");
    expect(sent).toContain("Provider: Court 3");
    expect(sent).toContain("Gym: ShuttleFlow Arena");
    expect(sent).not.toContain("Nguyen");
  });

  it("falls back to the template when the model names the wrong court, or fails", async () => {
    script.push("Hi Alex! Your session at Court 9 starts soon.");
    expect(await run()).toEqual({ scanned: 1, queued: 1, fallbacks: 1 });
    const [row] = await reminders();
    expect(row.message).toMatch(/^Reminder: your Singles Court Rental at Court 3 \(ShuttleFlow Arena\) starts \w{3} \w{3} \d{1,2}, \d{1,2}:\d{2} [AP]M\.$/);

    await db.delete(notifications);
    script.push(new Error("429 rate limited"));
    expect(await run()).toEqual({ scanned: 1, queued: 1, fallbacks: 1 });
  });

  it("reminds each appointment once, even when two runs overlap", async () => {
    await run();
    expect(await run()).toEqual({ scanned: 0, queued: 0, fallbacks: 0 });
    await db.delete(notifications);
    const both = await Promise.all([run(), run()]);
    expect(both.reduce((sum, r) => sum + r.queued, 0)).toBe(1);
    expect(await reminders()).toHaveLength(1);
  });

  it("skips cancelled appointments and ones outside the next 24 hours", async () => {
    // 8 days ahead: past every seeded slot, so it cannot overlap one whatever the time of day.
    await db.insert(availabilitySlots).values([
      { providerId: 1, serviceId: 1, status: "BOOKED", startTime: sql`LOCALTIMESTAMP + INTERVAL '8 days'`, endTime: sql`LOCALTIMESTAMP + INTERVAL '8 days 1 hour'` },
      { providerId: 1, serviceId: 1, status: "BOOKED", startTime: sql`LOCALTIMESTAMP - INTERVAL '2 hours'`, endTime: sql`LOCALTIMESTAMP - INTERVAL '1 hour'` },
    ]);
    await db.insert(appointments).values([{ slotId: 9, userId: 4, activeSlotId: 9 }, { slotId: 10, userId: 4, activeSlotId: 10 }]);
    await db.update(appointments).set({ status: "CANCELLED", activeSlotId: null }).where(sql`appointment_id = 1`);
    expect(await run()).toEqual({ scanned: 0, queued: 0, fallbacks: 0 });
  });
});

describe("routes", () => {
  it("a provider can trigger a run; customers and anonymous callers cannot", async () => {
    const response = await call(runRoute, "POST", "/api/ai/reminders/run", { as: COURT });
    expect([response.status, response.json]).toEqual([200, { scanned: 1, queued: 1, fallbacks: 1 }]);
    expect((await call(runRoute, "POST", "/api/ai/reminders/run", { as: ALEX })).status).toBe(403);
    expect((await call(runRoute, "POST", "/api/ai/reminders/run")).status).toBe(401);
  });

  it("a manual run past the demo limit uses the template without calling the model", async () => {
    vi.stubEnv("AI_DAILY_LIMIT_PER_VISITOR", "0");
    const response = await call(runRoute, "POST", "/api/ai/reminders/run", { as: COURT });
    vi.unstubAllEnvs();
    expect(response.json).toEqual({ scanned: 1, queued: 1, fallbacks: 1 });
    expect(prompts).toHaveLength(0);
  });

  it("the cron route runs it, and requires the secret when one is configured", async () => {
    vi.stubEnv("CRON_SECRET", "s3cret");
    expect((await call(cronRoute, "GET", "/api/cron/reminders")).status).toBe(401);
    vi.unstubAllEnvs();
    expect((await call(cronRoute, "GET", "/api/cron/reminders")).json).toMatchObject({ scanned: 1, queued: 1 });
  });
});

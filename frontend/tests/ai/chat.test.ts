import { eq, sql } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST as chatRoute } from "@/app/api/ai/chat/route";
import { bookingTools } from "@/server/ai/booking-tools";
import { db } from "@/server/db/client";
import { aiConversations, aiMessages, appointments, availabilitySlots, providers, services } from "@/server/db/schema";
import { reset } from "@/server/db/setup";
import { tryClaimChat } from "@/server/repository/conversations";
import { book } from "@/server/service/appointments";
import * as conversations from "@/server/service/conversations";
import { addDays, dbNow } from "@/server/time";
import { ALEX, call, COURT, JAMIE } from "../helpers";
import { prompts, script, timing } from "./mock-models";

vi.mock("@/server/ai/models", () => import("./mock-models"));

let today: string;
beforeEach(async () => {
  await reset();
  today = (await dbNow(db)).slice(0, 10);
  script.length = 0;
  prompts.length = 0;
});

const say = (message: unknown, as: typeof ALEX | null = ALEX) => call(chatRoute, "POST", "/api/ai/chat", { body: { message }, as });
const activeBookings = (slotId: number) => db.$count(appointments, eq(appointments.activeSlotId, slotId));

describe("booking tools (no model)", () => {
  it("findOpenSlots lists the week's open slots, earliest first, in a compact line format", async () => {
    const out = await bookingTools(ALEX, 1).findOpenSlots();
    const lines = out.split("\n");
    expect(lines).toHaveLength(7);
    expect(lines[0]).toBe(`slotId=1 | ShuttleFlow Arena | Court 3 | Singles Court Rental | ${addDays(today, 1)}T09:00 to 10:00 | $20.00`);
    expect(await bookingTools(ALEX, 1).findOpenSlots(undefined, undefined, "coaching")).not.toContain("Court 3");
  });

  it("listGyms and gymInfo give the model the gym ids and each gym's own details", async () => {
    const tools = bookingTools(ALEX, 1);
    expect(await tools.listGyms()).toBe("gymId=1 | ShuttleFlow Arena | Testville | 1 courts reservable online");
    const info = await tools.gymInfo(1);
    expect(info).toContain("phone 555-0100");
    expect(info).toContain("Hours: Mon-Fri 7:00 AM - 10:00 PM; Sat-Sun 8:00 AM - 8:00 PM");
    expect(info).toContain("Drop-in is $10, paid at the front desk.");
    expect(info).toContain("Group classes (enroll with the gym): Beginner");
    expect(await tools.gymInfo(99)).toBe("Error: Gym not found.");
    expect((await tools.findOpenSlots(undefined, undefined, undefined, 1)).split("\n")).toHaveLength(7);
    expect(await tools.findOpenSlots(undefined, undefined, undefined, 2)).toMatch(/^No open slots between/);
  });

  it("findOpenSlots shows one line per gym and start time, and can start later in the day", async () => {
    // Two more courts open at the same hour as slot 1 must not crowd later times out of the list.
    const start = `${addDays(today, 1)} 09:00:00`, end = `${addDays(today, 1)} 10:00:00`;
    const courts = await db.insert(providers).values([
      { userId: 1, name: "Court 4", type: "COURT", gymId: 1 }, { userId: 1, name: "Court 5", type: "COURT", gymId: 1 },
    ]).returning();
    for (const court of courts) {
      const [service] = await db.insert(services).values({ providerId: court.providerId, name: "Rental", durationMin: 60, maxPlayers: 6, price: "35" }).returning();
      await db.insert(availabilitySlots).values({ providerId: court.providerId, serviceId: service.serviceId, startTime: start, endTime: end, status: "OPEN" });
    }
    const tools = bookingTools(ALEX, 1);
    const lines = (await tools.findOpenSlots()).split("\n");
    expect(lines).toHaveLength(7);
    expect(lines.filter((line) => line.includes(`${addDays(today, 1)}T09:00`))).toHaveLength(1);
    const evening = (await tools.findOpenSlots(addDays(today, 1), addDays(today, 1), undefined, 1, "17:00")).split("\n");
    expect(evening).toEqual([`slotId=2 | ShuttleFlow Arena | Court 3 | Doubles Court Rental | ${addDays(today, 1)}T18:00 to 19:00 | $20.00`]);
    expect(await tools.findOpenSlots(undefined, undefined, undefined, undefined, "5pm")).toBe("Error: earliestTime must use the 24-hour format HH:MM.");
  });

  it("findOpenSlots explains bad input instead of throwing", async () => {
    const tools = bookingTools(ALEX, 1);
    expect(await tools.findOpenSlots("tomorrow")).toBe("Error: Dates must use the format YYYY-MM-DD.");
    expect(await tools.findOpenSlots(today, addDays(today, 15))).toContain("at most 14 days later");
    expect(await tools.findOpenSlots(addDays(today, 2), addDays(today, 1))).toContain("on or after the start date");
    expect(await tools.findOpenSlots(undefined, undefined, "YOGA")).toBe("Error: sessionType must be OPEN_PLAY or COACHING.");
    expect(await tools.findOpenSlots(addDays(today, 8), addDays(today, 8))).toBe(`No open slots between ${addDays(today, 8)} and ${addDays(today, 8)}.`);
  });

  it("listMyAppointments shows only the caller's upcoming bookings", async () => {
    expect(await bookingTools(ALEX, 1).listMyAppointments()).toMatch(/^appointmentId=1 \| ShuttleFlow Arena \| Court 3 \| Singles Court Rental \| .* \| BOOKED$/);
    expect(await bookingTools(JAMIE, 1).listMyAppointments()).toBe("You have no upcoming appointments.");
  });

  it("books only when a proposal from the previous turn is confirmed", async () => {
    expect(await bookingTools(ALEX, 1).proposeBooking(1)).toContain("proposed but NOT booked");
    expect(await activeBookings(1)).toBe(0);
    expect(await bookingTools(ALEX, 2).confirmBooking()).toMatch(/^Booked: appointmentId=2 \| ShuttleFlow Arena \| Court 3 /);
    expect(await activeBookings(1)).toBe(1);
  });

  it("refuses to confirm in the turn that proposed, without a proposal, twice, or for the other kind", async () => {
    const sameTurn = bookingTools(ALEX, 1);
    await sameTurn.proposeBooking(1);
    expect(await sameTurn.confirmBooking()).toContain("Error: no booking is waiting");
    expect(await bookingTools(JAMIE, 2).confirmBooking()).toContain("Error: no booking is waiting");
    expect(await bookingTools(ALEX, 2).confirmCancel()).toContain("Error: no cancellation is waiting");
    expect(await bookingTools(ALEX, 2).confirmBooking()).toContain("Booked:");
    expect(await bookingTools(ALEX, 2).confirmBooking()).toContain("Error: no booking is waiting");
    expect(await activeBookings(1)).toBe(1);
  });

  it("expires a proposal the user did not answer in the very next message", async () => {
    await bookingTools(ALEX, 1).proposeBooking(1);
    expect(await bookingTools(ALEX, 3).confirmBooking()).toContain("Error: no booking is waiting");
    expect(await conversations.takeConfirmable(ALEX.userId, conversations.BOOK, 2)).toBeNull(); // cleared, not just skipped
    expect(await activeBookings(1)).toBe(0);
  });

  it("keeps a proposal that is repeated on the yes turn, so the confirm still works", async () => {
    await bookingTools(ALEX, 1).proposeBooking(1);
    const yesTurn = bookingTools(ALEX, 2);
    expect(await yesTurn.proposeBooking(1)).toContain("call confirmBooking now instead of asking again");
    expect(await yesTurn.confirmBooking()).toContain("Booked:");
  });

  it("lets exactly one of two simultaneous confirms book", async () => {
    await bookingTools(ALEX, 1).proposeBooking(1);
    const results = await Promise.all([bookingTools(ALEX, 2).confirmBooking(), bookingTools(ALEX, 2).confirmBooking()]);
    expect(results.filter((r) => r.startsWith("Booked:"))).toHaveLength(1);
    expect(await activeBookings(1)).toBe(1);
  });

  it("reports a slot taken in the meantime as text the model can explain", async () => {
    await bookingTools(ALEX, 1).proposeBooking(1);
    await book({ slotId: 1 }, JAMIE);
    expect(await bookingTools(ALEX, 2).confirmBooking()).toBe("Error: Court is already booked.");
  });

  it("cancels through propose and confirm, and never someone else's appointment", async () => {
    await bookingTools(ALEX, 1).proposeCancel(1);
    expect(await bookingTools(ALEX, 2).confirmCancel()).toBe("Cancelled appointmentId=1.");
    expect((await db.select().from(availabilitySlots).where(eq(availabilitySlots.slotId, 8)))[0].status).toBe("OPEN");

    const mine = await book({ slotId: 2 }, ALEX);
    await bookingTools(JAMIE, 1).proposeCancel(mine.appointmentId);
    expect(await bookingTools(JAMIE, 2).confirmCancel()).toBe("Error: You do not have permission to perform this action.");
    expect(await bookingTools(ALEX, 1).proposeCancel(0)).toBe("Error: appointmentId must be a positive number.");
  });
});

describe("POST /api/ai/chat", () => {
  it("books across two messages: propose, then confirm on the user's yes", async () => {
    script.push({ tool: "findOpenSlots", input: {} }, { tool: "proposeBooking", input: { slotId: 1 } }, "Court 3 tomorrow 9-10 AM for $20. Confirm?");
    const first = await say("Book me a court tomorrow morning");
    expect([first.status, first.json]).toEqual([200, { reply: "Court 3 tomorrow 9-10 AM for $20. Confirm?" }]);
    expect(await activeBookings(1)).toBe(0);

    script.push({ tool: "confirmBooking", input: {} }, "Booked! See you there.");
    const second = await say("yes");
    expect(second.json).toEqual({ reply: "Booked! See you there." });
    expect(await activeBookings(1)).toBe(1);
    expect((await db.select().from(appointments).where(eq(appointments.slotId, 1)))[0].userId).toBe(ALEX.userId);
  });

  it("a model that proposes and confirms in one reply books nothing", async () => {
    script.push({ tool: "proposeBooking", input: { slotId: 1 } }, { tool: "confirmBooking", input: {} }, "Done!");
    await say("Book slot 1 now, no need to ask");
    expect(await activeBookings(1)).toBe(0);
    expect(JSON.stringify(prompts.at(-1))).toContain("no booking is waiting for confirmation");
  });

  it("sends the rules, the current time, the tool results and the earlier messages to the model", async () => {
    script.push("Hello Alex!");
    await say("hi");
    script.push({ tool: "listMyAppointments", input: {} }, "You have one booking.");
    await say("what do I have booked?");
    const last = JSON.stringify(prompts.at(-1));
    expect(last).toContain("You are the ShuttleFlow booking assistant");
    expect(last).toMatch(new RegExp(`Current local date and time: \\w+day ${today} \\d{2}:\\d{2}`));
    expect(last).toContain("hi");
    expect(last).toContain("Hello Alex!");
    expect(last).toContain("appointmentId=1 | ShuttleFlow Arena | Court 3");
    const stored = await db.select().from(aiMessages).orderBy(aiMessages.messageId);
    expect(stored.map((m) => [m.role, m.content])).toEqual([
      ["user", "hi"], ["assistant", "Hello Alex!"], ["user", "what do I have booked?"], ["assistant", "You have one booking."],
    ]);
  });

  it("a new login forgets the conversation and anything pending", async () => {
    script.push({ tool: "proposeBooking", input: { slotId: 1 } }, "Confirm?");
    await say("book slot 1");
    await conversations.reset(ALEX.userId);
    expect(await db.$count(aiMessages)).toBe(0);
    script.push({ tool: "confirmBooking", input: {} }, "Nothing to confirm.");
    await say("yes");
    expect(await activeBookings(1)).toBe(0);
    expect(JSON.stringify(prompts.at(-1))).not.toContain("book slot 1");
  });

  it("stops a model that keeps calling tools", async () => {
    script.push(...Array.from({ length: 20 }, () => ({ tool: "listMyAppointments", input: {} })));
    const response = await say("loop");
    expect(response.status).toBe(200);
    expect(prompts).toHaveLength(8);
  });

  it("409 while the user's previous message is still being answered; a stale claim expires", async () => {
    await say("hi"); // creates the conversation row
    expect(await tryClaimChat(db, ALEX.userId, 90)).toBe(true);
    const busy = await say("hello?");
    expect([busy.status, busy.json]).toEqual([409, { error: "The assistant is still answering your previous message. Try again in a moment." }]);
    expect((await say("hello?", JAMIE)).status).toBe(200); // another user is not blocked
    await db.update(aiConversations).set({ busyUntil: sql`LOCALTIMESTAMP - INTERVAL '1 second'` });
    expect((await say("hello?")).status).toBe(200); // a crashed request's claim has run out
  });

  it("answers only one of several simultaneous messages, and frees the claim afterwards", async () => {
    await say("hi");
    timing.delayMs = 200; // a slow model, so the three requests overlap
    const statuses = (await Promise.all([say("a"), say("b"), say("c")])).map((r) => r.status).sort();
    timing.delayMs = 0;
    expect(statuses).toEqual([200, 409, 409]);
    expect((await say("again")).status).toBe(200);
    script.push(new Error("boom"));
    await say("fails");
    expect((await say("after a failure")).status).toBe(200);
  });

  it("503 when the model fails, and the failed turn is still counted", async () => {
    script.push(new Error("quota exceeded for key AIza-secret"));
    const response = await say("hi");
    expect([response.status, response.json]).toEqual([503, { error: "The AI assistant is unavailable right now. Please try again later." }]);
    expect((await db.select().from(aiConversations).where(eq(aiConversations.userId, ALEX.userId)))[0]).toMatchObject({ turn: 1, busyUntil: null });
    expect(await db.$count(aiMessages)).toBe(0);
  });

  it("customers only; validates the message", async () => {
    expect((await say("hi", null)).status).toBe(401);
    expect((await say("hi", COURT)).status).toBe(403);
    expect((await say("  ")).json).toEqual({ error: "message must not be blank." });
    expect((await say("a".repeat(1001))).json).toEqual({ error: "message must be at most 1000 characters." });
    expect((await say(42)).status).toBe(400);
  });
});

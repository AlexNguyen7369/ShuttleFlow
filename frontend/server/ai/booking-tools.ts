import { tool } from "ai";
import { z } from "zod";
import type { UserSession } from "../auth/session";
import { db } from "../db/client";
import { ApiError, invalidRequest } from "../errors";
import * as appointments from "../service/appointments";
import * as conversations from "../service/conversations";
import * as gyms from "../service/gyms";
import { findEarliest } from "../service/slots";
import { addDays, dbNow, parseLocalDate } from "../time";
import { lookupPolicy } from "./knowledge";

// The chat agent's tools. Built per chat request around that request's caller, so the model acts
// as the logged-in user and can never name another user. Tools call services only, never
// repositories, so every rule of the REST API (RBAC, locks, constraints) still applies.
// Errors go back to the model as text it can explain to the user.

export const MAX_RESULTS = 10;
export const MAX_RANGE_DAYS = 14;

const isBlank = (value: string | undefined | null) => !value?.trim();
const hhmm = (iso: string) => iso.slice(11, 16);
const dateTime = (iso: string) => iso.slice(0, 16);
/** "Gym | Court": court names repeat across gyms. */
const place = (row: { gymName: string | null; providerName: string }) =>
  [row.gymName, row.providerName].filter(Boolean).join(" | ");

function parseDate(value: string) {
  const date = parseLocalDate(value.trim());
  if (!date) throw invalidRequest("Dates must use the format YYYY-MM-DD.");
  return date;
}

/** Runs a tool body and turns the service layer's business errors into text for the model. */
async function run(body: () => Promise<string>): Promise<string> {
  try {
    return await body();
  } catch (error) {
    if (error instanceof ApiError) return `Error: ${error.message}`;
    // Anything else (e.g. a database error) may carry SQL or parameters: log its name, tell the model nothing more.
    console.error(`Assistant tool failed: ${(error as Error).name}`);
    return "Error: the request could not be completed. Ask the user to try again.";
  }
}

// Without this the model re-asks on the "yes" turn instead of confirming (seen with Gemini).
const alreadyProposed = (what: string, confirmTool: string) =>
  `${what} was already proposed in your previous reply and is waiting. If the user's message `
  + `says yes, call ${confirmTool} now instead of asking again.`;

const refusal = (what: string) =>
  `Error: no ${what} is waiting for confirmation from an earlier message. Propose it first, `
  + "show the details and wait for the user to reply yes.";

/** `turn` is this chat request's turn number; confirms need a pending action from the one before. */
export function bookingTools(caller: UserSession, turn: number) {
  const userId = caller.userId;
  return {
    listGyms: () => run(async () => {
      const all = await gyms.list(caller);
      if (all.length === 0) return "There are no partner gyms yet.";
      return all.map((g) => `gymId=${g.gymId} | ${g.name} | ${g.city} | ${g.reservableCourts} courts reservable online`).join("\n");
    }),

    gymInfo: (gymId: number) => run(async () => {
      const g = await gyms.get(gymId, caller);
      return [
        `${g.name} | ${g.address}, ${g.city}, CA ${g.zip} | phone ${g.phone}${g.email ? ` | email ${g.email}` : ""}`,
        `Hours: ${g.hours.map((h) => `${h.days} ${h.hours}`).join("; ")}`,
        `Court reservations: ${g.reservationPolicy}`,
        `Open play (pay at the front desk, not in ShuttleFlow): ${g.openPlayInfo}`,
        `Group classes (enroll with the gym): ${g.classes.map((c) => c.level).join(", ")}`,
        `Private lessons (arrange with the gym): ${g.lessonInfo}`,
      ].join("\n");
    }),

    findOpenSlots: (from?: string, to?: string, sessionType?: string, gymId?: number, earliestTime?: string) => run(async () => {
      const today = (await dbNow(db)).slice(0, 10);
      let start = isBlank(from) ? today : parseDate(from!);
      const end = isBlank(to) ? addDays(start, 6) : parseDate(to!);
      if (end < start || end > addDays(start, MAX_RANGE_DAYS)) {
        return `The end date must be on or after the start date and at most ${MAX_RANGE_DAYS} days later.`;
      }
      if (start < today) start = today;
      const type = isBlank(sessionType) ? null : sessionType!.trim().toUpperCase();
      const slots = await findEarliest({
        from: start, to: end, sessionType: type, gymId: gymId ?? null,
        fromTime: isBlank(earliestTime) ? null : earliestTime!.trim(),
      }, MAX_RESULTS);
      if (slots.length === 0) return `No open slots between ${start} and ${end}.`;
      return slots
        .map((s) => `slotId=${s.slotId} | ${place(s)} | ${s.serviceName} | ${dateTime(s.startTime)} to `
          + `${hhmm(s.endTime)} | $${s.price.toFixed(2)}`)
        .join("\n");
    }),

    listMyAppointments: () => run(async () => {
      const upcoming = await appointments.list("upcoming", caller);
      if (upcoming.length === 0) return "You have no upcoming appointments.";
      return upcoming.slice(0, MAX_RESULTS)
        .map((a) => `appointmentId=${a.appointmentId} | ${place(a)} | ${a.serviceName} | `
          + `${dateTime(a.startTime)} to ${hhmm(a.endTime)} | ${a.status}`)
        .join("\n");
    }),

    proposeBooking: async (slotId: number) => {
      if (slotId < 1) return "Error: slotId must be a positive number.";
      if (await conversations.propose(userId, conversations.BOOK, slotId, turn)) {
        return alreadyProposed(`Booking of slotId=${slotId}`, "confirmBooking");
      }
      return `Booking of slotId=${slotId} is proposed but NOT booked. Ask the user to confirm.`;
    },

    confirmBooking: () => run(async () => {
      const slotId = await conversations.takeConfirmable(userId, conversations.BOOK, turn);
      if (slotId == null) return refusal("booking");
      const booked = await appointments.book({ slotId }, caller);
      return `Booked: appointmentId=${booked.appointmentId} | ${place(booked)} | ${booked.serviceName} | `
        + `${dateTime(booked.startTime)} to ${hhmm(booked.endTime)}`;
    }),

    proposeCancel: async (appointmentId: number) => {
      if (appointmentId < 1) return "Error: appointmentId must be a positive number.";
      if (await conversations.propose(userId, conversations.CANCEL, appointmentId, turn)) {
        return alreadyProposed(`Cancellation of appointmentId=${appointmentId}`, "confirmCancel");
      }
      return `Cancellation of appointmentId=${appointmentId} is proposed but NOT done. Ask the user to confirm.`;
    },

    confirmCancel: () => run(async () => {
      const appointmentId = await conversations.takeConfirmable(userId, conversations.CANCEL, turn);
      if (appointmentId == null) return refusal("cancellation");
      await appointments.cancel(appointmentId, caller);
      return `Cancelled appointmentId=${appointmentId}.`;
    }),
  };
}

/** The same tools in the form the model sees: a description and an input schema for each. */
export function modelTools(caller: UserSession, turn: number) {
  const tools = bookingTools(caller, turn);
  const none = z.object({});
  return {
    listGyms: tool({
      description: "List the partner gyms with their gymId. Use when the user has not said which gym they mean.",
      inputSchema: none,
      execute: () => tools.listGyms(),
    }),
    gymInfo: tool({
      description: "One gym's address, contact, hours, court reservation policy, open play price, class levels "
        + "and private lesson information. Use for any question about a specific gym.",
      inputSchema: z.object({ gymId: z.number().int().describe("gymId from listGyms") }),
      execute: ({ gymId }) => tools.gymInfo(gymId),
    }),
    findOpenSlots: tool({
      description: "Find open (bookable) court slots between two dates, earliest first, at most 10, one line per "
        + "gym and start time (more courts may be open at that time). To reach a later day or hour, narrow the "
        + "search with from, to, gymId and earliestTime. Use before proposing a booking or when a slot is taken.",
      inputSchema: z.object({
        from: z.string().optional().describe("First day, YYYY-MM-DD. Omit for today."),
        to: z.string().optional().describe("Last day, YYYY-MM-DD, at most 14 days after from. Omit for from + 6 days."),
        sessionType: z.string().optional().describe("OPEN_PLAY for court rental or COACHING for a coach. Omit for both."),
        gymId: z.number().int().optional().describe("gymId from listGyms, to search one gym. Omit for all gyms."),
        earliestTime: z.string().optional().describe("Only slots starting at or after this time of day, 24-hour HH:MM, e.g. 16:00."),
      }),
      execute: ({ from, to, sessionType, gymId, earliestTime }) => tools.findOpenSlots(from, to, sessionType, gymId, earliestTime),
    }),
    listMyAppointments: tool({
      description: "List the logged-in customer's upcoming booked appointments, earliest first, at most 10.",
      inputSchema: none,
      execute: () => tools.listMyAppointments(),
    }),
    proposeBooking: tool({
      description: "Step 1 of booking: record the slot the user wants. Does NOT book. Afterwards, show the "
        + "user the slot details and ask them to confirm; call confirmBooking only after they say yes.",
      inputSchema: z.object({ slotId: z.number().int().describe("slotId from findOpenSlots") }),
      execute: ({ slotId }) => tools.proposeBooking(slotId),
    }),
    confirmBooking: tool({
      description: "Step 2 of booking: book the proposed slot. Only call after the user explicitly "
        + "confirmed in a new message.",
      inputSchema: none,
      execute: () => tools.confirmBooking(),
    }),
    proposeCancel: tool({
      description: "Step 1 of cancelling: record the appointment the user wants to cancel. Does NOT cancel. "
        + "Ask the user to confirm; call confirmCancel only after they say yes.",
      inputSchema: z.object({ appointmentId: z.number().int().describe("appointmentId from listMyAppointments") }),
      execute: ({ appointmentId }) => tools.proposeCancel(appointmentId),
    }),
    confirmCancel: tool({
      description: "Step 2 of cancelling: cancel the proposed appointment. Only call after the user "
        + "explicitly confirmed in a new message.",
      inputSchema: none,
      execute: () => tools.confirmCancel(),
    }),
    lookupPolicy: tool({
      description: "Look up ShuttleFlow platform policies (booking and cancellation rules, reminders, what can "
        + "be booked online, contact). Returns the most relevant policy sections; answer only from them.",
      inputSchema: z.object({ question: z.string().describe("The policy question") }),
      execute: ({ question }) => lookupPolicy(question),
    }),
  };
}

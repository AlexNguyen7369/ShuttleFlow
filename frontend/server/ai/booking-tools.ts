import { tool } from "ai";
import { z } from "zod";
import type { UserSession } from "../auth/session";
import { db } from "../db/client";
import { ApiError, invalidRequest } from "../errors";
import type { SlotDto } from "../repository/slots";
import * as appointments from "../service/appointments";
import * as conversations from "../service/conversations";
import { getAvailableSlots } from "../service/slots";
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
    findOpenSlots: (from?: string, to?: string, sessionType?: string) => run(async () => {
      const today = (await dbNow(db)).slice(0, 10);
      let start = isBlank(from) ? today : parseDate(from!);
      const end = isBlank(to) ? addDays(start, 6) : parseDate(to!);
      if (end < start || end > addDays(start, MAX_RANGE_DAYS)) {
        return `The end date must be on or after the start date and at most ${MAX_RANGE_DAYS} days later.`;
      }
      if (start < today) start = today;
      const type = isBlank(sessionType) ? null : sessionType!.trim().toUpperCase();
      // Page 1 of each day already holds that day's earliest slots, so merging them is enough.
      const slots: SlotDto[] = [];
      for (let day = start; day <= end; day = addDays(day, 1)) {
        slots.push(...await getAvailableSlots({ sessionType: type, date: day }));
      }
      if (slots.length === 0) return `No open slots between ${start} and ${end}.`;
      return slots
        .sort((a, b) => a.startTime.localeCompare(b.startTime) || a.slotId - b.slotId)
        .slice(0, MAX_RESULTS)
        .map((s) => `slotId=${s.slotId} | ${s.providerName} | ${s.serviceName} | ${dateTime(s.startTime)} to `
          + `${hhmm(s.endTime)} | $${s.price.toFixed(2)}`)
        .join("\n");
    }),

    listMyAppointments: () => run(async () => {
      const upcoming = await appointments.list("upcoming", caller);
      if (upcoming.length === 0) return "You have no upcoming appointments.";
      return upcoming.slice(0, MAX_RESULTS)
        .map((a) => `appointmentId=${a.appointmentId} | ${a.providerName} | ${a.serviceName} | `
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
      return `Booked: appointmentId=${booked.appointmentId} | ${booked.providerName} | ${booked.serviceName} | `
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
    findOpenSlots: tool({
      description: "Find open (bookable) slots between two dates, earliest first, at most 10. "
        + "Use before proposing a booking or when a requested slot is taken.",
      inputSchema: z.object({
        from: z.string().optional().describe("First day, YYYY-MM-DD. Omit for today."),
        to: z.string().optional().describe("Last day, YYYY-MM-DD, at most 14 days after from. Omit for from + 6 days."),
        sessionType: z.string().optional().describe("OPEN_PLAY for court rental or COACHING for a coach. Omit for both."),
      }),
      execute: ({ from, to, sessionType }) => tools.findOpenSlots(from, to, sessionType),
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
      description: "Look up ShuttleFlow policies (hours, prices, booking and cancellation rules, equipment, "
        + "contact). Returns the most relevant policy sections; answer only from them.",
      inputSchema: z.object({ question: z.string().describe("The policy question") }),
      execute: ({ question }) => lookupPolicy(question),
    }),
  };
}

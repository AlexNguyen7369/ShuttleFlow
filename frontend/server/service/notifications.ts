import { after } from "next/server";
import { db, type Executor } from "../db/client";
import type { AppointmentDto } from "../repository/appointments";
import * as outbox from "../repository/notifications";
import { addSeconds, dbNow, formatLocal } from "../time";
import { count } from "./metrics";
import { send } from "./notification-gateway";

// Transactional outbox for booking notifications.
//
// enqueue() runs inside the booking/cancel transaction: the outbox row commits with the booking or
// rolls back with it, so a notification can never announce a rolled-back booking and a crash right
// after commit cannot lose one. The send happens only after commit and after the HTTP response,
// so the network call never holds the slot lock or delays the booking response.

export const BOOKING_CONFIRMED = "BOOKING_CONFIRMED";
export const BOOKING_CANCELLED = "BOOKING_CANCELLED";
export const APPOINTMENT_REMINDER = "APPOINTMENT_REMINDER";

/** "Tue Nov 17, 9:00 AM" */
export function when(iso: string) {
  const p = formatLocal(iso, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", hour12: true });
  return `${p.weekday} ${p.month} ${p.day}, ${p.hour}:${p.minute} ${p.dayPeriod}`;
}

/** "Court 3 (Gym name)": court names repeat across gyms, so messages name the gym too. */
export const place = (row: { providerName: string; gymName: string | null }) =>
  row.gymName ? `${row.providerName} (${row.gymName})` : row.providerName;

/** Must be called with the transaction that books or cancels the appointment. Returns the outbox row id. */
export function enqueue(tx: Executor, type: string, recipient: string, appointment: AppointmentDto) {
  const confirmed = type === BOOKING_CONFIRMED;
  return outbox.insert(tx, {
    appointmentId: appointment.appointmentId,
    // Built from the event, not the payload: a cancel-and-rebook has identical details but a new appointment id.
    idempotencyKey: `${confirmed ? "BOOKED:" : "CANCELLED:"}${appointment.appointmentId}`,
    type,
    recipient,
    message: `Your ${appointment.serviceName} at ${place(appointment)} on ${when(appointment.startTime)}`
      + (confirmed ? " is booked." : " was cancelled."),
  });
}

const MAX_ROUNDS = 5;
const STALE_AFTER_SECONDS = 60;
const POLL_BATCH = 50;

const background = new Set<Promise<void>>();

/**
 * Fast path: sends one outbox row once the current response has been sent. Call it only after the
 * transaction that wrote the row has committed. A failure here is not an error for the caller:
 * the row stays PENDING and the poller picks it up.
 *
 * It then also runs the poller once. The scheduled poller may run only once a day (Vercel Hobby),
 * so with this every booking or cancellation retries the older rows that are still waiting.
 */
export function sendSoon(notificationId: number) {
  const task = () => dispatch(notificationId).then(sendDue).then(() => undefined).catch((error) =>
    console.error(`Notification dispatch failed id=${notificationId}: ${(error as Error).name}`));
  try {
    after(task); // keeps a serverless function alive until the send finishes
  } catch {
    // Outside a request (tests, scripts) there is no response to wait for: start now.
    const running = task().finally(() => background.delete(running));
    background.add(running);
  }
}

/** Resolves when every send started outside a request has finished (used by tests). */
export async function settled() {
  while (background.size > 0) await Promise.all(background);
}

/**
 * Backstop for the fast path, run on a schedule (see app/api/cron/notifications). Only rows older
 * than STALE_AFTER_SECONDS are picked up, so it does not race a fast-path send in flight.
 */
export async function sendDue(): Promise<number> {
  const due = await outbox.findDue(db, addSeconds(await dbNow(db), -STALE_AFTER_SECONDS).replace("T", " "), POLL_BATCH);
  for (const notificationId of due) await dispatch(notificationId);
  return due.length;
}

/** One delivery round for a PENDING row; a row another sender already finished is skipped. */
export async function dispatch(notificationId: number) {
  const row = await outbox.findPending(db, notificationId);
  if (!row) return;
  const now = (await dbNow(db)).replace("T", " ");
  const result = await send({
    recipient: row.recipient, type: row.type, message: row.message,
    idempotencyKey: row.idempotencyKey, appointmentId: row.appointmentId,
  });
  const updated = result === "SENT" ? await outbox.finish(db, notificationId, "SENT", now)
    : result === "PERMANENT" ? await outbox.finish(db, notificationId, "FAILED", now)
    : await outbox.recordFailedRound(db, notificationId, now, MAX_ROUNDS);
  // A racing sender (fast path vs poller) already finished this row; don't count it twice.
  if (updated !== 1) return;
  await count(result === "SENT" ? "notificationsSent" : "notificationFailures");
}

/**
 * Queues one reminder; the after-response send, poller, retry and dead-letter rules then apply
 * unchanged. A second reminder for the same appointment violates the UNIQUE idempotency key, so a
 * duplicate can never be queued (the caller sees a unique violation).
 */
export async function enqueueReminder(appointmentId: number, recipient: string, message: string) {
  const notificationId = await outbox.insert(db, {
    appointmentId, idempotencyKey: `REMINDER:${appointmentId}`, type: APPOINTMENT_REMINDER, recipient, message,
  });
  sendSoon(notificationId);
}

/** The plain reminder text, used when the AI text is missing or fails the self-check. */
export const reminderTemplate = (serviceName: string, where: string, startTime: string) =>
  `Reminder: your ${serviceName} at ${where} starts ${when(startTime)}.`;

import type { Executor } from "../db/client";
import type { AppointmentDto } from "../repository/appointments";
import * as outbox from "../repository/notifications";
import { formatLocal } from "../time";

// Transactional outbox for booking notifications.
//
// enqueue() runs inside the booking/cancel transaction: the outbox row commits with the booking or
// rolls back with it, so a notification can never announce a rolled-back booking and a crash right
// after commit cannot lose one.

export const BOOKING_CONFIRMED = "BOOKING_CONFIRMED";
export const BOOKING_CANCELLED = "BOOKING_CANCELLED";
export const APPOINTMENT_REMINDER = "APPOINTMENT_REMINDER";

/** "Tue Nov 17, 9:00 AM" */
export function when(iso: string) {
  const p = formatLocal(iso, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", hour12: true });
  return `${p.weekday} ${p.month} ${p.day}, ${p.hour}:${p.minute} ${p.dayPeriod}`;
}

/** Must be called with the transaction that books or cancels the appointment. Returns the outbox row id. */
export function enqueue(tx: Executor, type: string, recipient: string, appointment: AppointmentDto) {
  const confirmed = type === BOOKING_CONFIRMED;
  return outbox.insert(tx, {
    appointmentId: appointment.appointmentId,
    // Built from the event, not the payload: a cancel-and-rebook has identical details but a new appointment id.
    idempotencyKey: `${confirmed ? "BOOKED:" : "CANCELLED:"}${appointment.appointmentId}`,
    type,
    recipient,
    message: `Your ${appointment.serviceName} at ${appointment.providerName} on ${when(appointment.startTime)}`
      + (confirmed ? " is booked." : " was cancelled."),
  });
}

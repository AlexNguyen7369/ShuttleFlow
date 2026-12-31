import { requireCustomer, type Caller } from "../auth/session";
import { db, isUniqueViolation } from "../db/client";
import { bookingConflict, conflict, forbidden, invalidRequest, isBookingConflict, notFound } from "../errors";
import * as appointments from "../repository/appointments";
import * as slots from "../repository/slots";
import { dbNow } from "../time";
import { count } from "./metrics";
import * as notifications from "./notifications";

export type BookingRequest = { slotId: number | null; serviceId?: number | null };

/**
 * Books one slot in a single READ COMMITTED transaction (atomic: appointment insert, slot status
 * change and outbox row commit or roll back together).
 *
 * Concurrency: SELECT ... FOR UPDATE makes a competing booking for the same slot wait until this
 * transaction ends; it then re-reads the slot as BOOKED and gets a 409. The
 * appointments_one_active_booking UNIQUE key is the database backstop if any path skips the lock,
 * and its violation is translated to the same 409. No retry: the loser's outcome is final (the
 * slot is taken), so retrying could never succeed.
 */
export async function book(request: BookingRequest, caller: Caller) {
  const user = requireCustomer(caller);
  const { slotId, serviceId } = request;
  if (slotId == null || slotId < 1) throw invalidRequest("slotId must be a positive number.");
  if (serviceId != null && serviceId < 1) throw invalidRequest("serviceId must be a positive number.");

  try {
    const result = await db.transaction(async (tx) => {
      const slot = await slots.findByIdForUpdate(tx, slotId);
      if (!slot) throw notFound("Slot not found.");
      if (serviceId != null && serviceId !== slot.serviceId) {
        throw invalidRequest("serviceId does not match the selected slot.");
      }
      if (slot.startTime < (await dbNow(tx))) throw conflict("This slot has already started.");
      if (slot.status !== "OPEN") throw bookingConflict();

      const appointmentId = await appointments.insert(tx, slot.slotId, user.userId);
      if ((await slots.updateStatus(tx, slot.slotId, "OPEN", "BOOKED")) !== 1) throw bookingConflict();
      const booked = await appointments.findCustomerAppointment(tx, appointmentId, user.userId);
      if (!booked) throw new Error("Created appointment could not be read.");
      // Outbox row joins this transaction; the actual send waits for commit.
      const notificationId = await notifications.enqueue(tx, notifications.BOOKING_CONFIRMED, user.email, booked);
      return { booked, notificationId };
    }, { isolationLevel: "read committed" });

    await count("bookingsCreated");
    notifications.sendSoon(result.notificationId);
    console.info(`Booking created appointmentId=${result.booked.appointmentId} slotId=${slotId} userId=${user.userId}`);
    return result.booked;
  } catch (error) {
    const failure = isUniqueViolation(error) ? bookingConflict() : error;
    if (isBookingConflict(failure)) {
      console.warn(`Booking conflict slotId=${slotId}`);
      await count("bookingConflicts");
    }
    throw failure;
  }
}

export async function list(view: string | null, caller: Caller) {
  const user = requireCustomer(caller);
  const normalized = view?.trim() ? view : "upcoming";
  if (normalized !== "upcoming" && normalized !== "history") {
    throw invalidRequest("view must be upcoming or history.");
  }
  return appointments.findCustomerAppointments(db, user.userId, normalized === "history");
}

/** Cancels an owned upcoming appointment and reopens its slot in one transaction. */
export async function cancel(appointmentId: number, caller: Caller) {
  const user = requireCustomer(caller);
  if (appointmentId < 1) throw invalidRequest("appointmentId must be a positive number.");

  const result = await db.transaction(async (tx) => {
    const appointment = await appointments.findByIdForUpdate(tx, appointmentId);
    if (!appointment) throw notFound("Appointment not found.");
    if (appointment.userId !== user.userId) throw forbidden();
    if (appointment.status !== "BOOKED") throw conflict("Appointment is already cancelled.");
    if (appointment.startTime < (await dbNow(tx))) throw conflict("Past appointments cannot be cancelled.");
    if ((await appointments.cancel(tx, appointmentId)) !== 1) throw conflict("Appointment is already cancelled.");
    if ((await slots.updateStatus(tx, appointment.slotId, "BOOKED", "OPEN")) !== 1) {
      throw new Error("Appointment slot could not be reopened.");
    }
    const cancelled = await appointments.findCustomerAppointment(tx, appointmentId, user.userId);
    if (!cancelled) throw new Error("Cancelled appointment could not be read.");
    const notificationId = await notifications.enqueue(tx, notifications.BOOKING_CANCELLED, user.email, cancelled);
    return { slotId: appointment.slotId, notificationId };
  }, { isolationLevel: "read committed" });

  notifications.sendSoon(result.notificationId);
  console.info(`Booking cancelled appointmentId=${appointmentId} slotId=${result.slotId} userId=${user.userId}`);
}

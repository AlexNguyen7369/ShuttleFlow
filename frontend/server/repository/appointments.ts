import { and, asc, desc, eq, gt, lte, notExists, or, sql } from "drizzle-orm";
import type { Executor } from "../db/client";
import { appointments, availabilitySlots as slots, gyms, notifications, providers, services, users } from "../db/schema";
import { toIso } from "../time";

export type AppointmentDto = {
  appointmentId: number;
  slotId: number;
  gymName: string | null;
  providerName: string;
  serviceName: string;
  startTime: string;
  endTime: string;
  /** BOOKED, CANCELLED, or COMPLETED once a booked slot has started. */
  status: string;
};

const isoTimes = <T extends { startTime: string; endTime: string }>(row: T): T =>
  ({ ...row, startTime: toIso(row.startTime), endTime: toIso(row.endTime) });

const started = sql`${slots.startTime} <= CURRENT_TIMESTAMP`;

const selectForCustomer = (db: Executor) =>
  db.select({
    appointmentId: appointments.appointmentId,
    slotId: appointments.slotId,
    gymName: gyms.name,
    providerName: providers.name,
    serviceName: services.name,
    startTime: slots.startTime,
    endTime: slots.endTime,
    status: sql<string>`CASE WHEN ${appointments.status} = 'CANCELLED' THEN 'CANCELLED'
                             WHEN ${started} THEN 'COMPLETED' ELSE 'BOOKED' END`,
  })
    .from(appointments)
    .innerJoin(slots, eq(slots.slotId, appointments.slotId))
    .innerJoin(providers, eq(providers.providerId, slots.providerId))
    .innerJoin(services, eq(services.serviceId, slots.serviceId))
    .leftJoin(gyms, eq(gyms.gymId, providers.gymId));

/** Inserts a BOOKED appointment; a second active booking violates appointments_one_active_booking. */
export async function insert(db: Executor, slotId: number, userId: number): Promise<number> {
  // active_slot_id = slot_id marks the row as the slot's one active booking (see schema.ts).
  const [row] = await db.insert(appointments)
    .values({ slotId, userId, status: "BOOKED", activeSlotId: slotId })
    .returning({ appointmentId: appointments.appointmentId });
  return row.appointmentId;
}

export async function findCustomerAppointment(db: Executor, appointmentId: number, userId: number) {
  const [row] = await selectForCustomer(db)
    .where(and(eq(appointments.appointmentId, appointmentId), eq(appointments.userId, userId)));
  return row ? (isoTimes(row) as AppointmentDto) : null;
}

export async function findCustomerAppointments(db: Executor, userId: number, history: boolean) {
  const mine = eq(appointments.userId, userId);
  const rows = history
    ? await selectForCustomer(db)
      .where(and(mine, or(eq(appointments.status, "CANCELLED"), started)))
      .orderBy(desc(slots.startTime), desc(appointments.appointmentId))
    : await selectForCustomer(db)
      .where(and(mine, eq(appointments.status, "BOOKED"), sql`${slots.startTime} > CURRENT_TIMESTAMP`))
      .orderBy(asc(slots.startTime), asc(appointments.appointmentId));
  return rows.map(isoTimes) as AppointmentDto[];
}

/** Loads an appointment (with its slot) and row-locks both until the surrounding transaction ends. */
export async function findByIdForUpdate(db: Executor, appointmentId: number) {
  const [row] = await db.select({
    appointmentId: appointments.appointmentId,
    slotId: appointments.slotId,
    userId: appointments.userId,
    status: appointments.status,
    startTime: slots.startTime,
    providerId: slots.providerId,
  })
    .from(appointments)
    .innerJoin(slots, eq(slots.slotId, appointments.slotId))
    .where(eq(appointments.appointmentId, appointmentId))
    .for("update");
  return row ? { ...row, startTime: toIso(row.startTime) } : null;
}

/** Returns 0 when the appointment was not BOOKED any more. */
export async function cancel(db: Executor, appointmentId: number) {
  const result = await db.update(appointments).set({ status: "CANCELLED", activeSlotId: null })
    .where(and(eq(appointments.appointmentId, appointmentId), eq(appointments.status, "BOOKED")));
  return result.rowCount ?? 0;
}

export async function hasActiveAppointment(db: Executor, slotId: number) {
  const rows = await db.select({ one: sql`1` }).from(appointments)
    .where(and(eq(appointments.slotId, slotId), eq(appointments.status, "BOOKED"))).limit(1);
  return rows.length > 0;
}

/** True when any appointment row (active or cancelled history) references the slot. */
export async function hasAnyAppointment(db: Executor, slotId: number) {
  const rows = await db.select({ one: sql`1` }).from(appointments).where(eq(appointments.slotId, slotId)).limit(1);
  return rows.length > 0;
}

/** Booked appointments on every provider the account owns. */
export async function findProviderAppointments(db: Executor, ownerUserId: number) {
  const rows = await db.select({
    appointmentId: appointments.appointmentId,
    slotId: appointments.slotId,
    providerName: providers.name,
    serviceName: services.name,
    startTime: slots.startTime,
    endTime: slots.endTime,
    customerName: users.fullName,
    customerEmail: users.email,
  })
    .from(appointments)
    .innerJoin(users, eq(users.userId, appointments.userId))
    .innerJoin(slots, eq(slots.slotId, appointments.slotId))
    .innerJoin(services, eq(services.serviceId, slots.serviceId))
    .innerJoin(providers, eq(providers.providerId, slots.providerId))
    .where(and(eq(providers.userId, ownerUserId), eq(appointments.status, "BOOKED")))
    .orderBy(asc(slots.startTime), asc(appointments.appointmentId));
  return rows.map(isoTimes);
}

/** Reminder agent: booked, starting inside the window, and not reminded yet (one reminder per appointment). */
export async function findDueForReminder(db: Executor, from: string, to: string, limit: number) {
  const rows = await db.select({
    appointmentId: appointments.appointmentId,
    customerName: users.fullName,
    customerEmail: users.email,
    gymName: gyms.name,
    providerName: providers.name,
    serviceName: services.name,
    startTime: slots.startTime,
    endTime: slots.endTime,
  })
    .from(appointments)
    .innerJoin(users, eq(users.userId, appointments.userId))
    .innerJoin(slots, eq(slots.slotId, appointments.slotId))
    .innerJoin(providers, eq(providers.providerId, slots.providerId))
    .innerJoin(services, eq(services.serviceId, slots.serviceId))
    .leftJoin(gyms, eq(gyms.gymId, providers.gymId))
    .where(and(
      eq(appointments.status, "BOOKED"),
      gt(slots.startTime, from),
      lte(slots.startTime, to),
      notExists(db.select({ one: sql`1` }).from(notifications).where(and(
        eq(notifications.appointmentId, appointments.appointmentId),
        eq(notifications.type, "APPOINTMENT_REMINDER"),
      ))),
    ))
    .orderBy(asc(slots.startTime), asc(appointments.appointmentId))
    .limit(limit);
  return rows.map(isoTimes);
}

export type DueReminder = Awaited<ReturnType<typeof findDueForReminder>>[number];

import { and, eq, gte, lt, sql, type SQL } from "drizzle-orm";
import type { Executor } from "../db/client";
import { availabilitySlots as slots, gyms, providers, services } from "../db/schema";
import { toIso } from "../time";

export type SlotDto = {
  slotId: number;
  /** The gym the court belongs to; court names repeat across gyms. */
  gymName: string | null;
  providerName: string;
  serviceName: string;
  startTime: string;
  endTime: string;
  price: number;
};

export type SlotFilter = {
  gymId: number | null;
  providerId: number | null;
  providerType: string | null;
  serviceId: number | null;
  /** "YYYY-MM-DD": only slots starting on this day. */
  date: string | null;
};

// Bookable means OPEN and not yet started.
const bookable = and(eq(slots.status, "OPEN"), sql`${slots.startTime} > CURRENT_TIMESTAMP`);

const selectSlotDto = (db: Executor) =>
  db.select({
    slotId: slots.slotId,
    gymName: gyms.name,
    providerName: providers.name,
    serviceName: services.name,
    startTime: slots.startTime,
    endTime: slots.endTime,
    price: services.price,
  })
    .from(slots)
    .innerJoin(providers, eq(providers.providerId, slots.providerId))
    .innerJoin(services, eq(services.serviceId, slots.serviceId))
    .leftJoin(gyms, eq(gyms.gymId, providers.gymId));

type SlotRow = Awaited<ReturnType<typeof selectSlotDto>>[number];

const toDto = (row: SlotRow): SlotDto => ({
  ...row,
  startTime: toIso(row.startTime),
  endTime: toIso(row.endTime),
  price: Number(row.price),
});

export async function findAvailable(db: Executor, filter: SlotFilter, limit: number, offset: number) {
  const conditions: (SQL | undefined)[] = [bookable];
  if (filter.gymId != null) conditions.push(eq(providers.gymId, filter.gymId));
  if (filter.providerId != null) conditions.push(eq(slots.providerId, filter.providerId));
  if (filter.providerType != null) conditions.push(eq(providers.type, filter.providerType));
  if (filter.serviceId != null) conditions.push(eq(slots.serviceId, filter.serviceId));
  if (filter.date != null) {
    conditions.push(gte(slots.startTime, `${filter.date} 00:00:00`));
    conditions.push(lt(slots.startTime, sql`${filter.date}::date + 1`));
  }
  const rows = await selectSlotDto(db)
    .where(and(...conditions))
    .orderBy(slots.startTime, slots.slotId)
    .limit(limit)
    .offset(offset);
  return rows.map(toDto);
}

/**
 * For the assistant: the earliest bookable slots in a date range, one per gym and start time
 * (a gym often has several courts open at the same hour; one is enough to offer).
 */
export async function findEarliestPerGymAndTime(db: Executor, filter: {
  gymId: number | null; providerType: string | null; from: string; to: string; fromTime: string | null;
}, limit: number) {
  const conditions: (SQL | undefined)[] = [
    bookable,
    gte(slots.startTime, `${filter.from} 00:00:00`),
    lt(slots.startTime, sql`${filter.to}::date + 1`),
  ];
  if (filter.gymId != null) conditions.push(eq(providers.gymId, filter.gymId));
  if (filter.providerType != null) conditions.push(eq(providers.type, filter.providerType));
  if (filter.fromTime != null) conditions.push(sql`${slots.startTime}::time >= ${filter.fromTime}::time`);
  const rows = await db.selectDistinctOn([slots.startTime, providers.gymId], {
    slotId: slots.slotId,
    gymName: gyms.name,
    providerName: providers.name,
    serviceName: services.name,
    startTime: slots.startTime,
    endTime: slots.endTime,
    price: services.price,
  })
    .from(slots)
    .innerJoin(providers, eq(providers.providerId, slots.providerId))
    .innerJoin(services, eq(services.serviceId, slots.serviceId))
    .leftJoin(gyms, eq(gyms.gymId, providers.gymId))
    .where(and(...conditions))
    .orderBy(slots.startTime, providers.gymId, slots.slotId)
    .limit(limit);
  return rows.map(toDto);
}

/** Open, future slots of every provider the account owns. */
export async function findOpenByOwner(db: Executor, ownerUserId: number, limit: number, offset: number) {
  const rows = await selectSlotDto(db)
    .where(and(bookable, eq(providers.userId, ownerUserId)))
    .orderBy(slots.startTime, slots.slotId)
    .limit(limit)
    .offset(offset);
  return rows.map(toDto);
}

export async function countOpen(db: Executor): Promise<number> {
  const [row] = await db.select({ count: sql<number>`COUNT(*)::int` }).from(slots).where(bookable);
  return row.count;
}

export async function findDtoById(db: Executor, slotId: number): Promise<SlotDto | null> {
  const [row] = await selectSlotDto(db).where(eq(slots.slotId, slotId));
  return row ? toDto(row) : null;
}

/** Loads a slot and row-locks it until the surrounding transaction ends (pessimistic lock). */
export async function findByIdForUpdate(db: Executor, slotId: number) {
  const [row] = await db.select().from(slots).where(eq(slots.slotId, slotId)).for("update");
  return row ? { ...row, startTime: toIso(row.startTime), endTime: toIso(row.endTime) } : null;
}

/** Compare-and-set status change; returns 0 when the slot was not in `fromStatus`. */
export async function updateStatus(db: Executor, slotId: number, fromStatus: string, toStatus: string) {
  const result = await db.update(slots).set({ status: toStatus })
    .where(and(eq(slots.slotId, slotId), eq(slots.status, fromStatus)));
  return result.rowCount ?? 0;
}

export async function deleteSlot(db: Executor, slotId: number) {
  await db.delete(slots).where(eq(slots.slotId, slotId));
}

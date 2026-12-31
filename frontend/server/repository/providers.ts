import { asc, eq } from "drizzle-orm";
import type { Executor } from "../db/client";
import { availabilitySlots, services } from "../db/schema";

export async function findServiceProviderId(db: Executor, serviceId: number): Promise<number | null> {
  const [row] = await db.select({ providerId: services.providerId }).from(services)
    .where(eq(services.serviceId, serviceId));
  return row?.providerId ?? null;
}

export async function findServices(db: Executor, providerId: number) {
  const rows = await db.select({
    serviceId: services.serviceId,
    name: services.name,
    durationMin: services.durationMin,
    maxPlayers: services.maxPlayers,
    price: services.price,
  }).from(services).where(eq(services.providerId, providerId)).orderBy(asc(services.serviceId));
  return rows.map((row) => ({ ...row, price: Number(row.price) }));
}

/** Inserts an OPEN slot; UNIQUE (provider_id, start_time) rejects duplicates. */
export async function createSlot(db: Executor, slot: {
  providerId: number; serviceId: number; startTime: string; endTime: string;
}): Promise<number> {
  const [row] = await db.insert(availabilitySlots).values({ ...slot, status: "OPEN" })
    .returning({ slotId: availabilitySlots.slotId });
  return row.slotId;
}

import { asc, eq } from "drizzle-orm";
import type { Executor } from "../db/client";
import { availabilitySlots, providers, services } from "../db/schema";

// Ownership is by account: a provider (court or coach) belongs to the user in providers.user_id,
// and a gym manager's account owns every court of the gym.

/** The provider a service belongs to and the account that owns it, or null. */
export async function findServiceOwner(db: Executor, serviceId: number) {
  const [row] = await db.select({ providerId: services.providerId, userId: providers.userId }).from(services)
    .innerJoin(providers, eq(providers.providerId, services.providerId))
    .where(eq(services.serviceId, serviceId));
  return row ?? null;
}

export async function findOwnerUserId(db: Executor, providerId: number): Promise<number | null> {
  const [row] = await db.select({ userId: providers.userId }).from(providers).where(eq(providers.providerId, providerId));
  return row?.userId ?? null;
}

/** Services of every provider the account owns, grouped by provider. */
export async function findServices(db: Executor, userId: number) {
  const rows = await db.select({
    serviceId: services.serviceId,
    providerId: providers.providerId,
    providerName: providers.name,
    name: services.name,
    durationMin: services.durationMin,
    maxPlayers: services.maxPlayers,
    price: services.price,
  }).from(services).innerJoin(providers, eq(providers.providerId, services.providerId))
    .where(eq(providers.userId, userId)).orderBy(asc(providers.providerId), asc(services.serviceId));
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

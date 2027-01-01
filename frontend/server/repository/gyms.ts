import { and, asc, eq, inArray, sql } from "drizzle-orm";
import type { Executor } from "../db/client";
import { gymClasses, gymCoaches, gymHours, gyms, providers, services } from "../db/schema";

const hoursOf = async (db: Executor, gymIds: number[]) => gymIds.length === 0 ? [] : db
  .select({ gymId: gymHours.gymId, days: gymHours.days, hours: gymHours.hours })
  .from(gymHours).where(inArray(gymHours.gymId, gymIds))
  .orderBy(asc(gymHours.gymId), asc(gymHours.sortOrder), asc(gymHours.gymHoursId));

const isCourt = eq(providers.type, "COURT");

/** Public totals for the landing page: how many gyms and how many courts can be reserved online. */
export async function countGymsAndCourts(db: Executor) {
  const [row] = await db.select({
    gymCount: sql<number>`COUNT(*)::int`,
    courtCount: sql<number>`(SELECT COUNT(*)::int FROM providers p WHERE p.gym_id IS NOT NULL AND p.type = 'COURT')`,
  }).from(gyms);
  return row;
}

/** Every partner gym with its opening hours and how many courts can be reserved online. */
export async function findAll(db: Executor) {
  const rows = await db.select({
    gymId: gyms.gymId, name: gyms.name, area: gyms.area, address: gyms.address, city: gyms.city, zip: gyms.zip,
    totalCourts: gyms.totalCourts, courtsApproximate: gyms.courtsApproximate,
    reservableCourts: sql<number>`(SELECT COUNT(*)::int FROM providers p WHERE p.gym_id = gyms.gym_id AND p.type = 'COURT')`,
  }).from(gyms).orderBy(asc(gyms.name));
  const hours = await hoursOf(db, rows.map((row) => row.gymId));
  return rows.map((gym) => ({
    ...gym,
    hours: hours.filter((h) => h.gymId === gym.gymId).map(({ days, hours }) => ({ days, hours })),
  }));
}

/** One gym with everything its page shows, or null. */
export async function findById(db: Executor, gymId: number) {
  const [gym] = await db.select({
    gymId: gyms.gymId, name: gyms.name, area: gyms.area, address: gyms.address, city: gyms.city, zip: gyms.zip,
    phone: gyms.phone, email: gyms.email, website: gyms.website,
    totalCourts: gyms.totalCourts, courtsApproximate: gyms.courtsApproximate,
    openPlayInfo: gyms.openPlayInfo, reservationPolicy: gyms.reservationPolicy, lessonInfo: gyms.lessonInfo,
  }).from(gyms).where(eq(gyms.gymId, gymId));
  if (!gym) return null;

  const hours = await hoursOf(db, [gymId]);
  const classes = await db.select({
    level: gymClasses.level, ages: gymClasses.ages, schedule: gymClasses.schedule,
    price: gymClasses.price, description: gymClasses.description,
  }).from(gymClasses).where(eq(gymClasses.gymId, gymId)).orderBy(asc(gymClasses.sortOrder), asc(gymClasses.gymClassId));
  const coaches = await db.select({ name: gymCoaches.name, focus: gymCoaches.focus, isDemo: gymCoaches.isDemo })
    .from(gymCoaches).where(eq(gymCoaches.gymId, gymId)).orderBy(asc(gymCoaches.sortOrder), asc(gymCoaches.gymCoachId));
  const courtServices = await db.select({
    providerId: providers.providerId, courtName: providers.name,
    serviceId: services.serviceId, name: services.name, durationMin: services.durationMin,
    maxPlayers: services.maxPlayers, price: services.price,
  }).from(providers).innerJoin(services, eq(services.providerId, providers.providerId))
    .where(and(eq(providers.gymId, gymId), isCourt))
    .orderBy(asc(providers.providerId), asc(services.serviceId));

  const courts: { providerId: number; name: string; services: { serviceId: number; name: string; durationMin: number; maxPlayers: number; price: number }[] }[] = [];
  for (const { providerId, courtName, price, ...service } of courtServices) {
    let court = courts.find((c) => c.providerId === providerId);
    if (!court) courts.push(court = { providerId, name: courtName, services: [] });
    court.services.push({ ...service, price: Number(price) });
  }
  return { ...gym, hours: hours.map(({ days, hours }) => ({ days, hours })), classes, coaches, courts };
}

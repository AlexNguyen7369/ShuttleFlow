import { db } from "../db/client";
import { invalidRequest } from "../errors";
import * as gyms from "../repository/gyms";
import * as slots from "../repository/slots";
import { dbNow } from "../time";

export const PAGE_SIZE = 10;

export type SlotQuery = {
  gymId?: number | null;
  providerId?: number | null;
  sessionType?: string | null;
  serviceId?: number | null;
  date?: string | null;
  page?: number;
};

export async function getAvailableSlots(query: SlotQuery) {
  const page = query.page ?? 1;
  if (page < 1) throw invalidRequest("page must be 1 or greater.");
  if (query.gymId != null && query.gymId < 1) throw invalidRequest("gymId must be a positive number.");
  if (query.providerId != null && query.providerId < 1) throw invalidRequest("providerId must be a positive number.");
  if (query.serviceId != null && query.serviceId < 1) throw invalidRequest("serviceId must be a positive number.");
  if (query.date != null && query.date < (await dbNow(db)).slice(0, 10)) {
    throw invalidRequest("date must be today or later.");
  }
  return slots.findAvailable(db, {
    gymId: query.gymId ?? null,
    providerId: query.providerId ?? null,
    providerType: toProviderType(query.sessionType ?? null),
    serviceId: query.serviceId ?? null,
    date: query.date ?? null,
  }, PAGE_SIZE, (page - 1) * PAGE_SIZE);
}

/** The assistant's search: earliest open slots in a date range, one per gym and start time. */
export async function findEarliest(query: {
  from: string; to: string; sessionType: string | null; gymId: number | null; fromTime: string | null;
}, limit: number) {
  if (query.gymId != null && query.gymId < 1) throw invalidRequest("gymId must be a positive number.");
  if (query.fromTime != null && !/^([01]\d|2[0-3]):[0-5]\d$/.test(query.fromTime)) {
    throw invalidRequest("earliestTime must use the 24-hour format HH:MM.");
  }
  return slots.findEarliestPerGymAndTime(db, { ...query, providerType: toProviderType(query.sessionType) }, limit);
}

function toProviderType(sessionType: string | null) {
  if (sessionType === null) return null;
  if (sessionType === "OPEN_PLAY") return "COURT";
  if (sessionType === "COACHING") return "COACH";
  throw invalidRequest("sessionType must be OPEN_PLAY or COACHING.");
}

/** Public landing-page numbers. Totals only: gym details stay behind sign-in. */
export const getHomeInfo = async () => ({
  appName: "ShuttleFlow",
  openSlotCount: await slots.countOpen(db),
  ...await gyms.countGymsAndCourts(db),
});

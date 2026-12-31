import { requireProvider, type Caller } from "../auth/session";
import { db, isExclusionViolation, isUniqueViolation } from "../db/client";
import { conflict, forbidden, invalidRequest, notFound } from "../errors";
import * as appointments from "../repository/appointments";
import * as providers from "../repository/providers";
import * as slots from "../repository/slots";
import { dbNow } from "../time";

/** Times are local date-times ("YYYY-MM-DDTHH:MM:SS"), already parsed by the controller. */
export type AvailabilityRequest = { serviceId: number | null; startTime: string | null; endTime: string | null };

export async function create(request: AvailabilityRequest, caller: Caller) {
  const user = requireProvider(caller);
  const { serviceId, startTime, endTime } = request;
  if (serviceId == null || serviceId < 1) throw invalidRequest("serviceId must be a positive number.");
  if (startTime == null || endTime == null) throw invalidRequest("startTime and endTime are required.");
  if (endTime <= startTime) throw invalidRequest("endTime must be after startTime.");
  if (startTime <= (await dbNow(db))) throw invalidRequest("startTime must be in the future.");

  const serviceProvider = await providers.findServiceProviderId(db, serviceId);
  if (serviceProvider == null) throw notFound("Service not found.");
  if (serviceProvider !== user.providerId) throw forbidden();
  try {
    return await db.transaction(async (tx) => {
      const slotId = await providers.createSlot(tx, { providerId: user.providerId, serviceId, startTime, endTime });
      const created = await slots.findDtoById(tx, slotId);
      if (!created) throw new Error("Created slot could not be read.");
      return created;
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw conflict("A slot already exists for this provider and start time.");
    if (isExclusionViolation(error)) throw conflict("This slot overlaps another of your slots.");
    throw error;
  }
}

export async function remove(slotId: number, caller: Caller) {
  const user = requireProvider(caller);
  if (slotId < 1) throw invalidRequest("slotId must be a positive number.");
  await db.transaction(async (tx) => {
    const slot = await slots.findByIdForUpdate(tx, slotId);
    if (!slot) throw notFound("Slot not found.");
    if (slot.providerId !== user.providerId) throw forbidden();
    if (slot.status !== "OPEN") throw conflict("Only open slots can be removed.");
    if (await appointments.hasActiveAppointment(tx, slotId)) throw conflict("Booked slots cannot be removed.");
    // Cancelled appointments still reference the slot, so keep it as CANCELLED history instead
    // of deleting it; either way it no longer appears in GET /api/slots.
    if (await appointments.hasAnyAppointment(tx, slotId)) {
      await slots.updateStatus(tx, slotId, "OPEN", "CANCELLED");
    } else {
      await slots.deleteSlot(tx, slotId);
    }
  });
}

export const services = async (caller: Caller) => providers.findServices(db, requireProvider(caller).providerId);

export const listAppointments = async (caller: Caller) =>
  appointments.findProviderAppointments(db, requireProvider(caller).providerId);

import { requireAuthenticated, type Caller } from "../auth/session";
import { db } from "../db/client";
import { invalidRequest, notFound } from "../errors";
import * as gyms from "../repository/gyms";

// Gym information is shown to signed-in users only (customers and providers alike).

export async function list(caller: Caller) {
  requireAuthenticated(caller);
  return gyms.findAll(db);
}

export async function get(gymId: number | null, caller: Caller) {
  requireAuthenticated(caller);
  if (gymId == null || gymId < 1) throw invalidRequest("gymId must be a positive number.");
  const gym = await gyms.findById(db, gymId);
  if (!gym) throw notFound("Gym not found.");
  return gym;
}

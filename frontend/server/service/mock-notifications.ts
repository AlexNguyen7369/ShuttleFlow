import { invalidRequest } from "../errors";
import type { NotificationRequest } from "./notification-gateway";

// Stand-in for the remote notification service. Stores each idempotency key once, so a resend of
// the same event is acknowledged but never delivered twice.
// shortcut: in-memory, per server instance and lost on restart; a real receiver would persist its seen keys.
const globalForMock = globalThis as unknown as { shuttleflowDelivered?: Map<string, NotificationRequest> };
const delivered = globalForMock.shuttleflowDelivered ??= new Map();

const isBlank = (value: unknown) => typeof value !== "string" || value.trim() === "";
/** The route is public, so the key is restricted to what the outbox really sends before it is stored or logged. */
const VALID_KEY = /^[A-Za-z0-9:._-]{1,64}$/;
const MAX_REMEMBERED = 10_000;

/** Returns true when the notification is new, false when its key was already delivered. */
export function receive(request: Record<string, unknown>): boolean {
  if (isBlank(request.recipient) || isBlank(request.type) || isBlank(request.message) || isBlank(request.idempotencyKey)) {
    throw invalidRequest("recipient, type, message and idempotencyKey are required.");
  }
  const key = request.idempotencyKey as string;
  if (!VALID_KEY.test(key)) throw invalidRequest("idempotencyKey is invalid.");
  const isNew = !delivered.has(key);
  if (isNew) {
    // Forget the oldest key rather than grow without limit.
    if (delivered.size >= MAX_REMEMBERED) delivered.delete(delivered.keys().next().value!);
    delivered.set(key, request as NotificationRequest);
  }
  console.info(`Mock notification received key=${key} duplicate=${!isNew}`);
  return isNew;
}

export const deliveredCount = () => delivered.size;

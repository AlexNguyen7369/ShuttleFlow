import { db } from "../db/client";
import * as metrics from "../repository/metrics";
import { countPending } from "../repository/notifications";

// Running totals; a monitoring tool derives rates from them. Stored in PostgreSQL
// (metrics_counters) so all server instances share them and they survive restarts.
const NAMES = [
  "bookingsCreated", "bookingConflicts", "notificationsSent", "notificationFailures",
  "remindersQueued",
  /** Reminders that used the template because the LLM failed or its text failed the self-check. */
  "reminderFallbacks",
] as const;

/** Never rejects: a failed count must not fail the booking or send it describes. */
export const count = (name: (typeof NAMES)[number]) =>
  metrics.increment(db, name).catch((error) => console.error("Metric not counted:", name, (error as Error).name));

export async function snapshot() {
  const totals = await metrics.findAll(db);
  const [bookingsCreated, bookingConflicts, notificationsSent, notificationFailures, ...reminders] =
    NAMES.map((name) => [name, totals[name] ?? 0] as const);
  return Object.fromEntries([
    bookingsCreated, bookingConflicts, notificationsSent, notificationFailures,
    ["pendingNotifications", await countPending(db)],
    ...reminders,
  ]);
}

import { db } from "../db/client";
import { countPending } from "../repository/notifications";

// Running totals since this server instance started; a monitoring tool derives rates from them.
// shortcut: in-memory and per instance, so on serverless each instance counts only its own
// requests; move the counters to a database table or a metrics service when the numbers matter.
const counters = {
  bookingsCreated: 0,
  bookingConflicts: 0,
  notificationsSent: 0,
  notificationFailures: 0,
  remindersQueued: 0,
  /** Reminders that used the template because the LLM failed or its text failed the self-check. */
  reminderFallbacks: 0,
};

export const count = (name: keyof typeof counters) => void counters[name]++;

export async function snapshot() {
  const { bookingsCreated, bookingConflicts, notificationsSent, notificationFailures, ...reminders } = counters;
  return {
    bookingsCreated, bookingConflicts, notificationsSent, notificationFailures,
    pendingNotifications: await countPending(db),
    ...reminders,
  };
}

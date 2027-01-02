import { createHash } from "node:crypto";
import { db } from "../db/client";
import * as metrics from "../repository/metrics";
import { dbNow } from "../time";

// The demo runs on a free model quota that every visitor shares, so assistant messages are capped
// per day: one cap per network address and one for everyone together. The counts are rows in
// metrics_counters, so signing out, signing in as someone else, clearing cookies or reaching
// another server instance does not reset them. Only a different network address does, and the
// total cap bounds that. A message is counted before the model is called, so one that then fails
// (503) still counts.
// shortcut: counter rows for past days are never deleted (one small row per visitor per day);
// delete rows named "ai:<earlier day>:..." from the daily cron if the table grows.

export const DEMO_LIMIT_REPLY = "You have reached today's friendly limit for this demo, so the assistant "
  + "is resting until tomorrow. You can still browse gyms, reserve courts and cancel bookings from the pages.";

/** The configured cap, 0 included (which switches the assistants off); the default when unset or not a number. */
function cap(name: string, fallback: number) {
  const value = Number(process.env[name] || NaN);
  return Number.isNaN(value) ? fallback : value;
}

/** Counts one assistant message for this visitor; false once today's cap is passed. */
export async function withinDemoLimit(visitor: string): Promise<boolean> {
  const day = (await dbNow(db)).slice(0, 10);
  // One IPv6 customer usually holds a whole /64, so those count by prefix, not by single address.
  const address = visitor.includes(":") ? visitor.split(":").slice(0, 4).join(":") : visitor;
  // A keyed hash: the table never holds a raw address.
  const who = createHash("sha256").update(`${process.env.JWT_SECRET ?? ""}:${address}`).digest("hex").slice(0, 16);
  if ((await metrics.increment(db, `ai:${day}:${who}`)) > cap("AI_DAILY_LIMIT_PER_VISITOR", 20)) return false;
  // Counted only for visitors under their own cap, so one blocked visitor cannot use up the total.
  return (await metrics.increment(db, `ai:${day}:all`)) <= cap("AI_DAILY_LIMIT_TOTAL", 300);
}

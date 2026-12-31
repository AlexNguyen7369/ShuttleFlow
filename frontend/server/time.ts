import { sql } from "drizzle-orm";
import type { Executor } from "./db/client";

// Times are wall-clock values without a zone (TIMESTAMP columns), handled as "YYYY-MM-DDTHH:MM:SS"
// strings. Same-format strings compare correctly with < and >, and no Date object can shift them.

/** Database value ("2026-11-17 09:00:00[.123]") to the JSON form ("2026-11-17T09:00:00"). */
export const toIso = (dbTime: string) => dbTime.replace(" ", "T").slice(0, 19);

/**
 * "Now" on the database's clock, the same clock CURRENT_TIMESTAMP uses in the queries, so the
 * rules checked in code and the rules checked in SQL can never disagree about the time.
 */
export async function dbNow(executor: Executor): Promise<string> {
  const { rows } = await executor.execute<{ now: string }>(sql`SELECT LOCALTIMESTAMP(0)::text AS now`);
  return toIso(rows[0].now);
}

/** A client-supplied local date-time ("2026-11-17T09:00" or with seconds), normalized; null if invalid. */
export function parseLocalDateTime(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})(?::(\d{2})(?:\.\d+)?)?$/.exec(value);
  if (!match) return null;
  const iso = `${match[1]}T${match[2]}:${match[3] ?? "00"}`;
  return isRealDateTime(iso) ? iso : null;
}

/** A "YYYY-MM-DD" date that exists on the calendar; null otherwise. */
export function parseLocalDate(value: unknown): string | null {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  return isRealDateTime(`${value}T00:00:00`) ? value : null;
}

// Reading the wall-clock value as if it were UTC gives plain calendar arithmetic with no DST jumps.
const asUtc = (iso: string) => new Date(`${iso.length === 10 ? `${iso}T00:00:00` : iso}Z`);

function isRealDateTime(iso: string) {
  const date = asUtc(iso);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 19) === iso;
}

export const addDays = (date: string, days: number) =>
  new Date(asUtc(date).getTime() + days * 86_400_000).toISOString().slice(0, 10);

export const addHours = (iso: string, hours: number) =>
  new Date(asUtc(iso).getTime() + hours * 3_600_000).toISOString().slice(0, 19);

export const addSeconds = (iso: string, seconds: number) =>
  new Date(asUtc(iso).getTime() + seconds * 1000).toISOString().slice(0, 19);

/** Formats a wall-clock value with Intl options, e.g. { weekday: "short", month: "short", ... }. */
export function formatLocal(iso: string, options: Intl.DateTimeFormatOptions): Record<string, string> {
  const parts = new Intl.DateTimeFormat("en-US", { ...options, timeZone: "UTC" }).formatToParts(asUtc(iso));
  return Object.fromEntries(parts.map((part) => [part.type, part.value]));
}

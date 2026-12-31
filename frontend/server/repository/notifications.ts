import { and, asc, eq, lt, sql } from "drizzle-orm";
import type { Executor } from "../db/client";
import { notifications } from "../db/schema";

// The notifications outbox. Every status change is guarded by status = 'PENDING' so racing
// senders cannot regress a row.

const pending = (notificationId: number) =>
  and(eq(notifications.notificationId, notificationId), eq(notifications.status, "PENDING"));

export async function insert(db: Executor, row: {
  appointmentId: number; idempotencyKey: string; type: string; recipient: string; message: string;
}): Promise<number> {
  const [created] = await db.insert(notifications).values(row)
    .returning({ notificationId: notifications.notificationId });
  return created.notificationId;
}

export async function findPending(db: Executor, notificationId: number) {
  const [row] = await db.select().from(notifications).where(pending(notificationId));
  return row ?? null;
}

/** Ids of PENDING rows created before the cutoff, oldest first. */
export async function findDue(db: Executor, createdBefore: string, limit: number): Promise<number[]> {
  const rows = await db.select({ notificationId: notifications.notificationId }).from(notifications)
    .where(and(eq(notifications.status, "PENDING"), lt(notifications.createdAt, createdBefore)))
    .orderBy(asc(notifications.notificationId))
    .limit(limit);
  return rows.map((row) => row.notificationId);
}

/** Marks a PENDING row SENT or FAILED; returns 0 when another sender finished it first. */
export async function finish(db: Executor, notificationId: number, status: "SENT" | "FAILED", now: string) {
  const result = await db.update(notifications)
    .set({ status, attempts: sql`${notifications.attempts} + 1`, lastAttemptAt: now })
    .where(pending(notificationId));
  return result.rowCount ?? 0;
}

/** A failed round stays PENDING for the poller until maxRounds, then becomes FAILED (dead letter). */
export async function recordFailedRound(db: Executor, notificationId: number, now: string, maxRounds: number) {
  const result = await db.update(notifications)
    .set({
      attempts: sql`${notifications.attempts} + 1`,
      lastAttemptAt: now,
      status: sql`CASE WHEN ${notifications.attempts} + 1 >= ${maxRounds} THEN 'FAILED' ELSE 'PENDING' END`,
    })
    .where(pending(notificationId));
  return result.rowCount ?? 0;
}

export const countPending = (db: Executor) => db.$count(notifications, eq(notifications.status, "PENDING"));

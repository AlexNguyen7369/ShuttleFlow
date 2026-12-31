import { eq, sql } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET as cron } from "@/app/api/cron/notifications/route";
import { GET as metricsRoute } from "@/app/api/metrics/route";
import { POST as mock } from "@/app/api/mock-notifications/route";
import { db } from "@/server/db/client";
import { notifications } from "@/server/db/schema";
import { reset } from "@/server/db/setup";
import { book, cancel } from "@/server/service/appointments";
import { send } from "@/server/service/notification-gateway";
import { dispatch, sendDue, settled } from "@/server/service/notifications";
import { ALEX, call } from "../helpers";

beforeEach(reset);

const respond = (...statuses: (number | Error)[]) => {
  const fetchMock = vi.fn(async () => {
    const next = statuses.length > 1 ? statuses.shift()! : statuses[0];
    if (next instanceof Error) throw next;
    return new Response(null, { status: next });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
};
const request = { recipient: "a@b.c", type: "BOOKING_CONFIRMED", message: "hi", idempotencyKey: "BOOKED:1", appointmentId: 1 };
const outboxRow = async (id = 1) => (await db.select().from(notifications).where(eq(notifications.notificationId, id)))[0];
const queue = async (createdAt = sql`CURRENT_TIMESTAMP`) => {
  const [row] = await db.insert(notifications).values({
    appointmentId: 1, idempotencyKey: `TEST:${Math.random()}`, type: "BOOKING_CONFIRMED", recipient: "a@b.c", message: "hi", createdAt,
  }).returning();
  return row.notificationId;
};

describe("gateway", () => {
  it("posts the event once and reports SENT", async () => {
    const fetchMock = respond(202);
    expect(await send(request)).toBe("SENT");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("http://localhost:5173/api/mock-notifications");
    expect(JSON.parse(init.body as string)).toEqual(request);
  });

  it("retries a 5xx and a network failure, then succeeds", async () => {
    const fetchMock = respond(503, new TypeError("fetch failed"), 202);
    expect(await send(request)).toBe("SENT");
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("gives up after 3 attempts as RETRYABLE", async () => {
    const fetchMock = respond(500);
    expect(await send(request)).toBe("RETRYABLE");
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("never retries a 4xx", async () => {
    const fetchMock = respond(400);
    expect(await send(request)).toBe("PERMANENT");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("treats an auth wall or a redirect as retryable, never as sent or permanent", async () => {
    for (const status of [401, 403, 429, 302]) {
      respond(status);
      expect([status, await send(request)]).toEqual([status, "RETRYABLE"]);
    }
  });

  it("targets the production domain on Vercel production, not the protected deployment URL", async () => {
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("VERCEL_URL", "shuttleflow-abc123.vercel.app");
    vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "shuttleflow.example.com");
    const fetchMock = respond(202);
    await send(request);
    expect((fetchMock.mock.calls[0] as unknown as [string])[0]).toBe("https://shuttleflow.example.com/api/mock-notifications");
    vi.unstubAllEnvs();
  });
});

describe("outbox delivery", () => {
  it("sends the booking and the cancellation after commit", async () => {
    const booked = await book({ slotId: 1 }, ALEX);
    await settled();
    expect(await outboxRow(1)).toMatchObject({ status: "SENT", attempts: 1 });
    await cancel(booked.appointmentId, ALEX);
    await settled();
    expect(await outboxRow(2)).toMatchObject({ status: "SENT", idempotencyKey: "CANCELLED:2" });
  });

  it("sends nothing for a booking that rolled back", async () => {
    const fetchMock = respond(202);
    await book({ slotId: 999 }, ALEX).catch(() => {});
    await settled();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await db.$count(notifications)).toBe(0);
  });

  it("a failed send does not fail the booking; the row stays PENDING for the poller", async () => {
    respond(500);
    await expect(book({ slotId: 1 }, ALEX)).resolves.toMatchObject({ status: "BOOKED" });
    await settled();
    expect(await outboxRow(1)).toMatchObject({ status: "PENDING", attempts: 1 });
  });

  it("dead-letters a 4xx at once and a retryable failure after 5 rounds", async () => {
    respond(400);
    const rejected = await queue();
    await dispatch(rejected);
    expect(await outboxRow(rejected)).toMatchObject({ status: "FAILED", attempts: 1 });

    respond(500);
    const flaky = await queue();
    for (let round = 1; round <= 4; round++) await dispatch(flaky);
    expect(await outboxRow(flaky)).toMatchObject({ status: "PENDING", attempts: 4 });
    await dispatch(flaky);
    expect(await outboxRow(flaky)).toMatchObject({ status: "FAILED", attempts: 5 });
  });

  it("skips a row that is already finished", async () => {
    const id = await queue();
    await dispatch(id);
    const fetchMock = respond(202);
    await dispatch(id);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await outboxRow(id)).toMatchObject({ status: "SENT", attempts: 1 });
  });

  it("the poller resends only rows older than 60 seconds", async () => {
    const stale = await queue(sql`CURRENT_TIMESTAMP - INTERVAL '2 minutes'`);
    const fresh = await queue();
    expect(await sendDue()).toBe(1);
    expect((await outboxRow(stale)).status).toBe("SENT");
    expect((await outboxRow(fresh)).status).toBe("PENDING");
  });

  it("a booking's send also retries older rows that are still waiting, without the scheduled poller", async () => {
    const stale = await queue(sql`CURRENT_TIMESTAMP - INTERVAL '2 minutes'`);
    await book({ slotId: 2 }, ALEX);
    await settled();
    expect((await outboxRow(stale)).status).toBe("SENT");
  });
});

describe("routes", () => {
  it("cron route runs the poller, and requires the secret when one is configured", async () => {
    await queue(sql`CURRENT_TIMESTAMP - INTERVAL '2 minutes'`);
    vi.stubEnv("CRON_SECRET", "s3cret");
    expect((await call(cron, "GET", "/api/cron/notifications")).status).toBe(401);
    const request = new (await import("next/server")).NextRequest("http://localhost/api/cron/notifications", {
      headers: { authorization: "Bearer s3cret" },
    });
    const response = await cron(request, { params: Promise.resolve({}) });
    expect(await response.json()).toEqual({ dispatched: 1 });
    vi.unstubAllEnvs();
  });

  it("mock receiver: 202 for a new key, 200 for a repeat, 400 when a field is missing", async () => {
    const body = { ...request, idempotencyKey: `K:${Math.random()}` };
    expect((await call(mock, "POST", "/api/mock-notifications", { body })).status).toBe(202);
    expect((await call(mock, "POST", "/api/mock-notifications", { body })).status).toBe(200);
    const bad = await call(mock, "POST", "/api/mock-notifications", { body: { ...body, message: " " } });
    expect([bad.status, bad.json]).toEqual([400, { error: "recipient, type, message and idempotencyKey are required." }]);
    const forged = await call(mock, "POST", "/api/mock-notifications", { body: { ...body, idempotencyKey: "x\nINFO fake log line" } });
    expect([forged.status, forged.json]).toEqual([400, { error: "idempotencyKey is invalid." }]);
  });

  it("metrics count bookings, conflicts and sends, and read pending rows from the database", async () => {
    const before = (await call(metricsRoute, "GET", "/api/metrics")).json;
    await book({ slotId: 1 }, ALEX);
    await book({ slotId: 1 }, ALEX).catch(() => {});
    await settled();
    await queue();
    const after = (await call(metricsRoute, "GET", "/api/metrics")).json;
    expect(Object.keys(after)).toEqual(["bookingsCreated", "bookingConflicts", "notificationsSent",
      "notificationFailures", "pendingNotifications", "remindersQueued", "reminderFallbacks"]);
    expect(after.bookingsCreated - before.bookingsCreated).toBe(1);
    expect(after.bookingConflicts - before.bookingConflicts).toBe(1);
    expect(after.notificationsSent - before.notificationsSent).toBe(1);
    expect(after.pendingNotifications).toBe(1);
  });
});

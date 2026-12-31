import type { NextRequest } from "next/server";
import { unauthorized } from "./errors";

/**
 * Scheduled routes are public URLs, so they require the shared secret Vercel Cron sends as
 * `Authorization: Bearer $CRON_SECRET`. Without a configured secret they only run outside production.
 */
export function requireCron(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    if (process.env.NODE_ENV === "production") throw unauthorized();
    return;
  }
  if (request.headers.get("authorization") !== `Bearer ${secret}`) throw unauthorized();
}

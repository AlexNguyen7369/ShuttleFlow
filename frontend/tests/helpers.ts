import { NextRequest } from "next/server";
import { issue } from "@/server/auth/jwt";
import type { UserSession } from "@/server/auth/session";

// The seeded accounts (drizzle/seed.sql).
export const ALEX: UserSession = { userId: 3, email: "alex@shuttleflow.com", fullName: "Alex Nguyen", role: "CUSTOMER", providerId: null };
export const JAMIE: UserSession = { userId: 4, email: "jamie@shuttleflow.com", fullName: "Jamie Lee", role: "CUSTOMER", providerId: null };
export const COURT: UserSession = { userId: 1, email: "court.manager@shuttleflow.com", fullName: "Court Manager", role: "PROVIDER", providerId: 1 };
export const COACH: UserSession = { userId: 2, email: "coach.kim@shuttleflow.com", fullName: "Coach Kim", role: "PROVIDER", providerId: 2 };

type Handler = (request: NextRequest, context: { params: Promise<any> }) => Promise<Response>;
type Options = { ip?: string; body?: unknown; rawBody?: string; as?: UserSession | null; cookie?: string; params?: Record<string, string> };

/** Calls a Route Handler the way Next.js would, optionally signed in as a seeded user. */
export async function call(handler: Handler, method: string, path: string, options: Options = {}) {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (options.ip) headers["X-Forwarded-For"] = options.ip;
  if (options.cookie) headers.Cookie = options.cookie;
  else if (options.as) headers.Cookie = `SF_AUTH=${await issue(options.as)}`;
  const body = options.rawBody ?? (options.body === undefined ? undefined : JSON.stringify(options.body));
  const request = new NextRequest(`http://localhost${path}`, { method, headers, body });
  const response = await handler(request, { params: Promise.resolve(options.params ?? {}) });
  const text = await response.text();
  return { status: response.status, headers: response.headers, json: text ? JSON.parse(text) : null };
}

/** Rejects with the status of the ApiError a service call throws. */
export const statusOf = (promise: Promise<unknown>) =>
  promise.then(() => "no error", (error: { status?: number; message?: string }) => [error.status, error.message]);

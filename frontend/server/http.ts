import type { NextRequest } from "next/server";
import { COOKIE_NAME, verify } from "./auth/jwt";
import type { Caller } from "./auth/session";
import { pgCode } from "./db/client";
import { ApiError, invalidValue, malformedRequest, unsupportedMediaType } from "./errors";

type Context<P> = { request: NextRequest; caller: Caller; params: P };

// Lock timeouts, deadlock victims and serialization failures are transient: ask the client to retry.
const LOCK_FAILURES = new Set(["40P01", "55P03", "40001"]);

/**
 * Wraps a Route Handler: reads the caller from the login cookie (never rejecting; the 401/403
 * decisions belong to the services) and turns thrown errors into `{"error": "..."}` responses.
 * A handler returns a Response, or a plain value that is sent as JSON with status 200.
 */
export function route<P = Record<string, never>>(handler: (context: Context<P>) => Promise<unknown>) {
  return async (request: NextRequest, context: { params: Promise<P> }): Promise<Response> => {
    try {
      const token = request.cookies.get(COOKIE_NAME)?.value;
      const caller = token ? await verify(token) : null;
      const result = await handler({ request, caller, params: await context.params });
      return result instanceof Response ? result : Response.json(result);
    } catch (error) {
      if (error instanceof ApiError) return Response.json({ error: error.message }, { status: error.status });
      if (LOCK_FAILURES.has(pgCode(error) ?? "")) {
        return Response.json({ error: "The slot is busy right now. Please try again." }, { status: 409 });
      }
      // Name and code only: the message could hold SQL parameters or other request data.
      console.error("Request failed:", error instanceof Error ? error.name : typeof error, pgCode(error) ?? "");
      return Response.json({ error: "Request could not be completed." }, { status: 500 });
    }
  };
}

/** Exported by a route file for each method it does not serve, so the 405 is JSON like every other API error. */
export const methodNotAllowed = route<any>(async () => {
  throw new ApiError(405, "Method Not Allowed");
});

/**
 * The JSON object in the request body; anything else is a 400. The Content-Type must be JSON: a
 * cross-site HTML form cannot send that type, so another site cannot submit this endpoint (for
 * example to sign a visitor in to an attacker's account).
 */
export async function readBody(request: Request): Promise<Record<string, unknown>> {
  if (!/^application\/json\b/i.test(request.headers.get("content-type") ?? "")) throw unsupportedMediaType();
  const body: unknown = await request.json().catch(() => null);
  if (body === null || typeof body !== "object" || Array.isArray(body)) throw malformedRequest();
  return body as Record<string, unknown>;
}

/**
 * The visitor's address as the host reports it. Vercel overwrites X-Forwarded-For, so a client
 * cannot fake it there; behind another proxy, check that it does the same.
 */
export const clientIp = (request: Request) =>
  request.headers.get("x-forwarded-for")?.split(",")[0].trim() || "unknown";

/** A whole-number field of a JSON body: null when absent, 400 when it is not a whole number. */
export function intField(value: unknown): number | null {
  if (value === undefined || value === null) return null;
  const number = typeof value === "string" && /^-?\d+$/.test(value) ? Number(value) : value;
  if (typeof number !== "number" || !Number.isSafeInteger(number)) throw malformedRequest();
  return number;
}

/** A string field of a JSON body: null when absent, 400 when it is not a string. */
export function stringField(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string") throw malformedRequest();
  return value;
}

/** A whole-number query or path value: null when absent, 400 naming the parameter when invalid. */
export function intParam(name: string, value: string | null | undefined): number | null {
  if (value === null || value === undefined || value === "") return null;
  if (!/^-?\d+$/.test(value) || !Number.isSafeInteger(Number(value))) throw invalidValue(name);
  return Number(value);
}

import { eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { beforeAll, describe, expect, it } from "vitest";
import { POST as login } from "@/app/api/auth/login/route";
import { POST as logout } from "@/app/api/auth/logout/route";
import { POST as providerLogin } from "@/app/api/auth/provider/login/route";
import { GET as session } from "@/app/api/auth/session/route";
import { db } from "@/server/db/client";
import { aiConversations } from "@/server/db/schema";
import { reset } from "@/server/db/setup";
import { ALEX, call, COURT } from "../helpers";

beforeAll(reset);

const alex = { email: "alex@shuttleflow.com", password: "alex-test" };
const court = { email: "court.manager@shuttleflow.com", password: "court-manager-test" };

describe("POST /api/auth/login", () => {
  it("signs in with the seeded BCrypt hash and sets the login cookie", async () => {
    const response = await call(login, "POST", "/api/auth/login", { body: alex });
    expect(response.status).toBe(200);
    expect(response.json).toEqual(ALEX);
    const cookie = response.headers.get("set-cookie")!;
    expect(cookie).toMatch(/^SF_AUTH=[\w-]+\.[\w-]+\.[\w-]+; Path=\/; Max-Age=7200; HttpOnly; SameSite=Lax$/);

    const restored = await call(session, "GET", "/api/auth/session", { cookie: cookie.split(";")[0] });
    expect(restored.json).toEqual(ALEX);
  });

  it("matches the email case-insensitively and ignores surrounding spaces", async () => {
    const response = await call(login, "POST", "/api/auth/login", { body: { ...alex, email: "  ALEX@ShuttleFlow.com " } });
    expect(response.status).toBe(200);
  });

  it("answers an unknown email and a wrong password identically", async () => {
    const wrong = await call(login, "POST", "/api/auth/login", { body: { ...alex, password: "nope" } });
    const unknown = await call(login, "POST", "/api/auth/login", { body: { email: "ghost@shuttleflow.com", password: "x" } });
    expect([wrong.status, wrong.json]).toEqual([401, { error: "Invalid email or password." }]);
    expect([unknown.status, unknown.json]).toEqual([wrong.status, wrong.json]);
    expect(wrong.headers.get("set-cookie")).toBeNull();
  });

  it("400 for missing fields, oversized fields, wrong types and a body that is not JSON", async () => {
    const missing = await call(login, "POST", "/api/auth/login", { body: { email: " " } });
    expect(missing.json).toEqual({ error: "email and password are required." });
    const long = await call(login, "POST", "/api/auth/login", { body: { email: "a".repeat(256), password: "x" } });
    expect(long.json).toEqual({ error: "email and password are invalid." });
    const typed = await call(login, "POST", "/api/auth/login", { body: { email: 5, password: "x" } });
    const garbage = await call(login, "POST", "/api/auth/login", { rawBody: "{not json" });
    expect([missing.status, long.status, typed.status, garbage.status]).toEqual([400, 400, 400, 400]);
    expect(garbage.json).toEqual({ error: "Malformed request." });
  });

  it("415 for a body a cross-site HTML form could send (login CSRF)", async () => {
    const request = new NextRequest("http://localhost/api/auth/login", {
      method: "POST", headers: { "Content-Type": "text/plain" }, body: JSON.stringify(alex),
    });
    const response = await login(request, { params: Promise.resolve({}) });
    expect(response.status).toBe(415);
    expect(response.headers.get("set-cookie")).toBeNull();
  });

  it("starts a fresh assistant conversation", async () => {
    await call(login, "POST", "/api/auth/login", { body: alex });
    const [first] = await db.select().from(aiConversations).where(eq(aiConversations.userId, 3));
    await call(login, "POST", "/api/auth/login", { body: alex });
    const [second] = await db.select().from(aiConversations).where(eq(aiConversations.userId, 3));
    expect(second.conversationId).not.toBe(first.conversationId);
    expect(second).toMatchObject({ turn: 0, pendingKind: null });
  });
});

describe("POST /api/auth/provider/login", () => {
  it("signs a provider in with their providerId", async () => {
    const response = await call(providerLogin, "POST", "/api/auth/provider/login", { body: court });
    expect([response.status, response.json]).toEqual([200, COURT]);
  });

  it("403 for a customer with the right password", async () => {
    const response = await call(providerLogin, "POST", "/api/auth/provider/login", { body: alex });
    expect(response.status).toBe(403);
    expect(response.json).toEqual({ error: "You do not have permission to perform this action." });
  });
});

describe("session and logout", () => {
  it("401 without a cookie or with a bad one", async () => {
    const none = await call(session, "GET", "/api/auth/session");
    const bad = await call(session, "GET", "/api/auth/session", { cookie: "SF_AUTH=garbage" });
    expect([none.status, bad.status]).toEqual([401, 401]);
    expect(none.json).toEqual({ error: "Authentication is required." });
  });

  it("logout answers 204 and expires the cookie", async () => {
    const response = await call(logout, "POST", "/api/auth/logout");
    expect(response.status).toBe(204);
    expect(response.headers.get("set-cookie")).toContain("Max-Age=0");
  });
});
